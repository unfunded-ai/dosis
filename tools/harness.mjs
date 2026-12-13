import { DatabaseSync } from 'node:sqlite';
import http from 'node:http';
import fs from 'node:fs';
import ece from 'http_ece';
import crypto from 'node:crypto';
const W = (await import('../dist/modules/worker.js')).default;
const keys = JSON.parse(fs.readFileSync('vapid.json', 'utf8'));
const db = new DatabaseSync(':memory:');
const D1 = { prepare(sql) { let args = []; const st = { bind(...a) { args = a; return st; },
  async run() { db.prepare(sql).run(...args); return { success: true }; },
  async first() { return db.prepare(sql).get(...args) || null; },
  async all() { return { results: db.prepare(sql).all(...args) }; } }; return st; } };
const env = { DB: D1, ...keys };
// fake push service
const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
const authSecret = crypto.randomBytes(16);
const received = [];
const pushSrv = http.createServer((req, res) => { const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => {
  const body = Buffer.concat(chunks);
  let text = null, err = null;
  try { text = ece.decrypt(body, { version: 'aes128gcm', privateKey: ecdh, authSecret }).toString(); } catch (e) { err = e.message; }
  received.push({ auth: req.headers.authorization, enc: req.headers['content-encoding'], text, err });
  res.writeHead(201); res.end(); }); }).listen(8788);
const appSrv = http.createServer(async (req, res) => { const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', async () => {
  const r = new Request('http://127.0.0.1:8787' + req.url, { method: req.method, headers: req.headers, body: ['GET','HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
  const out = await W.fetch(r, env); res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(Buffer.from(await out.arrayBuffer())); }); }).listen(8787);
const sub = { endpoint: 'http://127.0.0.1:8788/push/abc', keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: authSecret.toString('base64url') } };
export { env, db, received, sub, W, appSrv, pushSrv };
