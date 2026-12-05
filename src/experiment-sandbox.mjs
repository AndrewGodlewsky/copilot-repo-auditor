import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { safePath, validateFiles } from './experiment-files.mjs';

// This program is sent to Node inside the container. Repository code never runs in this process.
const RUNNER = String.raw`
const fs = require('node:fs/promises'), path = require('node:path'), cp = require('node:child_process');
(async () => {
  let input = ''; for await (const chunk of process.stdin) input += chunk;
  const spec = JSON.parse(input); await fs.mkdir('/work/repo', {recursive:true});
  for (const f of spec.files) { const p = path.join('/work/repo', f.path); await fs.mkdir(path.dirname(p), {recursive:true}); await fs.writeFile(p, Buffer.from(f.content, f.encoding), {mode:f.mode === '100755' ? 0o755 : 0o644}); }
  const results = [];
  for (const command of spec.commands) {
    const result = await new Promise(resolve => cp.execFile('/bin/sh', ['-c', command], {cwd:'/work/repo', env:{PATH:process.env.PATH, HOME:'/tmp', TMPDIR:'/tmp', CI:'true'}, timeout:60000, maxBuffer:65536, killSignal:'SIGKILL'}, (error, stdout, stderr) => resolve({exitCode:error ? Number.isInteger(error.code) ? error.code : -1 : 0, stdout, stderr, timedOut:!!error?.killed})));
    results.push(result);
  }
  const artifacts = [];
  for (const name of spec.artifacts) {
    try {
      const p = await fs.realpath(path.join('/work/repo', name));
      if (!p.startsWith('/work/repo/') || !(await fs.stat(p)).isFile() || (await fs.stat(p)).size > 32768) throw Error('Unavailable artifact');
      const b = await fs.readFile(p), content = b.toString('utf8');
      if (b.includes(0) || !Buffer.from(content).equals(b)) throw Error('Artifact must be UTF-8');
      artifacts.push({path:name, content});
    } catch { artifacts.push({path:name, unavailable:true}); }
  }
  process.stdout.write(JSON.stringify({results, artifacts}));
})().catch(() => { process.stderr.write('Container execution failed'); process.exitCode=1; });`;

function processRun(args, { input, signal, timeout = 15000, maxBytes = 2 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const child = spawn('docker', args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', bytes = 0, failure;
    const stop = message => { failure = new Error(message); child.kill(); };
    const abort = () => stop('Experiment cancelled.'); signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => stop('Container request timed out.'), timeout);
    const capture = which => chunk => { bytes += chunk.length; if (bytes > maxBytes) stop('Container output limit exceeded.'); else if (which === 'out') stdout += chunk; else stderr += chunk; };
    child.stdout.on('data', capture('out')); child.stderr.on('data', capture('err'));
    child.stdin.on('error', () => {}); child.stdin.end(input);
    const clear = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); };
    child.on('error', error => { clear(); reject(error); });
    child.on('close', code => { clear(); if (failure) reject(failure); else if (code !== 0) reject(new Error(`Docker command failed: ${stderr.slice(0, 1000) || code}`)); else resolve(stdout); });
  });
}
export function containerArgs(image, name) {
  if (!/^sha256:[a-f0-9]{64}$/.test(image) || !/^copilot-context-[a-f0-9-]+$/.test(name)) throw new Error('Invalid pinned container identity.');
  return ['run', '--rm', '--interactive', '--pull=never', '--name', name, '--network=none', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--pids-limit=128', '--memory=1g', '--cpus=2', '--user=65534:65534', '--tmpfs=/work:rw,exec,size=256m,mode=1777', '--tmpfs=/tmp:rw,exec,size=128m,mode=1777', '--workdir=/work', '--env=HOME=/tmp', '--entrypoint=node', image, '-e', RUNNER];
}
export async function createSandbox(image, { signal, run = processRun } = {}) {
  if (typeof image !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._/@:-]{0,200}$/.test(image)) throw new Error('Choose a local Docker image by name, tag, or digest.');
  const metadata = JSON.parse(await run(['image', 'inspect', image], { signal }));
  const info = metadata?.[0];
  if (!info || info.Os !== 'linux' || !/^sha256:[a-f0-9]{64}$/.test(info.Id) || info.Config?.Volumes && Object.keys(info.Config.Volumes).length) throw new Error('Use a Linux image without declared volumes, containing Node 24+ and the project dependencies.');
  const id = info.Id;
  async function execute(files, commands, artifacts = []) {
    validateFiles(files);
    if (!Array.isArray(commands) || !commands.length || commands.length > 6 || commands.some(c => typeof c !== 'string' || !c.trim() || c.length > 2000) || !Array.isArray(artifacts) || artifacts.length > 6) throw new Error('Invalid sandbox command or artifact list.');
    artifacts.forEach(safePath);
    const name = `copilot-context-${randomUUID()}`;
    let result, failure;
    try {
      const raw = await run(containerArgs(id, name), { input: JSON.stringify({ files, commands, artifacts }), signal, timeout: commands.length * 65000 + 20000 });
      result = JSON.parse(raw);
      if (!Array.isArray(result.results) || result.results.length !== commands.length || result.results.some(r => !Number.isInteger(r.exitCode) || typeof r.stdout !== 'string' || typeof r.stderr !== 'string') || !Array.isArray(result.artifacts)) throw new Error('Container returned invalid execution evidence.');
    } catch (error) { failure = error; }
    finally {
      // A terminated Docker CLI does not necessarily stop its container.
      try { await run(['rm', '--force', name]); }
      catch {
        try { const ids = await run(['ps', '--all', '--quiet', '--filter', `name=^/${name}$`]); if (ids.trim()) throw new Error('Container still exists'); }
        catch { throw new Error(`Container cleanup could not be verified. Remove ${name} in Docker before retrying.`); }
      }
    }
    if (failure) throw failure;
    return result;
  }
  await execute([], ['node -e "if(Number(process.versions.node.split(\'.\')[0])<24)process.exit(1)"']).then(r => { if (r.results[0].exitCode) throw new Error('The experiment image must contain Node 24 or later.'); });
  return { image: id, execute };
}
