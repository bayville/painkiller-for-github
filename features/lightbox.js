'use strict';

BetterGitHub.register({
  id: 'lightbox',
  title: 'Image lightbox',
  description: 'Opens images fullscreen instead of in a new tab. Arrow keys move, Z zooms, C compares before and after, O opens the original, Esc closes.',
  settings: [
    { name: 'loop', label: 'Go from the last image to the first', default: true },
    { name: 'follow', label: 'Scroll to the last viewed image on close', default: true },
    {
      name: 'background', label: 'Behind transparent images', default: 'white', options: [
        { value: 'white', label: 'White' },
        { value: 'dark', label: 'Dark' },
        { value: 'checkerboard', label: 'Checkerboard' },
      ],
    },
    {
      name: 'compare', label: 'Compare before and after by', default: 'swipe', options: [
        { value: 'swipe', label: 'Swipe' },
        { value: 'overlay', label: 'Overlay' },
      ],
    },
  ],
}, ({ settings, signal }) => {
  const MIN_GALLERY_HEIGHT = 32; // keeps README badges out of the gallery

  const CSS = `
    dialog {
      position: fixed; inset: 0; width: 100vw; height: 100vh; height: 100dvh;
      max-width: none; max-height: none; margin: 0; padding: 0; border: 0;
      background: rgb(13 17 23 / .95); color: #e6edf3; overflow: hidden;
      font: 14px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    dialog[open] { display: grid; grid-template-rows: auto minmax(0, 1fr); }
    dialog::backdrop { background: transparent; }
    header { display: flex; align-items: center; gap: 12px; padding: 8px 12px 8px 20px; }
    .count { color: #9198a1; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .caption { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    button, a {
      display: grid; place-items: center; min-width: 36px; height: 36px; padding: 0 10px;
      box-sizing: border-box; border: 0; border-radius: 6px; background: transparent;
      color: inherit; font: inherit; text-decoration: none; cursor: pointer;
    }
    button:hover, a:hover { background: rgb(255 255 255 / .12); }
    button:focus-visible, a:focus-visible { outline: 2px solid #4493f8; outline-offset: -2px; }
    main { position: relative; min-height: 0; }
    .stage { position: absolute; inset: 0; display: flex; overflow: auto; outline: 0; }
    .stage:not(.zoomed) { padding: 0 64px 24px; }
    .stage img { margin: auto; flex: none; cursor: zoom-in; }
    .white img { background: #fff; }
    .dark img { background: #0d1117; }
    .checkerboard img { background: repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 0 0 / 20px 20px; }
    .stage:not(.zoomed) img { max-width: 100%; max-height: 100%; object-fit: contain; }
    .stage.zoomed img { cursor: grab; }
    .stage.dragging img { cursor: grabbing; }
    .stage.failed img { display: none; }
    .error { display: none; margin: auto; }
    .stage.failed .error { display: block; }
    .nav { position: absolute; top: 50%; translate: 0 -50%; width: 48px; height: 72px; font-size: 32px; background: rgb(13 17 23 / .6); }
    .nav:hover { background: rgb(13 17 23 / .85); }
    .prev { left: 8px; }
    .next { right: 8px; }
    .single .nav, .single .count { display: none; }

    [hidden] { display: none !important; }
    [aria-pressed="true"] { background: rgb(255 255 255 / .2); }
    .views { display: flex; align-items: center; gap: 4px; }
    input { width: 140px; accent-color: #4493f8; }
    .compare {
      position: relative; flex: none; margin: auto; overflow: hidden;
      cursor: ew-resize; touch-action: none; user-select: none;
    }
    .stage .compare img {
      position: absolute; inset: 0 auto auto 0; max-width: none; max-height: none; margin: 0;
      cursor: inherit; pointer-events: none;
    }
    .stage.failed .compare { display: none; }
    .half { position: absolute; inset: 0; pointer-events: none; }
    .swipe .before { clip-path: inset(0 calc(100% - var(--mix)) 0 0); }
    .swipe .after { clip-path: inset(0 0 0 var(--mix)); }
    .overlay .after { opacity: var(--mix); }
    .divider { position: absolute; inset: 0 auto 0 var(--mix); width: 2px; translate: -1px 0; background: #4493f8; }
    .overlay .divider { display: none; }
    .side { position: absolute; top: 8px; padding: 2px 8px; border-radius: 6px; background: rgb(13 17 23 / .8); }
    .left { left: 8px; }
    .right { right: 8px; }
  `;

  /** Null when the link leads somewhere other than an image. */
  function toItem(link) {
    const img = link.querySelector('img');
    if (!img) return null;
    const src = imageSource.resolve(link.href, img.currentSrc || img.src, [img.src, img.dataset.canonicalSrc]);
    return src && { link, src, caption: captionFor(link, img) };
  }

  function captionFor(link, img) {
    const alt = (img.alt || '').trim();
    const usefulAlt = /^(image|img|screenshot|bild)?$/i.test(alt) ? '' : alt;
    // Before/after tables put the real title in the column heading.
    const column = columnTitle(link.closest('td, th'));
    if (column) return usefulAlt && usefulAlt !== column ? `${column} – ${usefulAlt}` : column;
    return usefulAlt || nearestHeading(link);
  }

  /** Text at the top of the column, also when the table doesn't mark its first row as headings. */
  function columnTitle(cell) {
    const top = cell?.closest('table').rows[0].cells[cell.cellIndex];
    return !top || top === cell ? '' : top.textContent.trim();
  }

  function nearestHeading(link) {
    const headings = link.closest('.markdown-body')?.querySelectorAll('h1,h2,h3,h4,h5,h6') || [];
    let nearest = '';
    for (const heading of headings) {
      if (!(heading.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
      nearest = heading.textContent.trim();
    }
    return nearest;
  }

  function collect(clicked) {
    const items = [];
    for (const link of clicked.getRootNode().querySelectorAll('a[href]')) {
      if (link !== clicked) {
        const img = link.querySelector('img');
        // Hidden: the spare copy GitHub keeps for animated GIFs and dark/light pairs.
        if (!img || !(img.offsetHeight || link.offsetHeight)) continue;
        // Only a loaded image can be judged by size; an expired or lazy one collapses to its alt text.
        if (img.naturalWidth && Math.max(img.offsetHeight, link.offsetHeight) < MIN_GALLERY_HEIGHT) continue;
      }
      const item = toItem(link);
      if (item) items.push(item);
    }
    return items;
  }

  /** Tells imagePairs where on the page each image sits. */
  function findPairs() {
    const ids = new Map();
    const id = (node) => {
      if (!node) return null;
      if (!ids.has(node)) ids.set(node, ids.size);
      return ids.get(node);
    };
    const perCell = new Map();
    return imagePairs.find(items.map(({ link }) => {
      const cell = link.closest('td, th');
      const row = cell?.parentElement;
      const nth = perCell.get(cell) ?? 0;
      perCell.set(cell, nth + 1);
      return {
        body: id(link.closest('.markdown-body')),
        table: id(cell?.closest('table')),
        row: id(row),
        cell: cell?.cellIndex ?? null,
        nth,
        column: columnTitle(cell),
        rowTitle: row && row.cells[0] !== cell ? row.cells[0].textContent.trim() : '',
        alt: link.querySelector('img').alt,
        heading: nearestHeading(link),
      };
    }));
  }

  let ui = null;
  let pageOverflow = '';
  let items = [];
  let index = 0;
  let startIndex = 0;
  let pairs = []; // [[before, after], …], indexes into items
  let comparing = null; // the pair on show, null when it is a single image
  let view = settings.compare;
  let mix = 50; // percent: where the divider is, or how much of the after image shows

  function element(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  function build() {
    const host = document.createElement('github-lightbox');
    const root = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];

    const button = (className, label, text, onclick) => {
      const node = element('button', { type: 'button', className, title: label, onclick }, text);
      node.setAttribute('aria-label', label);
      return node;
    };
    const count = element('span', { className: 'count' });
    const caption = element('span', { className: 'caption' });
    const original = element('a', { target: '_blank', rel: 'noopener noreferrer', title: 'Open original in new tab (O)' }, 'Open original');
    const compare = button('', 'Compare before and after (C)', 'Compare', toggleCompare);
    const swipe = button('', 'Divider between the two (V)', 'Swipe', () => setView('swipe'));
    const overlay = button('', 'Fade from one to the other (V)', 'Overlay', () => setView('overlay'));
    const range = element('input', { type: 'range', min: 0, max: 100, title: 'Before to after (↑ ↓)' });
    range.setAttribute('aria-label', 'Before to after');
    range.addEventListener('input', () => setMix(range.valueAsNumber));
    const views = element('span', { className: 'views' }, range, swipe, overlay);
    const error = element('p', { className: 'error' }, "Couldn't load this image. Reload the page and try again.");
    const stage = element('div', { className: 'stage', tabIndex: -1 }, error);
    const prev = button('nav prev', 'Previous (←)', '‹', () => step(-1));
    const next = button('nav next', 'Next (→)', '›', () => step(1));
    const dialog = element('dialog', { className: settings.background },
      element('header', {}, count, caption, views, compare, original, button('close', 'Close (Esc)', '✕', close)),
      element('main', {}, stage, prev, next));
    dialog.setAttribute('aria-label', 'Image viewer');
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
    root.append(dialog);

    ui = {
      host, dialog, stage, count, caption, original, prev, next, compare, views, swipe, overlay, range,
      img: null, // the image shown, or
      box: null, // the pair being compared
    };
    addPointerHandling(stage);
  }

  function addPointerHandling(stage) {
    let drag = null;
    let dragged = false;
    stage.addEventListener('pointerdown', (event) => {
      dragged = false;
      if (comparing && !event.button && ui.box.contains(event.target)) {
        event.preventDefault();
        dragged = true; // letting go outside the images must not close the lightbox
        ui.box.setPointerCapture(event.pointerId);
        mixAt(event);
        return;
      }
      if (event.button || event.pointerType !== 'mouse' || event.target !== ui.img || !stage.classList.contains('zoomed')) return;
      event.preventDefault();
      drag = { x: event.clientX, y: event.clientY, left: stage.scrollLeft, top: stage.scrollTop };
    });
    window.addEventListener('pointermove', (event) => {
      if (ui.box?.hasPointerCapture(event.pointerId)) mixAt(event);
      if (!drag) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (Math.hypot(dx, dy) > 4) dragged = true;
      stage.classList.toggle('dragging', dragged);
      stage.scrollTo(drag.left - dx, drag.top - dy);
    }, { signal });
    const endDrag = () => { drag = null; stage.classList.remove('dragging'); };
    window.addEventListener('pointerup', endDrag, { signal });
    window.addEventListener('pointercancel', endDrag, { signal });
    stage.addEventListener('click', (event) => {
      if (dragged) return;
      if (event.target === ui.img) toggleZoom(event);
      else if (event.target === stage) close();
    });
  }

  function toggleZoom(point) {
    const { stage, img } = ui;
    if (comparing) {
      stage.classList.toggle('zoomed');
      sizeBox();
      return;
    }
    if (!img?.naturalWidth) return;
    if (stage.classList.contains('zoomed')) {
      resetZoom();
      return;
    }
    const before = img.getBoundingClientRect();
    const x = point ? (point.clientX - before.left) / before.width : 0.5;
    const y = point ? (point.clientY - before.top) / before.height : 0.5;
    // Actual size, or double when the image already fits at actual size.
    const width = img.naturalWidth > before.width * 1.1 ? img.naturalWidth : before.width * 2;
    stage.classList.add('zoomed');
    img.style.width = `${width}px`;
    const after = img.getBoundingClientRect();
    const view = stage.getBoundingClientRect();
    stage.scrollBy(
      after.left + x * after.width - (point ? point.clientX : view.left + view.width / 2),
      after.top + y * after.height - (point ? point.clientY : view.top + view.height / 2));
  }

  function resetZoom() {
    ui.stage.classList.remove('zoomed', 'dragging');
    if (ui.img) ui.img.style.width = '';
  }

  /** Steps go from pair to pair while comparing, otherwise from image to image. */
  function step(by) {
    const list = comparing ? pairs : items;
    const next = (comparing ? pairs.indexOf(comparing) : index) + by;
    if (settings.loop || list[next]) goTo((next + list.length) % list.length);
  }

  function goTo(next) {
    if (comparing) showPair(pairs[next]);
    else show(next);
  }

  /** A new element per image, so the previous one never lingers under the new caption. */
  function loadImage(item, onload) {
    const img = element('img', { alt: item.caption, draggable: false });
    let retry = imageSource.freshUrl(item.src);
    img.addEventListener('error', () => {
      if (retry) {
        img.src = retry;
        retry = null;
      } else if (ui.stage.contains(img)) {
        ui.stage.classList.add('failed');
      }
    });
    if (onload) img.addEventListener('load', onload);
    img.src = item.src;
    return img;
  }

  function clearStage() {
    resetZoom();
    ui.stage.classList.remove('failed');
    ui.img?.remove();
    ui.box?.remove();
    ui.img = null;
    ui.box = null;
    comparing = null;
  }

  function updateHeader(place, total, caption) {
    ui.count.textContent = `${comparing ? 'Pair ' : ''}${place + 1} / ${total}`;
    ui.caption.textContent = caption;
    ui.original.href = imageSource.freshUrl(items[index].src) || items[index].link.href;
    ui.prev.hidden = total < 2 || (!settings.loop && place === 0);
    ui.next.hidden = total < 2 || (!settings.loop && place === total - 1);
    ui.compare.hidden = !pairs.some((pair) => pair.includes(index));
    ui.compare.setAttribute('aria-pressed', Boolean(comparing));
    ui.views.hidden = !comparing;
  }

  function toggleCompare() {
    if (comparing) {
      show(index);
      return;
    }
    const pair = pairs.find((candidate) => candidate.includes(index));
    if (pair) showPair(pair);
  }

  function showPair(pair) {
    clearStage();
    comparing = pair;
    if (!pair.includes(index)) [index] = pair;
    const [before, after] = pair.map((i) => items[i]);
    ui.box = element('div', { className: 'compare' },
      // Each in a frame as large as the box, so the divider cuts both at the same place.
      element('div', { className: 'half before' }, loadImage(before, sizeBox)),
      element('div', { className: 'half after' }, loadImage(after, sizeBox)),
      element('div', { className: 'divider' }),
      element('span', { className: 'side left' }, 'Before'),
      element('span', { className: 'side right' }, 'After'));
    ui.stage.append(ui.box);
    setView(view);
    setMix(50);
    updateHeader(pairs.indexOf(pair), pairs.length,
      before.caption === after.caption ? before.caption : `${before.caption} ↔ ${after.caption}`);
  }

  /** Fits the pair in the window, or shows it large when zoomed. Runs once both images are loaded. */
  function sizeBox() {
    const { stage, box } = ui;
    const images = box ? [...box.querySelectorAll('img')] : [];
    if (!images.length || images.some((img) => !img.naturalWidth)) return;
    const natural = images.map((img) => ({ width: img.naturalWidth, height: img.naturalHeight }));
    const scales = imagePairs.scales(...natural);
    const sizes = natural.map(({ width, height }, i) => ({ width: width * scales[i], height: height * scales[i] }));
    const width = Math.max(...sizes.map((size) => size.width));
    const height = Math.max(...sizes.map((size) => size.height));
    // Room for the arrows at the sides and the padding below.
    const fit = Math.min(1, (ui.dialog.clientWidth - 128) / width, (stage.offsetHeight - 24) / height);
    const zoomed = fit < 0.9 ? 1 : fit * 2;
    const scale = stage.classList.contains('zoomed') ? zoomed : fit;
    box.style.width = `${width * scale}px`;
    box.style.height = `${height * scale}px`;
    images.forEach((img, i) => { img.style.width = `${sizes[i].width * scale}px`; });
  }

  function setView(next) {
    view = next;
    for (const name of ['swipe', 'overlay']) {
      ui.box?.classList.toggle(name, name === view);
      ui[name].setAttribute('aria-pressed', name === view);
    }
    ui.range.hidden = view !== 'overlay'; // the divider does the same job in the other view
  }

  function setMix(next) {
    mix = Math.min(100, Math.max(0, next));
    ui.box?.style.setProperty('--mix', `${mix}%`);
    ui.range.value = mix;
  }

  /** Moves the divider, or the fade, to the pointer. */
  function mixAt(event) {
    const bounds = ui.box.getBoundingClientRect();
    setMix(((event.clientX - bounds.left) / bounds.width) * 100);
  }

  function show(next) {
    clearStage();
    index = next;
    ui.img = loadImage(items[index]);
    ui.stage.append(ui.img);
    updateHeader(index, items.length, items[index].caption);
    for (const offset of [1, -1]) {
      new Image().src = items[(index + offset + items.length) % items.length].src;
    }
  }

  function open(link) {
    if (!ui) build();
    items = collect(link);
    pairs = findPairs();
    startIndex = Math.max(0, items.findIndex((item) => item.link === link));
    ui.dialog.classList.toggle('single', items.length === 1);
    // Outside <body>, which GitHub swaps out when it navigates.
    document.documentElement.append(ui.host);
    // Wheel, Space and Page Down would otherwise scroll the page behind.
    pageOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    ui.dialog.showModal();
    ui.stage.focus();
    show(startIndex);
  }

  const isOpen = () => Boolean(ui?.dialog.open);

  function close() {
    if (!isOpen()) return;
    ui.dialog.close();
    ui.host.remove();
    document.documentElement.style.overflow = pageOverflow;
    if (settings.follow && index !== startIndex) items[index].link.scrollIntoView({ block: 'center' });
    clearStage();
    items = [];
    pairs = [];
  }

  const KEYS = {
    ArrowRight: () => step(1),
    ArrowDown: () => (comparing ? setMix(mix - 5) : step(1)),
    ArrowLeft: () => step(-1),
    ArrowUp: () => (comparing ? setMix(mix + 5) : step(-1)),
    Home: () => goTo(0),
    End: () => goTo((comparing ? pairs : items).length - 1),
    Escape: close,
    z: () => toggleZoom(),
    c: () => toggleCompare(),
    v: () => { if (comparing) setView(view === 'swipe' ? 'overlay' : 'swipe'); },
    o: () => ui.original.click(),
  };

  window.addEventListener('click', (event) => {
    if (isOpen() || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const path = event.composedPath();
    // The play/pause button on a GIF is not a request to open it.
    if (path.some((node) => node.localName === 'button')) return;
    const link = path.find((node) => node.localName === 'a' && node.href);
    if (!link || !toItem(link)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    open(link);
  }, { capture: true, signal });

  window.addEventListener('keydown', (event) => {
    if (!isOpen()) return;
    event.stopImmediatePropagation(); // GitHub's own shortcuts stay quiet behind the lightbox
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const action = KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }, { capture: true, signal });

  window.addEventListener('resize', () => { if (comparing) sizeBox(); }, { signal });
  window.addEventListener('popstate', close, { signal });
  signal.addEventListener('abort', close);
});
