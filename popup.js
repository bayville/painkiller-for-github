'use strict';

/** Builds the settings from what each feature declares, so a new feature needs no change here. */
(async () => {
  const main = document.querySelector('main');

  function element(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  function toggle(checked, onchange) {
    const input = element('input', { type: 'checkbox', checked });
    input.setAttribute('role', 'switch');
    input.addEventListener('change', () => onchange(input.checked));
    return input;
  }

  function dropdown(options, value, onchange) {
    const select = element('select', {}, ...options.map((option) => new Option(option.label, option.value)));
    select.value = value;
    select.addEventListener('change', () => onchange(select.value));
    return select;
  }

  function control(feature, setting, value) {
    const save = (next) => BetterGitHub.save(feature, setting.name, next);
    return element('label', {}, setting.label,
      setting.options ? dropdown(setting.options, value, save) : toggle(value, save));
  }

  async function render(feature) {
    const values = await BetterGitHub.load(feature);
    const settings = element('div', { className: 'settings', hidden: !values.enabled },
      ...feature.settings.map((setting) => control(feature, setting, values[setting.name])));
    const enabled = toggle(values.enabled, (on) => {
      settings.hidden = !on;
      BetterGitHub.save(feature, 'enabled', on);
    });
    return element('section', {},
      element('label', {}, element('h2', {}, feature.title), enabled),
      element('p', {}, feature.description),
      ...(feature.settings.length ? [settings] : []));
  }

  // The manifest is the only list of features.
  const files = chrome.runtime.getManifest().content_scripts
    .flatMap((script) => script.js ?? [])
    .filter((file) => file.startsWith('features/'));
  await Promise.all(files.map((src) => new Promise((resolve) => {
    const onerror = () => {
      main.append(element('section', {}, `Couldn't load ${src}. Reload the extension.`));
      resolve();
    };
    const script = element('script', { src: `/${src}`, async: false, onload: resolve, onerror });
    document.head.append(script);
  })));
  main.append(...await Promise.all(BetterGitHub.features.map(render)));
})();
