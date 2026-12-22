'use strict';

BetterGitHub.register({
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
  const SKELETON = '[data-testid^="deferred-"][data-testid$="-skeleton"]';
  const COLORS = ['blue', 'orange', 'purple', 'green', 'pink', 'teal'];
  const MAX_AT_ONCE = 3;
  const MAX_FAILURES = 3; // then no more lookups until the page is reloaded
  const LOOKUP_TIMEOUT = 10_000;
  const HYDRATION_LIMIT = 5_000;

  // Rows are moved with `order`: React owns these elements and breaks if they change places.
  const CSS = `
    ${LIST}[data-bgh-stacks] { display: flex; flex-direction: column; reading-flow: flex-visual; }
    li[data-bgh-stack] { box-shadow: inset 4px 0 var(--bgh-stack-color); }
    li[data-bgh-stack="member"] { padding-left: 24px; }
    li[data-bgh-stack][data-bgh-hidden] { display: none; }
    .bgh-stack-toggle {
      margin-left: 8px; padding: 0 6px; border: 0; border-radius: 6px; background: transparent;
      color: var(--fgColor-accent, #0969da); font: inherit; cursor: pointer;
    }
    .bgh-stack-toggle:hover { background: var(--bgColor-neutral-muted, #818b981f); }
  `;

  const stacks = new Map(); // PR path → { id, position, size }
  const asked = new Set(); // lookups made, so that none is repeated
  const toggled = new Map(); // stack id → collapsed, once clicked
  const queue = [];
  const startedAt = Date.now();
  const active = new Set(); // repository and stack size of each running lookup
  let failures = 0;
  let timer = null;

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  const isCollapsed = (id) => toggled.get(id) ?? settings.collapsed;

  function readRow(element) {
    const path = element.querySelector(TITLE)?.pathname;
    const badge = element.querySelector(BADGE);
    const place = path && stackOrder.parseBadge(badge?.getAttribute('aria-label'));
    return { element, path, badge, repo: path?.split('/pull/')[0], ...place };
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
        console.warn('Better GitHub: could not look up a stack', error);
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

  function set(element, name, value) {
    if (value === null) element.removeAttribute(name);
    else if (element.getAttribute(name) !== value) element.setAttribute(name, value);
  }

  function clearRow(element) {
    set(element, 'data-bgh-stack', null);
    set(element, 'data-bgh-hidden', null);
    element.style.removeProperty('--bgh-stack-color');
    element.querySelector('.bgh-stack-toggle')?.remove();
  }

  function clearList(list) {
    set(list, 'data-bgh-stacks', null);
    for (const element of list.children) {
      clearRow(element);
      element.style.removeProperty('order');
    }
  }

  function addToggle(row, id, others) {
    const collapsed = isCollapsed(id);
    let button = row.element.querySelector('.bgh-stack-toggle');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'bgh-stack-toggle';
      row.badge.after(button);
    }
    button.onclick = () => {
      toggled.set(id, !isCollapsed(id));
      update();
    };
    set(button, 'aria-expanded', String(!collapsed));
    const text = collapsed ? `▸ Show ${others} more` : `▾ Hide ${others}`;
    if (button.textContent !== text) button.textContent = text;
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
      if (list.hasAttribute('data-bgh-stacks')) clearList(list);
      return;
    }
    set(list, 'data-bgh-stacks', '');
    order.forEach((index, place) => { rows[index].element.style.order = place; });
    const grouped = new Set(groups.flat());
    rows.forEach((row, index) => { if (!grouped.has(index)) clearRow(row.element); });
    groups.forEach((group, g) => {
      const id = stackOf(rows[group[0]]);
      const color = COLORS[g % COLORS.length];
      group.forEach((index, i) => {
        const { element } = rows[index];
        set(element, 'data-bgh-stack', i ? 'member' : 'first');
        set(element, 'data-bgh-hidden', i && isCollapsed(id) ? '' : null);
        element.style.setProperty('--bgh-stack-color', `var(--data-${color}-color-emphasis, ${color})`);
        if (i) element.querySelector('.bgh-stack-toggle')?.remove();
      });
      addToggle(rows[group[0]], id, group.length - 1);
    });
  }

  function update() {
    if (signal.aborted) return;
    for (const list of document.querySelectorAll(LIST)) {
      if (list.querySelector(BADGE) || list.hasAttribute('data-bgh-stacks')) updateList(list);
    }
  }

  function schedule() {
    timer ??= setTimeout(() => { timer = null; update(); }, 50);
  }

  const observer = new MutationObserver(schedule);
  observer.observe(document, { childList: true, subtree: true });
  schedule();

  signal.addEventListener('abort', () => {
    observer.disconnect();
    clearTimeout(timer);
    document.querySelectorAll(`${LIST}[data-bgh-stacks]`).forEach(clearList);
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((other) => other !== sheet);
  });
});
