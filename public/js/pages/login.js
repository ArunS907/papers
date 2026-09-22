const signinBtn = document.getElementById('google-signin-btn');
const btnLabel = document.getElementById('btn-label');
const errorMsg = document.getElementById('login-error');

signinBtn.addEventListener('click', () => {
  // Give immediate visual feedback since the redirect to Google
  // can take a moment on a slow connection — prevents the user
  // from thinking the click did nothing and clicking again.
  signinBtn.disabled = true;
  btnLabel.textContent = 'Redirecting to Google…';
  window.location.href = '/api/auth/google';
});

// If Google/our server sent us back here with an error flag
// (see authRoutes.js -> failureRedirect: '/?error=auth_failed')
const params = new URLSearchParams(window.location.search);
if (params.get('error') === 'auth_failed') {
  errorMsg.style.display = 'block';
}