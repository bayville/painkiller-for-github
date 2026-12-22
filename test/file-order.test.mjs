import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../lib/file-order.js';

const { merge, between, next } = globalThis.fileOrder;
const order = ['a', 'b', 'c', 'd'];

test('keeps the tree order when only some files are loaded', () => {
  assert.deepEqual(merge(order, ['c', 'd']), order);
});

test('adds files of closed folders where the page has them', () => {
  assert.deepEqual(merge(['c'], order), order);
  assert.deepEqual(merge(['a', 'd'], ['b', 'c', 'd']), order);
  assert.deepEqual(merge(['a', 'd'], ['a', 'b', 'c']), order);
});

test('uses the page alone when there is no tree', () => {
  assert.deepEqual(merge([], order), order);
});

test('gives a range in either direction', () => {
  assert.deepEqual(between(order, 'b', 'd'), ['b', 'c', 'd']);
  assert.deepEqual(between(order, 'd', 'b'), ['b', 'c', 'd']);
  assert.deepEqual(between(order, 'gone', 'b'), []);
});

test('goes on from the current file, then starts over', () => {
  assert.equal(next(order, 'b', (id) => id !== 'c'), 'd');
  assert.equal(next(order, 'd', () => true), 'a');
  assert.equal(next(order, null, () => true), 'a');
  assert.equal(next(order, 'b', (id) => id === 'b'), 'b');
  assert.equal(next(order, 'b', () => false), undefined);
});
