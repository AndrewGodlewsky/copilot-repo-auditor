// SDK auth uses an HTTPS origin; GitHub CLI collection records a bare hostname.
export function canonicalHost(host) {
  if (typeof host !== 'string') return null;
  const value = host.trim();
  if (!/^(?:https:\/\/)?[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?\/?$/i.test(value)) return null;
  try { return new URL(/^https:\/\//i.test(value) ? value : `https://${value}`).host.toLowerCase(); }
  catch { return null; }
}
const login = auth => typeof auth?.login === 'string' && auth.login.trim() ? auth.login.trim().toLowerCase() : null;
const hostFormat = auth => !auth?.host ? 'missing' : !canonicalHost(auth.host) ? 'invalid' : /^https:\/\//i.test(auth.host.trim()) ? 'https-origin' : 'hostname';

// Diagnostics intentionally contain comparison outcomes, never account names or credentials.
export function compareAccounts(expected, actual, check) {
  const expectedHost = canonicalHost(expected?.host), actualHost = canonicalHost(actual?.host);
  const expectedLogin = login(expected), actualLogin = login(actual);
  const expectedValid = expected?.isAuthenticated === true && expectedHost && expectedLogin;
  const actualValid = actual?.isAuthenticated === true && actualHost && actualLogin;
  const loginMatch = expectedLogin && actualLogin ? expectedLogin === actualLogin : null;
  const hostMatch = expectedHost && actualHost ? expectedHost === actualHost : null;
  const reason = !expectedValid ? 'expected-unavailable' : !actualValid ? 'actual-unavailable' : !hostMatch ? 'host-mismatch' : !loginMatch ? 'login-mismatch' : 'match';
  return { check, reason, expectedAuthenticated: expected?.isAuthenticated === true, actualAuthenticated: actual?.isAuthenticated === true,
    expectedLoginPresent: !!expectedLogin, actualLoginPresent: !!actualLogin, expectedHostFormat: hostFormat(expected), actualHostFormat: hostFormat(actual), loginMatch, hostMatch };
}
