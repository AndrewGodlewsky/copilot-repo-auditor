import { startServer } from './server.mjs';
import { parseRepository } from './github.mjs';
import { isLocalRepositoryTarget } from './local-collector.mjs';
import { INSPECTION_DEPTHS } from './preferences.mjs';

const OPEN_PARAMS = {
  type: 'object',
  properties: {
    url: { type: 'string', description: 'Optional GitHub repository URL, owner/repo shorthand, or local Git repository path to prefill in the canvas.' },
    depth: { type: 'string', enum: ['standard', 'deep'], description: 'Optional file inspection depth.' },
    includeCopilot: { type: 'boolean', description: 'Optional default for including Copilot review.' },
  },
  additionalProperties: false,
};

function validateOpenArgs(args = {}) {
  if (args === undefined || args === null) return {};
  if (typeof args !== 'object' || Array.isArray(args)) throw new Error('Invalid open_repo_auditor arguments.');
  const allowedKeys = new Set(['url', 'depth', 'includeCopilot']);
  for (const key of Object.keys(args)) if (!allowedKeys.has(key)) throw new Error(`Unknown parameter: ${key}`);
  const out = {};
  if (args.url !== undefined) {
    if (typeof args.url !== 'string' || !args.url.trim()) throw new Error('Repository URL must be a non-empty string.');
    const trimmed = args.url.trim();
    if (!isLocalRepositoryTarget(trimmed)) parseRepository(trimmed);
    out.url = trimmed;
  }
  if (args.depth !== undefined) {
    if (!Object.hasOwn(INSPECTION_DEPTHS, args.depth)) throw new Error('Depth must be standard or deep.');
    out.depth = args.depth;
  }
  if (args.includeCopilot !== undefined) {
    if (typeof args.includeCopilot !== 'boolean') throw new Error('includeCopilot must be a boolean.');
    out.includeCopilot = args.includeCopilot;
  }
  return out;
}

export async function registerCanvas({ createCanvas, joinSession, serve = startServer }) {
  const servers = new Map(); let session, queue = Promise.resolve(), pendingPrefill = null;
  const serial = fn => { const task = queue.then(fn); queue = task.catch(() => {}); return task; };
  const verify = ctx => { if (ctx.sessionId && ctx.sessionId !== session.sessionId) throw new Error('Canvas belongs to another session.'); };
  session = await joinSession({
    tools: [
      {
        name: 'open_repo_auditor',
        description: 'Open Repository Auditor in the Copilot desktop canvas. Optionally prefill a GitHub repository URL, owner/repo, or local Git path to inspect AI development readiness.',
        parameters: OPEN_PARAMS,
        handler: async (args = {}) => {
          const validated = validateOpenArgs(args);
          if (Object.keys(validated).length) {
            pendingPrefill = validated;
            const existing = servers.get('repo-auditor');
            existing?.prefill?.(validated);
          }
          await session.rpc.canvas.open({ canvasId: 'repo-auditor', instanceId: 'repo-auditor', input: validated });
          return validated.url
            ? `Opened Repository Auditor prefilled with ${validated.url}. Review options and select Run audit in the canvas.`
            : 'Opened Repository Auditor. Enter a GitHub repository URL or local Git path in the canvas. Past audits save automatically and are available in History.';
        },
      },
      {
        name: 'get_audit_report',
        description: 'Read a compact summary of the current Repository Auditor score, adjustments, and prioritized findings (or latest saved History entry) so you can help remediate issues.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        handler: async () => {
          const server = servers.get('repo-auditor') || [...servers.values()][0];
          const summary = server?.getReportSummary ? await server.getReportSummary() : null;
          if (!summary) return JSON.stringify({ available: false, message: 'No audit report is currently loaded. Open Repository Auditor and run an audit first.' });
          return JSON.stringify({ available: true, ...summary });
        },
      },
    ],
    canvases: [createCanvas({
      id: 'repo-auditor',
      displayName: 'Repository Auditor',
      description: 'Evidence-based readiness reports for coding agents.',
      inputSchema: OPEN_PARAMS,
      open: ctx => serial(async () => {
        verify(ctx);
        let server = servers.get(ctx.instanceId);
        if (!server) { server = await serve({ parent: session }); servers.set(ctx.instanceId, server); }
        const prefill = pendingPrefill || (ctx.input && Object.keys(ctx.input).length ? validateOpenArgs(ctx.input) : null);
        if (prefill) { server.prefill?.(prefill); pendingPrefill = null; }
        return { title: 'Repository Auditor', status: 'AI development readiness', url: server.url };
      }),
      onClose: ctx => serial(async () => { verify(ctx); const server = servers.get(ctx.instanceId); servers.delete(ctx.instanceId); await server?.close(); }),
    })],
  });
  return { dispose: () => serial(async () => { const all = [...servers.values()]; servers.clear(); await Promise.allSettled(all.map(s => s.close())); }) };
}
