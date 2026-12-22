'use strict';

/** Runs the enabled features on the page and restarts them when their settings change. */
(() => {
  const running = new Map();

  async function restart(feature) {
    running.get(feature)?.abort();
    const controller = new AbortController();
    running.set(feature, controller);
    try {
      const settings = await BetterGitHub.load(feature);
      // A newer change may have restarted it while this one was loading.
      if (settings.enabled && !controller.signal.aborted) {
        feature.start({ settings, signal: controller.signal });
      }
    } catch (error) {
      // One broken feature must not take the others down, or stay half started.
      controller.abort();
      console.error(`Better GitHub: "${feature.id}" failed to start`, error);
    }
  }

  BetterGitHub.features.forEach(restart);
  BetterGitHub.onChange(restart);
})();
