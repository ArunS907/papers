(function () {
  const btn = document.getElementById('settings-toggle-btn');
  const panel = document.getElementById('settings-dropdown');
  if (!btn || !panel) return;

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = !panel.hidden;
    panel.hidden = isOpen;
    btn.setAttribute('aria-expanded', String(!isOpen));
  });

  document.addEventListener('click', (e) => {
    if (!panel.hidden && !e.target.closest('.popover-wrap')) {
      panel.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
  });
})();
