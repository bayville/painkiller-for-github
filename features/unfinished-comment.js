'use strict';

// Ported from Refined GitHub (MIT, see LICENSES.md): unfinished-comments.
BetterGitHub.register({
  id: 'unfinished-comment',
  title: 'Unfinished comments',
  description: 'Puts ✏️ in the title of a tab you leave with a comment you haven’t sent.',
}, ({ signal }) => {
  if (window !== top) return; // only the page itself has a tab title

  const MARK = '✏️ ';
  const PAGES = /^\/[^/]+\/[^/]+\/(issues|pull|discussions|compare|releases|commit)(\/|$)/;
  const SENDING = 2_000;
  let sentAt = -Infinity;

  function isUnfinished(field) {
    // React keeps the text and the starting value in step, so there any text counts.
    return field.matches('[class*="Textarea"]') ? field.value.trim() !== '' : field.value !== field.defaultValue;
  }

  function unmark() {
    if (document.title.startsWith(MARK)) document.title = document.title.slice(MARK.length);
  }

  function update() {
    unmark();
    if (!document.hidden || !PAGES.test(location.pathname) || performance.now() - sentAt < SENDING) return;
    // The excluded ones are filled in by GitHub for "Reference in new issue".
    const fields = [...document.querySelectorAll('textarea:not([readonly], [id^="convert-to-issue-body"])')];
    if (fields.some(isUnfinished)) document.title = MARK + document.title;
  }

  document.addEventListener('submit', () => { sentAt = performance.now(); }, { capture: true, signal });
  document.addEventListener('visibilitychange', update, { signal });
  signal.addEventListener('abort', unmark);
});
