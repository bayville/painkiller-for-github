'use strict';

BetterGitHub.register({
  id: 'lightbox',
  title: 'Image lightbox',
  description: 'Opens images fullscreen instead of in a new tab. Arrow keys move, Z zooms, O opens the original, Esc closes.',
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
    .nav[hidden], .single .nav, .single .count { display: none; }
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
    const cell = link.closest('td');
    const column = cell?.closest('table')?.tHead?.rows[0]?.cells[cell.cellIndex]?.textContent.trim();
    if (column) return usefulAlt && usefulAlt !== column ? `${column} – ${usefulAlt}` : column;
    if (usefulAlt) return usefulAlt;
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

  let ui = null;
  let pageOverflow = '';
  let items = [];
  let index = 0;
  let startIndex = 0;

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
    const error = element('p', { className: 'error' }, "Couldn't load this image. Reload the page and try again.");
    const stage = element('div', { className: 'stage', tabIndex: -1 }, error);
    const prev = button('nav prev', 'Previous (←)', '‹', () => step(-1));
    const next = button('nav next', 'Next (→)', '›', () => step(1));
    const dialog = element('dialog', { className: settings.background },
      element('header', {}, count, caption, original, button('close', 'Close (Esc)', '✕', close)),
      element('main', {}, stage, prev, next));
    dialog.setAttribute('aria-label', 'Image viewer');
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
    root.append(dialog);

    ui = { host, dialog, stage, count, caption, original, prev, next, img: null };
    addPointerHandling(stage);
  }

  function addPointerHandling(stage) {
    let drag = null;
    let dragged = false;
    stage.addEventListener('pointerdown', (event) => {
      dragged = false;
      if (event.button || event.pointerType !== 'mouse' || event.target !== ui.img || !stage.classList.contains('zoomed')) return;
      event.preventDefault();
      drag = { x: event.clientX, y: event.clientY, left: stage.scrollLeft, top: stage.scrollTop };
    });
    window.addEventListener('pointermove', (event) => {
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

  function step(by) {
    const next = index + by;
    if (settings.loop || items[next]) show((next + items.length) % items.length);
  }

  function show(next) {
    index = next;
    const item = items[index];
    // A new element per image, so the previous one never lingers under the new caption.
    const img = element('img', { alt: item.caption, draggable: false });
    let retry = imageSource.freshUrl(item.src);
    img.addEventListener('error', () => {
      if (retry) {
        img.src = retry;
        retry = null;
      } else if (ui.img === img) {
        ui.stage.classList.add('failed');
      }
    });
    ui.img?.remove();
    ui.img = img;
    resetZoom();
    ui.stage.classList.remove('failed');
    ui.stage.append(img);
    img.src = item.src;
    ui.count.textContent = `${index + 1} / ${items.length}`;
    ui.caption.textContent = item.caption;
    ui.original.href = imageSource.freshUrl(item.src) || item.link.href;
    ui.prev.hidden = !settings.loop && index === 0;
    ui.next.hidden = !settings.loop && index === items.length - 1;
    for (const offset of [1, -1]) {
      new Image().src = items[(index + offset + items.length) % items.length].src;
    }
  }

  function open(link) {
    if (!ui) build();
    items = collect(link);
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
    ui.img?.remove();
    ui.img = null;
    items = [];
  }

  const KEYS = {
    ArrowRight: () => step(1),
    ArrowDown: () => step(1),
    ArrowLeft: () => step(-1),
    ArrowUp: () => step(-1),
    Home: () => show(0),
    End: () => show(items.length - 1),
    Escape: close,
    z: () => toggleZoom(),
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

  window.addEventListener('popstate', close, { signal });
  signal.addEventListener('abort', close);
});
