import { collectRepository } from './github.mjs';
import { isLocalRepositoryTarget, collectLocalRepository } from './local-collector.mjs';
import { auditSnapshot } from './audit.mjs';
import { prepareReview, applyReview, reviewCoverage, reviewWithCopilot, withVerifiedReviewSession } from './review.mjs';
import { applyDeterministicFallback } from './fallback-review.mjs';
import { diagnosticError } from './diagnostics.mjs';
import { reviewIssueSummary } from './assessment.mjs';

export function createAuditRunner({
  state,
  logs,
  parent,
  collect,
  review,
  historyStore,
  snapshotCache,
  setReport,
  setReview,
  getRun,
  onFinish,
}) {
  return async function runAudit(input, signal) {
    const run = getRun();
    let stage = 'inspection';
    try {
      const useLocal = collect === collectRepository && isLocalRepositoryTarget(input.url);
      const collectFn = useLocal ? collectLocalRepository : collect;
      const snapshot = await collectFn(input.url, {
        signal,
        depth: input.depth,
        cache: snapshotCache,
        allowedHosts: state.settings.allowedGitHubHosts,
        progress: message => {
          state.message = message;
          const next = message.startsWith('Resolving ')
            ? 'resolve'
            : message === 'Reading the file tree at the selected commit' || message === 'Listing local repository files'
              ? 'tree'
              : /^Reading (?:evidence|local) files \(\d+\/\d+\)$/.test(message)
                ? 'files'
                : ['Checking GitHub Actions at the same commit', 'Reading available CI job and step evidence'].includes(message)
                  ? 'ci'
                  : 'inspection';
          if (next !== stage) {
            stage = next;
            logs.record('audit.progress', { run, stage });
          }
        },
      });
      signal.throwIfAborted();
      setReport(auditSnapshot(snapshot));
      if (snapshot.identityCheck) {
        logs.record('audit.identity', { run, stage: 'inspection', identity: snapshot.identityCheck });
      }
      logs.record('audit.coverage', {
        run,
        inspectionDepth: input.depth,
        filesRead: snapshot.files.length,
        filesSelected: snapshot.coverage.selected,
        filesEligible: snapshot.coverage.eligibleFiles,
        filesOmitted: snapshot.coverage.notSelected,
        filesUnreadable: snapshot.coverage.skipped.length,
        treeComplete: snapshot.coverage.treeComplete,
      });

      if (input.ai) {
        stage = 'review-preparation';
        logs.record('review.started', { run, stage, model: input.model });
        state.phase = 'reviewing';
        state.message = 'Copilot is reviewing the sampled evidence';
        setReview({ state: 'running', model: input.model });
        let attempt = 0;
        let failure;
        let prepared;
        const reviewStarted = performance.now();
        const [repoOwner, repoName] = snapshot.repository.fullName.split('/');
        const sensitive = [snapshot.repository.fullName, repoOwner, repoName, ...snapshot.files.map(f => f.path)];
        const recordReview = metadata => {
          if ((metadata.outcome === 'failed' || metadata.outcome === 'cancelled') && !failure) failure = metadata;
          logs.record('review.progress', { run, model: input.model, attempt, ...metadata });
        };
        try {
          prepared = prepareReview(snapshot, { includeChecklist: !!input.extendedChecklist });
          state.report.review.checklistIds = prepared.checklistIds;
          const runAttempts = async invokeTurn => {
            for (attempt = 1; attempt <= 2; attempt++) {
              signal.throwIfAborted();
              failure = undefined;
              setReview({ ...state.report.review, state: 'running', model: input.model, attempts: attempt });
              logs.record('review.prepared', {
                run,
                stage: 'review-preparation',
                model: input.model,
                attempt,
                promptChars: prepared.prompt.length,
                schemaChars: JSON.stringify(prepared.responseSchema).length,
                responseFormat: 'json-schema',
                filesSent: prepared.files.length,
                scoreRequested: prepared.scoreIds.length,
                checklistRequested: prepared.checklistIds.length,
                riskRequested: prepared.riskIds.length,
              });
              stage = 'review-request';
              const requestStarted = performance.now();
              const raw = await invokeTurn(prepared);
              signal.throwIfAborted();
              logs.record('review.response', {
                run,
                stage,
                model: input.model,
                attempt,
                responseChars: typeof raw === 'string' ? raw.length : 0,
                elapsedMs: Math.round(performance.now() - requestStarted),
              });
              stage = 'review-validation';
              const validationStarted = performance.now();
              const previousRejections = state.report.review.rejectedItems?.length || 0;
              try {
                setReport(applyReview(state.report, prepared, raw, input.model));
              } catch (error) {
                if (!['REVIEW_JSON', 'REVIEW_RESPONSE', 'REVIEW_STRUCTURE'].includes(error.code)) throw error;
                const rejected = { ...diagnosticError(error, [...sensitive, prepared.prompt]), attempt };
                logs.record('review.response-rejected', { run, stage, model: input.model, attempt, code: error.code, error: rejected });
                setReview({
                  ...state.report.review,
                  state: 'incomplete',
                  ...reviewCoverage(state.report, state.report.review.checklistIds || prepared.checklistIds),
                  rejectedItems: [...(state.report.review.rejectedItems || []), rejected],
                });
                if (attempt === 2) throw error;
              }
              for (const rejection of state.report.review.rejectedItems.slice(previousRejections)) {
                if (!['response', 'json', 'structure'].includes(rejection.validation?.section)) {
                  logs.record('review.item-rejected', { run, stage, model: input.model, attempt, code: rejection.code, error: rejection });
                }
              }
              const issues = reviewIssueSummary(state.report);
              logs.record('review.validated', {
                run,
                stage,
                model: input.model,
                attempt,
                elapsedMs: Math.round(performance.now() - validationStarted),
                scoreReturned: state.report.review.scoreReturned,
                checklistReturned: state.report.review.checklistReturned,
                riskReturned: state.report.review.riskReturned,
                reviewState: state.report.review.state,
                rejectedCount: issues.rejectedCount,
                newRejectedCount: issues.rejectedCount - previousRejections,
                recoveredCount: issues.recoveredCount,
                unresolvedCount: issues.unresolvedCount,
              });
              state.report.review.attempts = attempt;
              if (state.report.review.state === 'complete') break;
              if (attempt === 1) {
                logs.record('review.followup', {
                  run,
                  stage,
                  model: input.model,
                  attempt,
                  scoreRequested: state.report.review.missingScoreChecks.length,
                  checklistRequested: state.report.review.missingChecklistChecks.length,
                  riskRequested: state.report.review.missingRiskChecks.length,
                });
                state.message = 'Copilot is completing missing assessments; validated findings are available';
                stage = 'review-preparation';
                const missing = [
                  ...state.report.review.missingScoreChecks,
                  ...state.report.review.missingChecklistChecks,
                  ...state.report.review.missingRiskChecks,
                ];
                const corrections = state.report.review.rejectedItems
                  .filter(item => missing.includes(item.validation?.criterion) || item.validation?.index === undefined)
                  .map(item => ({
                    id: item.validation?.criterion,
                    section: item.validation?.section,
                    problem: item.message,
                    invalidFields: item.validation?.invalidFields,
                  }));
                prepared = prepareReview(snapshot, {
                  scoreIds: state.report.review.missingScoreChecks,
                  checklistIds: state.report.review.missingChecklistChecks,
                  riskIds: state.report.review.missingRiskChecks,
                  followup: true,
                  corrections,
                  previousReport: state.report,
                });
              } else {
                logs.record('review.incomplete', {
                  run,
                  stage,
                  model: input.model,
                  attempt,
                  scoreReturned: state.report.review.scoreReturned,
                  checklistReturned: state.report.review.checklistReturned,
                  riskReturned: state.report.review.riskReturned,
                });
              }
            }
          };
          if (review === reviewWithCopilot) {
            await withVerifiedReviewSession(
              parent,
              input.model,
              {
                signal,
                privateRepository: snapshot.repository.private,
                sourceIdentity: snapshot.authIdentity,
                sensitive,
                onDiagnostic: recordReview,
                onProgress: message => {
                  state.message = message;
                },
              },
              async handle => {
                await runAttempts(current => handle.sendTurn(current.prompt, { responseSchema: current.responseSchema }));
              },
            );
          } else {
            await runAttempts(current =>
              review(parent, input.model, current.prompt, {
                signal,
                privateRepository: snapshot.repository.private,
                sourceIdentity: snapshot.authIdentity,
                responseSchema: current.responseSchema,
                onDiagnostic: recordReview,
              }),
            );
          }
        } catch (error) {
          const details = failure?.error || diagnosticError(error, [...sensitive, prepared?.prompt]);
          logs.record(signal.aborted ? 'run.cancelled' : 'review.failed', {
            run,
            stage: failure?.stage || stage,
            model: input.model,
            attempt,
            code: error?.code,
            elapsedMs: Math.round(performance.now() - reviewStarted),
            error: details,
          });
          const knownError = ['REVIEW_CLEANUP', 'REVIEW_IDENTITY'].includes(error?.code);
          setReview({
            ...state.report.review,
            state: signal.aborted ? 'cancelled' : 'failed',
            error: knownError
              ? error.message
              : signal.aborted
                ? 'AI review cancelled; file inspection and validated assessments are preserved.'
                : `AI review failed during ${failure?.stage || stage}${typeof error?.code === 'string' && error.code.startsWith('REVIEW_') ? ` (${error.code})` : ''}. Open Show Logs for the diagnostic details. File inspection and validated assessments are preserved.`,
          });
          if (signal.aborted) throw error;
        }
        if (['failed', 'incomplete'].includes(state.report.review.state) && !signal.aborted) {
          const fallback = applyDeterministicFallback(state.report, snapshot);
          if (fallback.assessedIds.length) {
            setReport(fallback.report);
            logs.record('review.fallback', {
              run,
              stage: 'review-fallback',
              model: input.model,
              fallbackAssessed: fallback.assessedIds.length,
            });
          }
        }
      }

      const issues = reviewIssueSummary(state.report);
      state.phase = 'complete';
      const fallbackSuffix = state.report.review.fallbackUsed ? ' (deterministic fallback applied)' : '';
      state.message =
        state.report.review.state === 'incomplete'
          ? `Audit finished with missing AI assessments${fallbackSuffix}`
          : state.report.review.state === 'failed'
            ? `Audit finished; AI review did not complete${fallbackSuffix}`
            : issues.unresolvedCount
              ? 'Audit complete; invalid AI items were excluded'
              : issues.recoveredCount
                ? 'Audit complete; AI answers recovered'
                : 'Audit complete';
      logs.record('audit.score', {
        run,
        basePoints: state.report.score.baseEarned,
        deductionTotal: state.report.score.deductionTotal,
        ceiling: state.report.score.ceiling,
        ceilingReduction: state.report.score.ceilingReduction,
        finalScore: state.report.score.value,
        riskUnknownCount: state.report.score.riskUnknownCount,
      });
      for (const deduction of state.report.score.deductions) {
        logs.record('audit.deduction', {
          run,
          criterion: deduction.causes[0],
          points: deduction.amount,
          offset: deduction.offset,
          attribution: deduction.attribution,
        });
      }
      for (const limit of state.report.score.limits) {
        logs.record('audit.score-limit', { run, criterion: limit.id, ceiling: limit.maximum });
      }
      logs.record('audit.complete', {
        run,
        elapsedMs: Date.now() - state.runStartedAt,
        reviewState: state.report.review.state,
        unknownPoints: state.report.score.unknownPoints,
      });
      for (const risk of state.report.score.riskChecks.filter(r => r.status === 'unknown' || (r.status === 'observed' && r.attribution === 'unclear'))) {
        logs.record('audit.risk-unassessed', {
          run,
          criterion: risk.id,
          assessmentSource: risk.reviewed ? 'ai-insufficient-evidence' : 'ai-answer-missing',
        });
      }
      for (const check of state.report.score.checks.filter(c => c.status === 'unknown')) {
        logs.record('audit.unassessed', {
          run,
          criterion: check.id,
          points: check.weight,
          assessmentSource: check.review ? (check.reviewed ? 'ai-insufficient-evidence' : 'ai-answer-missing') : 'file-inspection',
        });
      }
    } catch (error) {
      state.phase = signal.aborted ? 'cancelled' : 'error';
      state.error = signal.aborted ? '' : error.message;
      state.message = signal.aborted ? 'Audit cancelled' : 'Inspection could not complete';
      logs.record(signal.aborted ? 'run.cancelled' : 'audit.failed', { run, stage, code: error.code });
    } finally {
      if (state.report && !state.report.demo) {
        if (state.report.repository.private && state.settings.savePrivateHistory === false) {
          state.history = { state: 'skipped', message: 'Not saved to History (private-repo auto-save is off in Settings).' };
        } else {
          state.history = { state: 'saving' };
          const started = performance.now();
          try {
            const saved = await historyStore.save(state.report);
            state.history = { state: 'saved', id: saved.id };
            logs.record('history.saved', { run, elapsedMs: Math.round(performance.now() - started), reviewState: state.report.review.state });
          } catch (error) {
            state.history = {
              state: 'failed',
              error: 'This report could not be saved to history. Download it now; check access to the plugin history folder and see Show Logs.',
            };
            logs.record('history.save-failed', { run, elapsedMs: Math.round(performance.now() - started), error: diagnosticError(error) });
          }
        }
      }
      onFinish();
    }
  };
}
