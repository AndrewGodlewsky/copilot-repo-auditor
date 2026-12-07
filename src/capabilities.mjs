import { posix } from 'node:path';
import { patterns, inspectableEntry } from './github.mjs';

const ids = ['instruction-entry', 'readme', 'build-manifest', 'runtime-version', 'lockfile', 'setup-command', 'test-files', 'test-command', 'static-checks', 'ci-workflow', 'ci-health', 'contribution-guide'];
const packagePattern = /(^|\/)package\.json$/;
const nativePattern = /(^|\/)(pyproject\.toml|requirements[^/]*\.txt|Cargo\.toml|go\.mod)$/;
const externalCI = patterns.externalCI;
const commentless = (text, path = '') => {
  const hashLang = /\.(?:py|toml|ya?ml|sh|rb)$|(^|\/)(?:Dockerfile|\.tool-versions|requirements[^/]*\.txt)$/i.test(path);
  let out = '', i = 0;
  while (i < text.length) {
    const ch = text[i], next = text[i + 1];
    if (ch === '<' && text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end + 3);
      out += slice.replace(/[^\n]/g, ' ');
      i += slice.length; continue;
    }
    if (!hashLang && ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end + 2);
      out += slice.replace(/[^\n]/g, ' ');
      i += slice.length; continue;
    }
    if (!hashLang && ch === '/' && next === '/') {
      const end = text.indexOf('\n', i + 2);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end);
      out += ' '.repeat(slice.length);
      i += slice.length; continue;
    }
    if (hashLang && ch === '#') {
      const end = text.indexOf('\n', i + 1);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end);
      out += ' '.repeat(slice.length);
      i += slice.length; continue;
    }
    if (ch === '"' || (ch === "'" && !/\.rs$/i.test(path) && !/\.(?:md|txt)$/i.test(path)) || (ch === '`' && !/\.(?:md|txt)$/i.test(path))) {
      const quote = ch;
      let j = i + 1;
      while (j < text.length && text[j] !== quote) { if (text[j] === '\\') j += 2; else j++; }
      const slice = j < text.length ? text.slice(i, j + 1) : text.slice(i);
      out += slice; i += slice.length; continue;
    }
    out += ch; i++;
  }
  return out;
};
const sourceText = (text, path = '') => {
  const isPy = /\.py$/i.test(path), isRs = /\.rs$/i.test(path), isHash = isPy || /\.(?:toml|ya?ml|sh|rb)$/i.test(path);
  let out = '', i = 0;
  while (i < text.length) {
    const ch = text[i], next = text[i + 1];
    if (ch === '<' && text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end + 3);
      out += slice.replace(/[^\n]/g, ' '); i += slice.length; continue;
    }
    if (!isHash && ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end + 2);
      out += slice.replace(/[^\n]/g, ' '); i += slice.length; continue;
    }
    if (!isHash && ch === '/' && next === '/') {
      const end = text.indexOf('\n', i + 2);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end);
      out += ' '.repeat(slice.length); i += slice.length; continue;
    }
    if (isHash && ch === '#') {
      const end = text.indexOf('\n', i + 1);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end);
      out += ' '.repeat(slice.length); i += slice.length; continue;
    }
    if (isPy && ((ch === '"' && text.startsWith('"""', i)) || (ch === "'" && text.startsWith("'''", i)))) {
      const delim = text.slice(i, i + 3);
      let j = i + 3;
      while (j < text.length && !text.startsWith(delim, j)) { if (text[j] === '\\') j += 2; else j++; }
      const slice = j < text.length ? text.slice(i, j + 3) : text.slice(i);
      out += slice.replace(/[^\n]/g, ' '); i += slice.length; continue;
    }
    if (isRs && ch === "'") {
      const charLit = /^'(?:\\(?:x[0-9a-fA-F]{2}|u\{[0-9a-fA-F_]+\}|.)|[^'\\])'/.exec(text.slice(i));
      if (charLit) { out += ' '.repeat(charLit[0].length); i += charLit[0].length; continue; }
      out += ch; i++; continue;
    }
    if (ch === '"' || ch === "'" || (!isPy && !isRs && ch === '`')) {
      const quote = ch;
      let j = i + 1;
      while (j < text.length && text[j] !== quote) { if (text[j] === '\\') j += 2; else j++; }
      const slice = j < text.length ? text.slice(i, j + 1) : text.slice(i);
      out += slice.replace(/[^\n]/g, ' '); i += slice.length; continue;
    }
    out += ch; i++;
  }
  return out;
};
const unquote = text => text.trim().replace(/^(['"])([^]*)\1$/, '$2');
const usefulText = line => line.replace(/[#*_>`\[\]()]/g, '').trim();
const placeholder = line => /^(?:todo\b|tbd\b|fixme\b|coming soon\b|add (?:description|instructions|documentation)\b|placeholder\b)/i.test(usefulText(line));
const result = (status, reason, evidence = [], extra = {}) => ({ status, reason, evidence, ...extra });
const unique = evidence => [...new Map(evidence.map(e => [`${e.path}:${e.line}`, e])).values()];
const lineAt = (file, index) => file.content.slice(0, index).split('\n').length;
const printsOnly = text => /^(?:\s*console\.(?:log|info|warn)\(\s*(?:[\d+.,\s-]|true|false|null)*\s*\)\s*;?\s*)+$/.test(sourceText(text));

function testBody(text, start, python, jsCall = false) {
  const rest = text.slice(start);
  if (python) {
    const lines = rest.split('\n'), indent = /^\s*/.exec(lines[0])[0].length;
    let end = 1; while (end < lines.length && (!lines[end].trim() || /^\s*/.exec(lines[end])[0].length > indent)) end++;
    return lines.slice(0, end).join('\n');
  }
  if (jsCall) {
    const paren = rest.indexOf('(');
    if (paren >= 0) {
      let depth = 1, i = paren + 1;
      for (; i < rest.length && depth; i++) { if (rest[i] === '(') depth++; else if (rest[i] === ')') depth--; }
      const callSlice = rest.slice(paren, i);
      let callbackPos = -1, pDepth = 0, bDepth = 0;
      for (let j = 1; j < callSlice.length - 1; j++) {
        const c = callSlice[j];
        if (c === '(') pDepth++; else if (c === ')') pDepth--;
        else if (c === '{') bDepth++; else if (c === '}') bDepth--;
        else if (pDepth === 0 && bDepth === 0) {
          if (c === '=' && callSlice[j + 1] === '>') { callbackPos = j + 2; break; }
          if (callSlice.startsWith('function', j) && !/\w/.test(callSlice[j - 1] || '') && !/\w/.test(callSlice[j + 8] || '')) {
            const fnBrace = callSlice.indexOf('{', j + 8);
            if (fnBrace >= 0) { callbackPos = fnBrace; break; }
          }
        }
      }
      if (callbackPos >= 0) {
        const after = callSlice.slice(callbackPos).trimStart();
        if (after.startsWith('{')) {
          const open = callbackPos + callSlice.slice(callbackPos).indexOf('{');
          let bd = 1, k = open + 1;
          for (; k < callSlice.length && bd; k++) { if (callSlice[k] === '{') bd++; else if (callSlice[k] === '}') bd--; }
          return callSlice.slice(open, k);
        }
        return `{ ${after.replace(/\)\s*$/, '')} }`;
      }
    }
  }
  const open = rest.indexOf('{');
  if (open < 0) return rest.split('\n')[0];
  let depth = 1, index = open + 1;
  for (; index < rest.length && depth; index++) { if (rest[index] === '{') depth++; if (rest[index] === '}') depth--; }
  return rest.slice(open, index);
}

// This deliberately recognizes a small command grammar. Unsupported syntax goes to content review.
export function inspectCapabilities(snapshot) {
  const paths = snapshot.entries.filter(inspectableEntry).map(e => e.path), treeComplete = snapshot.coverage?.treeComplete === true;
  const files = snapshot.files.filter(file => paths.includes(file.path)), byPath = new Map(files.map(file => [file.path, file]));
  const matching = pattern => paths.filter(path => pattern.test(path));
  const ref = (file, line = 1) => ({ path: typeof file === 'string' ? file : file.path, line, url: snapshot.repository.url ? `${snapshot.repository.url}/blob/${snapshot.repository.sha}/${(typeof file === 'string' ? file : file.path).split('/').map(encodeURIComponent).join('/')}#L${line}` : '' });
  const matchRef = (file, expression) => { const match = expression.exec(file.content); return ref(file, match ? lineAt(file, match.index) : 1); };
  const complete = path => byPath.has(path) && !byPath.get(path).truncated;
  const json = file => { try { const data = JSON.parse(file.content); return data && typeof data === 'object' && !Array.isArray(data) ? data : null; } catch { return null; } };
  const packages = matching(packagePattern), manifests = matching(patterns.manifest), docs = paths.filter(path => patterns.context.test(path) || patterns.instructions.test(path));
  const commandCandidates = [...new Set([...packages, ...docs, ...manifests])];
  const checks = Object.fromEntries(ids.map(id => [id, result('unknown', 'Not enough inspected evidence is available.')]));
  const unknown = (reason, evidence = []) => result('unknown', reason, evidence);
  const supported = (reason, evidence) => result('pass', `${reason} This is configuration evidence; no command was executed.`, evidence);
  function aggregate(candidates, found, absence) {
    const pass = found.find(item => item.status === 'pass');
    if (pass) return pass;
    const unresolved = found.find(item => item.status === 'unknown');
    if (unresolved) return unresolved;
    if (!treeComplete || candidates.some(path => !complete(path))) return unknown('Relevant files are unread, truncated, or the repository tree is incomplete.', candidates.filter(path => byPath.has(path)).slice(0, 2).map(path => ref(path)));
    return found.find(item => item.status === 'partial') || found[0] || result('fail', absence);
  }
  function textEvidence(candidates, operational = false) {
    const found = [];
    for (const path of candidates) {
      const file = byPath.get(path); if (!file) continue;
      const lines = commentless(file.content).split('\n');
      const index = lines.findIndex(line => !/^\s*(?:#|```|~~~)/.test(line) && !placeholder(line) && usefulText(line).split(/\s+/).length >= 5 && (!operational || /\b(run|use|install|test|check|must|avoid|keep|before|after|submit|change|edit|do not|never|should|pull request)\b/i.test(line)));
      if (index >= 0) found.push(result('pass', operational ? 'Substantive operational guidance is discoverable in project documentation.' : 'A substantive project overview is available.', [ref(file, index + 1)]));
    }
    return aggregate(candidates, found, operational ? 'Inspected documentation does not contain substantive operational guidance.' : 'No substantive project overview was found.');
  }
  checks['readme'] = textEvidence(matching(patterns.readme));
  const guidance = paths.filter(path => patterns.instructions.test(path) || /(^|\/)(README|CONTRIBUTING)(?:\.(?:md|mdx|markdown|rst|txt|adoc))?$/i.test(path));
  checks['instruction-entry'] = textEvidence(guidance, true);
  checks['contribution-guide'] = textEvidence(paths.filter(path => /(^|\/)(README|CONTRIBUTING)(?:\.(?:md|mdx|markdown|rst|txt|adoc))?$/i.test(path)), true);

  function manifestInfo(file) {
    if (packagePattern.test(file.path)) {
      const data = json(file);
      if (!data || file.truncated) return unknown('The complete package manifest could not be parsed.', [ref(file)]);
      const declared = ['name', 'scripts', 'dependencies', 'devDependencies', 'workspaces'].some(key => Object.hasOwn(data, key));
      return declared ? result('pass', 'A structured package manifest declares the project or its commands.', [matchRef(file, /"(?:name|scripts|dependencies|devDependencies|workspaces)"/)]) : result('fail', 'The package manifest contains no project, dependency, or command declarations.', [ref(file)]);
    }
    const expression = /pyproject\.toml$/.test(file.path) ? /^\s*\[(?:project|build-system|tool\.poetry)\]/m : /Cargo\.toml$/.test(file.path) ? /^\s*\[(?:package|workspace)\]/m : /go\.mod$/.test(file.path) ? /^module\s+\S+/m : /requirements[^/]*\.txt$/.test(file.path) ? /^\s*[a-zA-Z][\w.-]*(?:\[[^\]]+\])?(?:[=<>!~]|\s*$)/m : /deno\.jsonc?$/i.test(file.path) ? /"(?:tasks|imports|exports|name|compilerOptions)"\s*:/ : /bunfig\.toml$/i.test(file.path) ? /^\s*(?:\[[\w.-]+\]|[\w.-]+\s*=)/m : /\.csproj$/i.test(file.path) ? /<Project\b/i : /build\.gradle(?:\.kts)?$/i.test(file.path) ? /\b(?:plugins|dependencies|tasks|repositories|apply)\b/ : /pom\.xml$/i.test(file.path) ? /<project\b/i : /(^|\/)Gemfile$/i.test(file.path) ? /^\s*(?:source|gem)\s+/m : /composer\.json$/i.test(file.path) ? /"(?:name|require|require-dev|scripts)"\s*:/ : null;
    if (!expression) return unknown('This manifest format needs content review.', [ref(file)]);
    return expression.test(commentless(file.content, file.path)) ? result('pass', 'A recognized build or dependency declaration is present.', [matchRef(file, expression)]) : file.truncated ? unknown('The manifest excerpt is incomplete.', [ref(file)]) : result('fail', 'The manifest lacks a recognized project declaration.', [ref(file)]);
  }
  const buildPaths = manifests.filter(path => !/(^|\/)(\.nvmrc|\.node-version|\.python-version|rust-toolchain(?:\.toml)?)$/.test(path));
  const unsupportedManifests = buildPaths.filter(path => !packagePattern.test(path) && !nativePattern.test(path) && !/(^|\/)(Dockerfile|devcontainer\.json)$/.test(path));
  checks['build-manifest'] = aggregate(buildPaths, buildPaths.filter(path => byPath.has(path)).map(path => manifestInfo(byPath.get(path))), 'No build or dependency manifest was found.');
  const runtimePaths = [...manifests, ...matching(/(^|\/)(\.tool-versions|mise\.toml)$/)];
  const runtimes = [];
  for (const path of runtimePaths) {
    const file = byPath.get(path); if (!file) continue;
    if (packagePattern.test(path)) {
      const data = json(file); if (!data || file.truncated) { runtimes.push(unknown('The package runtime declarations could not be completely read.', [ref(file)])); continue; }
      if (typeof data.engines?.node === 'string' && /\d|lts/i.test(data.engines.node)) runtimes.push(result('pass', 'A Node runtime constraint is declared.', [matchRef(file, /"node"\s*:/)]));
      continue;
    }
    const stripped = commentless(file.content, path);
    const expression = /(^|\/)(\.nvmrc|\.node-version|\.python-version)$/.test(path) ? /^\s*(?:v?\d+(?:\.\d+)*|lts\/[\w*.-]+)\s*$/m
      : /rust-toolchain(?:\.toml)?$/.test(path) ? /(?:channel\s*=\s*["'])?(?:\d+\.\d+|stable|beta|nightly)/
      : /(^|\/)mise\.toml$/i.test(path) ? /^\s*(?:node|nodejs|python|go|golang|rust|ruby|java|deno|bun)\s*=\s*["'][^"']*(?:\d|lts)/mi
      : /pyproject\.toml$/i.test(path) ? /(?:requires-python\s*=\s*["'][^"']*\d|\[tool\.poetry\.dependencies\][^]*?^\s*python\s*=\s*["'][^"']*\d)/mi
      : /\.csproj$/i.test(path) ? /<TargetFrameworks?>\s*net\d/i
      : /composer\.json$/i.test(path) ? /"php"\s*:\s*"[^"]*\d/i
      : /(^|\/)Gemfile$/i.test(path) ? /^\s*ruby\s+["'][^"']*\d/m
      : /requires-python\s*=\s*["'][^"']*\d|rust-version\s*=\s*["']\d|^go\s+\d|^\s*FROM\s+\S+:\d|^\s*(?:nodejs|python|golang|rust)\s+\d|"sdk"\s*:\s*\{[^]*?"version"\s*:\s*"\d/mi;
    if (expression.test(stripped)) runtimes.push(result('pass', 'A runtime version or supported release channel is declared.', [matchRef(file, expression)]));
  }
  if (unsupportedManifests.length) runtimes.push(unknown('Runtime requirements for this manifest format need content review.', unsupportedManifests.slice(0, 2).map(path => ref(path))));
  checks['runtime-version'] = aggregate(runtimePaths, runtimes, 'No recognized runtime version declaration was found.');

  const validPackageLock = file => {
    if (!file || !file.content) return false;
    if (!file.truncated) {
      const data = json(file);
      return Boolean(data && Number.isInteger(data.lockfileVersion) && data.lockfileVersion >= 1 && (data.packages || data.dependencies));
    }
    return /^\s*\{/.test(file.content) && /"lockfileVersion"\s*:\s*[1-9]\d*/.test(file.content) && /"(?:packages|dependencies)"\s*:\s*\{\s*"/.test(file.content);
  };
  const dependencyPaths = [...packages, ...matching(nativePattern)], lockPaths = matching(patterns.lock), reproducibility = [];
  for (const path of lockPaths) {
    const file = byPath.get(path); if (!file) continue;
    const recognized = /(?:package-lock|npm-shrinkwrap)\.json$/.test(path) ? validPackageLock(file) : /pnpm-lock\.yaml$/.test(path) ? /^lockfileVersion:/m.test(file.content) : /yarn\.lock$/.test(path) ? /^(?:__metadata:|[^\n]+:\n\s+(?:version|resolution))/m.test(file.content) : /Cargo\.lock$/.test(path) ? /\[\[package\]\][^]*?\bversion\s*=/m.test(file.content) : /go\.sum$/.test(path) ? /^\S+\s+v\S+\s+h1:\S+/m.test(file.content) : /uv\.lock$/.test(path) ? /^version\s*=\s*\d/m.test(file.content) && /\[\[package\]\]/.test(file.content) : /poetry\.lock$/.test(path) ? /\[\[package\]\]/.test(file.content) : /composer\.lock$/.test(path) ? /"packages"\s*:\s*\[/.test(file.content) : /bun\.lock$/.test(path) ? /"lockfileVersion"\s*:\s*\d/.test(file.content) && /"packages"\s*:\s*\{/.test(file.content) : /deno\.lock$/.test(path) ? /"version"\s*:\s*"\d/.test(file.content) : /packages\.lock\.json$/.test(path) ? /"version"\s*:\s*\d/.test(file.content) && /"dependencies"\s*:\s*\{/.test(file.content) : /GEM\n|specs:|PLATFORMS/.test(file.content);
    if (recognized) reproducibility.push(result('pass', 'Dependency resolution is recorded in a recognized lock format.', [ref(file)]));
    else if (file.truncated) reproducibility.push(unknown('The lockfile excerpt is incomplete.', [ref(file)]));
  }
  for (const path of dependencyPaths) {
    const file = byPath.get(path); if (!file || file.truncated) continue;
    let free = false, pinned = false;
    if (packagePattern.test(path)) {
      const data = json(file); if (!data) { reproducibility.push(unknown('Dependency declarations could not be parsed.', [ref(file)])); continue; }
      free = !!(data.name || data.scripts || Object.hasOwn(data, 'dependencies')) && !data.workspaces && ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'].every(key => !data[key] || typeof data[key] === 'object' && Object.keys(data[key]).length === 0);
    } else if (/pyproject\.toml$/.test(path)) free = /\[project\]/.test(file.content) && /^dependencies\s*=\s*\[\s*\]/m.test(file.content) && !/\[project\.optional-dependencies\]|\[dependency-groups\]|\[tool\.poetry\.dependencies\]|\[build-system\]/.test(file.content);
    else if (/Cargo\.toml$/.test(path)) {
      const stripped = commentless(file.content, path);
      free = /\[package\]/.test(stripped) && !/\[workspace\]|(?:^|\n)\s*\[[^\]]*\bdependencies\.[^\n]+\]/.test(stripped) && !/\[(?:target\.[^\]]+\.)?(?:(?:dev|build)-)?dependencies\]\s*\n(?:\s*\n)*\s*[^\s\[]/m.test(stripped);
    }
    else if (/go\.mod$/.test(path)) free = /^module\s+\S+/m.test(file.content) && !/^\s*(?:require|replace)\s/m.test(file.content);
    else if (/requirements/.test(path)) {
      const joined = file.content.replace(/\\\r?\n/g, ' ');
      const declarations = joined.split('\n').map(line => line.replace(/\s+#.*$/, '').trim()).filter(line => line && !line.startsWith('#') && !/^--?(?:index-url|extra-index-url|find-links|trusted-host|require-hashes)\b/.test(line));
      pinned = declarations.length > 0 && declarations.every(line => /^[\w.-]+(?:\[[^\]]+\])?==[\w.+-]+(?:\s*;[^--]*)?(?:\s+--hash=[a-z0-9]+:[a-f0-9]+)*\s*$/i.test(line));
    }
    if (free || pinned) reproducibility.push(result('pass', free ? 'The complete manifest explicitly declares no external dependencies requiring a lockfile.' : 'Every inspected requirement is pinned to an exact version.', [ref(file)]));
  }
  if (unsupportedManifests.length) reproducibility.push(unknown('Dependency reproducibility for this manifest format needs content review.', unsupportedManifests.slice(0, 2).map(path => ref(path))));
  checks.lockfile = aggregate([...dependencyPaths, ...lockPaths], reproducibility, 'No recognized dependency lock or dependency-free declaration was found.');

  const rustInline = path => {
    if (!path.endsWith('.rs') || patterns.tests.test(path)) return false;
    const file = byPath.get(path);
    return Boolean(file && /#\s*\[\s*(?:(?:tokio|async_std)::)?test\s*\]|#\s*\[\s*cfg\s*\(\s*test\s*\)\s*\]/.test(sourceText(file.content, path)));
  };
  const testPaths = paths.filter(path => patterns.tests.test(path) || rustInline(path)), tests = new Map();
  for (const path of testPaths) {
    const file = byPath.get(path); if (!file) continue;
    const text = sourceText(file.content, path);
    const isJs = /\.[cm]?[jt]sx?$/.test(path);
    const declaration = isJs ? /\b(?:(?:test|it)(?:\.(?:only|each|concurrent|serial))*|Deno\.test)\s*\(/g : /\.py$/.test(path) ? /^\s*(?:async\s+)?def\s+test_\w+\s*\(/gm : /\.rs$/.test(path) ? /#\s*\[\s*(?:(?:tokio|async_std)::)?test\s*\]/g : /\.go$/.test(path) ? /\bfunc\s+Test\w*\s*\(\s*\w+\s+\*testing\.T\s*\)/g : null;
    if (!declaration) { tests.set(path, unknown('This test language or framework requires content review.', [ref(file)])); continue; }
    const assertions = isJs ? /\b(?:assert(?:\.strict)?(?:\.[\w]+)?|expect)\s*\(|\bt\.(?:is|not|deepEqual|notDeepEqual|true|false|truthy|falsy|throws|throwsAsync|notThrows|notThrowsAsync|pass|fail|equal|strictSame|same|ok|match)\s*\(/ : /\.py$/.test(path) ? /\bassert\s+\S|\bself\.assert\w+\s*\(|\bpytest\.raises\s*\(/ : /\.rs$/.test(path) ? /\b(?:assert(?:_eq|_ne)?|panic)\s*!\s*\(/ : /\b\w+\.(?:Errorf?|Fatalf?|FailNow|Fail)\s*\(|\b(?:assert|require)\.\w+\s*\(/;
    let declared = false, assessment = result('fail', 'Inspected tests contain only empty or disabled declarations.', [ref(file)]);
    for (const match of text.matchAll(declaration)) {
      declared = true;
      const body = testBody(text, match.index, /\.py$/.test(path), isJs);
      const shouldPanic = /\.rs$/.test(path) && /#\s*\[\s*should_panic\b/.test(text.slice(Math.max(0, match.index - 120), match.index + 160));
      if (shouldPanic || assertions.test(body)) { assessment = result('pass', 'A runnable test declaration contains an assertion or failure check; behavioral quality is reviewed separately.', [ref(file, lineAt(file, match.index))]); break; }
      const executable = /\.py$/.test(path) ? body.split('\n').slice(1).join('\n') : body.replace(/^\{|\}$/g, '');
      if (!/^[\s{}();]*$|^\s*pass\s*$/.test(executable) && !printsOnly(executable)) assessment = unknown('The test body uses checks that need content review.', [ref(file, lineAt(file, match.index))]);
    }
    if (!declared && text.trim() && !printsOnly(file.content) && !/\b(?:test|it)\.(?:skip|todo)\s*\(/.test(text)) assessment = unknown('The test registration or framework needs content review.', [ref(file)]);
    tests.set(path, assessment);
  }
  checks['test-files'] = aggregate(testPaths, [...tests.values()], 'Inspected tests contain no recognized runnable declaration with assertion or failure checks.');

  function supportedTests(reason, evidence, cwd, format) {
    const scoped = testPaths.filter(path => !cwd || cwd === '.' || path.startsWith(`${cwd}/`)), candidates = scoped.filter(path => format.test(path));
    if (scoped.length && !candidates.length) return unknown('The inspected test formats do not establish what this runner executes.', evidence);
    const assessment = aggregate(candidates, candidates.flatMap(path => tests.has(path) ? [tests.get(path)] : []), 'No runnable tests were found in the command’s inspected project context.');
    return assessment.status === 'pass' ? supported(reason, unique([...evidence, ...assessment.evidence])) : result(assessment.status, assessment.reason, unique([...evidence, ...assessment.evidence]));
  }


  const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const packageAt = cwd => {
    let directory = cwd;
    for (;;) { const path = posix.join(directory, 'package.json'); if (paths.includes(path)) return { file: byPath.get(path), path }; if (!directory || directory === '.') return null; directory = posix.dirname(directory); if (directory === '.') directory = ''; }
  };
  const packagesUp = cwd => {
    const found = [];
    let directory = cwd;
    for (;;) {
      const path = posix.join(directory, 'package.json');
      if (paths.includes(path)) found.push({ file: byPath.get(path), path });
      if (!directory || directory === '.') break;
      directory = posix.dirname(directory); if (directory === '.') directory = '';
    }
    return found;
  };
  const nativeAt = (cwd, pattern) => {
    let directory = cwd || '.';
    for (;;) {
      const hit = matching(pattern).filter(path => posix.dirname(path) === directory);
      if (hit.length) return hit;
      if (!directory || directory === '.') return [];
      directory = posix.dirname(directory);
    }
  };
  const commandResult = (status, reason, evidence, blockerKind) => result(status, reason, evidence, blockerKind ? { blockerKind } : {});
  function resolve(command, cwd, purpose, evidence, seen = new Set()) {
    command = command.trim().replace(/^\$\s+/, '').replace(/^exec\s+/, '');
    if (!command || seen.size >= 12) return unknown('The wrapper or script chain could not be resolved within the inspection bound.', evidence);
    const key = `${cwd}:${purpose}:${command}`;
    if (seen.has(key)) return unknown('A recursive command chain needs content review.', evidence);
    seen = new Set([...seen, key]);
    if (cwd && cwd !== '.' && (!paths.some(path => path.startsWith(`${cwd}/`)) || cwd.startsWith('../'))) return unknown('The command’s working directory cannot be established from the inspected project files.', evidence);
    const inlineNode = /^node\s+(?:-e|--eval)\s+(['"])([^]*)\1$/.exec(command);
    if (inlineNode && printsOnly(inlineNode[2])) return result('fail', 'The inline Node command only prints literal output.', evidence);
    if (inlineNode && /^\s*process\.exit\([1-9]\d*\)\s*;?\s*$/.test(inlineNode[2])) return commandResult('fail', 'The inline Node command unconditionally exits unsuccessfully.', evidence, 'always-fails');
    if (/\|\||(?<!\|)\|(?!\|)|[;<>]|\$\(|`|\$\{|\r|\n/.test(command)) return unknown('Shell control flow or substitutions prevent establishing the command’s failure semantics.', evidence);
    if (purpose !== 'setup' && /(?:^|\s)(?:--help|-h|--version|--list|--listTests|--collect-only|--co|--no-run|--showConfig|--show-config|--dry-run|-list)(?:=|\s|$)/.test(command)) return result('fail', 'Help, listing, or collection modes do not execute the intended checks.', evidence);
    if (/^(?:false|exit\s+[1-9]\d*)$/.test(command)) return commandResult('fail', 'The command unconditionally exits unsuccessfully.', evidence, 'always-fails');
    const parts = command.split(/\s*&&\s*/);
    if (parts.length > 1) {
      const resolved = [];
      for (const part of parts) { const cd = /^cd\s+([\w./-]+)$/.exec(part); if (cd) cwd = posix.normalize(posix.join(cwd, cd[1])); else resolved.push(resolve(part, cwd, purpose, evidence, seen)); }
      const blocker = resolved.find(item => item.blockerKind); if (blocker) return blocker;
      if (resolved.some(item => item.status === 'unknown')) return resolved.find(item => item.status === 'unknown');
      return resolved.find(item => item.status === 'pass') || resolved[0] || unknown('The command only changes directory.', evidence);
    }
    command = command.replace(/^(?:[A-Za-z_]\w*=[\w./:-]+\s+)+/, '');
    const manager = /^(npm|pnpm|yarn)(?:\s+(.*))?$/.exec(command);
    if (manager && (manager[1] === 'yarn' || manager[2])) {
      let tail = (manager[2] || '').trim();
      if (manager[1] === 'yarn' && !tail) tail = 'install';
      const directory = /^(?:--prefix|--dir|--cwd|-C)\s+([\w./-]+)\s+/.exec(tail);
      if (directory) { cwd = posix.normalize(posix.join(cwd, directory[1])); tail = tail.slice(directory[0].length); }
      const wsSingle = /^(?:-w|--workspace)(?:\s+|=)([\w./@-]+)\s+/.exec(tail);
      if (wsSingle) {
        const candidateDir = posix.normalize(posix.join(cwd, wsSingle[1]));
        if (paths.includes(posix.join(candidateDir, 'package.json'))) { cwd = candidateDir; tail = tail.slice(wsSingle[0].length); }
        else return unknown('Workspace-scoped package commands require review to establish the target package.', evidence);
      }
      if (/^(?:--workspaces|--ws|-r|--recursive|--filter(?:\s+|=)\S+|-F(?:\s+|=)\S+)(?:\s|$)/.test(tail)) {
        return unknown('Workspace-filtered package commands require review to establish the target packages.', evidence);
      }
      const context = directory || wsSingle ? { path: posix.join(cwd, 'package.json'), file: byPath.get(posix.join(cwd, 'package.json')) } : packageAt(cwd);
      if (!context?.file || context.file.truncated || !json(context.file)) return unknown('The command’s complete package manifest is unavailable.', evidence);
      const data = json(context.file), packageEvidence = [...evidence, ref(context.file)];
      if (/^(?:ci|install|i)(?:\s|$)/.test(tail)) {
        if (purpose !== 'setup') return result('fail', 'Dependency installation alone does not run the requested validation.', packageEvidence);
        const installArgs = tail.replace(/^(?:ci|install|i)\b/, '').trim().split(/\s+/).filter(Boolean);
        if (/^(?:install|i)\b/.test(tail) && installArgs.some(arg => !arg.startsWith('-') && arg !== '.' && !arg.startsWith('./'))) {
          return result('fail', 'Installing a named external package does not establish repository development setup.', packageEvidence);
        }
        if (/^ci\b/.test(tail) && !paths.includes(posix.join(posix.dirname(context.path), 'package-lock.json')) && !paths.includes(posix.join(posix.dirname(context.path), 'npm-shrinkwrap.json'))) return result(treeComplete ? 'fail' : 'unknown', 'npm ci requires a package lock in the selected package context.', packageEvidence);
        if (/^ci\b/.test(tail)) {
          const lock = byPath.get(posix.join(posix.dirname(context.path), 'package-lock.json')) || byPath.get(posix.join(posix.dirname(context.path), 'npm-shrinkwrap.json'));
          if (!lock) return unknown('npm ci needs a complete applicable lockfile; the supplied lock evidence is incomplete.', packageEvidence);
          if (!validPackageLock(lock)) {
            if (lock.truncated) return unknown('npm ci needs a complete applicable lockfile; the supplied lock evidence is incomplete.', packageEvidence);
            return result('fail', 'The documented npm ci command has no usable lock structure in the inspected lockfile.', [...packageEvidence, ref(lock)]);
          }
        }
        if (data.scripts?.preinstall || data.scripts?.install || data.scripts?.postinstall) return unknown('Installation invokes lifecycle scripts whose setup effects require review.', packageEvidence);
        return supported('The documented dependency installation resolves to a package manifest.', packageEvidence);
      }
      if (/^(?:exec|dlx)\s+/.test(tail)) return resolve(tail.replace(/^(?:exec|dlx)\s+(?:--\s+)?/, ''), cwd, purpose, evidence, seen);
      const scriptName = /^(?:run\s+)?([^\s]+)(?:\s|$)/.exec(tail)?.[1];
      if (!scriptName || scriptName.startsWith('-')) return unknown('The package manager syntax requires review.', evidence);
      const script = data.scripts?.[scriptName];
      if (typeof script !== 'string') return commandResult('fail', `The complete package manifest has no ${scriptName} script.`, packageEvidence, 'missing-script');
      const scriptRef = matchRef(context.file, new RegExp(`"${escapeRegex(scriptName)}"\\s*:`));
      const hooks = [`pre${scriptName}`, `post${scriptName}`].filter(name => typeof data.scripts?.[name] === 'string');
      if (hooks.length) {
        const hookEvidence = hooks.map(name => matchRef(context.file, new RegExp(`"${escapeRegex(name)}"\\s*:`)));
        const hookResults = hooks.map((name, index) => resolve(data.scripts[name], posix.dirname(context.path) === '.' ? '' : posix.dirname(context.path), purpose, [...packageEvidence, hookEvidence[index]], seen));
        if (manager[1] === 'npm') { const blocked = hookResults.find(item => item.blockerKind); if (blocked) return blocked; }
        return unknown('Package lifecycle hooks require review to establish the complete command’s effects and failure behavior.', unique([...packageEvidence, ...hookEvidence]));
      }
      if (tail.replace(/^(?:run\s+)?[^\s]+/, '').trim()) return unknown('Forwarded package-script arguments require review to establish the invoked checks.', packageEvidence);
      return resolve(script, posix.dirname(context.path) === '.' ? '' : posix.dirname(context.path), purpose, unique([...evidence, scriptRef]), seen);
    }
    if (/^npx\s+/.test(command)) return resolve(command.replace(/^npx\s+(?:--no-install\s+)?/, ''), cwd, purpose, evidence, seen);
    if (/^(?:echo\b|printf\b|true\b|exit\s+0\b)|no test specified/i.test(command)) return result('fail', 'The command only prints output or does not run the intended checks.', evidence);
    if (/^node\s+(?:-e|--eval)\b/.test(command)) {
      return unknown('Inline JavaScript needs review to establish the intended checks.', evidence);
    }
    if (/^node\s+(?:--[\w=-]+\s+)*--test(?:\s|$)/.test(command)) return purpose === 'test' ? supportedTests('The command invokes Node’s test runner with inspected tests.', evidence, cwd, /\.[cm]?[jt]sx?$/) : result('fail', 'The command does not provide this capability.', evidence);
    if (/^node\s+--check\s+\S+/.test(command)) return purpose === 'static' ? supported('The command invokes Node syntax validation.', evidence) : result('fail', 'Syntax validation is not this capability.', evidence);
    const nodeWrapper = /^(?:node|bash|sh)\s+([\w./-]+)(?:\s|$)/.exec(command) || /^(\.\/[\w./-]+)(?:\s|$)/.exec(command);
    if (nodeWrapper) {
      const path = posix.normalize(posix.join(cwd, nodeWrapper[1])), file = byPath.get(path);
      if (!file || file.truncated) return unknown('The wrapper body is unavailable or incomplete; it may be generated during setup.', evidence);
      const body = commentless(file.content).trim();
      if (printsOnly(body)) return result('fail', 'The inspected wrapper only prints literal output.', [...evidence, ref(file)]);
      if (/^(?:bash|sh)\s|^\.\//.test(command) && /\.sh$/.test(path)) {
        const statements = file.content.split('\n').map((line, i) => ({ command: line.trim(), line: i + 1 })).filter(item => item.command && !item.command.startsWith('#'));
        const isSetOption = cmd => /^set(?:\s+(?:-[A-Za-z]*o\s+[\w-]+|-[A-Za-z]+|\+[A-Za-z]+))+$/.test(cmd);
        const isSetFailFast = cmd => isSetOption(cmd) && /(?:^|\s)(?:-[A-Za-z]*e[A-Za-z]*|-o\s+errexit)(?:\s|$)/.test(cmd);
        const errexit = statements.some(item => isSetFailFast(item.command));
        const lines = statements.filter(item => !isSetOption(item.command));
        if (lines.length > 1 && !errexit || lines.slice(0, -1).some(item => /^(?:exec|exit)\b/.test(item.command))) return unknown('The shell wrapper’s complete failure propagation is not established.', [...evidence, ref(file)]);
        const resolved = lines.map(item => resolve(item.command, cwd, purpose, [...evidence, ref(file, item.line)], seen));
        return resolved.find(item => item.status === 'unknown' || item.blockerKind) || resolved.find(item => item.status === 'pass') || resolved[0] || result('fail', 'The shell wrapper has no executable checks.', [...evidence, ref(file)]);
      }
      return unknown('The custom wrapper needs review to establish its checks and failure behavior.', [...evidence, ref(file)]);
    }
    const make = /^make\s+([\w.-]+)$/.exec(command);
    if (make) {
      const file = byPath.get(posix.join(cwd, 'Makefile'));
      if (!file || file.truncated) return unknown('The complete Make target is unavailable.', evidence);
      if (/^\s*(?:\.(?:ONESHELL|IGNORE|POSIX)\s*:|(?:SHELL|\.SHELLFLAGS|MAKEFLAGS|\.RECIPEPREFIX)\s*[:?+]?=|-?include\s|sinclude\s)/m.test(file.content)) return unknown('Custom Make shell, error handling, or included configuration requires content review.', [...evidence, ref(file)]);
      const lines = file.content.split('\n'), index = lines.findIndex(line => line.startsWith(`${make[1]}:`));
      if (index < 0 || lines[index].slice(make[1].length + 1).trim()) return unknown('The Make target or its prerequisites require content review.', [...evidence, ref(file, Math.max(1, index + 1))]);
      const recipes = []; for (let i = index + 1; i < lines.length && /^\s/.test(lines[i]); i++) if (lines[i].trim()) recipes.push(resolve(lines[i].trim().replace(/^@/, ''), cwd, purpose, [...evidence, ref(file, i + 1)], seen));
      return recipes.find(item => item.status === 'unknown' || item.blockerKind) || recipes.find(item => item.status === 'pass') || result('fail', 'The Make target contains no recognized checks.', [...evidence, ref(file, index + 1)]);
    }
    const native = /^(cargo|go|python3?|pytest|uv|pip3?|poetry|ruff|mypy)\b/.exec(command);
    if (native) {
      const ecosystem = native[1] === 'cargo' ? /(^|\/)Cargo\.toml$/ : native[1] === 'go' ? /(^|\/)go\.mod$/ : /(^|\/)(pyproject\.toml|requirements[^/]*\.txt)$/;
      const contexts = nativeAt(cwd, ecosystem), available = contexts.map(path => byPath.get(path)).filter(Boolean);
      if (!available.length || contexts.some(path => !complete(path))) return unknown('The command’s native project context is unavailable or incomplete.', evidence);
      const contextEvidence = [...evidence, ref(available[0])];
      const testCommand = /^(?:cargo\s+test|go\s+test|python3?\s+-m\s+unittest)(?:\s|$)/.test(command);
      const staticCommand = /^(?:cargo\s+(?:clippy|check)|go\s+vet)(?:\s|$)/.test(command);
      const setupCommand = /^(?:cargo\s+build|go\s+mod\s+download|(?:python3?\s+-m\s+)?pip3?\s+install|uv\s+sync|poetry\s+install)(?:\s|$)/.test(command);
      if (testCommand && purpose === 'test') return supportedTests('The command invokes a native project operation with inspected tests.', contextEvidence, cwd, native[1] === 'cargo' ? /\.rs$/ : native[1] === 'go' ? /\.go$/ : /\.py$/);
      if (staticCommand && purpose === 'static' || setupCommand && purpose === 'setup') return supported('The command invokes a native project operation in its manifest context.', contextEvidence);
      if (/^(?:uv|poetry)\s+run\s+/.test(command)) return resolve(command.replace(/^(?:uv|poetry)\s+run\s+/, ''), cwd, purpose, contextEvidence, seen);
      const tool = /^(?:python3?\s+-m\s+)?(pytest|ruff|mypy)\b/.exec(command)?.[1];
      if (tool) {
        const installed = available.some(file => new RegExp(`(?:^|["'\\s,\\[])${tool}(?:["'\\s=<>!~\\],]|$)`, 'm').test(file.content));
        if (!installed) return result('fail', `The ${tool} command has no inspected dependency declaration.`, contextEvidence);
        if (purpose === 'test' && tool === 'pytest') return supportedTests('The command invokes a declared validation tool with inspected tests.', contextEvidence, cwd, /\.py$/);
        if (purpose === 'static' && (tool === 'mypy' || /^(?:python3?\s+-m\s+)?ruff\s+check\b/.test(command))) return supported('The command invokes a declared validation tool.', contextEvidence);
      }
      return unknown('The native command or tool availability needs content review.', contextEvidence);
    }
    const polyglot = /^(bun|deno|dotnet|(?:\.\/)?mvnw?|(?:\.\/)?gradlew?|bundle|rspec|composer|phpunit)\b/.exec(command);
    if (polyglot) {
      const cmd = polyglot[1].replace(/^\.\//, '');
      const ecoPattern = cmd === 'bun' ? /(^|\/)(?:package\.json|bunfig\.toml)$/i : cmd === 'deno' ? /(^|\/)deno\.jsonc?$/i : cmd === 'dotnet' ? /(^|\/)[^/]+\.(?:csproj|sln)$/i : /^mvn/.test(cmd) ? /(^|\/)pom\.xml$/i : /^gradle/.test(cmd) ? /(^|\/)build\.gradle(?:\.kts)?$/i : /^(?:bundle|rspec)$/.test(cmd) ? /(^|\/)Gemfile$/i : /(^|\/)composer\.json$/i;
      const contexts = nativeAt(cwd, ecoPattern), available = contexts.map(path => byPath.get(path)).filter(Boolean);
      if (!available.length || contexts.some(path => !complete(path))) return unknown('The command’s project manifest context is unavailable or incomplete.', evidence);
      const contextEvidence = [...evidence, ref(available[0])];
      if (cmd === 'bun') {
        if (/^bun\s+install(?:\s|$)/.test(command) && purpose === 'setup') return supported('The command invokes Bun dependency installation in its manifest context.', contextEvidence);
        if (/^bun\s+test(?:\s|$)/.test(command) && purpose === 'test') return supportedTests('The command invokes Bun test runner with inspected tests.', contextEvidence, cwd, /\.[cm]?[jt]sx?$/);
      } else if (cmd === 'deno') {
        if (/^deno\s+test(?:\s|$)/.test(command) && purpose === 'test') return supportedTests('The command invokes Deno test runner with inspected tests.', contextEvidence, cwd, /\.[cm]?[jt]sx?$/);
        if (/^deno\s+(?:check|lint)(?:\s|$)/.test(command) && purpose === 'static') return supported('The command invokes Deno static validation.', contextEvidence);
      } else if (cmd === 'dotnet') {
        if (/^dotnet\s+(?:restore|build)(?:\s|$)/.test(command) && purpose === 'setup') return supported('The command invokes .NET dependency restoration or build.', contextEvidence);
        if (/^dotnet\s+test(?:\s|$)/.test(command) && purpose === 'test') return supportedTests('The command invokes dotnet test with inspected tests.', contextEvidence, cwd, /\.cs$/i);
      } else if (/^mvn/.test(cmd)) {
        if (/^(?:\.\/)?mvnw?\s+(?:test|verify)(?:\s|$)/.test(command) && purpose === 'test') return supportedTests('The command invokes Maven test execution with inspected tests.', contextEvidence, cwd, /\.(?:java|kt)$/i);
      } else if (/^gradle/.test(cmd)) {
        if (/^(?:\.\/)?gradlew?\s+(?:test|check)(?:\s|$)/.test(command) && purpose === 'test') return supportedTests('The command invokes Gradle test execution with inspected tests.', contextEvidence, cwd, /\.(?:java|kt)$/i);
      } else if (cmd === 'bundle' || cmd === 'rspec') {
        if (/^bundle\s+install(?:\s|$)/.test(command) && purpose === 'setup') return supported('The command invokes Bundler dependency installation.', contextEvidence);
        if (/^(?:bundle\s+exec\s+)?rspec(?:\s|$)/.test(command) && purpose === 'test') return supportedTests('The command invokes RSpec with inspected tests.', contextEvidence, cwd, /\.rb$/i);
      } else if (cmd === 'composer' || cmd === 'phpunit') {
        if (/^composer\s+install(?:\s|$)/.test(command) && purpose === 'setup') return supported('The command invokes Composer dependency installation.', contextEvidence);
        if (/^(?:composer\s+(?:test|exec\s+phpunit)|phpunit)(?:\s|$)/.test(command) && purpose === 'test') return supportedTests('The command invokes PHPUnit with inspected tests.', contextEvidence, cwd, /\.php$/i);
      }
      return unknown('The command or tool availability needs content review.', contextEvidence);
    }
    const binary = /^(\S+)/.exec(command)?.[1];
    const testTools = { vitest: 'vitest', jest: 'jest', mocha: 'mocha', ava: 'ava', tap: 'tap', playwright: '@playwright/test' };
    const staticTools = { eslint: 'eslint', tsc: 'typescript', biome: '@biomejs/biome', prettier: 'prettier' };
    const dependency = testTools[binary] || staticTools[binary];
    if (dependency) {
      const contexts = packagesUp(cwd);
      if (!contexts.length || contexts.some(c => !c.file || c.file.truncated || !json(c.file))) return unknown('The validation tool’s dependency declarations are unavailable.', evidence);
      let declaringContext = null, declaredKey = dependency;
      for (const ctx of contexts) {
        const d = json(ctx.file);
        const declarations = { ...d.dependencies, ...d.devDependencies, ...d.optionalDependencies };
        if (declarations[dependency]) { declaringContext = ctx; declaredKey = dependency; break; }
        if (binary === 'playwright' && declarations.playwright) { declaringContext = ctx; declaredKey = 'playwright'; break; }
      }
      if (!declaringContext) return result('fail', `The ${binary} tool is not declared in the inspected package.`, [...evidence, ref(contexts[0].file)]);
      let tscNoEmit = /\s--noEmit\b/.test(command);
      if (binary === 'tsc' && purpose === 'static' && !tscNoEmit) {
        const tsCandidates = [posix.join(cwd, 'tsconfig.json'), 'tsconfig.json'].filter((p, i, arr) => arr.indexOf(p) === i && paths.includes(p));
        const tsFiles = tsCandidates.map(p => byPath.get(p));
        if (tsFiles.some(f => f && /"noEmit"\s*:\s*true\b/.test(commentless(f.content)))) tscNoEmit = true;
        else if (tsCandidates.length && tsFiles.some(f => !f || f.truncated)) return unknown('tsconfig.json must be read completely to establish whether tsc runs in noEmit mode.', [...evidence, ref(declaringContext.file)]);
      }
      const intended = purpose === 'test' && Object.hasOwn(testTools, binary) && (binary !== 'playwright' || /^playwright\s+test\b/.test(command)) || purpose === 'static' && (binary === 'eslint' || binary === 'tsc' && tscNoEmit || binary === 'biome' && /^biome\s+(?:check|lint)\b/.test(command) || binary === 'prettier' && /\s--check\b/.test(command));
      const toolEvidence = [...evidence, matchRef(declaringContext.file, new RegExp(`"${escapeRegex(declaredKey)}"\\s*:`))];
      return intended ? purpose === 'test' ? supportedTests('The command invokes a declared tool with inspected tests.', toolEvidence, cwd, /\.[cm]?[jt]sx?$/) : supported('The command invokes a declared tool for the intended validation.', toolEvidence) : result('fail', 'The command does not run the requested kind of validation.', evidence);
    }
    return unknown('The unfamiliar command requires content review; its name alone does not establish checks.', evidence);
  }

  function documentedCommands(file) {
    const found = [], lines = commentless(file.content).split('\n');
    const baseCwd = posix.dirname(file.path) === '.' ? '' : posix.dirname(file.path);
    const nonShellFence = /^(?:jsonc?|js|javascript|mjs|cjs|ts|typescript|tsx|jsx|ya?ml|toml|html|xml|css|scss|sql|diff|patch|md|markdown|txt|text|py|python|rs|rust|go|java|cs|csharp|rb|ruby|php|c|cpp)$/i;
    let fence = false, skipFence = false, cwd = baseCwd, section = '';
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      if (!fence && /^\s*#{1,6}\s+/.test(line)) { section = line.replace(/^\s*#+\s*/, ''); cwd = baseCwd; }
      const fenceMatch = /^\s*(?:```|~~~)\s*([\w.+-]*)/.exec(line);
      if (fenceMatch) {
        if (!fence) { fence = true; skipFence = nonShellFence.test(fenceMatch[1] || ''); }
        else { fence = false; skipFence = false; cwd = baseCwd; }
        continue;
      }
      if (fence && skipFence) continue;
      const cd = /^\s*(?:\$\s*)?cd\s+([\w./-]+)\s*$/.exec(line);
      if (fence && cd) { cwd = posix.normalize(posix.join(cwd, cd[1])); continue; }
      if (placeholder(line) || /\b(?:deprecated|obsolete|do not run|example only)\b/i.test(line)) continue;
      const snippets = fence ? [line.trim().replace(/^\$\s*/, '')] : [...line.matchAll(/`([^`]+)`/g)].map(match => match[1]);
      if (!snippets.length) {
        const plain = /\b(?:npm|pnpm|yarn|npx|node|python3?|pytest|pip3?|uv|poetry|cargo|go|make|ruff|mypy|eslint|tsc)\s+[\w./:@= -]+/.exec(line);
        if (plain) snippets.push(plain[0].replace(/\s+(?:before|after|to|and|in|for|from|with)\s+[^]*$/, '').replace(/[.,]$/, '').trim());
      }
      for (const command of snippets.filter(value => /^(?:[\w.-]+=[\w./:-]+\s+)*(?:npm|pnpm|yarn|npx|node|python3?|pytest|pip3?|uv|poetry|cargo|go|make|ruff|mypy|eslint|tsc|bash|sh|\.\/|exit|false)\b/.test(value) || (fence || /\b(?:run|execute|invoke|use)\b/i.test(line)) && /^[\w./-]+(?:\s+[^`]+)?$/.test(value))) {
        const setup = /\b(?:setup|set up|install|getting started|bootstrap|quick start)\b/i.test(`${section} ${line}`) || /^(?:npm|pnpm)\s+(?:ci|install|i)\b|^yarn(?:\s+install)?$|^(?:uv sync|poetry install|cargo build|go mod download|(?:python3? -m )?pip3? install)\b/.test(command);
        found.push({ command, cwd, line: index + 1, setup, testIntent: /\b(?:tests?|testing)\b/i.test(`${section} ${line}`), staticIntent: /\b(?:lint|linting|typecheck|type-check|static checks?)\b/i.test(`${section} ${line}`), primary: setup && /^(?:README(?:\.[^/]*)?|AGENTS\.md|CLAUDE\.md)$/i.test(file.path) && !/\b(?:optional|example|alternative)\b/i.test(`${section} ${line}`) });
      }
    }
    return found;
  }
  const documented = docs.flatMap(path => { const file = byPath.get(path); return file ? documentedCommands(file).map(item => ({ ...item, file })) : []; });
  const setupResults = documented.filter(item => item.setup).map(item => ({ ...resolve(item.command, item.cwd, 'setup', [ref(item.file, item.line)]), primary: item.primary }));
  checks['setup-command'] = aggregate([...docs, ...manifests], setupResults, 'No supported setup command is documented.');
  if (checks['setup-command'].status === 'fail') {
    const primary = setupResults.filter(item => item.primary);
    if (primary.length && primary.every(item => item.status === 'fail' && item.blockerKind)) checks['setup-command'].blocker = { kind: primary[0].blockerKind, evidence: unique(primary.flatMap(item => item.evidence)) };
  }
  delete checks['setup-command'].primary; delete checks['setup-command'].blockerKind;

  for (const [id, purpose, names] of [['test-command', 'test', /^test(?::|$)/], ['static-checks', 'static', /^(?:lint|typecheck|type-check|check|validate)(?::|$)/]]) {
    const found = [];
    for (const path of packages) {
      const file = byPath.get(path); if (!file) continue;
      const data = json(file); if (!data || file.truncated) { found.push(unknown('The package scripts could not be completely read.', [ref(file)])); continue; }
      const manager = /^(npm|pnpm|yarn)@/.exec(data.packageManager || '')?.[1] || 'npm';
      for (const [name, command] of Object.entries(data.scripts || {})) if (names.test(name) && typeof command === 'string') found.push(resolve(`${manager} run ${name}`, posix.dirname(path) === '.' ? '' : posix.dirname(path), purpose, [matchRef(file, new RegExp(`"${escapeRegex(name)}"\\s*:`))]));
    }
    for (const item of documented) {
      const intent = purpose === 'test' ? /\b(?:test|pytest|unittest|vitest|jest|mocha|rspec|verify)\b/ : /\b(?:lint|typecheck|type-check|check|clippy|vet|eslint|tsc|mypy|ruff|validate)\b/;
      if (intent.test(item.command) || (purpose === 'test' ? item.testIntent : item.staticIntent)) found.push(resolve(item.command, item.cwd, purpose, [ref(item.file, item.line)]));
    }
    const unsupported = manifests.filter(path => !packagePattern.test(path) && !nativePattern.test(path) && !/(^|\/)(Makefile|\.nvmrc|\.node-version|\.python-version|rust-toolchain(?:\.toml)?|Dockerfile|devcontainer\.json)$/.test(path));
    if (unsupported.length) found.push(unknown('Commands for this manifest format require content review.', unsupported.slice(0, 2).map(path => ref(path))));
    checks[id] = aggregate(commandCandidates, found, 'No supported command for this validation was found.');
  }


  function workflowInfo(file) {
    const lines = file.content.split('\n'), validations = [], unresolved = [], jobsIndex = lines.findIndex(line => /^jobs:\s*(?:#.*)?$/.test(line));
    const workflowName = unquote(/^name:\s*(.+)$/m.exec(file.content)?.[1] || '');
    const yamlAnchor = /^[^#\n]*?(?:[:\-]\s+)[&*][A-Za-z_][\w-]*\s*(?:#.*)?$/m;
    if (yamlAnchor.test(file.content)) return { file, workflowName, validations, assessment: unknown('Workflow YAML anchors or aliases need content review to establish command context.', [matchRef(file, yamlAnchor)]) };
    let defaultCwd = '', defaultShell = 'bash', defaultsUnknown = false;
    const defaultsIndex = lines.findIndex(line => /^defaults:\s*(?:#.*)?$/.test(line));
    if (defaultsIndex >= 0) {
      let end = defaultsIndex + 1;
      while (end < lines.length && (!lines[end].trim() || /^\s/.test(lines[end]))) end++;
      const block = lines.slice(defaultsIndex, end).join('\n');
      const dCwd = /^\s+working-directory:\s*(.+)$/m.exec(block)?.[1];
      const dShell = /^\s+shell:\s*(.+)$/m.exec(block)?.[1];
      if (dCwd) defaultCwd = unquote(dCwd);
      if (dShell) defaultShell = unquote(dShell);
      if (/\$\{\{/.test(defaultCwd) || /\$\{\{/.test(defaultShell) || !/^(?:bash|sh|pwsh|powershell|cmd)$/.test(defaultShell)) defaultsUnknown = true;
    }
    if (defaultsUnknown) return { file, workflowName, validations, assessment: unknown('Workflow defaults need content review to establish command context.', [ref(file, defaultsIndex + 1)]) };
    if (jobsIndex < 0) return { file, workflowName, validations, assessment: file.truncated || /^jobs:\s*\{\s*[^}\s]/m.test(file.content) ? unknown('The workflow is incomplete or uses an unsupported jobs representation.', [ref(file)]) : result('fail', 'The inspected workflow does not define validation jobs.', [ref(file)]) };
    let job = '', jobName = '', jobIndent = 0, jobCwd = defaultCwd, jobShell = defaultShell, hasMatrix = false, steps = false, stepName = '', cwd = defaultCwd, optional = false, stepStart = 0, stepIndent = 0;
    for (let index = jobsIndex + 1; index < lines.length; index++) {
      const line = lines[index]; if (!line.trim() || /^\s*#/.test(line)) continue;
      const indent = line.length - line.trimStart().length;
      if (indent === 0) break;
      const jobMatch = /^\s+([\w-]+):\s*$/.exec(line);
      if (jobMatch && (!jobIndent || indent === jobIndent)) { job = jobMatch[1]; jobName = job; jobIndent = indent; jobCwd = defaultCwd; jobShell = defaultShell; hasMatrix = false; steps = false; stepName = ''; cwd = defaultCwd; optional = false; continue; }
      if (!job) continue;
      if (!steps && /^\s+name:\s*/.test(line)) jobName = unquote(line.split(/name:\s*/)[1]);
      if (!steps && /^\s+matrix:\s*/.test(line)) hasMatrix = true;
      if (!steps && /^\s+defaults:\s*/.test(line)) {
        let jEnd = index + 1;
        while (jEnd < lines.length && (!lines[jEnd].trim() || lines[jEnd].length - lines[jEnd].trimStart().length > indent)) jEnd++;
        const jBlock = lines.slice(index, jEnd).join('\n');
        const jCwd = /^\s+working-directory:\s*(.+)$/m.exec(jBlock)?.[1];
        const jShell = /^\s+shell:\s*(.+)$/m.exec(jBlock)?.[1];
        if (jCwd) jobCwd = unquote(jCwd);
        if (jShell) jobShell = unquote(jShell);
      }
      if (!steps && /continue-on-error:\s*(?!false\b)\S/.test(line)) optional = true;
      if (/^\s+(?:-\s+)?uses:\s*(?!actions\/(?:checkout|setup-[\w-]+|cache)@)/.test(line)) unresolved.push(unknown('A reusable workflow or external action requires review to establish validation.', [ref(file, index + 1)]));
      if (/^\s+steps:\s*$/.test(line)) { steps = true; continue; }
      if (!steps) continue;
      if (/^\s+-\s/.test(line)) { stepName = ''; cwd = jobCwd; stepStart = index; stepIndent = indent; }
      const named = /^\s+(?:-\s+)?name:\s*(.+)/.exec(line); if (named) stepName = unquote(named[1]);
      const directory = /^\s+working-directory:\s*(.+)/.exec(line); if (directory) cwd = unquote(directory[1]);
      const run = /^\s+(?:-\s+)?run:\s*(.*)$/.exec(line); if (!run) continue;
      let stepEnd = stepStart + 1;
      while (stepEnd < lines.length && (!lines[stepEnd].trim() || lines[stepEnd].length - lines[stepEnd].trimStart().length > stepIndent)) stepEnd++;
      const stepBlock = lines.slice(stepStart, stepEnd).join('\n');
      cwd = unquote(/^\s+working-directory:\s*(.+)$/m.exec(stepBlock)?.[1] || cwd);
      stepName = unquote(/^\s+(?:-\s+)?name:\s*(.+)$/m.exec(stepBlock)?.[1] || stepName);
      const stepOptional = optional || /^\s+continue-on-error:\s*(?!false\b)\S/m.test(stepBlock);
      const shell = unquote(/^\s+shell:\s*(.+)$/m.exec(stepBlock)?.[1] || jobShell);
      if (!/^(?:bash|sh|pwsh|powershell|cmd)$/.test(shell)) { unresolved.push(unknown('The step uses an unsupported command shell.', [ref(file, index + 1)])); continue; }
      const runLine = index + 1, commands = [];
      if (/^[|>][+-]?$/.test(run[1])) { const runIndent = indent; while (index + 1 < lines.length && (!lines[index + 1].trim() || lines[index + 1].length - lines[index + 1].trimStart().length > runIndent)) { index++; if (lines[index].trim() && !lines[index].trim().startsWith('#')) commands.push({ command: lines[index].trim(), line: index + 1 }); } }
      else commands.push({ command: unquote(run[1]), line: runLine });
      const firstCommand = commands[0]?.command || '';
      const stepValidations = []; let uncertain = false, terminated = false;
      for (const item of commands) {
        if (/^(?:exit\s+\d+|false)$/.test(item.command)) { terminated = true; break; }
        if (/^set(?:\s+(?:-[A-Za-z]*o\s+[\w-]+|-[A-Za-z]+|\+[A-Za-z]+))+$/.test(item.command)) continue;
        const cd = /^cd\s+([\w./-]+)$/.exec(item.command); if (cd) { cwd = posix.normalize(posix.join(cwd, cd[1])); continue; }
        const answers = ['test', 'static'].map(purpose => resolve(item.command, cwd, purpose, [ref(file, item.line)]));
        const pass = answers.find(answer => answer.status === 'pass');
        if (pass) stepValidations.push({ job, jobName, hasMatrix, stepName, firstCommand, command: item.command, optional: stepOptional, evidence: pass.evidence });
        else if (answers.some(answer => answer.blockerKind)) { terminated = true; break; }
        else {
          const isBenignBuild = /^(?:(?:npm|pnpm|yarn)\s+(?:run\s+)?build|cargo\s+build|go\s+build)(?:\s|$)/.test(item.command);
          if (answers.every(answer => answer.status === 'unknown') && !isBenignBuild && resolve(item.command, cwd, 'setup', [ref(file, item.line)]).status !== 'pass') { uncertain = true; unresolved.push(answers[0]); }
        }
      }
      if (!uncertain && !terminated) validations.push(...stepValidations);
    }
    const assessment = validations.length ? supported('The workflow configures a recognized validation command.', validations[0].evidence) : unresolved[0] || (file.truncated ? unknown('The workflow excerpt is incomplete.', [ref(file)]) : result('fail', 'The inspected workflow has no recognized validation command.', [ref(file)]));
    return { file, workflowName, validations, assessment };
  }
  const workflowPaths = matching(patterns.workflow), workflows = workflowPaths.filter(path => byPath.has(path)).map(path => workflowInfo(byPath.get(path)));
  const workflowResults = workflows.map(workflow => workflow.assessment);
  if (matching(externalCI).length) workflowResults.push(unknown('An alternative CI configuration requires content review.', matching(externalCI).slice(0, 2).map(path => ref(path))));
  checks['ci-workflow'] = aggregate([...workflowPaths, ...matching(externalCI)], workflowResults, 'No automated validation configuration was found.');
  const observed = [];
  const matchesJobName = (actual, validation) => {
    if (actual === validation.jobName || actual === validation.job) return true;
    if (!validation.hasMatrix) return false;
    if (actual.startsWith(`${validation.jobName} (`) || actual.startsWith(`${validation.job} (`)) return true;
    if (validation.jobName.includes('${{')) {
      const pattern = new RegExp(`^${validation.jobName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\$\\\{\\\{[\s\S]*?\\\}\\\}/g, '.+')}$`);
      return pattern.test(actual);
    }
    return false;
  };
  const matchesStepName = (actual, validation) => {
    if (validation.stepName) return actual === validation.stepName;
    return actual === `Run ${validation.command}` || actual === validation.command || Boolean(validation.firstCommand && (actual === `Run ${validation.firstCommand}` || actual === validation.firstCommand));
  };
  for (const workflow of workflows.filter(item => item.validations.length)) {
    const run = (snapshot.ci?.runs || []).find(item => item.path?.split('@')[0] === workflow.file.path || !item.path && workflow.workflowName && item.name === workflow.workflowName);
    if (!run || !run.jobsAvailable || run.jobsPartial || !Array.isArray(run.jobs)) { observed.push(unknown('Validation configuration exists, but complete associated job and step results are unavailable.', [ref(workflow.file)])); continue; }
    for (const validation of workflow.validations.filter(item => !item.optional)) {
      const jobs = run.jobs.filter(item => matchesJobName(item.name, validation));
      const targetJobs = validation.hasMatrix ? jobs : jobs.length === 1 ? jobs : [];
      const evidence = [...validation.evidence, ...(run.url ? [{ path: workflow.file.path, line: validation.evidence[0].line, url: run.url }] : [])];
      if (!targetJobs.length) { observed.push(unknown('The associated validation step has no complete conclusive result.', evidence)); continue; }
      for (const job of targetJobs) {
        const steps = job?.steps?.filter(item => matchesStepName(item.name, validation)) || [], step = steps.length === 1 ? steps[0] : undefined;
        if (!step || job.stepsPartial || step.status !== 'completed' || !['success', 'failure', 'timed_out', 'action_required', 'startup_failure'].includes(step.conclusion)) observed.push(unknown('The associated validation step has no complete conclusive result.', evidence));
        else observed.push(result(step.conclusion === 'success' ? 'pass' : 'fail', step.conclusion === 'success' ? 'The associated validation step succeeded at the inspected commit; this does not establish coverage.' : 'An associated validation step failed at the inspected commit.', evidence));
      }
    }
  }
  checks['ci-health'] = observed.find(item => item.status === 'fail') || (observed.length && observed.every(item => item.status === 'pass') && snapshot.ci?.available && !snapshot.ci.partial ? observed[0] : observed.find(item => item.status === 'unknown')) || unknown('No complete results could be associated with the inspected validation commands.');
  for (const check of Object.values(checks)) { delete check.blockerKind; delete check.primary; }
  return checks;
}
