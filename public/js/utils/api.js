// Only share an in-flight token lookup. Fresh lookups handle rotated sessions;
// tokens are never persisted in browser storage or attached to URLs/cookies.
let pendingCsrfToken = null;

async function csrfFetch(url, options = {}) {
  const target = new URL(url, window.location.href);
  if (target.origin !== window.location.origin || !target.pathname.startsWith('/api/')) {
    throw new Error('Only same-origin API requests are supported.');
  }
  const method = (options.method || 'GET').toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return fetch(url, options);
  if (!pendingCsrfToken) {
    pendingCsrfToken = (async () => {
      const response = await fetch('/api/auth/csrf-token', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) return { response };
      const data = await response.json();
      if (typeof data.csrfToken !== 'string' || !/^[a-f0-9]{64}$/.test(data.csrfToken)) {
        throw new Error('Could not prepare the request. Please try again.');
      }
      return { token: data.csrfToken };
    })().finally(() => { pendingCsrfToken = null; });
  }
  const result = await pendingCsrfToken;
  if (result.response) return result.response.clone();
  const headers = new Headers(options.headers);
  headers.set('X-CSRF-Token', result.token);
  // Never automatically replay an unsafe request, including on CSRF failure.
  return fetch(url, { ...options, headers, credentials: 'same-origin', mode: 'same-origin', redirect: 'error' });
}

async function signOut() {
  try {
    const response = await csrfFetch('/api/auth/logout', { method: 'POST' });
    if (response.ok) return true;
  } catch {
    // Keep the page open when logout could not be confirmed.
  }
  alert('Could not sign out. Please try again.');
  return false;
}
