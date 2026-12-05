import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { safePath, validateFiles } from './experiment-files.mjs';

// This program is sent to Node inside the container. Repository code never runs in this process.
const RUNNER = String.raw`
const fs = require('node:fs/promises'), path = require('node:path'), cp = require('node:child_process'), crypto = require('node:crypto');
(async () => {
  let input = ''; for await (const chunk of process.stdin) input += chunk;
  const spec = JSON.parse(input); await fs.mkdir('/work/repo', {recursive:true});
  for (const f of spec.files) { const p = path.join('/work/repo', f.path); await fs.mkdir(path.dirname(p), {recursive:true}); await fs.writeFile(p, Buffer.from(f.content, f.encoding), {mode:f.mode === '100755' ? 0o755 : 0o644}); }
  async function own(p) { for (const e of await fs.readdir(p, {withFileTypes:true})) { const child=path.join(p,e.name); if(e.isDirectory()) await own(child); else await fs.chown(child,65534,65534); } await fs.chown(p,65534,65534); }
  await own('/work/repo');
  const hashes=[];
  for(const f of spec.probes) { const p=path.join('/probes',f.path); await fs.mkdir(path.dirname(p),{recursive:true}); await fs.writeFile(p,f.content,{mode:0o444}); hashes.push([p,crypto.createHash('sha256').update(f.content).digest('hex')]); }
  const results = [];
  for (const command of spec.commands) {
    const result = await new Promise(resolve => cp.execFile('/bin/sh', ['-c', command], {uid:65534,gid:65534,cwd:'/work/repo', env:{PATH:process.env.PATH, HOME:'/tmp', TMPDIR:'/tmp', CI:'true'}, timeout:60000, maxBuffer:65536, killSignal:'SIGKILL'}, (error, stdout, stderr) => resolve({exitCode:error ? Number.isInteger(error.code) ? error.code : -1 : 0, stdout, stderr, timedOut:!!error?.killed})));
    results.push(result);
  }
  if(spec.probeEntry) {
    const marker='AUDITOR_COMPLETED_'+crypto.randomBytes(24).toString('hex');
    const script='const done=console.log.bind(console); import('+JSON.stringify('file:///probes/'+spec.probeEntry)+').then(()=>done('+JSON.stringify(marker)+')).catch(e=>{console.error(e);process.exitCode=1;});';
    const result=await new Promise(resolve=>{
      const child=cp.execFile(process.execPath,['--input-type=module'],{uid:65534,gid:65534,cwd:'/work/repo',env:{PATH:process.env.PATH,HOME:'/tmp',TMPDIR:'/tmp',CI:'true'},timeout:60000,maxBuffer:65536,killSignal:'SIGKILL'},(error,stdout,stderr)=>{
      const completed=stdout.split(/\r?\n/).includes(marker);
      resolve({exitCode:error ? Number.isInteger(error.code) ? error.code : -1 : completed ? 0 : -1,stdout:stdout.replace(marker,''),stderr:stderr+(completed?'':'\nProbe exited without reaching harness completion.'),timedOut:!!error?.killed,completed});
      }); child.stdin.on('error',()=>{}); child.stdin.end(script);
    });
    results.push(result);
  }
  for(const [p,hash] of hashes) if(crypto.createHash('sha256').update(await fs.readFile(p)).digest('hex')!==hash) throw Error('Probe tampering');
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
    const env = { ...process.env };
    if (args[0] === '--host') for (const key of ['DOCKER_CONTEXT','DOCKER_HOST','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH']) delete env[key];
    const child = spawn('docker', args, { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    let stdout = '', stderr = '', bytes = 0, failure;
    const stop = message => { failure = new Error(message); child.kill(); };
    const abort = () => stop('Experiment cancelled.'); signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => stop('Container request timed out.'), timeout);
    const capture = which => chunk => { bytes += Buffer.byteLength(chunk); if (bytes > maxBytes) stop('Container output limit exceeded.'); else if (which === 'out') stdout += chunk; else stderr += chunk; };
    child.stdout.on('data', capture('out')); child.stderr.on('data', capture('err'));
    child.stdin.on('error', () => {}); child.stdin.end(input);
    const clear = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); };
    child.on('error', error => { clear(); reject(error); });
    child.on('close', code => { clear(); if (failure) reject(failure); else if (code !== 0) reject(new Error(`Docker command failed: ${stderr.slice(0, 1000) || code}`)); else resolve(stdout); });
  });
}
export function containerArgs(image, name) {
  if (!/^sha256:[a-f0-9]{64}$/.test(image) || !/^copilot-context-[a-f0-9-]+$/.test(name)) throw new Error('Invalid pinned container identity.');
  return ['run', '--rm', '--interactive', '--pull=never', '--name', name, '--network=none', '--read-only', '--cap-drop=ALL', '--cap-add=CHOWN', '--cap-add=SETUID', '--cap-add=SETGID', '--security-opt=no-new-privileges', '--pids-limit=128', '--memory=1g', '--cpus=2', '--user=0:0', '--tmpfs=/work:rw,exec,size=256m,mode=755', '--tmpfs=/probes:rw,exec,size=16m,mode=755', '--tmpfs=/tmp:rw,exec,size=128m,mode=1777', '--workdir=/work', '--env=HOME=/tmp', '--entrypoint=node', image, '-e', RUNNER];
}
export async function createSandbox(image, { signal, run = processRun } = {}) {
  if (typeof image !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._/@:-]{0,200}$/.test(image)) throw new Error('Choose a local Docker image by name, tag, or digest.');
  const endpoint = process.env.DOCKER_HOST || JSON.parse(await run(['context', 'inspect', '--format', '{{json .Endpoints.docker.Host}}'], { signal }));
  if (typeof endpoint !== 'string' || !/^(unix:\/\/\/|npipe:\/\/)/.test(endpoint)) throw new Error('Experiments require a local Docker socket or Windows named pipe; remote Docker contexts are not supported.');
  const pinnedRun = (args, options) => run(['--host', endpoint, ...args], options);
  const metadata = JSON.parse(await pinnedRun(['image', 'inspect', image], { signal }));
  const info = metadata?.[0];
  if (!info || info.Os !== 'linux' || !/^sha256:[a-f0-9]{64}$/.test(info.Id) || info.Config?.Volumes && Object.keys(info.Config.Volumes).length) throw new Error('Use a Linux image without declared volumes, containing Node 24+ and the project dependencies.');
  const id = info.Id;
  async function execute(files, commands, artifacts = [], { probes = [], probeEntry } = {}) {
    validateFiles(files);
    if (!Array.isArray(commands) || !commands.length || commands.length > 10 || commands.some(c => typeof c !== 'string' || !c.trim() || c.length > 2000) || !Array.isArray(artifacts) || artifacts.length > 6) throw new Error('Invalid sandbox command or artifact list.');
    artifacts.forEach(safePath);
    validateFiles(probes.map(f => ({ ...f, encoding: 'utf8', mode: '100644' })));
    if (probeEntry !== undefined && (!/\.(mjs|cjs)$/.test(safePath(probeEntry)) || !probes.some(f => f.path === probeEntry))) throw new Error('Invalid protected probe entrypoint.');
    const name = `copilot-context-${randomUUID()}`;
    let result, failure;
    try {
      const raw = await pinnedRun(containerArgs(id, name), { input: JSON.stringify({ files, commands, artifacts, probes, probeEntry }), signal, timeout: (commands.length + (probeEntry ? 1 : 0)) * 65000 + 20000 });
      result = JSON.parse(raw);
      if (!Array.isArray(result.results) || result.results.length !== commands.length + (probeEntry ? 1 : 0) || result.results.some(r => !Number.isInteger(r.exitCode) || typeof r.stdout !== 'string' || typeof r.stderr !== 'string') || !Array.isArray(result.artifacts)) throw new Error('Container returned invalid execution evidence.');
    } catch (error) { failure = error; }
    finally {
      // A terminated Docker CLI does not necessarily stop its container.
      try { await pinnedRun(['rm', '--force', name]); }
      catch {
        try { const ids = await pinnedRun(['ps', '--all', '--quiet', '--filter', `name=^/${name}$`]); if (ids.trim()) throw new Error('Container still exists'); }
        catch { throw new Error(`Container cleanup could not be verified. Remove ${name} in Docker before retrying.`); }
      }
    }
    if (failure) throw failure;
    return result;
  }
  await execute([], ['node -e "if(Number(process.versions.node.split(\'.\')[0])<24)process.exit(1)"']).then(r => { if (r.results[0].exitCode) throw new Error('The experiment image must contain Node 24 or later.'); });
  return { image: id, execute };
}
