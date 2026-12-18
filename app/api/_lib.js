const crypto = require('crypto');
const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
let db;
if (URL_ && TOKEN) {
  const { Redis } = require('@upstash/redis');
  db = new Redis({ url: URL_, token: TOKEN });
} else {
  // Local fallback (data lives in memory only). Never used in production.
  const m = global.__mem || (global.__mem = new Map());
  const arr = k => JSON.parse(m.get(k) || '[]');
  db = {
    get: async k => (m.has(k) ? JSON.parse(m.get(k)) : null),
    set: async (k, v) => { m.set(k, JSON.stringify(v)); },
    del: async k => { m.delete(k); },
    sadd: async (k, v) => { const s = new Set(arr(k)); s.add(v); m.set(k, JSON.stringify([...s])); },
    srem: async (k, v) => { m.set(k, JSON.stringify(arr(k).filter(x => x !== v))); },
    smembers: async k => arr(k),
  };
}
const SECRET = process.env.SESSION_SECRET || 'dev-only-secret';
const mac = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const sign = p => { const b = Buffer.from(JSON.stringify({ ...p, exp: Date.now() + 864e5 })).toString('base64url'); return b + '.' + mac(b); };
function verify(tok) {
  if (!tok) return null;
  const [b, s] = tok.split('.');
  if (!b || !s) return null;
  const a = Buffer.from(mac(b)), c = Buffer.from(s);
  if (a.length !== c.length || !crypto.timingSafeEqual(a, c)) return null;
  try { const p = JSON.parse(Buffer.from(b, 'base64url').toString()); return p.exp > Date.now() ? p : null; } catch { return null; }
}
const who = req => {
  const m = /(?:^|;\s*)sess=([^;]+)/.exec(req.headers.cookie || '');
  return m ? verify(decodeURIComponent(m[1])) : null;
};
const cookie = (res, v, age) => res.setHeader('Set-Cookie',
  `sess=${encodeURIComponent(v)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${process.env.VERCEL ? '; Secure' : ''}`);
const same = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
const slug = n => 't_' + String(n).toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 40);
const hashPin = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
const DEADLINE = Date.parse(process.env.DEADLINE_ISO || '2026-12-19T13:15:00+06:00');
const MAX = [20, 25, 15, 20, 10, 10];
module.exports = { db, sign, who, cookie, same, slug, hashPin, DEADLINE, MAX, crypto };
