# Next update for Dosis

These changes are planned. Nothing under 1 and 2 is built yet.

## 1. Claude adding lab results to the Body page

Claude can already write new lab results into your own copy: the numbers on the Body page and a fresh health summary. This needs a proper guide for people who run their own copy:

- Write the steps in the README: Claude reads the results you show it, adds each number to the matching Body tile, and only then rewrites the summary.
- Before Claude saves anything, it checks which database the `dosis` Worker is actually using (Cloudflare, Worker settings, D1 binding). If you ever moved Dosis to a new database, the old one is no longer read, and anything saved there will not show up.
- Claude saves only to your own phone's row and sets `savedAt` to the current time, so your phone takes the new data.

## 2. New data should show up without closing the app

Today the phone only picks up changes made on the server (for example by Claude) when Dosis is closed and opened again. The next version should check for newer data while it is open too, and refresh the screen when there is some.

## Done 20 December 2026

- The "ask dosis" window: type a change in plain words, check it, then save.
- All of the day's injections together in the black card on the front page.
- Fewer reminders: one at the time and one an hour later, then it stops. Anything ticked off is never reminded again, and things due at the same time share one reminder.

## Done 21 December 2026

- Swipe left and right between days on the front page and on Tablets.
- Backup: Save backup and Restore from backup in Settings, and a reminder every two weeks.
- The one-button install works: the app builds itself before each deploy, and makes its own reminder keys the first time it runs.
- The download: Dosis without a server of your own, at unfunded.ai/dosis/app. Its extra files are in `download/`, the reminder bell in `bell/`.
- Restore from backup refuses a damaged file, warns when a file holds less than the phone, and says it cannot be undone.
