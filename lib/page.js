'use strict';

/** What several features need on the page. Everything is undone when `signal` aborts. */
globalThis.page = (() => {
  function addStyle(css, signal) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    signal.addEventListener('abort', () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((other) => other !== sheet);
    });
  }

  /**
   * Calls update now and after the page has changed, at most every 50 ms. Also the way to notice
   * that GitHub has navigated. update has to cope with running when nothing relevant changed.
   * @param attributes names of attributes whose changes count too; elements coming and going always do
   * @returns a function that asks for another update
   */
  function watch(update, signal, attributes = []) {
    let timer = null;
    const schedule = () => {
      if (signal.aborted) return;
      timer ??= setTimeout(() => { timer = null; update(); }, 50);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document, {
      childList: true, subtree: true, ...(attributes.length && { attributeFilter: attributes }),
    });
    signal.addEventListener('abort', () => {
      observer.disconnect();
      clearTimeout(timer);
    });
    schedule();
    return schedule;
  }

  /** Sets an attribute, or removes it when value is null. Leaves the page alone if nothing changes. */
  function setAttribute(element, name, value) {
    if (value === null) element.removeAttribute(name);
    else if (element.getAttribute(name) !== value) element.setAttribute(name, value);
  }

  return { addStyle, watch, setAttribute };
})();
