import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { compareAccounts } from './identity.mjs';
import { textMetrics } from './file-metrics.mjs';
import { INSPECTION_DEPTHS } from './preferences.mjs';
const exec = promisify(execFile);
export const LIMITS = Object.freeze({ files: 60, fileBytes: 128 * 1024, lockFileBytes: 5 * 1024 * 1024, excerptChars: 8000, treeEntries: 100000 });
export const patterns = {
  instructions: /(^|\/)(AGENTS\.md|CLAUDE\.md|GEMINI\.md|copilot-instructions\.md|\.cursorrules)$|(^|\/)(\.github\/instructions\/.*\.instructions\.md|\.cursor\/rules\/.*\.mdc|\.claude\/rules\/.*\.md)$/,
  context: /(^|\/)(README[^/]*|CONTRIBUTING[^/]*|ARCHITECTURE[^/]*|GLOSSARY[^/]*)$|^docs\/.*\.md$/i,
  manifest: /(^|\/)(package\.json|pyproject\.toml|requirements[^/]*\.txt|Cargo\.toml|go\.mod|pom\.xml|build\.gradle|Gemfile|Makefile|justfile|\.nvmrc|\.node-version|\.python-version|rust-toolchain(?:\.toml)?|global\.json|Dockerfile|devcontainer\.json)$/i,
  externalCI: /(^|\/)(\.gitlab-ci\.ya?ml|\.travis\.ya?ml|Jenkinsfile|azure-pipelines\.ya?ml|bitbucket-pipelines\.ya?ml|\.circleci\/config\.ya?ml|\.buildkite\/[^/]+\.ya?ml)$/i,
  lock: /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|uv\.lock|poetry\.lock|Cargo\.lock|go\.sum|Gemfile\.lock|composer\.lock|bun\.lock)$/,
  tests: /(?:^|\/)(?:__tests__|tests?|specs?)\/.*\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|cs|rb|php|swift|cpp|c|h)$|[._](test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$|_test\.go$/i,
  workflow: /^\.github\/workflows\/[^/]+\.ya?ml$/,
  qualityConfig: /(^|\/)(?:\.gitignore|\.editorconfig|CODEOWNERS|OWNERS|SECURITY[^/]*|SKILL\.md|\.cursorrules|(?:eslint|prettier|vitest|jest|playwright|cypress)\.config\.[^/]+|\.eslintrc[^/]*|\.prettier[^/]*|tsconfig[^/]*\.json|pyrightconfig\.json|mypy\.ini|pytest\.ini|tox\.ini|ruff\.toml|\.ruff\.toml|biome\.jsonc?|stryker[^/]*|\.golangci[^/]*|rustfmt\.toml|(?:docker-)?compose[^/]*\.ya?ml|openapi[^/]*|schema\.json|Taskfile\.ya?ml|\.tool-versions|mise\.toml|junit[^/]*\.xml|test-results[^/]*\.json|coverage[^/]*\.json|lcov\.info)$/i,
};
export function parseRepository(value) {
  if (typeof value !== 'string' || value.length > 300) throw new Error('Enter a GitHub repository URL: https://github.com/owner/repository');
  const match = /^https:\/\/github\.com\/([a-z0-9](?:[a-z0-9-]{0,38}))\/([a-z0-9_.-]+?)\/?$/i.exec(value.trim());
  if (!match) throw new Error('Use a repository root URL on https://github.com, without a branch, query, or fragment.');
  const repo = match[2].replace(/\.git$/, '');
  if (!repo || repo === '.' || repo === '..') throw new Error('Invalid repository name.');
  return { owner: match[1], repo };
}
export function inspectableEntry(entry) {
  return entry.type === 'blob' && entry.mode !== '120000' &&
    !/(^|\/)(node_modules|vendor|dist|build|\.git|secrets?|credentials)(\/|$)/i.test(entry.path) &&
    !/\.(pem|key|p12|pfx|p8|jks|keystore|tfvars)$/i.test(entry.path) &&
    !/(^|\/)(\.npmrc|\.pypirc|\.netrc|\.envrc|id_(?:rsa|ed25519|dsa|ecdsa)(?:\.pub)?|kubeconfig)$/i.test(entry.path) &&
    !/(^|\/)\.env(?!\.(example|sample|template)$)/i.test(entry.path);
}
const FILE_GROUPS = ['Agent instructions', 'READMEs', 'Build and dependencies', 'CI workflows', 'Project documentation', 'Tests', 'Environment examples', 'Source code', 'Quality configuration'];
const fileRank = path => patterns.instructions.test(path) ? 0 : /(^|\/)README/i.test(path) ? 1 : patterns.manifest.test(path) || patterns.lock.test(path) || /(^|\/)(\.tool-versions|mise\.toml)$/.test(path) ? 2 : patterns.workflow.test(path) || patterns.externalCI.test(path) ? 3 : patterns.context.test(path) ? 4 : patterns.tests.test(path) ? 5 : /(^|\/)\.env\.(example|sample|template)$/.test(path) ? 6 : patterns.qualityConfig.test(path) ? 8 : /\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|cs|rb|php|swift|cpp|c|h)$/i.test(path) && !/(^|\/)(docs|examples|fixtures|testdata)(\/|$)/i.test(path) ? 7 : 99;
function interleave(groups, limit) {
  const result = [];
  for (let round = 0; result.length < limit; round++) {
    let found = false;
    for (const group of groups) if (group[round]) { result.push(group[round]); found = true; if (result.length === limit) break; }
    if (!found) break;
  }
  return result;
}
export function planInspection(entries, { depth = 'standard' } = {}) {
  if (!Object.hasOwn(INSPECTION_DEPTHS, depth)) throw new Error('Choose Standard or Deep file inspection.');
  const limit = INSPECTION_DEPTHS[depth], multiplier = limit / LIMITS.files;
  const relevant = entries.filter(inspectableEntry).map(e => ({ ...e, rank: fileRank(e.path) })).filter(e => e.rank < 99);
  const maxBytesFor = entry => patterns.lock.test(entry.path) ? LIMITS.lockFileBytes : LIMITS.fileBytes;
  const candidates = relevant.filter(e => e.size <= maxBytesFor(e)).sort((a, b) => a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path));
  const groups = FILE_GROUPS.map((label, rank) => {
    const folders = new Map();
    for (const entry of candidates.filter(e => e.rank === rank)) {
      const parts = entry.path.split('/'), folder = parts.length === 1 ? '.' : parts.slice(0, Math.min(2, parts.length - 1)).join('/');
      if (!folders.has(folder)) folders.set(folder, []);
      folders.get(folder).push(entry);
    }
    return interleave([...folders.values()], candidates.length);
  });
  const quotas = [8, 3, 8, 4, 6, 12, 2, 8, 9].map(n => n * multiplier);
  const selected = groups.flatMap((group, i) => group.slice(0, quotas[i]));
  selected.push(...interleave(groups.map((group, i) => group.slice(quotas[i])), limit - selected.length));
  return { selected, depth, limit, eligibleFiles: candidates.length, oversizedFiles: relevant.length - candidates.length, notSelected: candidates.length - selected.length,
    groups: FILE_GROUPS.map((label, rank) => ({ label, eligible: groups[rank].length, selected: selected.filter(e => e.rank === rank).length })) };
}
export const chooseFiles = (entries, options) => planInspection(entries, options).selected;
function apiError(status, resetAt) {
  const wait = Number.isFinite(resetAt) && resetAt > Date.now() ? ` Rate limit resets in about ${Math.max(1, Math.ceil((resetAt - Date.now()) / 60000))} minute(s).` : '';
  const message = status === 404 ? 'Repository or reference not found, or your GitHub account cannot access it. For private repos, run gh auth login --hostname github.com with an authorized account.' : status === 401 ? 'GitHub authentication expired. Run gh auth login --hostname github.com.' : status === 403 || status === 429 ? `GitHub denied the request or the API rate limit was reached.${wait} Check repository access, organization SSO, and retry later.` : 'GitHub request failed. Check your network and retry.';
  return Object.assign(new Error(message), { status });
}
function execWithStdin(command, args, stdinText, { timeout = 25000, maxBuffer = 20 * 1024 * 1024, signal } = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const child = spawn(command, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [], err = []; let outLen = 0, errLen = 0, done = false;
    const finish = (fn, val) => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', onAbort); fn(val); };
    const onAbort = () => { child.kill(); finish(reject, signal.reason || new Error('Aborted')); };
    const timer = setTimeout(() => { child.kill(); finish(reject, Object.assign(new Error('GitHub CLI request timed out.'), { code: 'ETIMEDOUT' })); }, timeout);
    signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', chunk => { outLen += chunk.length; if (outLen > maxBuffer) { child.kill(); finish(reject, new Error('GitHub response exceeds the inspection limit.')); return; } out.push(chunk); });
    child.stderr.on('data', chunk => { errLen += chunk.length; if (errLen <= 1024 * 1024) err.push(chunk); });
    child.on('error', error => finish(reject, error));
    child.on('close', code => {
      const stdout = Buffer.concat(out).toString('utf8'), stderr = Buffer.concat(err).toString('utf8');
      if (code === 0) finish(resolve, { stdout, stderr });
      else finish(reject, Object.assign(new Error(stderr || `Exit ${code}`), { stderr, code }));
    });
    child.stdin.end(stdinText);
  });
}
export async function createGitHubRequest(signal) {
  let authenticated = false;
  try { await exec('gh', ['auth', 'status', '--hostname', 'github.com'], { timeout: 10000, windowsHide: true, signal }); authenticated = true; } catch { signal?.throwIfAborted(); }
  const request = async path => {
    signal?.throwIfAborted();
    if (!path.startsWith('/repos/')) throw new Error('Unsupported GitHub API path.');
    if (authenticated) {
      for (let attempt = 0; ; attempt++) {
        try {
          const { stdout } = await exec('gh', ['api', '--hostname', 'github.com', '-H', 'Accept: application/vnd.github+json', path], { timeout: 25000, maxBuffer: 20 * 1024 * 1024, windowsHide: true, signal });
          return JSON.parse(stdout);
        } catch (error) {
          signal?.throwIfAborted();
          const status = Number(/HTTP (\d+)/.exec(error.stderr || '')?.[1]);
          if ([502, 503, 504].includes(status) && attempt === 0) { await new Promise(r => setTimeout(r, 250)); continue; }
          throw apiError(status);
        }
      }
    }
    for (let attempt = 0; ; attempt++) {
      let targetUrl = `https://api.github.com${path}`, response;
      for (let hops = 0; hops < 4; hops++) {
        response = await fetch(targetUrl, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'copilot-repo-auditor' }, redirect: 'manual', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(25000)]) : AbortSignal.timeout(25000) });
        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('location');
          const next = location ? new URL(location, targetUrl) : null;
          if (!next || next.origin !== 'https://api.github.com' || !/^\/(?:repos|repositories)\//.test(next.pathname)) throw apiError(response.status);
          targetUrl = next.href; continue;
        }
        break;
      }
      if ([502, 503, 504].includes(response.status) && attempt === 0) { await new Promise(r => setTimeout(r, 250)); continue; }
      if (!response.ok) {
        const retryAfter = Number(response.headers.get('retry-after'));
        const resetEpoch = Number(response.headers.get('x-ratelimit-reset'));
        const resetAt = Number.isFinite(retryAfter) && retryAfter > 0 ? Date.now() + retryAfter * 1000 : Number.isFinite(resetEpoch) && resetEpoch > 0 ? resetEpoch * 1000 : NaN;
        throw apiError(response.status, resetAt);
      }
      const data = await response.text();
      if (data.length > 20 * 1024 * 1024) throw new Error('GitHub response exceeds the inspection limit.');
      return JSON.parse(data);
    }
  };
  if (authenticated) {
    request.graphql = async (query, variables) => {
      signal?.throwIfAborted();
      try {
        const { stdout } = await execWithStdin('gh', ['api', '--hostname', 'github.com', 'graphql', '--input', '-'], JSON.stringify({ query, variables }), { timeout: 25000, maxBuffer: 20 * 1024 * 1024, signal });
        const parsed = JSON.parse(stdout);
        if (Array.isArray(parsed?.errors) && parsed.errors.length && !parsed?.data) throw Object.assign(new Error(parsed.errors[0]?.message || 'GraphQL error'), { status: parsed.errors.some(e => e.type === 'RATE_LIMITED' || e.type === 'FORBIDDEN') ? 403 : 500 });
        return parsed;
      } catch (error) {
        signal?.throwIfAborted();
        const status = error.status || Number(/HTTP (\d+)/.exec(error.stderr || '')?.[1]);
        throw apiError(status);
      }
    };
  }
  request.access = authenticated ? 'GitHub CLI account' : 'Anonymous public access';
  request.getIdentity = async () => {
    if (!authenticated) return null;
    try {
      const { stdout } = await exec('gh', ['api', '--hostname', 'github.com', 'user'], { timeout: 10000, maxBuffer: 1024 * 1024, windowsHide: true, signal });
      const user = JSON.parse(stdout); return typeof user.login === 'string' ? { isAuthenticated: true, login: user.login, host: 'github.com' } : null;
    } catch { signal?.throwIfAborted(); return null; }
  };
  request.identity = await request.getIdentity();
  return request;
}
export async function collectRepository(url, { request, signal, progress = () => {}, depth = 'standard', cache } = {}) {
  if (!Object.hasOwn(INSPECTION_DEPTHS, depth)) throw new Error('Choose Standard or Deep file inspection.');
  const { owner, repo } = parseRepository(url);
  request ??= await createGitHubRequest(signal);
  const base = `/repos/${owner}/${repo}`;
  progress('Resolving repository and default branch');
  const metadata = await request(base);
  if (typeof metadata?.default_branch !== 'string' || !metadata.default_branch) throw new Error('GitHub did not return a usable commit. Empty repositories cannot be audited yet.');
  const commit = await request(`${base}/commits/${encodeURIComponent(metadata.default_branch)}`);
  if (!/^[a-f0-9]{40}$/.test(commit.sha)) throw new Error('GitHub did not return a usable commit. Empty repositories cannot be audited yet.');
  const repository = { fullName: metadata.full_name, url: `https://github.com/${metadata.full_name}`, private: !!metadata.private, branch: metadata.default_branch, sha: commit.sha, access: request.access || 'Provided API client' };
  const cacheIdentity = repository.private ? request.identity?.login?.toLowerCase() : 'public';
  const cacheKey = cache && cacheIdentity ? `${cacheIdentity}|${owner.toLowerCase()}/${repo.toLowerCase()}@${commit.sha}|${depth}` : '';
  if (cacheKey && cache.has(cacheKey)) {
    const finalIdentity = repository.private ? await request.getIdentity?.() : request.identity;
    const identityCheck = compareAccounts(request.identity, finalIdentity, 'collector-recheck');
    if (identityCheck.reason === 'match') {
      const cached = structuredClone(cache.get(cacheKey));
      cached.authIdentity = finalIdentity; cached.identityCheck = identityCheck; cached.capturedAt = new Date().toISOString();
      return cached;
    }
  }
  progress('Reading the file tree at the selected commit');
  const tree = await request(`${base}/git/trees/${commit.sha}?recursive=1`);
  if (!Array.isArray(tree.tree)) throw new Error('GitHub returned an unreadable repository tree.');
  const entries = tree.tree.slice(0, LIMITS.treeEntries);
  const plan = planInspection(entries, { depth }), selected = plan.selected, files = [], skipped = [];
  let done = 0, stoppedReason = '';
  const pushTextFile = (entry, original) => {
    const text = original.replace(/\r\n?/g, '\n');
    let end = LIMITS.excerptChars;
    if (text.length > end && text.charCodeAt(end - 1) >= 0xd800 && text.charCodeAt(end - 1) <= 0xdbff) end--;
    files.push({ path: entry.path, content: text.slice(0, end), truncated: text.length > end, metrics: textMetrics(original) });
  };
  let restQueue = selected;
  if (typeof request.graphql === 'function' && selected.length) {
    restQueue = [];
    const batchSize = 30;
    for (let offset = 0; offset < selected.length && !stoppedReason; offset += batchSize) {
      const batch = selected.slice(offset, offset + batchSize);
      const varDefs = ['$owner: String!', '$name: String!', ...batch.map((_, i) => `$e${i}: String!`)].join(', ');
      const fields = batch.map((_, i) => `f${i}: object(expression: $e${i}) { ... on Blob { byteSize isBinary text } }`).join(' ');
      const query = `query(${varDefs}) { repository(owner: $owner, name: $name) { ${fields} } }`;
      const variables = { owner, name: repo, ...Object.fromEntries(batch.map((entry, i) => [`e${i}`, `${commit.sha}:${entry.path}`])) };
      try {
        const res = await request.graphql(query, variables);
        const repoData = res?.data?.repository;
        if (!repoData) throw new Error('Missing repository object');
        for (let i = 0; i < batch.length; i++) {
          const entry = batch[i], blob = repoData[`f${i}`], maxBytes = patterns.lock.test(entry.path) ? LIMITS.lockFileBytes : LIMITS.fileBytes;
          if (!blob || blob.isBinary || typeof blob.text !== 'string' || blob.byteSize > maxBytes || blob.text.includes('\0')) {
            skipped.push({ path: entry.path, reason: 'Content unavailable, non-text, or over the size limit' });
          } else {
            pushTextFile(entry, blob.text);
          }
          progress(`Reading evidence files (${++done}/${selected.length})`);
        }
      } catch (error) {
        signal?.throwIfAborted();
        if ([401, 403, 429].includes(error.status)) {
          stoppedReason = 'GitHub denied further reads or reached a rate limit. Check GitHub CLI sign-in and access, then retry after the limit resets.';
          for (const entry of selected.slice(offset)) skipped.push({ path: entry.path, reason: stoppedReason });
          break;
        }
        restQueue.push(...selected.slice(offset));
        break;
      }
    }
  }
  let next = 0;
  if (restQueue.length && !stoppedReason) {
    await Promise.all(Array.from({ length: Math.min(4, restQueue.length) }, async () => {
      while (next < restQueue.length && !stoppedReason) {
        const entry = restQueue[next++]; signal?.throwIfAborted();
        try {
          const isLock = patterns.lock.test(entry.path), maxBytes = isLock ? LIMITS.lockFileBytes : LIMITS.fileBytes;
          const path = entry.path.split('/').map(encodeURIComponent).join('/');
          let data = isLock && entry.size > 1024 * 1024 && entry.sha ? await request(`${base}/git/blobs/${entry.sha}`) : await request(`${base}/contents/${path}?ref=${commit.sha}`);
          if (isLock && (data.encoding !== 'base64' || typeof data.content !== 'string' || !data.content) && (data.sha || entry.sha)) data = await request(`${base}/git/blobs/${data.sha || entry.sha}`);
          if (data.encoding !== 'base64' || typeof data.content !== 'string') throw new Error('Unsupported content');
          const bytes = Buffer.from(data.content, 'base64');
          if (bytes.length > maxBytes || bytes.includes(0)) throw new Error('Non-text or oversized content');
          pushTextFile(entry, bytes.toString('utf8'));
        } catch (error) {
          signal?.throwIfAborted();
          const isRateError = [401, 403, 429].includes(error.status);
          if (isRateError) stoppedReason = 'GitHub denied further reads or reached a rate limit. Check GitHub CLI sign-in and access, then retry after the limit resets.';
          skipped.push({ path: entry.path, reason: isRateError ? stoppedReason : 'Content unavailable, non-text, or over the size limit' });
        }
        progress(`Reading evidence files (${++done}/${selected.length})`);
      }
    }));
    for (const entry of restQueue.slice(next)) skipped.push({ path: entry.path, reason: stoppedReason });
  }
  progress('Checking GitHub Actions at the same commit');
  let ci;
  try {
    if (stoppedReason) throw new Error(stoppedReason);
    const data = await request(`${base}/actions/runs?head_sha=${commit.sha}&per_page=30`);
    if (!Array.isArray(data.workflow_runs)) throw new Error('Unavailable');
    const byWorkflow = new Map();
    for (const run of data.workflow_runs) {
      if (run.head_sha !== commit.sha) continue;
      const existing = byWorkflow.get(run.workflow_id);
      if (!existing || (existing.status !== 'completed' && run.status === 'completed')) byWorkflow.set(run.workflow_id, run);
    }
    const runs = [...byWorkflow.values()];
    ci = { available: true, partial: data.total_count > 30, runs: runs.map(r => ({ id: r.id, attempt: r.run_attempt, name: r.name, path: r.path, status: r.status, conclusion: r.conclusion, url: r.html_url })) };
  } catch { signal?.throwIfAborted(); ci = { available: false, runs: [], reason: stoppedReason || 'GitHub Actions evidence was unavailable with the current access.' }; }
  if (ci.runs.length) {
    progress('Reading available CI job and step evidence');
    const duration = (start, end) => { const seconds = (Date.parse(end) - Date.parse(start)) / 1000; return Number.isFinite(seconds) && seconds >= 0 ? seconds : null; };
    const sampledWorkflows = new Set(files.filter(f => patterns.workflow.test(f.path)).map(f => f.path));
    const runPriority = run => (run.status === 'completed' ? 0 : 2) + (sampledWorkflows.has(run.path?.split('@')[0]) || /test|ci|check|build|lint|verify/i.test(run.name || '') ? 0 : 1);
    const targets = [...ci.runs].sort((a, b) => runPriority(a) - runPriority(b)).slice(0, 5);
    await Promise.all(targets.map(async run => {
      run.jobsAvailable = false;
      if (!Number.isSafeInteger(run.id) || !Number.isSafeInteger(run.attempt) || run.attempt < 1) return;
      try {
        const data = await request(`${base}/actions/runs/${run.id}/attempts/${run.attempt}/jobs?per_page=20`);
        if (!Array.isArray(data.jobs)) throw new Error('Unavailable jobs');
        const jobs = data.jobs.filter(job => job.head_sha === commit.sha && job.run_id === run.id && (job.run_attempt === undefined || job.run_attempt === run.attempt));
        run.jobsAvailable = true; run.jobsPartial = data.total_count > 20 || jobs.length !== data.jobs.length;
        run.jobs = jobs.slice(0, 20).map(job => ({ name: String(job.name || 'Job').slice(0, 300), status: job.status, conclusion: job.conclusion, url: job.html_url, durationSeconds: duration(job.started_at, job.completed_at), stepsPartial: (job.steps?.length || 0) > 50,
          steps: (Array.isArray(job.steps) ? job.steps : []).slice(0, 50).map(step => ({ name: String(step.name || 'Step').slice(0, 300), status: step.status, conclusion: step.conclusion, durationSeconds: duration(step.started_at, step.completed_at) })) }));
      } catch { signal?.throwIfAborted(); run.jobsAvailable = false; }
    }));
  }
  const finalIdentity = repository.private ? await request.getIdentity?.() : request.identity;
  const identityCheck = compareAccounts(request.identity, finalIdentity, 'collector-recheck');
  const authIdentity = identityCheck.reason === 'match' ? finalIdentity : null;
  const snapshot = { repository, authIdentity, identityCheck, entries, files: files.sort((a, b) => a.path.localeCompare(b.path)), ci, coverage: { treeComplete: !tree.truncated && tree.tree.length <= LIMITS.treeEntries, skipped, depth, limit: plan.limit, selected: selected.length, eligibleFiles: plan.eligibleFiles, oversizedFiles: plan.oversizedFiles, notSelected: plan.notSelected, stoppedReason, groups: plan.groups.map(group => ({ ...group, read: files.filter(f => FILE_GROUPS[fileRank(f.path)] === group.label).length })) }, capturedAt: new Date().toISOString() };
  if (cacheKey && !stoppedReason && identityCheck.reason === 'match') {
    if (cache.size >= 3) cache.delete(cache.keys().next().value);
    cache.set(cacheKey, structuredClone(snapshot));
  }
  return snapshot;
}
