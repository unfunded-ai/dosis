dosis bell · open code
The small reminder bell behind Dosis as a download (unfunded.ai/dosis/app/).

What it does: once a phone has switched reminders on, the bell is told WHEN that phone's reminders are due and
whether today's are ticked, so it can ring the phone while Dosis is closed. It is never told a name, a medicine,
a dose or a reading: strip.js throws everything else away, on the phone before sending and again in the bell before keeping.

Files: bell.js (the bell), strip.js (what the bell may know), logic.js (the same reminder rules the app uses),
webpush.js (how a phone is rung), wrangler.toml (its settings on Cloudflare).

Limits on the free plan: about 15 phones are rung per minute. In a busy minute a reminder can come a few minutes late.
A phone that has not opened Dosis for 120 days is forgotten.

To run your own: a free Cloudflare account, then "npx wrangler deploy" in this folder after changing the name, the
address under routes and the database name in wrangler.toml. Never delete the bell's database: its reminder key
lives there, and every phone is tied to that key.
