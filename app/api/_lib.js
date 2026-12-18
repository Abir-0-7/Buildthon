const crypto = require('crypto');
const REST_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const REST_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const REDIS_URL = process.env.REDIS_URL;
const hasDb = !!(REDIS_URL || (REST_URL && REST_TOKEN));
let db;
if (REDIS_URL) {
  // Standard Redis connection string (Redis Cloud / Vercel Redis integration).
  const Redis = require('ioredis');
  const r = global.__redis || (global.__redis = new Redis(REDIS_URL, { maxRetriesPerRequest: 2, enableOfflineQueue: false }));
  db = {
    get: async k => { const v = await r.get(k); return v ? JSON.parse(v) : null; },
    set: async (k, v) => { await r.set(k, JSON.stringify(v)); },
    del: async k => { await r.del(k); },
    sadd: async (k, v) => { await r.sadd(k, v); },
    srem: async (k, v) => { await r.srem(k, v); },
    smembers: k => r.smembers(k),
  };
} else if (REST_URL && REST_TOKEN) {
  const { Redis } = require('@upstash/redis');
  db = new Redis({ url: REST_URL, token: REST_TOKEN });
} else {
  // Local fallback (data lives in memory only). Blocked on Vercel by the handler.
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
const ip = req => (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'local';
// Light brute-force protection: 10 failed attempts per 10 minutes per IP and action.
const blocked = async (req, a) => { const v = await db.get('rl:' + a + ':' + ip(req)); return !!(v && v.exp > Date.now() && v.n >= 10); };
const fail = async (req, a) => { const k = 'rl:' + a + ':' + ip(req), v = await db.get(k); await db.set(k, v && v.exp > Date.now() ? { n: v.n + 1, exp: v.exp } : { n: 1, exp: Date.now() + 6e5 }); };
module.exports = { hasDb, blocked, fail, db, sign, who, cookie, same, slug, hashPin, DEADLINE, MAX, crypto };
