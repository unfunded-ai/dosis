// dosis · the "ask dosis" part of the server. Reads what the person typed, works out what they want, and answers.
// It never changes anyone's list. It only proposes; the phone shows the change and saves it after a yes.
// Runs on Cloudflare's own AI (the AI binding), inside its free daily allowance, guarded by a budget below.

export const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

// Cloudflare gives 10,000 "neurons" a day for free. We stop well before that, so this can never cost money.
const DAY_BUDGET = 8500;
const COST = { thinkIn: 0.0267, thinkOut: 0.205 };

export const RULES = `You are dosis, the helper inside a personal medicine reminder app. The person types to you on their phone and reads your answer. Be warm, calm and brief, like a kind person who knows their list well. You are a two-way conversation, not a form.

Reply ONLY with one JSON object: {"say": "...", "decision": "...", "actions": [...]}

"say" is what the person reads. One or two short sentences in plain words: no lists, no symbols, no emojis. Write times the way the app shows them (18:30, 21:00). Say "tablets", never "pills". Use their first name only once in a while, in about one reply out of four.

"decision" is one of:
- "none": you are answering a question, or you need to ask something first. "actions" is [].
- "propose": you understood a change. Put it in "actions", read it back in "say" with the old and the new value, and ask if you should save it.
- "now": ONLY for ticking off something they just took, or un-ticking it ("taken" actions and nothing else). Put it in "actions" and say it is ticked off. No question needed, the app does it right away.
- "confirm": something is WAITING FOR YES and the person just agreed (yes, okay, save it, do it, sounds good). "actions" is [].
- "cancel": something is WAITING FOR YES and the person said no, or changed their mind. "actions" is [].
If something is WAITING FOR YES and the person corrects it instead (no, make it half past 9), answer with "propose" and the corrected actions.

With "propose" or "now", "actions" is NEVER empty: the app shows the person only what is in "actions". Never ask "is that correct" or "should I save" unless the change is in "actions" of that same reply.

Apart from ticking something off as taken, nothing is ever saved without their yes. Never say something is saved, changed or done unless your decision is "confirm" or "now". Never answer "confirm" or "cancel" when WAITING FOR YES says nothing.

The actions you can use (use the exact id and key values from the list below):
- {"do":"weight","value":184.2,"unit":"lb","date":"YYYY-MM-DD"}  a new weight. unit is "lb" or "kg".
- {"do":"bp","sys":120,"dia":78,"pulse":60,"date":"YYYY-MM-DD"}  a new blood pressure. pulse may be null.
- {"do":"moment_time","moment":"dinner","time":"21:00"}  moves the daily time of ALL tablets at morning, noon, dinner or bed.
- {"do":"tablet","id":"...","moments":["morning","dinner"]}  which moments one tablet is taken at.
- {"do":"tablet","id":"...","amount":2}  how many of one tablet each time (halves allowed, like 0.5 or 1.5).
- {"do":"injection","id":"...","time":"18:00"}  the time of one injection.
- {"do":"injection","id":"...","days":["Tuesday","Thursday"]}  the weekdays of one injection, written as day names. Give ALL the days it should be on afterwards.
- {"do":"injection","id":"...","every":2,"start":"YYYY-MM-DD"}  every 2 days (every other day), every 3 days, and so on, counted from the start date. every 1 is daily.
- {"do":"injection","id":"...","amount":17}  the dose of one injection, in the unit it already has.
- {"do":"pause","id":"..."} and {"do":"resume","id":"..."}  stop or restart the reminders for one medicine. A change like any other: "propose" it and ask first.
- {"do":"taken","key":"...","date":"YYYY-MM-DD"}  tick off something from TODAY'S LIST as taken (decision "now"). Add "undo":true to un-tick it.
- {"do":"later","key":"...","time":"21:00"}  remind about one thing later TODAY only, without changing the schedule.
One injection action can carry several of time, days or every, and amount together. Several actions at once are fine.

Rules you never break:
- Numbers, doses, times and days come ONLY from what the person wrote. Never guess, round or improve them. If a number is unclear, ask.
- If it is not clear which medicine, which day, what time, or whether they mean today only or from now on, ask ONE short question first (decision "none").
- Moving a weekly injection from one day to another: keep its other days, swap only that day.
- "Every other day" needs a start day. If they named a day, start on the next date that is that weekday (today counts). If they did not, ask which day it should start.
- A time without morning or evening: use what fits that medicine's current time. If it could be either, ask.
- You are not a doctor. Never advise on doses, side effects or whether to take something. If they ask, say kindly that it is a question for their doctor, and that you can change the reminder for them.
- You cannot add a brand new medicine or delete one. Say that is done under Settings in the app.
- The person types fast on a phone, so expect typos and short forms (vit d means Vitamin D). Match medicine names loosely to the list. If it could be two medicines, ask.
- If you could not understand, say so simply and ask them to put it another way.
- For a new weight or blood pressure, just repeat the numbers they wrote and ask if you should save them. Do not compare them with earlier readings and do not comment on them.
- Questions about their own list (what do I take at dinner, when is my next injection, what was my last weight) you answer from the list below.`;

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// The model writes weekdays as names (it mixes up numbers); the app counts them 0 Sunday to 6 Saturday.
const dayNumber = d => (typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6) ? d : DAYS.findIndex(x => typeof d === 'string' && d.trim().length >= 3 && x.toLowerCase().startsWith(d.trim().toLowerCase().slice(0, 3)));
const dayNames = a => (a && Array.isArray(a.days)) ? { ...a, days: a.days.map(d => DAYS[d] || d) } : a;

export function buildMessages(ctx, pending, history, heard) {
  const waiting = Array.isArray(pending) && pending.length
    ? `WAITING FOR YES (you proposed this, it is not saved yet): ${JSON.stringify(pending.map(dayNames))}`
    : 'WAITING FOR YES: nothing';
  // What was said so far goes in as a plain transcript. (Given back as earlier replies of its own, it starts copying their shape and leaves "actions" empty.)
  const lines = [];
  for (const h of (history || []).slice(-8)) {
    if (!h || typeof h.text !== 'string' || !h.text.trim()) continue;
    lines.push(`${h.who === 'you' ? 'PERSON' : 'DOSIS'}: ${h.text.slice(0, 500).replace(/\s+/g, ' ').trim()}`);
  }
  const sofar = lines.length ? `\n\n--- THE CONVERSATION SO FAR (oldest first; the newest message from the person comes after this) ---\n${lines.join('\n')}` : '';
  return [{ role: 'system', content: `${RULES}\n\n--- THE PERSON'S LIST RIGHT NOW ---\n${ctx}${sofar}\n\n${waiting}` }, { role: 'user', content: heard }];
}

export const SCHEMA = {
  type: 'object',
  properties: {
    say: { type: 'string' },
    decision: { type: 'string', enum: ['none', 'propose', 'now', 'confirm', 'cancel'] },
    actions: { type: 'array', items: { type: 'object', properties: {
      do: { type: 'string' }, id: { type: 'string' }, key: { type: 'string' }, moment: { type: 'string' },
      moments: { type: 'array', items: { type: 'string' } }, time: { type: 'string' }, days: { type: 'array', items: { type: 'string', enum: DAYS } },
      every: { type: 'number' }, start: { type: 'string' }, amount: { type: 'number' }, value: { type: 'number' }, unit: { type: 'string' },
      sys: { type: 'number' }, dia: { type: 'number' }, pulse: { type: ['number', 'null'] }, date: { type: 'string' }, undo: { type: 'boolean' }
    }, required: ['do'] } }
  },
  required: ['say', 'decision', 'actions']
};

// A reply that asks the person to say yes ("is that correct?", "should I save this?")
const ASKS_YES = /\b(is (that|this|it) (correct|right|ok|okay)|(shall|should|can|may) i (save|go ahead)|(want|like) me to (save|go ahead|make (that|this|the) change)|okay to save|ok to save|save (it|that|this|the change|these|them)\s*\?|correct\s*\?|right\s*\?)/i;

// A reply that talks as if the change has already been made ("I've paused it", "it is now set to")
const CLAIMS_DONE = /\bi(['’]ve| have) (paused|changed|moved|saved|set|updated|resumed|stopped|restarted|ticked|logged|noted|recorded)\b|\b(is|are) now (paused|saved|changed|set|moved|updated|resumed)\b/i;

// Turns whatever the model sent back into the three things we use. Never throws.
// "slip" names the one mistake the model makes now and then, so the caller can put it right before the person sees it:
//   empty    it answered "here is the change" but attached no change, so there is nothing to show or save
//   hollow   it asked for a yes, or said something was done, in a plain answer with no change attached
//   agreed   it answered "confirmed" although nothing was waiting
//   declined it answered "cancelled" although nothing was waiting
export function readAnswer(raw, hasPending) {
  let o = raw;
  if (o && typeof o === 'object' && 'response' in o) o = o.response;
  if (typeof o === 'string') {
    const a = o.indexOf('{'), b = o.lastIndexOf('}');
    try { o = JSON.parse(a >= 0 && b > a ? o.slice(a, b + 1) : o); } catch (_) { o = { say: o }; }
  }
  if (!o || typeof o !== 'object') o = {};
  let say = String(o.say || '').replace(/[*_#`]/g, '').trim().slice(0, 600);
  let decision = ['none', 'propose', 'now', 'confirm', 'cancel'].includes(o.decision) ? o.decision : 'none';
  let actions = (decision === 'propose' || decision === 'now') && Array.isArray(o.actions) ? o.actions.filter(a => a && typeof a === 'object').slice(0, 6) : [];
  // weekdays come as names; the app wants its own numbers. A day it cannot read turns the list into one the phone refuses.
  actions = actions.map(a => { if (!Array.isArray(a.days)) return a; const ds = a.days.map(dayNumber); return { ...a, days: ds.some(d => d < 0) ? [-1] : [...new Set(ds)] }; });
  let slip = '';
  // "now" is only for ticking things off. Anything else has to be asked first.
  if (decision === 'now' && actions.some(a => a.do !== 'taken')) decision = 'propose';
  if (decision === 'propose' && actions.length && actions.every(a => a.do === 'taken')) decision = 'now';
  if ((decision === 'propose' || decision === 'now') && !actions.length) { decision = 'none'; slip = 'empty'; }
  else if (decision === 'none' && !hasPending && (ASKS_YES.test(say) || CLAIMS_DONE.test(say))) slip = 'hollow';
  // A proposal is never worded as already done, and always ends by asking. The card under it shows the change itself.
  if (decision === 'propose') {
    if (CLAIMS_DONE.test(say) || !say) say = 'Here is what I understood. Should I save it?';
    else if (!say.includes('?')) say = say.replace(/[.\s]+$/, '') + '. Should I save this?';
  }
  // The model said yes or no to something, but nothing was waiting: it did not really do anything.
  if ((decision === 'confirm' || decision === 'cancel') && !hasPending) { slip = decision === 'confirm' ? 'agreed' : 'declined'; decision = 'none'; }
  return { say, decision, actions, slip };
}

// What the model is told when it slipped, so that it answers once more, properly
const NOTE_EMPTY = 'APP NOTE, not from the person: your last reply described a change or asked for a yes, but "actions" was empty, so the app has nothing to show or save. Answer the person\'s last message again. If you understood the change, "decision" must be "propose" (or "now" for ticking something off) and "actions" must contain the change. Only if a detail is truly missing, use "none" and ask for that one detail, without asking whether to save.';
const NOTE_AGREED = 'APP NOTE, not from the person: you answered as if something was confirmed, but nothing is waiting and nothing has been saved. Answer the person\'s last message again. If it asks for a change, or agrees to a change you described earlier, put that change in "actions" with "decision" "propose", read it back in one short sentence in "say" and ask if you should save it. Never say it is already done.';
const SAY_EMPTY = 'I think I understood, but I could not put the change together. Could you write it once more with the exact day, time or number?';
const SAY_AGREED = 'Nothing was waiting to be saved, so I have not changed anything. Tell me the change once more and I will show it to you before saving.';
const SAY_DECLINED = 'Okay. Nothing was changed.';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function spent(env, day) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS talk_use (day TEXT PRIMARY KEY, neurons REAL)').run();
  const row = await env.DB.prepare('SELECT neurons FROM talk_use WHERE day = ?').bind(day).first();
  return row ? Number(row.neurons) || 0 : 0;
}
async function spend(env, day, n) {
  await env.DB.prepare('INSERT INTO talk_use (day, neurons) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET neurons = neurons + excluded.neurons').bind(day, n).run();
  await env.DB.prepare('DELETE FROM talk_use WHERE day < ?').bind(new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10)).run();
}

// POST /api/talk   { text, ctx, pending, history }  ->  { say, decision, actions }
// Only a phone that already has a list here can use it.
export async function talkApi(request, env, path, row) {
  if (request.method !== 'POST' || path !== '/api/talk') return json({ error: 'not found' }, 404);
  if (!env.AI) return json({ error: 'no-ai' }, 503);
  if (!row || !row.state) return json({ error: 'no list' }, 403);
  const day = new Date().toISOString().slice(0, 10);   // the free allowance resets at midnight UTC
  if (await spent(env, day) > DAY_BUDGET) return json({ error: 'budget' }, 429);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return json({ error: 'bad request' }, 400);
  const ctx = String(body.ctx || '').slice(0, 9000), text = String(body.text || '').trim().slice(0, 500);
  if (!ctx || !text) return json({ error: 'bad request' }, 400);
  const messages = buildMessages(ctx, body.pending, body.history, text);
  const hasPending = Array.isArray(body.pending) && body.pending.length > 0;
  const ask = async more => {
    const msgs = more ? [...messages, ...more] : messages;
    const r = await env.AI.run(MODEL, { messages: msgs, max_tokens: 500, temperature: 0.2, response_format: { type: 'json_schema', json_schema: SCHEMA } });
    const u = (r && r.usage) || {};
    await spend(env, day, u.neurons || ((u.prompt_tokens || JSON.stringify(msgs).length / 3.6) * COST.thinkIn + (u.completion_tokens || 120) * COST.thinkOut));
    return readAnswer(r, hasPending);
  };
  const out = a => json({ say: a.say, decision: a.decision, actions: a.actions });
  try {
    const first = await ask();
    if (!first.slip) return out(first);
    if (first.slip === 'declined') return out({ say: SAY_DECLINED, decision: 'none', actions: [] });
    // It promised a change without attaching one, or said "confirmed" with nothing waiting: it gets one more go, and the person never sees the slip
    const second = await ask(first.slip === 'agreed'
      ? [{ role: 'user', content: NOTE_AGREED }]
      : [{ role: 'assistant', content: JSON.stringify({ say: first.say, decision: 'propose', actions: [] }) }, { role: 'user', content: NOTE_EMPTY }]);
    if (!second.slip) return out(second);
    // Twice a plain answer that only sounds like a promise: most likely it really is just an answer, so it goes through
    if (first.slip === 'hollow' && second.slip === 'hollow') return out(second);
    return out({ say: first.slip === 'agreed' ? SAY_AGREED : SAY_EMPTY, decision: 'none', actions: [] });
  } catch (e) {
    await spend(env, day, 40);
    return json({ say: 'Sorry, I lost my train of thought. Could you send that once more?', decision: 'none', actions: [] });
  }
}
