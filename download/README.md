# Dosis as a download

This folder holds the few extra files that turn Dosis into a download: the version at [unfunded.ai/dosis/app](https://unfunded.ai/dosis/app/), which you add to your Home Screen with nothing to set up.

How it is put together: these files sit in one folder together with `app.js`, `app.css`, `info.js` and `talk.js` from [`public/`](../public/) and `logic.js` from [`src/`](../src/). The app itself is not changed.

- `local.js` is loaded before the app. It answers the app's calls itself: the list is kept in the phone's own storage, Ask dosis is switched off, and only the reminder calls go out, to the bell.
- `strip.js` decides what the bell may be told: when reminders are due and whether they are ticked. Nothing else. The bell runs the same file again before it keeps anything.
- `sw.js` shows the reminders and keeps the app working without internet.
- `index.html` and `manifest.webmanifest` are the start page and the Home Screen details. No counting script, and a strict security line.

The bell itself is in [`bell/`](../bell/).
