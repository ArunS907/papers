// Presentation only: existing page handlers own authentication, search and saves.
(() => {
  const page = location.pathname.split('/').pop();
  const pages = ['dashboard.html', 'library.html', 'category.html', 'paper-details.html', 'manage-categories.html'];
  if (!pages.includes(page)) return;
  const mobile = matchMedia('(max-width: 600px)');
  const drawerMode = matchMedia('(max-width: 900px)');
  const main = document.querySelector('main');
  document.body.classList.add('mobile-app');
  document.body.dataset.mobilePage = page.replace('.html', '');
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    el.className = className;
    if (text) el.textContent = text;
    return el;
  };
  let openReminders = () => {};

  const backdrop = make('div', 'app-nav-backdrop');
  backdrop.hidden = true;
  const shell = make('aside', 'app-sidebar');
  shell.id = 'app-sidebar';
  const shellTop = make('div', 'app-sidebar-top');
  const shellBrand = make('a', 'app-sidebar-brand');
  shellBrand.href = 'dashboard.html';
  const shellLogo = make('img', '');
  shellLogo.src = 'assets/Logo.svg';
  shellLogo.alt = '';
  const shellWordmark = make('span', 'app-sidebar-wordmark', 'CogniShelf');
  const drawerLabel = make('span', 'app-sidebar-drawer-label', 'Menu');
  shellBrand.append(shellLogo, shellWordmark, drawerLabel);
  const drawerClose = make('button', 'app-sidebar-close');
  drawerClose.type = 'button';
  drawerClose.setAttribute('aria-label', 'Close navigation');
  drawerClose.textContent = '\u00d7';
  shellTop.append(shellBrand, drawerClose);
  const addLink = make('a', 'app-sidebar-add');
  addLink.href = 'dashboard.html?mobile=add';
  addLink.append(make('i', 'ti ti-plus'), make('span', '', 'Add paper'));
  addLink.querySelector('i').setAttribute('aria-hidden', 'true');
  const nav = make('nav', 'app-primary-nav');
  nav.setAttribute('aria-label', 'Main navigation');
  const destinations = [
    ['Home', 'home', 'dashboard.html'], ['Library', 'books', 'library.html'],
    ['Search', 'search', 'dashboard.html?mobile=search'],
    ['Categories', 'tags', 'manage-categories.html']
  ];
  const navLinks = new Map();
  const setActiveNavigation = label => {
    for (const [name, link] of navLinks) {
      if (name === label) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  };
  for (const [label, icon, href] of destinations) {
    const link = make('a', 'app-nav-link');
    link.href = href;
    const glyph = make('i', `ti ti-${icon}`);
    glyph.setAttribute('aria-hidden', 'true');
    link.append(glyph, make('span', '', label));
    navLinks.set(label, link);
    if (page === 'dashboard.html' && label === 'Search') {
      link.addEventListener('click', event => {
        event.preventDefault();
        closeDrawer(false);
        // Let the drawer finish closing before its pointer can reach the search backdrop.
        setTimeout(() => openDashboardFlow('search'), 250);
      });
    } else link.addEventListener('click', () => closeDrawer(false));
    nav.append(link);
  }
  setActiveNavigation(page === 'dashboard.html' ? 'Home' :
    page === 'manage-categories.html' ? 'Categories' : 'Library');
  const utilities = make('div', 'app-sidebar-utilities');
  for (const [label, icon, href] of [
    ['Contact developer', 'mail', 'mailto:cognishelf.support@gmail.com?subject=CogniShelf%20feedback'],
    ['Report an issue', 'brand-github', 'https://github.com/ArunS907/cognishelf-support/issues']
  ]) {
    const link = make('a', 'app-nav-link');
    link.href = href;
    if (href.startsWith('https:')) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
    const glyph = make('i', `ti ti-${icon}`);
    glyph.setAttribute('aria-hidden', 'true');
    link.append(glyph, make('span', '', label));
    link.addEventListener('click', () => closeDrawer(false));
    utilities.append(link);
  }
  const signoutButton = make('button', 'app-nav-link app-nav-signout');
  signoutButton.type = 'button';
  const signoutIcon = make('i', 'ti ti-logout');
  signoutIcon.setAttribute('aria-hidden', 'true');
  signoutButton.append(signoutIcon, make('span', '', 'Sign out'));
  signoutButton.addEventListener('click', () => document.getElementById('logout-btn').click());
  utilities.append(signoutButton);
  shell.append(shellTop, addLink, nav, utilities);
  const hamburger = make('button', 'app-nav-toggle');
  hamburger.type = 'button';
  hamburger.setAttribute('aria-label', 'Open navigation');
  hamburger.setAttribute('aria-controls', 'app-sidebar');
  hamburger.setAttribute('aria-expanded', 'false');
  const menuIcon = make('i', 'ti ti-menu-2');
  menuIcon.setAttribute('aria-hidden', 'true');
  hamburger.append(menuIcon);
  document.querySelector('.masthead-brand').parentNode.insertBefore(hamburger, document.querySelector('.masthead-brand'));
  document.body.prepend(backdrop, shell);
  if (page !== 'dashboard.html') {
    const mobileAdd = make('a', 'fab-add app-shared-fab');
    mobileAdd.href = 'dashboard.html?mobile=add';
    mobileAdd.setAttribute('aria-label', 'Add a paper');
    const plus = make('span', '', '+');
    plus.setAttribute('aria-hidden', 'true');
    mobileAdd.append(plus);
    document.body.append(mobileAdd);
  }
  function closeDrawer(restoreFocus = true) {
    if (!shell.classList.contains('is-open')) return;
    shell.classList.remove('is-open');
    backdrop.hidden = true;
    document.body.classList.remove('app-nav-open');
    hamburger.setAttribute('aria-expanded', 'false');
    if (drawerMode.matches) { shell.inert = true; shell.setAttribute('aria-hidden', 'true'); }
    if (restoreFocus && drawerMode.matches) hamburger.focus();
  }
  function openDrawer() {
    if (!drawerMode.matches) return;
    shell.inert = false;
    shell.removeAttribute('aria-hidden');
    shell.classList.add('is-open');
    backdrop.hidden = false;
    document.body.classList.add('app-nav-open');
    hamburger.setAttribute('aria-expanded', 'true');
    drawerClose.focus();
  }
  const updateNavigationMode = () => {
    if (drawerMode.matches) {
      closeDrawer(false);
      shell.inert = true;
      shell.setAttribute('aria-hidden', 'true');
    } else {
      closeDrawer(false);
      shell.classList.remove('is-open');
      backdrop.hidden = true;
      document.body.classList.remove('app-nav-open');
      hamburger.setAttribute('aria-expanded', 'false');
      shell.inert = false;
      shell.removeAttribute('aria-hidden');
    }
  };
  updateNavigationMode();
  drawerMode.addEventListener('change', updateNavigationMode);
  hamburger.addEventListener('click', openDrawer);
  drawerClose.addEventListener('click', () => closeDrawer());
  backdrop.addEventListener('click', () => closeDrawer());
  document.addEventListener('keydown', event => {
    if (!drawerMode.matches || !shell.classList.contains('is-open')) return;
    if (event.key === 'Escape') { event.preventDefault(); closeDrawer(); return; }
    if (event.key !== 'Tab') return;
    const controls = [...shell.querySelectorAll('a[href], button')].filter(el => !el.disabled && el.getClientRects().length);
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });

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
  if (page === 'dashboard.html') {
    addLink.addEventListener('click', event => {
      event.preventDefault();
      closeDrawer(false);
      openDashboardFlow('add');
    });
  }
  let accountOpener = null;
  const openAccount = opener => {
    accountOpener = opener;
    account.showModal();
    opener.setAttribute('aria-expanded', 'true');
    profile.open();
  };
  desktopAvatar.addEventListener('click', () => openAccount(desktopAvatar));
  account.addEventListener('close', () => {
    desktopAvatar.setAttribute('aria-expanded', 'false');
    const target = accountOpener?.getClientRects().length ? accountOpener : drawerMode.matches ? hamburger : desktopAvatar;
    target.focus();
  });
  close.addEventListener('click', () => account.close());
  account.addEventListener('click', event => { if (event.target === account) account.close(); });

  // Every authenticated page shares the existing profile and reminder views.
  {
    const header = document.querySelector('.masthead-inner');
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
    let remindersOpener = null;
    openReminders = (opener = drawerMode.matches ? bell : desktopBell) => {
      remindersOpener = opener;
      reminders.showModal();
      bell.setAttribute('aria-expanded', 'true');
      desktopBell.setAttribute('aria-expanded', 'true');
      dismiss.focus();
      reminders.onOpen?.();
    };
    bell.addEventListener('click', () => openReminders(bell));
    desktopBell.addEventListener('click', () => openReminders(desktopBell));
    dismiss.addEventListener('click', () => reminders.close());
    reminders.addEventListener('click', event => { if (event.target === reminders) reminders.close(); });
    reminders.addEventListener('close', () => {
      bell.setAttribute('aria-expanded', 'false');
      desktopBell.setAttribute('aria-expanded', 'false');
      (remindersOpener?.getClientRects().length ? remindersOpener : drawerMode.matches ? bell : desktopBell).focus();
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
    if (search) {
      if (drawerMode.matches && page !== 'paper-details.html') {
        if (page === 'dashboard.html') main.prepend(search);
        else (main.querySelector('.mobile-paper-count') || heading).after(search);
      } else if (!drawerMode.matches) searchHome.insertBefore(search, searchNext);
    }
    if (addCategory) {
      if (mobile.matches) heading.append(addCategory);
      else addCategoryHome.insertBefore(addCategory, addCategoryNext);
      addCategory.textContent = mobile.matches ? '+ Add' : '+ Add Category';
    }
  }
  arrangeSearch();
  mobile.addEventListener('change', arrangeSearch);
  drawerMode.addEventListener('change', arrangeSearch);

  if (page === 'paper-details.html') {
    document.getElementById('edit-btn').addEventListener('click', () => {
      if (mobile.matches) document.getElementById('category-input').focus();
    });
  }

  if (page === 'dashboard.html') {
    const searchDialog = document.getElementById('academic-search-modal');
    new MutationObserver(() => setActiveNavigation(searchDialog.hidden ? 'Home' : 'Search'))
      .observe(searchDialog, { attributes: true, attributeFilter: ['hidden'] });
    const greeting = make('section', 'mobile-greeting');
    const name = make('h2', '', 'Your research library');
    greeting.append(make('p', 'eyebrow', 'Your shelf'), name,
      make('p', '', 'Keep building your research library.'));
    main.prepend(greeting);
    const user = document.getElementById('user-name');
    const updateGreeting = () => {
      const firstName = user.querySelector('strong')?.textContent.trim().split(/\s+/)[0];
      name.textContent = firstName ? `Welcome back, ${firstName}` : 'Welcome back';
    };
    new MutationObserver(updateGreeting).observe(user, { childList: true, subtree: true, characterData: true });
    updateGreeting();
    const requested = new URLSearchParams(location.search).get('mobile');
    if (['add', 'search', 'reminders'].includes(requested)) {
      if (requested === 'reminders') document.addEventListener('DOMContentLoaded', () => openReminders(), { once: true });
      else if (requested === 'search') document.addEventListener('DOMContentLoaded', () => {
        setTimeout(() => openDashboardFlow('search'), 250);
      }, { once: true });
      else openDashboardFlow(requested);
      // Consume the UI intent so refreshing does not reopen a dismissed sheet.
      const url = new URL(location.href);
      url.searchParams.delete('mobile');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  }

  function openDashboardFlow(kind) {
    document.getElementById('fab-add').click();
    if (kind === 'search') {
      document.getElementById('choose-search').click();
      setActiveNavigation('Search');
    }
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

  // Keep keyboard focus in an open dialog on drawer layouts and return it to
  // a visible action when closed.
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
    if (visible) closeDrawer(false);
    document.body.classList.toggle('mobile-sheet-open', Boolean(visible));
    document.body.classList.toggle('mobile-search-open', searchScreen);
    if (page === 'dashboard.html') {
      const searchModal = document.getElementById('academic-search-modal');
      searchModal.setAttribute('aria-modal', 'true');
      searchModal.setAttribute('aria-labelledby', mobile.matches ? 'mobile-search-title' : 'academic-search-title');
    }
    const restoreFocus = activeDialog && !visible && drawerMode.matches;
    activeDialog = visible;
    for (const background of [main, shell, document.querySelector('.masthead')]) {
      background.inert = Boolean(visible && (background === shell || drawerMode.matches));
    }
    if (!visible && drawerMode.matches) shell.inert = true;
    if (restoreFocus) {
      const fallback = previous?.id === 'academic-search-modal' ? hamburger
        : page === 'manage-categories.html' ? document.getElementById('add-category-btn')
        : page === 'paper-details.html' ? document.getElementById('delete-btn') : document.getElementById('fab-add');
      const target = page !== 'dashboard.html' && dialogTrigger?.isConnected ? dialogTrigger : fallback;
      target?.focus();
    }
  };
  const observer = new MutationObserver(updateDialog);
  dialogs.forEach(dialog => observer.observe(dialog, { attributes: true, attributeFilter: ['hidden'] }));
  updateDialog();
  mobile.addEventListener('change', updateDialog);
  document.addEventListener('keydown', event => {
    if (!drawerMode.matches || !activeDialog || account.open) return;
    if (event.key === 'Escape' && page === 'paper-details.html') activeDialog.querySelector('[data-close-modal]')?.click();
    if (event.key !== 'Tab') return;
    const controls = [...activeDialog.querySelectorAll('a[href], button, input, select, textarea, [tabindex="0"]')]
      .filter(el => !el.disabled && el.getClientRects().length);
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
})();
