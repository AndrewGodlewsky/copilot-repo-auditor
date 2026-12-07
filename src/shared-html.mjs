export const MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9._:+/-]{0,127}$/i;

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}

export function plural(count, singular, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function scoreBandId(score) {
  if (score >= 75) return 'strong';
  if (score >= 50) return 'reasonable';
  if (score >= 25) return 'limited';
  return 'unprepared';
}

export function safeGitHubLink(value, allowedHosts = []) {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    const allowed = new Set([
      'github.com',
      ...allowedHosts.map(h => String(h || '').trim().toLowerCase()).filter(Boolean),
    ]);
    return parsed.protocol === 'https:' && allowed.has(host) && !parsed.username && !parsed.password && !parsed.port
      ? parsed.href
      : '';
  } catch {
    return '';
  }
}

export function fileEvidenceRef(repository, path, line) {
  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  const suffix = line ? `#L${line}` : '';
  return {
    path,
    ...(line ? { line } : {}),
    url: repository?.url ? `${repository.url}/blob/${repository.sha}/${encodedPath}${suffix}` : '',
  };
}
