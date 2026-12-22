import assert from 'node:assert/strict';
import test from 'node:test';
import '../lib/stack-order.js';

const { parseBadge, candidates, arrange } = globalThis.stackOrder;

test('reads the stack badge', () => {
  assert.deepEqual(parseBadge('Pull request stack, position 2 of 15'), { position: 2, size: 15 });
  assert.equal(parseBadge('1 linked issue'), null);
  assert.equal(parseBadge(undefined), null);
});

test('only looks up rows that can have company', () => {
  const rows = [
    { repo: '/o/a', size: 3 }, { repo: '/o/a', size: 3 }, { repo: '/o/a', size: 2 },
    { repo: '/o/b', size: 2 }, { repo: '/o/a' }, { repo: '/o/a' },
  ];
  assert.deepEqual(candidates(rows), rows.slice(0, 2));
});

test('gathers a scattered stack where its topmost row was, bottom of the stack first', () => {
  const rows = [
    {}, { stack: 'x', position: 3 }, {}, { stack: 'y', position: 2 }, { stack: 'x', position: 1 },
    { stack: 'y', position: 1 }, { stack: 'x', position: 2 }, {},
  ];
  assert.deepEqual(arrange(rows), { order: [0, 4, 6, 1, 2, 5, 3, 7], groups: [[4, 6, 1], [5, 3]] });
});

test('leaves a list without company alone', () => {
  assert.deepEqual(arrange([{}, { stack: 'x', position: 2 }, {}]), { order: [0, 1, 2], groups: [] });
});
