import assert from 'node:assert/strict';
import test from 'node:test';
import '../lib/image-pairs.js';

const { find, scales } = globalThis.imagePairs;
const loose = (heading, alt = '', body = 1) => ({ body, table: null, row: null, cell: null, nth: 0, column: '', rowTitle: '', alt, heading });
const cell = (row, cellIndex, column = '', more = {}) => ({ ...loose(''), table: 1, row, cell: cellIndex, column, ...more });

test('a Before | After table, one pair per row', () => {
  assert.deepEqual(find([
    cell(1, 0, 'Before'), cell(1, 1, 'After'), cell(2, 0, 'Before'), cell(2, 1, 'After'),
  ]), [[0, 1], [2, 3]]);
});

test('the columns decide which is which, and a third one is left out', () => {
  assert.deepEqual(find([cell(1, 0, 'After'), cell(1, 1, 'Before')]), [[1, 0]]);
  assert.deepEqual(find([cell(1, 1, 'Before'), cell(1, 2, 'After'), cell(1, 3, 'Diff')]), [[0, 1]]);
});

test('several images per cell pair up in order', () => {
  assert.deepEqual(find([
    cell(1, 0, 'Before'), cell(1, 0, 'Before', { nth: 1 }), cell(1, 1, 'After'), cell(1, 1, 'After', { nth: 1 }),
  ]), [[0, 2], [1, 3]]);
});

test('two unlabelled images side by side are a pair, three are not', () => {
  assert.deepEqual(find([cell(1, 0), cell(1, 1)]), [[0, 1]]);
  assert.deepEqual(find([cell(1, 0), cell(1, 1), cell(1, 2)]), []);
});

test('columns titled as something else are not before and after', () => {
  assert.deepEqual(find([cell(1, 0, '375px'), cell(1, 1, '1440px')]), []);
});

test('images line up at their own size unless one is a sharper or resized copy', () => {
  const size = (width, height) => ({ width, height });
  assert.deepEqual(scales(size(820, 642), size(780, 642)), [1, 1]);
  assert.deepEqual(scales(size(1778, 236), size(1280, 260)), [1, 1]);
  assert.deepEqual(scales(size(359, 784), size(742, 1426)), [2, 1]);
  assert.deepEqual(scales(size(2000, 1000), size(1000, 700)), [1, 2]);
  assert.deepEqual(scales(size(1000, 500), size(1500, 750)), [1.5, 1]);
  assert.deepEqual(scales(size(800, 600), size(800, 900)), [1, 1]);
});

test('Before and After as row titles match column by column', () => {
  const before = { rowTitle: 'Before' };
  const after = { rowTitle: 'After' };
  assert.deepEqual(find([
    cell(1, 1, 'Desktop', before), cell(1, 2, 'Mobile', before), cell(2, 1, 'Desktop', after), cell(2, 2, 'Mobile', after),
  ]), [[0, 2], [1, 3]]);
});

test('column titles win over row titles that happen to contain such a word', () => {
  assert.deepEqual(find([
    cell(1, 1, 'Before', { rowTitle: 'Main menu' }), cell(1, 2, 'After', { rowTitle: 'Main menu' }),
    cell(2, 1, 'Before', { rowTitle: 'New item' }), cell(2, 2, 'After', { rowTitle: 'New item' }),
  ]), [[0, 1], [2, 3]]);
});

test('headings or alt texts outside tables', () => {
  assert.deepEqual(find([loose('Before'), loose('After')]), [[0, 1]]);
  assert.deepEqual(find([loose('UI', 'before'), loose('UI', 'after')]), [[0, 1]]);
  assert.deepEqual(find([loose('Before'), loose('Before'), loose('After'), loose('After')]), [[0, 2], [1, 3]]);
});

test('no guessing when it does not add up', () => {
  assert.deepEqual(find([loose('Before'), loose('Before'), loose('After')]), []);
  assert.deepEqual(find([loose('Before', '', 1), loose('After', '', 2)]), []);
  assert.deepEqual(find([loose('Before and after'), loose('Before and after')]), []);
  assert.deepEqual(find([loose(''), loose('')]), []);
  assert.deepEqual(find([]), []);
});
