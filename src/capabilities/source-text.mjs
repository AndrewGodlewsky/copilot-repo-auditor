export const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function commentless(text, path = '') {
  const hashLang = /\.(?:py|toml|ya?ml|sh|rb)$|(^|\/)(?:Dockerfile|\.tool-versions|requirements[^/]*\.txt)$/i.test(path);
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '<' && text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end + 3);
      out += slice.replace(/[^\n]/g, ' ');
      i += slice.length;
      continue;
    }
    if (!hashLang && ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end + 2);
      out += slice.replace(/[^\n]/g, ' ');
      i += slice.length;
      continue;
    }
    if (!hashLang && ch === '/' && next === '/') {
      const end = text.indexOf('\n', i + 2);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end);
      out += ' '.repeat(slice.length);
      i += slice.length;
      continue;
    }
    if (hashLang && ch === '#') {
      const end = text.indexOf('\n', i + 1);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end);
      out += ' '.repeat(slice.length);
      i += slice.length;
      continue;
    }
    if (
      ch === '"' ||
      (ch === "'" && !/\.rs$/i.test(path) && !/\.(?:md|txt)$/i.test(path)) ||
      (ch === '`' && !/\.(?:md|txt)$/i.test(path))
    ) {
      const quote = ch;
      let j = i + 1;
      while (j < text.length && text[j] !== quote) {
        if (text[j] === '\\') j += 2;
        else j++;
      }
      const slice = j < text.length ? text.slice(i, j + 1) : text.slice(i);
      out += slice;
      i += slice.length;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

export function sourceText(text, path = '') {
  const isPy = /\.py$/i.test(path);
  const isRs = /\.rs$/i.test(path);
  const isHash = isPy || /\.(?:toml|ya?ml|sh|rb)$/i.test(path);
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '<' && text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end + 3);
      out += slice.replace(/[^\n]/g, ' ');
      i += slice.length;
      continue;
    }
    if (!isHash && ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end + 2);
      out += slice.replace(/[^\n]/g, ' ');
      i += slice.length;
      continue;
    }
    if (!isHash && ch === '/' && next === '/') {
      const end = text.indexOf('\n', i + 2);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end);
      out += ' '.repeat(slice.length);
      i += slice.length;
      continue;
    }
    if (isHash && ch === '#') {
      const end = text.indexOf('\n', i + 1);
      const slice = end < 0 ? text.slice(i) : text.slice(i, end);
      out += ' '.repeat(slice.length);
      i += slice.length;
      continue;
    }
    if (isPy && ((ch === '"' && text.startsWith('"""', i)) || (ch === "'" && text.startsWith("'''", i)))) {
      const delim = text.slice(i, i + 3);
      let j = i + 3;
      while (j < text.length && !text.startsWith(delim, j)) {
        if (text[j] === '\\') j += 2;
        else j++;
      }
      const slice = j < text.length ? text.slice(i, j + 3) : text.slice(i);
      out += slice.replace(/[^\n]/g, ' ');
      i += slice.length;
      continue;
    }
    if (isRs && ch === "'") {
      const charLit = /^'(?:\\(?:x[0-9a-fA-F]{2}|u\{[0-9a-fA-F_]+\}|.)|[^'\\])'/.exec(text.slice(i));
      if (charLit) {
        out += ' '.repeat(charLit[0].length);
        i += charLit[0].length;
        continue;
      }
      out += ch;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || (!isPy && !isRs && ch === '`')) {
      const quote = ch;
      let j = i + 1;
      while (j < text.length && text[j] !== quote) {
        if (text[j] === '\\') j += 2;
        else j++;
      }
      const slice = j < text.length ? text.slice(i, j + 1) : text.slice(i);
      out += slice.replace(/[^\n]/g, ' ');
      i += slice.length;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

export const unquote = text => text.trim().replace(/^(['"])([^]*)\1$/, '$2');
export const usefulText = line => line.replace(/[#*_>`\[\]()]/g, '').trim();
export const placeholder = line => /^(?:todo\b|tbd\b|fixme\b|coming soon\b|add (?:description|instructions|documentation)\b|placeholder\b)/i.test(usefulText(line));
export const unique = evidence => [...new Map(evidence.map(e => [`${e.path}:${e.line}`, e])).values()];
export const lineAt = (file, index) => file.content.slice(0, index).split('\n').length;
export const printsOnly = text => /^(?:\s*console\.(?:log|info|warn)\(\s*(?:[\d+.,\s-]|true|false|null)*\s*\)\s*;?\s*)+$/.test(sourceText(text));

export function testBody(text, start, python, jsCall = false) {
  const rest = text.slice(start);
  if (python) {
    const lines = rest.split('\n');
    const indent = /^\s*/.exec(lines[0])[0].length;
    let end = 1;
    while (end < lines.length && (!lines[end].trim() || /^\s*/.exec(lines[end])[0].length > indent)) end++;
    return lines.slice(0, end).join('\n');
  }
  if (jsCall) {
    const paren = rest.indexOf('(');
    if (paren >= 0) {
      let depth = 1;
      let i = paren + 1;
      for (; i < rest.length && depth; i++) {
        if (rest[i] === '(') depth++;
        else if (rest[i] === ')') depth--;
      }
      const callSlice = rest.slice(paren, i);
      let callbackPos = -1;
      let pDepth = 0;
      let bDepth = 0;
      for (let j = 1; j < callSlice.length - 1; j++) {
        const c = callSlice[j];
        if (c === '(') pDepth++;
        else if (c === ')') pDepth--;
        else if (c === '{') bDepth++;
        else if (c === '}') bDepth--;
        else if (pDepth === 0 && bDepth === 0) {
          if (c === '=' && callSlice[j + 1] === '>') {
            callbackPos = j + 2;
            break;
          }
          if (callSlice.startsWith('function', j) && !/\w/.test(callSlice[j - 1] || '') && !/\w/.test(callSlice[j + 8] || '')) {
            const fnBrace = callSlice.indexOf('{', j + 8);
            if (fnBrace >= 0) {
              callbackPos = fnBrace;
              break;
            }
          }
        }
      }
      if (callbackPos >= 0) {
        const after = callSlice.slice(callbackPos).trimStart();
        if (after.startsWith('{')) {
          const open = callbackPos + callSlice.slice(callbackPos).indexOf('{');
          let bd = 1;
          let k = open + 1;
          for (; k < callSlice.length && bd; k++) {
            if (callSlice[k] === '{') bd++;
            else if (callSlice[k] === '}') bd--;
          }
          return callSlice.slice(open, k);
        }
        return `{ ${after.replace(/\)\s*$/, '')} }`;
      }
    }
  }
  const open = rest.indexOf('{');
  if (open < 0) return rest.split('\n')[0];
  let depth = 1;
  let index = open + 1;
  for (; index < rest.length && depth; index++) {
    if (rest[index] === '{') depth++;
    if (rest[index] === '}') depth--;
  }
  return rest.slice(open, index);
}
