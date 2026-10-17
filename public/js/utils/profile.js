// Shared status definitions for Dashboard and the responsive Profile panel.
function libraryStatusCounts(papers) {
  return {
    total: papers.length,
    toRead: papers.filter(p => p.readingStatus === 'to-read').length,
    inProgress: papers.filter(p => p.readingStatus === 'in-progress').length,
    completed: papers.filter(p => p.readingStatus === 'completed').length
  };
}

// All profile surfaces accept only usable HTTP(S) images and otherwise show initials.
function profileAvatarData(name, source) {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  const initials = words.length ? (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase() : 'R';
  let src = '';
  try {
    const url = new URL(source || '');
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) src = url.href;
  } catch (_) { /* A missing or malformed photo falls back to initials. */ }
  return { initials, src };
}

function bindProfileHeaderAvatar(image, initials) {
  const source = document.getElementById('user-avatar');
  const user = document.getElementById('user-name');
  image.addEventListener('load', () => { image.hidden = false; initials.hidden = true; });
  image.addEventListener('error', () => { image.hidden = true; initials.hidden = false; });
  const update = () => {
    const data = profileAvatarData(document.querySelector('#user-name strong')?.textContent, source.getAttribute('src'));
    initials.textContent = data.initials;
    if (image.getAttribute('src') !== data.src) {
      image.hidden = true; initials.hidden = false;
      if (data.src) image.setAttribute('src', data.src); else image.removeAttribute('src');
    }
    // The existing header photo may have finished loading before the shell mounts.
    if (image === source) {
      const loaded = Boolean(data.src && image.complete && image.naturalWidth);
      image.hidden = !loaded; initials.hidden = loaded;
    }
  };
  new MutationObserver(update).observe(user, { childList: true, subtree: true, characterData: true });
  new MutationObserver(update).observe(source, { attributes: true, attributeFilter: ['src'] });
  update();
}

function createProfile(account, make, logout, mobile) {
  const panel = make('div', 'mobile-profile');
  const view = make('section', 'mobile-profile-view');
  const identity = make('div', 'mobile-profile-identity');
  const avatar = make('button', 'mobile-profile-avatar');
  avatar.type = 'button';
  avatar.setAttribute('aria-label', 'Edit profile');
  avatar.disabled = true;
  const initials = make('span', '', 'R');
  initials.setAttribute('aria-hidden', 'true');
  const image = make('img', '');
  image.alt = '';
  image.referrerPolicy = 'no-referrer';
  image.hidden = true;
  image.addEventListener('load', () => { image.hidden = false; initials.hidden = true; });
  image.addEventListener('error', () => { image.hidden = true; initials.hidden = false; });
  avatar.append(initials, image);
  const details = make('div', 'mobile-profile-details');
  const name = make('h3', '', 'Your profile');
  const email = make('p', 'mobile-profile-email');
  const bio = make('p', 'mobile-profile-bio');
  const edit = make('button', 'btn-ghost mobile-profile-edit', 'Edit profile');
  edit.type = 'button';
  edit.disabled = true;
  details.append(name, email, bio, edit);
  identity.append(avatar, details);
  const stats = make('dl', 'mobile-profile-stats');
  const counts = {};
  for (const [key, label] of [['total', 'Saved'], ['inProgress', 'Reading'], ['completed', 'Completed']]) {
    const cell = make('div', '');
    counts[key] = make('dd', '', '\u2014');
    cell.append(counts[key], make('dt', '', label));
    stats.append(cell);
  }
  const actions = make('div', 'mobile-profile-actions');
  for (const [label, icon, href] of [
    ['Categories', 'tags', 'manage-categories.html'],
    ['Contact developer', 'mail', 'mailto:cognishelf.support@gmail.com?subject=CogniShelf%20feedback'],
    ['Report an issue', 'brand-github', 'https://github.com/ArunS907/cognishelf-support/issues']
  ]) {
    const link = make('a', 'popover-item');
    link.href = href;
    if (href.startsWith('https:')) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
    const glyph = make('i', `ti ti-${icon}`);
    glyph.setAttribute('aria-hidden', 'true');
    link.append(glyph, make('span', '', label));
    actions.append(link);
  }
  const signOut = make('button', 'btn-ghost mobile-profile-signout', 'Sign out');
  signOut.type = 'button';
  signOut.addEventListener('click', () => logout.click());
  // Desktop utilities belong to the persistent header/Settings menu.
  const arrangeActions = () => {
    actions.hidden = !mobile.matches;
    signOut.hidden = !mobile.matches;
  };
  arrangeActions();
  mobile.addEventListener('change', arrangeActions);
  view.append(identity, stats, actions, signOut);

  const form = make('form', 'mobile-profile-form');
  form.hidden = true;
  const fields = {};
  for (const [key, label, tag] of [['name', 'Display name', 'input'], ['email', 'Email', 'input'], ['bio', 'Short bio', 'textarea']]) {
    const field = make('div', 'field');
    const caption = make('label', '', label);
    const input = make(tag, 'form-control');
    input.id = `mobile-profile-${key}`;
    caption.setAttribute('for', input.id);
    if (key === 'name') { input.required = true; input.maxLength = 80; input.autocomplete = 'name'; }
    if (key === 'email') { input.type = 'email'; input.readOnly = true; }
    if (key === 'bio') { input.maxLength = 200; input.rows = 3; }
    fields[key] = input;
    field.append(caption, input);
    form.append(field);
  }
  const photoNote = make('p', 'mobile-profile-photo-note', 'Profile photo is currently synced from Google.');
  // Keep the same avatar visible in view and edit mode; no upload controls.
  const save = make('button', 'btn-brass', 'Save profile');
  save.type = 'submit';
  const cancel = make('button', 'btn-ghost', 'Cancel');
  cancel.type = 'button';
  form.append(photoNote, save, cancel);
  const status = make('p', 'mobile-profile-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  panel.append(view, form, status);
  account.append(panel);
  let user = null, generation = 0, saving = false;
  const renderUser = value => {
    user = value;
    name.textContent = value.name;
    email.textContent = value.email;
    bio.textContent = value.bio || '';
    bio.hidden = !value.bio;
    const { initials: letters, src } = profileAvatarData(value.name, value.profileImage);
    initials.textContent = letters;
    if (image.getAttribute('src') !== src) {
      image.hidden = true; initials.hidden = false;
      if (src) image.setAttribute('src', src); else image.removeAttribute('src');
    }
    edit.disabled = false; avatar.disabled = false;
  };
  const finishEdit = () => {
    form.hidden = true; view.hidden = false;
    // Restore the avatar to its normal identity slot after editing.
    identity.prepend(avatar);
  };
  const beginEdit = () => {
    if (!user || saving) return;
    if (!form.hidden) { fields.name.focus(); return; }
    status.textContent = '';
    fields.name.value = user.name;
    fields.email.value = user.email;
    fields.bio.value = user.bio || '';
    view.hidden = true; form.hidden = false;
    form.prepend(avatar);
    fields.name.focus();
  };
  edit.addEventListener('click', beginEdit);
  avatar.addEventListener('click', beginEdit);
  cancel.addEventListener('click', () => { if (!saving) { finishEdit(); status.textContent = ''; edit.focus(); } });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving) return;
    const payload = { name: fields.name.value.trim(), bio: fields.bio.value.trim() };
    if (!payload.name || payload.name.length > 80 || payload.bio.length > 200 || /[<>\u0000-\u001f\u007f]/.test(payload.name) || /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(payload.bio)) {
      status.textContent = 'Use a name of 1-80 characters and a bio of up to 200 characters, as plain text.';
      return;
    }
    saving = true; save.disabled = true; cancel.disabled = true;
    save.textContent = 'Saving...'; status.textContent = 'Saving your profile...';
    try {
      const response = await csrfFetch('/api/auth/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) throw new Error('save');
      renderUser(data.user);
      const strong = document.querySelector('#user-name strong');
      if (strong) strong.textContent = data.user.name;
      finishEdit();
      status.textContent = 'Profile saved.';
      edit.focus();
    } catch (_) { status.textContent = 'Could not save your profile. Please check your details and try again.'; }
    finally { saving = false; save.disabled = false; cancel.disabled = false; save.textContent = 'Save profile'; }
  });
  return {
    async open() {
      if (saving) return;
      const current = ++generation;
      finishEdit(); edit.disabled = true; avatar.disabled = true; status.textContent = 'Loading your profile...';
      for (const count of Object.values(counts)) count.textContent = '\u2014';
      const [identityResult, libraryResult] = await Promise.allSettled([
        fetch('/api/auth/me', { cache: 'no-store' }).then(async response => {
          const data = await response.json();
          if (!response.ok || !data.isAuthenticated) throw new Error('auth');
          return data.user;
        }),
        fetch('/api/papers', { cache: 'no-store' }).then(async response => {
          if (!response.ok) throw new Error('library');
          return libraryStatusCounts(await response.json());
        })
      ]);
      if (current !== generation) return;
      if (identityResult.status === 'fulfilled') renderUser(identityResult.value);
      if (libraryResult.status === 'fulfilled') {
        for (const [key, count] of Object.entries(counts)) count.textContent = String(libraryResult.value[key]);
      }
      status.textContent = identityResult.status === 'rejected' ? 'Could not load your profile. Close and reopen to try again.'
        : libraryResult.status === 'rejected' ? 'Your library counts are unavailable. Close and reopen to try again.' : '';
    }
  };
}
