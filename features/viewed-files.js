'use strict';

// Ported from Refined GitHub (MIT, see LICENSES.md): dim-viewed-files, batch-mark-files-as-viewed
// and pr-jump-to-first-non-viewed-file.
BetterGitHub.register({
  id: 'viewed-files',
  title: 'Viewed files',
  description: 'In a pull request’s files: Shift-click “Viewed” to mark every file since your last click, and click the progress count to jump to the next unviewed file.',
  settings: [
    { name: 'dim', label: 'Dim viewed files in the file tree', default: true },
  ],
}, ({ settings, signal }) => {
  // Of each group, the last is the classic page.
  const FILE = '[id][class*="diffTargetable"], .js-file[id]';
  const TOGGLE = 'button[aria-label="Viewed"], button[aria-label="Not Viewed"], input.js-reviewed-checkbox';
  const PROGRESS = '.d-flex:has([class*="ProgressContainer"]):not(:has(.d-flex [class*="ProgressContainer"])), .diffbar-item progress-bar';
  const TREE_LINK = 'ul[aria-label="File Tree"] a[href*="#"]';
  const STICKY_HEADER = 150; // px, a bit more than what covers the top of the files

  page.addStyle(`
    [data-bgh-viewed]:not(:hover, :focus-within) { opacity: .5; }
    /* A folder once all its files are dimmed. Only its own row, or the files would fade twice. */
    [role="treeitem"][aria-expanded]:has([data-bgh-viewed]):not(:has([role="treeitem"]:not([aria-expanded], [data-bgh-viewed])))
      > div:not(:hover, :focus-within) { opacity: .5; }
    :is(${PROGRESS}) { cursor: pointer; }
  `, signal);

  const viewed = new Map(); // file id → viewed. Kept, as large pull requests unload files off screen.
  let pullRequest = null;
  let lastClicked = null; // id of the file
  let lastJump = null; // id of the file

  const currentPullRequest = () => /^\/[^/]+\/[^/]+\/pull\/\d+(?=\/(files|changes))/.exec(location.pathname)?.[0] ?? null;
  const files = () => [...document.querySelectorAll(FILE)].filter((file) => file.querySelector(TOGGLE));
  const treeLinks = () => [...document.querySelectorAll(TREE_LINK)];
  const idOf = (link) => link.hash.slice(1);
  const order = (loaded) => fileOrder.merge(treeLinks().map(idOf), loaded.map((file) => file.id));

  function isViewed(file) {
    const toggle = file.querySelector(TOGGLE);
    return toggle.localName === 'input' ? toggle.checked : toggle.getAttribute('aria-pressed') === 'true';
  }

  function update() {
    const current = currentPullRequest();
    if (current !== pullRequest) {
      pullRequest = current;
      viewed.clear();
      lastClicked = null;
      lastJump = null;
    }
    if (!current) return;
    for (const file of files()) viewed.set(file.id, isViewed(file));
    if (!settings.dim) return;
    for (const link of treeLinks()) {
      const row = link.closest('[role="treeitem"]');
      if (row) page.setAttribute(row, 'data-bgh-viewed', viewed.get(idOf(link)) ? '' : null);
    }
  }

  /** Files that GitHub has unloaded can't be marked. They stay undimmed in the tree. */
  function markSince(clicked, state) {
    const loaded = files();
    const range = new Set(fileOrder.between(order(loaded), lastClicked, clicked.id));
    for (const file of loaded) {
      // Files hidden by a filter are left alone.
      if (range.has(file.id) && file !== clicked && file.checkVisibility() && isViewed(file) !== state) {
        file.querySelector(TOGGLE).click();
      }
    }
  }

  function fileBeingRead(loaded) {
    // Near the end of the page a file can't scroll all the way up, so go by the last jump if it shows.
    const box = loaded.find((file) => file.id === lastJump)?.getBoundingClientRect();
    if (box && box.bottom > 0 && box.top < innerHeight) return lastJump;
    return loaded.findLast((file) => file.getBoundingClientRect().top < STICKY_HEADER)?.id;
  }

  function jumpToUnviewed() {
    const loaded = files();
    const shown = loaded.filter((file) => file.checkVisibility());
    const hidden = new Set(loaded.filter((file) => !shown.includes(file)).map((file) => file.id));
    for (const file of loaded) viewed.set(file.id, isViewed(file));
    lastJump = fileOrder.next(order(loaded), fileBeingRead(shown), (id) => !viewed.get(id) && !hidden.has(id)) ?? null;
    const target = loaded.find((file) => file.id === lastJump);
    // Not by the address when it can be helped: the classic page often fails to scroll to that.
    if (target) target.scrollIntoView({ behavior: 'instant' });
    else if (lastJump) location.replace(`#${lastJump}`); // GitHub loads it, without a step in the history
    else if (!treeLinks().length) scrollTo(scrollX, document.body.scrollHeight); // makes the classic page load more files
  }

  window.addEventListener('click', (event) => {
    // Clicks made by markSince are not trusted, which keeps them from starting another round.
    if (!event.isTrusted || event.button || !currentPullRequest()) return;
    const toggle = event.target.closest(TOGGLE);
    const file = toggle?.closest(FILE);
    if (file) {
      if (event.shiftKey && lastClicked) {
        // A checkbox has already changed when its click arrives, a button has not.
        const state = toggle.localName === 'input' ? toggle.checked : !isViewed(file);
        setTimeout(() => {
          if (!signal.aborted) markSince(file, state);
          lastClicked = file.id;
        });
      } else {
        lastClicked = file.id;
      }
      return;
    }
    if (event.target.closest('a, button, input, label, summary')) return;
    if (event.target.closest(PROGRESS)) jumpToUnviewed();
  }, { capture: true, signal });

  page.watch(update, signal, ['aria-pressed', 'data-file-user-viewed']);

  signal.addEventListener('abort', () => {
    for (const row of document.querySelectorAll('[data-bgh-viewed]')) row.removeAttribute('data-bgh-viewed');
  });
});
