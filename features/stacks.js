'use strict';

Painkiller.register({
  id: 'stacks',
  title: 'Group stacks',
  description: 'Keeps the pull requests of a stack together in lists, first one to merge on top.',
  settings: [
    { name: 'collapsed', label: 'Start collapsed', default: false },
  ],
}, ({ settings, signal }) => {
  const LIST = 'ul[data-listview-component="items-list"]';
  const BADGE = 'button[aria-label^="Pull request stack"]';
  const TITLE = 'a[data-testid="listitem-title-link"]';
  const STATE_ICON = 'svg[class*="octicon-git-"]';
  const SKELETON = '[data-testid^="deferred-"][data-testid$="-skeleton"]';
  const MAX_AT_ONCE = 3;
  const MAX_FAILURES = 3; // then no more lookups until the page is reloaded
  const LOOKUP_TIMEOUT = 10_000;
  const HYDRATION_LIMIT = 5_000;

  // A line joins the state icons of a stack, and the borders between its rows go away.
  // Rows are moved with `order`: React owns these elements and breaks if they change places.
  // --pfg-x and --pfg-y are the middle of the state icon, measured from the row's corner.
  page.addStyle(`
    ${LIST}[data-pfg-stacks] { display: flex; flex-direction: column; reading-flow: flex-visual; }
    /* Padding in place of the border: rows clip what they draw, and the line would stop at a border. */
    li:is([data-pfg-stack="first"], [data-pfg-stack="middle"]) { border-bottom-width: 0; padding-bottom: 1px; }
    li:is([data-pfg-stack="first"], [data-pfg-stack="middle"])::after,
    li:is([data-pfg-stack="middle"], [data-pfg-stack="last"])::before {
      content: ""; position: absolute; left: calc(var(--pfg-x) - 1px); width: 2px;
      background: var(--borderColor-default, #d1d9e0); pointer-events: none;
    }
    li[data-pfg-stack]::before { top: 0; height: calc(var(--pfg-y) - 12px); border-radius: 0 0 1px 1px; }
    li[data-pfg-stack]::after { top: calc(var(--pfg-y) + 12px); bottom: 0; border-radius: 1px 1px 0 0; }
    li[data-pfg-stack="hidden"] { display: none; }
    li[data-pfg-stack="collapsed"] ${BADGE}::after {
      content: var(--pfg-more); margin-left: 4px; padding: 0 6px; border-radius: 1em;
      background: var(--bgColor-neutral-muted, #818b981f); font-size: 11px; line-height: 16px;
    }
    .pfg-stack-toggle {
      position: absolute; top: calc(var(--pfg-y) - 12px); left: calc(var(--pfg-x) - 24px);
      display: grid; place-items: center; width: 16px; height: 24px; padding: 0; border: 0;
      border-radius: 6px; background: transparent; color: var(--fgColor-muted, #59636e); cursor: pointer;
    }
    .pfg-stack-toggle:hover { color: var(--fgColor-default, #1f2328); }
    .pfg-stack-toggle::before {
      content: ""; width: 5px; height: 5px; border: solid currentColor; border-width: 0 1.5px 1.5px 0;
      transform: translateY(-1px) rotate(45deg); transition: transform .12s;
    }
    .pfg-stack-toggle[aria-expanded="false"]::before { transform: translateX(-1px) rotate(-45deg); }
  `, signal);

  const stacks = new Map(); // PR path → { id, position, size }
  const asked = new Set(); // lookups made, so that none is repeated
  const toggled = new Map(); // stack id → collapsed, once clicked
  const queue = [];
  const startedAt = Date.now();
  const active = new Set(); // repository and stack size of each running lookup
  let failures = 0;

  const isCollapsed = (id) => toggled.get(id) ?? settings.collapsed;

  function readRow(element) {
    const path = element.querySelector(TITLE)?.pathname;
    const badge = element.querySelector(BADGE);
    const place = path && stackOrder.parseBadge(badge?.getAttribute('aria-label'));
    return { element, path, repo: path?.split('/pull/')[0], ...place };
  }

  /** The stack a row is known to be in. Forgotten when the badge says the stack has changed. */
  function stackOf(row) {
    const known = stacks.get(row.path);
    return known && known.position === row.position && known.size === row.size ? known.id : undefined;
  }

  /** The request GitHub itself makes when the stack badge is clicked. Gives the whole stack. */
  async function lookUp(row) {
    const response = await fetch(`${row.path}/page_data/stacks`, {
      headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(LOOKUP_TIMEOUT)]),
    });
    if (!response.ok) throw new Error(`Stack lookup answered ${response.status}`);
    const { stack } = await response.json();
    // Listed from the top of the stack down.
    stack?.pulls.forEach((pull, i) => stacks.set(`${row.repo}/pull/${pull.number}`, {
      id: `${row.repo}/stack/${stack.number}`, position: stack.pulls.length - i, size: stack.pulls.length,
    }));
  }

  const sizeKey = (row) => `${row.repo} ${row.size}`;

  function runQueue() {
    while (active.size < MAX_AT_ONCE && failures < MAX_FAILURES && !signal.aborted) {
      // Rows with the same stack size wait for each other: one answer usually covers them all.
      const next = queue.findIndex((row) => !active.has(sizeKey(row)));
      if (next < 0) return;
      const [row] = queue.splice(next, 1);
      if (stackOf(row)) continue;
      active.add(sizeKey(row));
      lookUp(row).then(() => {
        // Once the limit is reached, a late success must not start the lookups again.
        if (failures < MAX_FAILURES) failures = 0;
      }, (error) => {
        if (signal.aborted) return;
        failures += 1;
        console.warn('Painkiller for GitHub: could not look up a stack', error);
      }).finally(() => {
        active.delete(sizeKey(row));
        schedule();
        runQueue();
      });
    }
  }

  function ask(rows) {
    for (const row of stackOrder.candidates(rows)) {
      const key = `${row.path} ${row.position}/${row.size}`;
      if (stackOf(row) || asked.has(key)) continue;
      asked.add(key);
      queue.push(row);
    }
    runQueue();
  }

  function clearRow(element) {
    page.setAttribute(element, 'data-pfg-stack', null);
    element.style.removeProperty('--pfg-more');
    element.querySelector('.pfg-stack-toggle')?.remove();
  }

  function clearList(list) {
    page.setAttribute(list, 'data-pfg-stacks', null);
    list.style.removeProperty('--pfg-x');
    list.style.removeProperty('--pfg-y');
    for (const element of list.children) {
      clearRow(element);
      element.style.removeProperty('order');
    }
  }

  function addToggle(element, id) {
    let button = element.querySelector('.pfg-stack-toggle');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'pfg-stack-toggle';
      element.append(button);
    }
    button.onclick = () => {
      toggled.set(id, !isCollapsed(id));
      update();
    };
    const label = isCollapsed(id) ? 'Show the whole stack' : 'Collapse the stack';
    page.setAttribute(button, 'aria-expanded', String(!isCollapsed(id)));
    page.setAttribute(button, 'aria-label', label);
    page.setAttribute(button, 'title', label);
  }

  /** The offset differs between GitHub's two densities, and when rows have a checkbox. */
  function measure(list, row) {
    const icon = row.querySelector(STATE_ICON)?.getBoundingClientRect();
    if (!icon?.width) return;
    const corner = row.getBoundingClientRect();
    list.style.setProperty('--pfg-x', `${icon.left - corner.left + icon.width / 2}px`);
    list.style.setProperty('--pfg-y', `${icon.top - corner.top + icon.height / 2}px`);
  }

  function updateList(list) {
    const rows = [...list.children].map(readRow);
    ask(rows);
    // Until React has taken over the server's HTML it treats our button as a mistake. The
    // placeholders for reviews and checks are gone once it has.
    if (list.querySelector(SKELETON) && Date.now() - startedAt < HYDRATION_LIMIT) {
      setTimeout(schedule, 250);
      return;
    }
    const { order, groups } = stackOrder.arrange(rows.map((row) => ({ stack: stackOf(row), position: row.position })));
    if (!groups.length) {
      if (list.hasAttribute('data-pfg-stacks')) clearList(list);
      return;
    }
    page.setAttribute(list, 'data-pfg-stacks', '');
    order.forEach((index, place) => { rows[index].element.style.order = place; });
    const grouped = new Set(groups.flat());
    rows.forEach((row, index) => { if (!grouped.has(index)) clearRow(row.element); });
    for (const group of groups) {
      const [first, ...others] = group.map((index) => rows[index].element);
      const id = stackOf(rows[group[0]]);
      const collapsed = isCollapsed(id);
      page.setAttribute(first, 'data-pfg-stack', collapsed ? 'collapsed' : 'first');
      first.style.setProperty('--pfg-more', `"+${others.length}"`);
      addToggle(first, id);
      others.forEach((element, i) => {
        if (element.querySelector('.pfg-stack-toggle')) clearRow(element);
        page.setAttribute(element, 'data-pfg-stack', collapsed ? 'hidden' : i < others.length - 1 ? 'middle' : 'last');
      });
    }
    measure(list, rows[groups[0][0]].element);
  }

  function update() {
    for (const list of document.querySelectorAll(LIST)) {
      if (list.querySelector(BADGE) || list.hasAttribute('data-pfg-stacks')) updateList(list);
    }
  }

  const schedule = page.watch(update, signal, ['data-density']);

  signal.addEventListener('abort', () => {
    document.querySelectorAll(`${LIST}[data-pfg-stacks]`).forEach(clearList);
  });
});
