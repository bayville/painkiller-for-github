# Painkiller for GitHub

A browser extension that fixes things about GitHub. Works in Chrome and other Chromium browsers.
Click the toolbar icon to switch features on and off. Changes apply to open tabs at once and are
kept in `chrome.storage.local`.

Not affiliated with, or endorsed by, GitHub.

## Install

1. Download or clone this repository.
2. Open `chrome://extensions` and switch on **Developer mode**.
3. Choose **Load unpacked** and pick the folder.

There is no build step. After updating the files, reload the extension on that page, then your GitHub tabs.

## Features

All are on by default.

### Image lightbox

Click an image to open it fullscreen instead of in a new tab, and step through the others on the page.

- **Compare before and after:** press `C` on an image that has a counterpart, such as the two columns of
  a before/after table. Drag the divider, or fade from one to the other.
- **Settings:** go from the last image to the first, scroll to the last viewed image on close, the
  background behind transparent images, and whether comparing starts with the divider or the fade.

| Key | Does |
|---|---|
| `←` `→` | Previous and next image, or pair while comparing |
| `Home` `End` | First and last |
| `Z` or click | Zoom. Drag to move around |
| `C` | Compare before and after |
| `V` | Switch between divider and fade |
| `↑` `↓` | Move the divider or the fade while comparing |
| `O` | Open the original in a new tab |
| `Esc` | Close |

### Group stacks

Keeps the pull requests of a stack together in pull request lists, first one to merge on top, joined by
a line. The arrow to the left collapses the stack. Only pull requests on the same page of the list are grouped.

- **Setting:** start collapsed.

### Viewed files

In a pull request's files:

- Viewed files are dimmed in the file tree (can be switched off in the settings).
- Shift-click "Viewed" to mark, or unmark, every file since your last click. In very large pull requests
  this only reaches the files GitHub has loaded.
- Click the progress count to jump to the next unviewed file.

### Re-run buttons

On a workflow run, shows "Re-run failed jobs" and "Re-run all jobs" as buttons instead of in a menu.
GitHub still asks before it runs them.

### Unfinished comments

Puts ✏️ in the title of a tab you leave with a comment you haven't sent.

Viewed files, re-run buttons and unfinished comments are adapted from
[Refined GitHub](https://github.com/refined-github/refined-github). Its licence is in `LICENSES.md`, and
has to stay with the code.

## Add a feature

1. Create `features/my-feature.js`:

   ```js
   'use strict';

   Painkiller.register({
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

## Licence

MIT, see `LICENSE`. `LICENSES.md` has the notice for the parts adapted from Refined GitHub.
GitHub is a trademark of GitHub, Inc.
