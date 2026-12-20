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

function handleUnauthorized(response) {
  if (response && response.status === 401) {
    showAppNotice('Your session has expired. Redirecting to sign in…', { type: 'error' });
    window.location.href = '/';
    return true;
  }
  return false;
}

function showAppNotice(message, { type = 'error' } = {}) {
  if (typeof document === 'undefined' || !document.body) return;
  let banner = document.getElementById('app-status-banner');
  if (!banner && typeof document.createElement === 'function') {
    banner = document.createElement('div');
    banner.id = 'app-status-banner';
    banner.setAttribute('role', type === 'error' ? 'alert' : 'status');
    banner.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
    banner.className = `app-status-banner app-status-${type}`;
    document.body.prepend(banner);
  }
  if (banner) {
    banner.setAttribute('role', type === 'error' ? 'alert' : 'status');
    banner.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
    banner.className = `app-status-banner app-status-${type}`;
    banner.textContent = message;
    banner.hidden = false;
  }
}

async function signOut() {
  try {
    const response = await csrfFetch('/api/auth/logout', { method: 'POST' });
    if (response.ok) return true;
    if (handleUnauthorized(response)) return true;
  } catch {
    // Keep the page open when logout could not be confirmed.
  }
  showAppNotice('Could not sign out. Please try again.');
  return false;
}
