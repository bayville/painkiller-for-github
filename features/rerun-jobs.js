'use strict';

// Ported from Refined GitHub (MIT, see LICENSES.md): rerun-workflow.
BetterGitHub.register({
  id: 'rerun-jobs',
  title: 'Re-run buttons',
  description: 'On a workflow run, shows “Re-run failed jobs” and “Re-run all jobs” as buttons instead of in a menu.',
}, ({ signal }) => {
  page.addStyle(`
    [data-bgh-rerun-menu] { display: none !important; }
    .bgh-rerun { display: inline-flex; gap: 8px; }
  `, signal);

  function unwrap(menu) {
    if (menu.querySelector('button[aria-haspopup]')?.textContent.trim() !== 'Re-run jobs') return;
    const items = [...menu.querySelectorAll('button.ActionListContent')];
    if (!items.length) return;
    const buttons = document.createElement('span');
    buttons.className = 'bgh-rerun';
    for (const item of items) {
      // A copy keeps the attributes by which GitHub opens its confirmation dialog.
      const button = item.cloneNode(true);
      for (const name of ['id', 'role', 'tabindex']) button.removeAttribute(name);
      button.className = 'Button--secondary Button--medium Button';
      button.firstElementChild.className = 'Button-label';
      buttons.append(button);
    }
    menu.after(buttons);
    menu.setAttribute('data-bgh-rerun-menu', '');
  }

  page.watch(() => {
    if (!/\/actions\/runs\/\d+/.test(location.pathname)) return;
    document.querySelectorAll('.PageHeader-actions action-menu:not([data-bgh-rerun-menu])').forEach(unwrap);
  }, signal);

  signal.addEventListener('abort', () => {
    document.querySelectorAll('.bgh-rerun').forEach((buttons) => buttons.remove());
    document.querySelectorAll('[data-bgh-rerun-menu]').forEach((menu) => menu.removeAttribute('data-bgh-rerun-menu'));
  });
});
