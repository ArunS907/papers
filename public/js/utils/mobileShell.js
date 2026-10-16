// Presentation only: existing page handlers own authentication, search and saves.
(() => {
  const page = location.pathname.split('/').pop();
  const pages = ['dashboard.html', 'library.html', 'category.html', 'paper-details.html', 'manage-categories.html'];
  if (!pages.includes(page)) return;
  const mobile = matchMedia('(max-width: 600px)');
  const main = document.querySelector('main');
  document.body.classList.add('mobile-app');
  document.body.dataset.mobilePage = page.replace('.html', '');
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    el.className = className;
    if (text) el.textContent = text;
    return el;
  };

  const nav = make('nav', 'mobile-bottom-nav');
  nav.setAttribute('aria-label', 'Main navigation');
  const destinations = [
    ['Home', 'home', 'dashboard.html'], ['Library', 'books', 'library.html'],
    ['Add', 'plus', 'dashboard.html?mobile=add'], ['Search', 'search', 'dashboard.html?mobile=search']
  ];
  for (const [label, icon, href] of destinations) {
    const link = make('a', label === 'Add' ? 'mobile-nav-add' : '');
    link.href = href;
    const glyph = make('i', `ti ti-${icon}`);
    glyph.setAttribute('aria-hidden', 'true');
    link.append(glyph, make('span', '', label));
    if ((label === 'Home' && page === 'dashboard.html') ||
        (label === 'Library' && ['library.html', 'category.html', 'paper-details.html'].includes(page))) {
      link.setAttribute('aria-current', 'page');
    }
    if (page === 'dashboard.html' && ['Add', 'Search'].includes(label)) {
      link.addEventListener('click', event => {
        event.preventDefault();
        const searchScreen = document.getElementById('academic-search-modal');
        if (mobile.matches && !searchScreen.hidden) {
          if (label === 'Search') {
            document.getElementById('academic-search-input').focus();
            return;
          }
          searchScreen.querySelector('[data-close-modal]').click();
        }
        openDashboardFlow(label.toLowerCase());
      });
    }
    nav.append(link);
  }
  const accountButton = make('button', '', '');
  accountButton.type = 'button';
  const accountIcon = make('i', 'ti ti-user-circle');
  accountIcon.setAttribute('aria-hidden', 'true');
  accountButton.append(accountIcon, make('span', '', 'Account'));
  accountButton.setAttribute('aria-haspopup', 'dialog');
  accountButton.setAttribute('aria-controls', 'mobile-account');
  accountButton.setAttribute('aria-expanded', 'false');
  if (page === 'manage-categories.html') accountButton.setAttribute('aria-current', 'page');
  nav.append(accountButton);
  document.body.append(nav);

  const account = make('dialog', 'mobile-account');
  account.id = 'mobile-account';
  account.setAttribute('aria-labelledby', 'mobile-account-title');
  const accountTitle = make('h2', '', 'Your account');
  accountTitle.id = 'mobile-account-title';
  const close = make('button', 'modal-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close account');
  const logout = make('button', 'btn-ghost', 'Sign out');
  logout.type = 'button';
  // Delegate to each page's existing CSRF-protected logout handler.
  logout.addEventListener('click', () => document.getElementById('logout-btn').click());
  account.append(close, accountTitle);
  document.body.append(account);
  const profile = createProfile(account, make, logout, mobile);
  const sourceAvatar = document.getElementById('user-avatar');
  const desktopAvatar = make('button', 'desktop-profile-trigger');
  desktopAvatar.type = 'button';
  desktopAvatar.setAttribute('aria-label', 'Open account');
  desktopAvatar.setAttribute('aria-haspopup', 'dialog');
  desktopAvatar.setAttribute('aria-controls', 'mobile-account');
  desktopAvatar.setAttribute('aria-expanded', 'false');
  const desktopInitials = make('span', 'desktop-profile-initials', 'R');
  desktopInitials.setAttribute('aria-hidden', 'true');
  sourceAvatar.parentNode.insertBefore(desktopAvatar, sourceAvatar);
  desktopAvatar.append(sourceAvatar, desktopInitials);
  bindProfileHeaderAvatar(sourceAvatar, desktopInitials);
  let accountOpener = null;
  const openAccount = opener => {
    accountOpener = opener;
    account.showModal();
    accountButton.setAttribute('aria-expanded', 'true');
    opener.setAttribute('aria-expanded', 'true');
    profile.open();
  };
  accountButton.addEventListener('click', () => openAccount(accountButton));
  desktopAvatar.addEventListener('click', () => openAccount(desktopAvatar));
  account.addEventListener('close', () => {
    accountButton.setAttribute('aria-expanded', 'false');
    desktopAvatar.setAttribute('aria-expanded', 'false');
    const target = accountOpener?.getClientRects().length ? accountOpener : mobile.matches ? accountButton : desktopAvatar;
    target.focus();
  });
  close.addEventListener('click', () => account.close());
  account.addEventListener('click', event => { if (event.target === account) account.close(); });

  // Home header reuses the authenticated name/avatar already loaded by dashboard.js.
  if (page === 'dashboard.html') {
    const header = document.querySelector('.masthead-inner');
    const brand = document.querySelector('.masthead-brand');
    const actions = make('div', 'mobile-home-actions');
    const reminderButton = className => {
      const button = make('button', className);
      button.type = 'button';
      button.title = 'Reminders';
      button.setAttribute('aria-label', 'Reminders');
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-controls', 'mobile-reminders');
      button.setAttribute('aria-expanded', 'false');
      const icon = make('i', 'ti ti-bell');
      icon.setAttribute('aria-hidden', 'true');
      const badge = make('span', 'reminders-badge');
      badge.hidden = true;
      badge.setAttribute('aria-hidden', 'true');
      button.append(icon, badge);
      return button;
    };
    const bell = reminderButton('mobile-home-bell');
    const desktopBell = reminderButton('desktop-reminders-bell');
    desktopAvatar.parentNode.insertBefore(desktopBell, desktopAvatar);
    const avatar = make('button', 'mobile-home-avatar');
    avatar.type = 'button';
    avatar.setAttribute('aria-label', 'Open account');
    avatar.setAttribute('aria-haspopup', 'dialog');
    avatar.setAttribute('aria-controls', 'mobile-account');
    avatar.setAttribute('aria-expanded', 'false');
    const initials = make('span', 'mobile-home-initials', 'R');
    initials.setAttribute('aria-hidden', 'true');
    const image = make('img', 'mobile-home-photo');
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.hidden = true;
    avatar.append(initials, image);
    avatar.addEventListener('click', () => {
      openAccount(avatar);
      avatar.setAttribute('aria-expanded', 'true');
    });
    account.addEventListener('close', () => avatar.setAttribute('aria-expanded', 'false'));
    actions.append(bell, avatar);
    header.append(actions);
    bindProfileHeaderAvatar(image, initials);

    const reminders = make('dialog', 'mobile-home-reminders');
    reminders.id = 'mobile-reminders';
    reminders.setAttribute('aria-labelledby', 'mobile-reminders-title');
    const dismiss = make('button', 'modal-close', '\u00d7');
    dismiss.type = 'button';
    dismiss.setAttribute('aria-label', 'Close reminders');
    const title = make('h2', '', 'Reminders');
    title.id = 'mobile-reminders-title';
    const reminderContent = make('div', 'reminders-content');
    reminders.append(dismiss, title, reminderContent);
    document.body.append(reminders);
    const openReminders = () => {
      reminders.showModal();
      bell.setAttribute('aria-expanded', 'true');
      desktopBell.setAttribute('aria-expanded', 'true');
      dismiss.focus();
      reminders.onOpen?.();
    };
    bell.addEventListener('click', openReminders);
    desktopBell.addEventListener('click', openReminders);
    dismiss.addEventListener('click', () => reminders.close());
    reminders.addEventListener('click', event => { if (event.target === reminders) reminders.close(); });
    reminders.addEventListener('close', () => {
      bell.setAttribute('aria-expanded', 'false');
      desktopBell.setAttribute('aria-expanded', 'false');
      (mobile.matches ? bell : desktopBell).focus();
    });
  }

  // Move the existing local search control, retaining its listeners and value.
  const search = document.querySelector('.nav-search');
  const searchHome = search?.parentNode;
  const searchNext = search?.nextSibling;
  const heading = main.querySelector('.dash-section-head');
  // Secondary pages already have contextual headings and back links. Reuse
  // them instead of repeating the home wordmark above the page content.
  const addCategory = page === 'manage-categories.html' ? document.getElementById('add-category-btn') : null;
  const addCategoryHome = addCategory?.parentNode;
  const addCategoryNext = addCategory?.nextSibling;
  if (page === 'paper-details.html') main.prepend(make('h2', 'mobile-context-title', 'Paper Details'));
  function arrangeSearch() {
    if (search && page !== 'dashboard.html') {
      if (mobile.matches) (main.querySelector('.mobile-paper-count') || heading).after(search);
      else searchHome.insertBefore(search, searchNext);
    }
    if (addCategory) {
      if (mobile.matches) heading.append(addCategory);
      else addCategoryHome.insertBefore(addCategory, addCategoryNext);
      addCategory.textContent = mobile.matches ? '+ Add' : '+ Add Category';
    }
  }
  arrangeSearch();
  mobile.addEventListener('change', arrangeSearch);

  if (page === 'paper-details.html') {
    document.getElementById('edit-btn').addEventListener('click', () => {
      if (mobile.matches) document.getElementById('category-input').focus();
    });
  }

  if (page === 'dashboard.html') {
    const greeting = make('section', 'mobile-greeting');
    const name = make('h2', '', 'Your research library');
    greeting.append(make('p', 'eyebrow', 'Your shelf'), name,
      make('p', '', 'Keep building your research library.'));
    main.prepend(greeting);
    const user = document.getElementById('user-name');
    const updateGreeting = () => { name.textContent = user.textContent || 'Your research library'; };
    new MutationObserver(updateGreeting).observe(user, { childList: true, subtree: true, characterData: true });
    updateGreeting();
    const requested = new URLSearchParams(location.search).get('mobile');
    if (['add', 'search'].includes(requested) && mobile.matches) {
      openDashboardFlow(requested);
      // Consume the UI intent so refreshing does not reopen a dismissed sheet.
      const url = new URL(location.href);
      url.searchParams.delete('mobile');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  }

  function openDashboardFlow(kind) {
    document.getElementById(kind === 'search' ? 'choose-search' : 'fab-add').click();
  }

  if (['library.html', 'category.html'].includes(page)) {
    const count = make('p', 'mobile-paper-count');
    heading.after(count);
    const collection = document.getElementById(page === 'library.html' ? 'shelves' : 'shelf-row-container');
    const updateCount = () => {
      const total = collection.querySelectorAll('.paper-card').length;
      count.textContent = collection.getAttribute('data-result-summary') || `${total} ${total === 1 ? 'paper' : 'papers'} shown`;
    };
    new MutationObserver(updateCount).observe(collection, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-result-summary'] });
    updateCount();
  }

  // Existing dialogs become mobile screens. Keep keyboard focus within the
  // visible screen and return it to a visible navigation action when closed.
  const dialogs = [...document.querySelectorAll('.modal-backdrop')];
  let activeDialog = null;
  let dialogTrigger = null;
  document.addEventListener('click', event => {
    // Capture the opener before the page handler moves focus into its dialog.
    if (mobile.matches && !activeDialog) dialogTrigger = event.target.closest('.category-actions-mobile')?.querySelector('summary')
      || event.target.closest('button, a[href]');
  }, true);
  const updateDialog = () => {
    const visible = dialogs.find(dialog => !dialog.hidden);
    const previous = activeDialog;
    const searchScreen = visible?.id === 'academic-search-modal' && mobile.matches;
    document.body.classList.toggle('mobile-sheet-open', Boolean(visible));
    document.body.classList.toggle('mobile-search-open', searchScreen);
    if (page === 'dashboard.html') {
      const searchModal = document.getElementById('academic-search-modal');
      searchModal.setAttribute('aria-modal', String(!searchScreen));
      searchModal.setAttribute('aria-labelledby', mobile.matches ? 'mobile-search-title' : 'academic-search-title');
    }
    const restoreFocus = activeDialog && !visible && mobile.matches;
    activeDialog = visible;
    for (const background of [main, nav, document.querySelector('.masthead')]) {
      background.inert = Boolean(visible && mobile.matches && !(searchScreen && background === nav));
    }
    if (restoreFocus) {
      const fallback = previous?.id === 'academic-search-modal' ? [...nav.querySelectorAll('a')].find(link => link.textContent === 'Search')
        : page === 'manage-categories.html' ? document.getElementById('add-category-btn')
        : page === 'paper-details.html' ? document.getElementById('delete-btn') : nav.querySelector('.mobile-nav-add');
      const target = page !== 'dashboard.html' && dialogTrigger?.isConnected ? dialogTrigger : fallback;
      target?.focus();
    }
    nav.querySelectorAll('a').forEach(link => {
      const current = visible?.id === 'academic-search-modal' ? 'Search' : visible ? 'Add' : 'Home';
      if (page === 'dashboard.html') {
        if (link.textContent === current) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      }
    });
  };
  const observer = new MutationObserver(updateDialog);
  dialogs.forEach(dialog => observer.observe(dialog, { attributes: true, attributeFilter: ['hidden'] }));
  updateDialog();
  mobile.addEventListener('change', updateDialog);
  document.addEventListener('keydown', event => {
    if (!mobile.matches || !activeDialog || account.open) return;
    if (event.key === 'Escape' && page === 'paper-details.html') activeDialog.querySelector('[data-close-modal]')?.click();
    if (event.key !== 'Tab') return;
    const controls = [...activeDialog.querySelectorAll('a[href], button, input, select, textarea, [tabindex="0"]')]
      .filter(el => !el.disabled && el.getClientRects().length);
    const first = controls[0], last = controls[controls.length - 1];
    if (activeDialog.id === 'academic-search-modal') {
      const navControls = [...nav.querySelectorAll('a, button')].filter(el => el.getClientRects().length);
      const navFirst = navControls[0], navLast = navControls[navControls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); navLast?.focus(); }
      else if (event.shiftKey && document.activeElement === navFirst) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); navFirst?.focus(); }
      else if (!event.shiftKey && document.activeElement === navLast) { event.preventDefault(); first?.focus(); }
      return;
    }
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
})();
