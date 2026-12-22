<p align="center"><img src="docs/today.webp" alt="Dosis today: a countdown to the next shot and today's tablets" width="260"></p>

<h1 align="center">Dosis</h1>

<p align="center"><b>Every pill, every shot and every blood test, on one phone.</b></p>

<p align="center"><a href="https://unfunded.ai/dosis/"><b>unfunded.ai/dosis</b></a> · <a href="https://unfunded.ai/dosis/try/">Try the real app</a> · <a href="https://unfunded.ai/dosis/setup/">Set it up, step by step</a> · iPhone and Android</p>

---

Tablets morning and night, a shot every few days, doses that change, and lab results full of numbers nobody explains. It is easy to miss a dose, hard to remember when you last took something, and harder still to know if your health is moving the right way.

**Dosis is a medicine reminder and a health record in one.** It reminds you until each dose is done and keeps a calendar of everything you took. Every blood test becomes a gauge that says normal, watch or act on, with a plain-words summary and your next steps. At the doctor, one page lists everything you take.

No account with us, no ads, no app store. It lives on your phone's Home Screen. Take the download and everything you enter stays on your phone, or run your own copy on your own free Cloudflare account.

<table><tr><td align="center" width="25%"><img src="docs/today.webp" alt="Today" width="200"><br><sub>Today at a glance</sub></td><td align="center" width="25%"><img src="docs/calendar.webp" alt="Calendar" width="200"><br><sub>A calendar that remembers</sub></td><td align="center" width="25%"><img src="docs/doctor.webp" alt="For your doctor" width="200"><br><sub>Show my doctor</sub></td></tr></table>

## What it does

- **Every pill. Every shot.** Injections and tablets, each with its own dose, unit and days. Once a day, twice a week, every few days, or for a set number of days.
- **It won't let you forget, or nag you.** A reminder at the right time, and once more an hour later if it is still not done. Tick it off and the reminders stop. Things due at the same time share one reminder. Or push it: after dinner, at bedtime, in an hour.
- **Today at a glance.** All of today's shots in the black card at the top, with a live countdown to the next one. Today's tablets by moment of the day, one tap to log.
- **Ask dosis.** Tap the sparkle at the top and type a change in plain words, like “Move my Monday injection to Tuesday” or “I weighed 180 this morning”. Dosis shows what it understood, old value and new, and saves only after your yes. It runs on Cloudflare's own AI in your account and stops by itself before the free daily allowance is used up, so it never costs money.
- **Your body on one page.** Every blood test as a gauge with a verdict and a trend line, grouped into heart, sugar, kidneys and blood.
- **A health summary in plain words.** A score, what is going well, what to keep an eye on, and your next three moves.
- **Blood pressure and weight.** Log in seconds, see the trend over 1, 3, 6 or 12 months. BMI included.
- **Show my doctor.** Your current medicines on one clean page, ready to share as a PDF.
- **Swipe through your days.** Swipe left for tomorrow, right for yesterday, on the front page and on Tablets. Tap Today to come back.
- **A backup file you keep.** Save backup in Settings makes one file with everything in it. On an iPhone it goes to iCloud Drive, on other phones wherever you keep things safe. Restore from backup brings it all back on a new phone. Dosis reminds you every two weeks.
- **Private by design.** The lock screen never shows what you take, just "Your 18:00 reminder". Each phone has its own private key: no passwords, no logins. A backup every day in your own account, kept for 90 days.

Not medical advice. Dosis reminds you and keeps the record. Your doctor decides.

## Two ways to use Dosis

**The download.** Open [unfunded.ai/dosis/app](https://unfunded.ai/dosis/app/) on your phone and add it to your Home Screen. There is nothing to set up. Everything you enter stays on your phone. So that the phone can ring while Dosis is closed, a small reminder bell is told when your reminders are due and whether today's are ticked, never a name, a medicine, a dose or a reading. The download has no Ask dosis. Its files are in [`download/`](download/) and the bell is in [`bell/`](bell/).

**Your own server.** Your own copy on your own free Cloudflare account, with Ask dosis. The rest of this page is about that.

## What your own server needs

- An iPhone or an Android phone
- A free [Cloudflare](https://dash.cloudflare.com/sign-up) account, where your own copy runs
- A free [GitHub](https://github.com/signup) account, which holds your copy of the code

**The easy way:** the plain-words guide at [unfunded.ai/dosis/setup](https://unfunded.ai/dosis/setup/). Or let Claude on your computer do it for you: the guide shows how.

## Set it up

### Step 1 · Put Dosis on Cloudflare

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/unfunded-ai/dosis)

Press the button and follow Cloudflare's steps. It copies Dosis into your GitHub, builds it and puts your copy online. There is nothing to type and no key to make: Dosis makes its own reminder keys the first time it runs and keeps them in its own database.

When it is done you get an address like `https://dosis.yourname.workers.dev`.

<details><summary>Or do it by hand, from a computer with <a href="https://nodejs.org">Node.js</a></summary>

Open a terminal in this folder.

1. `npx wrangler login` · a browser window opens. Sign in and press Allow.
2. `npx wrangler deploy` · builds the app (it runs `node tools/build2.mjs` by itself) and puts it online. The worker is called `dosis` and its database `dosis-data`. Recent versions of Wrangler create the database for you. If yours does not, run `npx wrangler d1 create dosis-data`, copy the `database_id` it prints into `wrangler.toml` under `database_name`, and deploy again.

Want to bring your own reminder keys? Run `node tools/keys.mjs`, then `npx wrangler secret put VAPID_PUBLIC` and `npx wrangler secret put VAPID_PRIVATE` (paste everything between the quotes after `"VAPID_PRIVATE":`, without the backslashes, so it starts with `{"kty"`). Keys set this way are used instead of the ones Dosis makes. Do this before the first phone turns reminders on, not after: a phone only listens to the key it first met.

Optional: `npx wrangler secret put CONTACT_EMAIL` with an email address of yours. The phone's push service can use it to reach you if something goes wrong.

</details>

### Step 2 · On your phone

1. **Open it on your phone.** Cloudflare shows your address, like `https://dosis.yourname.workers.dev`. Open it in Safari, Chrome or Firefox. Easiest: email the address to yourself and tap it on the phone.

2. **Put it on your Home Screen.**
   - iPhone: tap Share, then Add to Home Screen. On iPhone, reminders only work when you open Dosis from its Home Screen icon.
   - Android: tap the three dots, then Add to Home screen or Install app.

3. **Turn on reminders.** Open Dosis from the Home Screen. When it asks to send notifications, tap Allow.

4. **Add your first medicine.** Name, dose and when you take it. Dosis reminds you from then on.

## Update to a new version

If you used the button: Cloudflare rebuilds your Dosis every time your own copy on GitHub changes. Put the new files there (upload them on github.com, or let Claude do it) and the new version goes online by itself.

By hand: get the new version of this folder (download it again from GitHub, or `git pull`), then run `npx wrangler deploy`.

Your medicines, history and keys stay where they are. The app on your phone picks up the new version the next time you open it. The AI setting for ask dosis is already in `wrangler.toml`, so there is nothing extra to do.

## How it is built

- `public/` is the app on the phone (plain HTML, CSS and JavaScript).
- `src/` is the Cloudflare Worker: it keeps your list in D1 and sends the reminders every minute (`webpush.js`). `assistant.js` is the ask dosis part on the server, built with Llama (Meta's Llama 3.3, on Cloudflare's AI in your account); `public/talk.js` checks every change it proposes before it is shown to you.
- `tools/build2.mjs` makes the `dist` folder that goes to Cloudflare. It runs by itself before every deploy (`[build]` in `wrangler.toml`). `tools/keys.mjs` is only for bringing your own reminder keys.

---

<p align="center"><a href="https://unfunded.ai/dosis/"><b>unfunded.ai/dosis</b></a> · <a href="https://unfunded.ai/apps/">All the apps</a> · <a href="https://unfunded.ai/journal/">Journal</a> · <a href="LICENSE">License</a></p>

<p align="center">Free for personal use (PolyForm Noncommercial 1.0.0): read it, change it, share it, just don't sell it.<br>Made at <a href="https://unfunded.ai"><b>unfunded.ai</b></a>. Real software by one person. AI writes the code: <a href="https://unfunded.ai/about/">how it is made</a>.</p>
