const PLACEHOLDER = /(?:example|changeme|placeholder|your[_-]|dummy|fake|sample|test[_-]?only|xxxx+|0000+|\*{4,}|<[^>]+>|\$\{[^}]+\})/i;
const DB_PLACEHOLDER = /^(?:pass(?:word)?|changeme|example|postgres|mysql|root|admin|secret|test|dev|local|placeholder|xxxx+|0000+|<[^>]+>|\$\{[^}]+\})$/i;

const TOKEN_PATTERNS = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  /\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bnpm_[A-Za-z0-9]{20,}\b/g,
  /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b/g,
  /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b/g,
];

const URI_SECRET = /\b((?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^:\s"'`]+:)([^@\s"'`]{4,})(@)/gi;

function preserveLines(match) {
  const newlines = (match.match(/\n/g) || []).length;
  return '[REDACTED_SECRET]' + '\n'.repeat(newlines);
}

export function redactSecrets(text) {
  if (typeof text !== 'string' || !text) return { text: String(text ?? ''), count: 0, lines: [] };
  let out = text, count = 0;
  const lineSet = new Set();
  const markLine = offset => lineSet.add(out.slice(0, offset).split('\n').length);

  for (const pattern of TOKEN_PATTERNS) {
    out = out.replace(pattern, (match, offset) => {
      if (PLACEHOLDER.test(match)) return match;
      count++;
      markLine(offset);
      return preserveLines(match);
    });
  }

  out = out.replace(URI_SECRET, (match, prefix, secret, suffix, offset) => {
    if (DB_PLACEHOLDER.test(secret) || PLACEHOLDER.test(secret)) return match;
    count++;
    markLine(offset);
    return `${prefix}[REDACTED_SECRET]${suffix}`;
  });

  return { text: out, count, lines: [...lineSet].sort((a, b) => a - b) };
}
