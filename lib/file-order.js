'use strict';

/** The order of a pull request's files, as ids. */
globalThis.fileOrder = (() => {
  /**
   * The tree lacks files in closed folders, and the page lacks files that aren't loaded.
   * Files only on the page go right after the one they follow there.
   */
  function merge(tree, page) {
    const order = [...new Set(tree)];
    // Ends up in front of the first file on the page that the tree has too.
    let place = Math.max(0, order.indexOf(page.find((id) => order.includes(id))));
    for (const id of page) {
      const known = order.indexOf(id);
      if (known < 0) order.splice(place, 0, id);
      place = (known < 0 ? place : known) + 1;
    }
    return order;
  }

  /** The ids from one to the other, whichever comes first. Empty if either is unknown. */
  function between(order, from, to) {
    const ends = [order.indexOf(from), order.indexOf(to)].sort((a, b) => a - b);
    return ends[0] < 0 ? [] : order.slice(ends[0], ends[1] + 1);
  }

  /** The first id after current that passes the test, starting over from the top at the end. */
  function next(order, current, test) {
    const start = order.indexOf(current) + 1;
    return [...order.slice(start), ...order.slice(0, start)].find(test);
  }

  return { merge, between, next };
})();
