import assert from 'node:assert/strict';
import test from 'node:test';
import '../lib/image-source.js';

const { resolve, freshUrl } = globalThis.imageSource;
const A = 'fd0fc972-c7df-42cc-b025-35deb408c0b6';
const B = '8ef8e4e3-2cef-4e6e-9a40-927000000000';
const signed = (id, jwt = 'x', type = 'png') => `https://private-user-images.githubusercontent.com/1/2-${id}.${type}?jwt=${jwt}`;
const camo = 'https://camo.githubusercontent.com/abc/def';

test('links that open the image shown', () => {
  assert.equal(resolve(signed(A), signed(A)), signed(A));
  assert.equal(resolve(signed(A, 'old'), signed(A, 'new')), signed(A, 'new'));
  assert.equal(resolve(`https://github.com/user-attachments/assets/${A}`, signed(A)), signed(A));
  assert.equal(resolve(camo, camo), camo);
  assert.equal(resolve('https://x.dev/a.png', camo, ['https://x.dev/a.png']), camo);
  const raw = 'https://github.com/o/r/raw/main/a.png';
  assert.equal(resolve('https://github.com/o/r/blob/main/a.png', raw), raw);
});

test('thumbnails show the GitHub-hosted image they link to', () => {
  assert.equal(resolve(signed(B), signed(A)), signed(B));
  assert.equal(resolve('https://github.com/o/r/blob/main/full.png', camo), 'https://github.com/o/r/raw/main/full.png');
  assert.equal(resolve('https://raw.githubusercontent.com/o/r/main/full.png', camo), 'https://github.com/o/r/raw/main/full.png');
});

test('links to anything else are left alone', () => {
  for (const href of [
    'https://raw.githubusercontent.com/o/r/main/README.md',
    'https://github.com/o/r/blob/main/README.md',
    `https://github.com/user-attachments/assets/${B}`, // may be a video
    signed(B, 'x', 'mp4'),
    'https://x.dev/other.png',
    'https://github.com/o/r/actions/workflows/ci.yml/badge.svg',
    'https://charm.sh/',
    'mailto:a@b.c',
  ]) assert.equal(resolve(href, signed(A), ['https://x.dev/a.png']), null, href);
  assert.equal(resolve('https://x.dev/img?id=2', camo, ['https://x.dev/img?id=1']), null);
});

test('only signed uploads get a fresh address', () => {
  assert.equal(freshUrl(signed(A)), `https://github.com/user-attachments/assets/${A}`);
  assert.equal(freshUrl(camo), null);
});
