const { hasDb, blocked, fail, db, sign, who, cookie, same, slug, hashPin, DEADLINE, MAX, crypto } = require('./_lib');
const FIELDS = ['user', 'feature', 'widgets', 'prompt', 'wont', 'disc', 'risk'];
const str = (v, n = 1500) => String(v == null ? '' : v).slice(0, n);
const strip = ({ ph, salt, ...t }) => t;
const allTeams = async () => (await Promise.all((await db.smembers('teams')).map(id => db.get('team:' + id)))).filter(Boolean);
const allScores = async () => (await Promise.all((await db.smembers('judges')).map(id => db.get('scores:' + id)))).filter(Boolean);
function calc(teams, scores) {
  return teams.map(t => {
    const a = scores.map(s => (s.marks || {})[t.id]).filter(Boolean).map(m => m.reduce((x, y) => x + y, 0));
    const avg = a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0, late = t.at > DEADLINE;
    return { id: t.id, name: t.name, prob: t.prob, n: a.length, avg: Math.round(avg * 10) / 10, late, total: Math.max(0, Math.round((avg - (late ? 10 : 0)) * 10) / 10) };
  }).sort((x, y) => y.total - x.total);
}
module.exports = async (req, res) => {
  const a = req.query.action, b = req.body || {}, me = who(req);
  const out = (c, o) => res.status(c).json(o);
  try {
    if (a === 'health') return out(200, { db: hasDb, admin: !!process.env.ADMIN_PASSWORD, judge: !!process.env.JUDGE_CODE, secret: !!process.env.SESSION_SECRET });
    if (process.env.VERCEL && !hasDb) return out(500, { error: 'No database is connected. Add a Redis database in the Vercel project (see README).' });
    if (process.env.VERCEL_ENV === 'production' && !process.env.SESSION_SECRET) return out(500, { error: 'Server is missing SESSION_SECRET.' });
    if (a === 'state') {
      const s = { deadline: DEADLINE, role: me && { t: me.t, name: me.name }, results: await db.get('results'), teams: [] };
      if (me && me.t === 'team') { const t = await db.get('team:' + me.id); s.me = t && strip(t); }
      if (me && (me.t === 'judge' || me.t === 'admin')) s.teams = (await allTeams()).map(strip).sort((x, y) => x.name.localeCompare(y.name));
      if (me && me.t === 'judge') { const d = await db.get('scores:' + me.id); s.myMarks = (d && d.marks) || {}; }
      if (me && me.t === 'admin') { const sc = await allScores(); s.board = calc(s.teams, sc); s.judges = sc.length; }
      return out(200, s);
    }
    if (req.method !== 'POST') return out(405, { error: 'POST required' });
    if (a === 'logout') { cookie(res, '', 0); return out(200, {}); }
    if (/-login$/.test(a) && await blocked(req, a)) return out(429, { error: 'Too many wrong attempts. Wait 10 minutes and try again.' });
    if (a === 'team-login') {
      const name = str(b.name, 40).trim(), lead = str(b.lead, 60).trim(), pin = str(b.pin, 60);
      if (name.length < 2 || pin.length < 4) return out(400, { error: 'Enter a team name and a PIN of at least 4 characters.' });
      const id = slug(name); let t = await db.get('team:' + id);
      if (t) { if (!same(hashPin(pin, t.salt), t.ph)) { await fail(req, a); return out(401, { error: 'Wrong PIN for this team name.' }); } }
      else {
        if (lead.length < 2) return out(400, { error: 'Enter the team leader’s name to create the team.' });
        const salt = crypto.randomBytes(12).toString('hex');
        t = { id, name, lead, salt, ph: hashPin(pin, salt), at: 0 };
        await db.set('team:' + id, t); await db.sadd('teams', id);
      }
      cookie(res, sign({ t: 'team', id, name: t.name }), 86400); return out(200, {});
    }
    if (a === 'judge-login') {
      const name = str(b.name, 60).trim();
      if (!process.env.JUDGE_CODE) return out(500, { error: 'JUDGE_CODE is not set on the server.' });
      if (!name || !same(b.code || '', process.env.JUDGE_CODE)) { await fail(req, a); return out(401, { error: 'Wrong judge code.' }); }
      cookie(res, sign({ t: 'judge', id: slug(name), name }), 86400); return out(200, {});
    }
    if (a === 'admin-login') {
      if (!process.env.ADMIN_PASSWORD) return out(500, { error: 'ADMIN_PASSWORD is not set on the server.' });
      if (!same(b.password || '', process.env.ADMIN_PASSWORD)) { await fail(req, a); return out(401, { error: 'Wrong password.' }); }
      cookie(res, sign({ t: 'admin', name: 'Organizer' }), 86400); return out(200, {});
    }
    if (!me) return out(401, { error: 'Please sign in first.' });
    if (a === 'team-save' && me.t === 'team') {
      const t = await db.get('team:' + me.id); if (!t) return out(404, { error: 'Team not found.' });
      const link = str(b.link, 300).trim();
      if (!/^https:\/\/\S+$/.test(link)) return out(400, { error: 'App link must start with https://' });
      const d = { ...t, prob: str(b.prob, 120), mem: str(b.mem, 300), link, at: Date.now(),
        tests: (Array.isArray(b.tests) ? b.tests : []).slice(0, 5).map(x => [str(x && x[0], 300), str(x && x[1], 300)]) };
      FIELDS.forEach(f => d[f] = str(b[f]));
      await db.set('team:' + me.id, d);
      return out(200, { at: d.at, late: d.at > DEADLINE });
    }
    if (a === 'judge-save' && me.t === 'judge') {
      const id = str(b.teamId, 60);
      if (!(await db.get('team:' + id))) return out(404, { error: 'Team not found.' });
      const m = MAX.map((mx, i) => Math.max(0, Math.min(mx, Math.round(+(b.marks || [])[i] || 0))));
      const d = (await db.get('scores:' + me.id)) || { name: me.name, marks: {} };
      d.marks[id] = m; await db.set('scores:' + me.id, d); await db.sadd('judges', me.id);
      return out(200, { marks: m });
    }
    if (me.t === 'admin') {
      if (a === 'publish') { await db.set('results', { rows: calc(await allTeams(), await allScores()), at: Date.now() }); return out(200, {}); }
      if (a === 'unpublish') { await db.del('results'); return out(200, {}); }
      if (a === 'delete-team') { const id = str(b.id, 60); await db.del('team:' + id); await db.srem('teams', id); return out(200, {}); }
    }
    return out(403, { error: 'Not allowed.' });
  } catch (e) { console.error(e); return out(500, { error: 'Server error. Please try again.' }); }
};
