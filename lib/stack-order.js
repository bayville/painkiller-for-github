'use strict';

/** Works out which pull requests to keep together in a list. Pure logic, tested in test/. */
globalThis.stackOrder = (() => {
  /** "Pull request stack, position 2 of 5" → { position: 2, size: 5 }, else null. */
  function parseBadge(label) {
    const match = /\bposition (\d+) of (\d+)/i.exec(label || '');
    return match && { position: Number(match[1]), size: Number(match[2]) };
  }

  /**
   * Rows whose stack has to be looked up. A row with no other row from the same repository and with
   * the same stack size can't have company on this page, so it isn't worth a request.
   * @param rows [{ repo, size }], size undefined when the row is not in a stack
   */
  function candidates(rows) {
    return rows.filter((row) => row.size
      && rows.some((other) => other !== row && other.repo === row.repo && other.size === row.size));
  }

  /**
   * @param rows [{ stack, position }] in list order. stack is an id, or undefined when not in one.
   * @returns { order, groups }: order holds the row indexes as they should be shown, groups the
   *   row indexes of each stack with at least two rows, from the bottom of the stack up. A stack
   *   sits where its topmost row was.
   */
  function arrange(rows) {
    const byStack = Map.groupBy(rows.keys(), (index) => rows[index].stack);
    byStack.delete(undefined);
    const order = [];
    const groups = [];
    rows.forEach((row, index) => {
      const members = byStack.get(row.stack);
      if (!members || members.length < 2) order.push(index);
      else if (members[0] === index) {
        const group = members.toSorted((a, b) => rows[a].position - rows[b].position);
        groups.push(group);
        order.push(...group);
      }
    });
    return { order, groups };
  }

  return { parseBadge, candidates, arrange };
})();
