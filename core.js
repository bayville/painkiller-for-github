'use strict';

/**
 * Feature registry and stored settings. Loaded both on GitHub pages and in the popup.
 * README.md shows how to add a feature.
 */
globalThis.BetterGitHub = (() => {
  const features = [];

  // One storage key per value, so two quick changes can't overwrite each other.
  const storageKey = (feature, name) => `${feature.id}.${name}`;

  /**
   * @param feature { id, title, description, enabled = true, settings = [] }
   *   A setting is { name, label, default }, plus options: [{ value, label }] for a dropdown.
   *   Without options it is an on/off switch. The name "enabled" is taken.
   * @param start ({ settings, signal }) => void. Runs on the page when the feature is on.
   *   `signal` aborts when it is switched off or a setting changes; undo everything then.
   */
  function register(feature, start) {
    features.push({ enabled: true, settings: [], ...feature, start });
  }

  /** Current values: { enabled, <setting name>: value, … } */
  async function load(feature) {
    const defaults = { [storageKey(feature, 'enabled')]: feature.enabled };
    for (const setting of feature.settings) defaults[storageKey(feature, setting.name)] = setting.default;
    const stored = await chrome.storage.local.get(defaults);
    return Object.fromEntries(
      Object.entries(stored).map(([key, value]) => [key.slice(feature.id.length + 1), value]));
  }

  function save(feature, name, value) {
    return chrome.storage.local.set({ [storageKey(feature, name)]: value });
  }

  /** Calls back with each feature whose stored values changed, in any tab or the popup. */
  function onChange(callback) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      const keys = Object.keys(changes);
      for (const feature of features) {
        if (keys.some((key) => key.startsWith(`${feature.id}.`))) callback(feature);
      }
    });
  }

  return { features, register, load, save, onChange };
})();
