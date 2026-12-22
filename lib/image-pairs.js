'use strict';

/** Finds the before/after pairs among the images on a page. Pure logic, tested in test/. */
globalThis.imagePairs = (() => {
  const BEFORE = /\b(before|old|previous|original|base|baseline|current|expected|main|master|före|innan)\b/i;
  const AFTER = /\b(after|new|updated|proposed|head|branch|actual|this pr|efter)\b/i;

  /** 'before', 'after', or null when the text says neither or both. */
  function side(text) {
    const before = BEFORE.test(text || '');
    return before === AFTER.test(text || '') ? null : before ? 'before' : 'after';
  }

  /** Consecutive places with the same key, as [{ key, members }]. */
  function runs(places, keyOf) {
    const result = [];
    for (const place of places) {
      const key = keyOf(place);
      if (result.at(-1)?.key === key) result.at(-1).members.push(place);
      else result.push({ key, members: [place] });
    }
    return result;
  }

  /**
   * @param images one per image, in page order:
   *   { body, table, row, cell, nth, column, rowTitle, alt, heading }
   *   body, table and row are ids (table and row are null outside tables), cell is the column number
   *   and nth the image's place within its cell. The rest is text.
   * @returns [[beforeIndex, afterIndex], …] in page order. An image is in at most one pair.
   */
  function find(images) {
    const places = images.map((image, index) => ({ ...image, index }));
    const paired = new Set();
    const pairs = [];
    const pair = (before, after) => {
      if (!before || !after || paired.has(before) || paired.has(after)) return;
      paired.add(before).add(after);
      pairs.push([before.index, after.index]);
    };

    const rows = runs(places.filter((place) => place.table !== null), (place) => place.row).map((run) => run.members);

    // | Before | After |, or two images side by side in a table without titles
    // Column titles win: in | Screen | Before | After | a row called "Main menu" is just a name.
    const rowSide = (row) => (row.some((place) => side(place.column)) ? null : side(row[0].rowTitle));
    for (const row of rows) {
      if (rowSide(row)) continue;
      const cells = runs(row, (place) => place.cell).map((run) => run.members);
      const labelled = (wanted) => cells.find(([first]) => (side(first.column) ?? side(first.alt)) === wanted);
      let before = labelled('before');
      let after = labelled('after');
      // Other titles, such as "Desktop" and "Mobile", mean the two are not versions of one thing.
      const untitled = cells.every(([first]) => !first.column);
      if (!before && !after && untitled && cells.length === 2) [before, after] = cells;
      if (before && after) before.forEach((place, i) => pair(place, after[i]));
    }

    // One row titled "Before" and a later one titled "After": match them column by column
    let earlier = null;
    for (const row of rows) {
      const title = rowSide(row);
      if (title === 'before') earlier = row;
      if (title !== 'after' || earlier?.[0].table !== row[0].table) continue;
      for (const place of earlier) pair(place, row.find((other) => other.cell === place.cell && other.nth === place.nth));
      earlier = null;
    }

    // Outside tables: "Before" images followed by as many "After" images
    const loose = places.filter((place) => place.table === null)
      .map((place) => ({ place, side: side(place.alt) ?? side(place.heading) }));
    const groups = runs(loose, (item) => `${item.place.body} ${item.side}`).map((run) => run.members);
    groups.forEach((group, i) => {
      const next = groups[i + 1];
      if (group[0].side !== 'before' || next?.[0].side !== 'after') return;
      if (group[0].place.body !== next[0].place.body || group.length !== next.length) return;
      group.forEach((item, k) => pair(item.place, next[k].place));
    });

    return pairs.sort((a, b) => Math.min(...a) - Math.min(...b));
  }

  /**
   * How much to enlarge each image so that the two line up. Normally not at all: a screenshot with
   * a different crop still matches from its top left corner. But one taken on a sharper screen is
   * two or three times as large, and one that was resized has the same shape in another size.
   * @param before, after { width, height } in pixels
   * @returns [beforeScale, afterScale]
   */
  function scales(before, after) {
    const ratio = after.width / before.width;
    const factor = Math.max(ratio, 1 / ratio);
    const near = (a, b) => Math.abs(a / b - 1) < 0.05;
    const sameShape = near(before.width / before.height, after.width / after.height);
    const sharper = Math.round(factor) > 1 && near(factor, Math.round(factor));
    if (!sameShape && !sharper) return [1, 1];
    const by = sameShape ? factor : Math.round(factor);
    return ratio > 1 ? [by, 1] : [1, by];
  }

  return { find, scales };
})();
