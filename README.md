# Better GitHub

A browser extension that fixes things about GitHub. Works in Chrome and other Chromium browsers.
Click the toolbar icon to switch features on and off. Changes apply to open tabs at once and are
kept in `chrome.storage.local`.

Install: load this folder as an unpacked extension. No build step.

Some features are adapted from Refined GitHub. Its licence is in `LICENSES.md`, and has to stay with the code.

## Add a feature

1. Create `features/my-feature.js`:

   ```js
   'use strict';

   BetterGitHub.register({
     id: 'my-feature', // prefix of its stored settings, so don't change it later
     title: 'My feature',
     description: 'One line shown in the popup.',
     // enabled: false, // to ship it switched off
     settings: [
       { name: 'loud', label: 'Be loud', default: false },
       { name: 'size', label: 'Size', default: 'm', options: [
         { value: 's', label: 'Small' },
         { value: 'm', label: 'Medium' },
       ] },
     ],
   }, ({ settings, signal }) => {
     // Runs on the page while the feature is on.
     document.addEventListener('click', () => console.log(settings.size), { signal });
     signal.addEventListener('abort', () => { /* remove anything you added to the page */ });
   });
   ```

2. Add the file to `content_scripts[0].js` in `manifest.json`, before `main.js`.
3. Reload the extension, then the GitHub tab.

The popup draws the switch and settings from that declaration. A feature is stopped (`signal` aborts)
when it is switched off, and stopped and started again when one of its settings changes.

`lib/page.js` has what most features need: `page.addStyle(css, signal)`, and `page.watch(update, signal)`
to run something whenever GitHub changes the page.

Logic worth testing goes in `lib/` (listed before the feature in the manifest). Run the tests with
`node --test`.

- Code runs at `document_start`, before the page has a body.
- GitHub navigates without reloading, so listen on `document` or `window` rather than on elements.
