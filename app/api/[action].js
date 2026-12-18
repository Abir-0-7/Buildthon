const { hasDb, blocked, fail, db, sign, who, cookie, same, hashPin, DEADLINE, MAX, crypto } = require('./_lib');
const { TEAMS, JUDGES } = require('./_data');
const FIELDS = ['user', 'feature', 'widgets', 'prompt', 'wont', 'disc', 'risk'];
const str = (v, n = 1500) => String(v == null ? '' : v).slice(0, n);
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
const pub = ({ ph, salt, ...t }) => t;
const docs = async () => Promise.all(TEAMS.map(async t => ({ ...t, d: (await db.get('team:' + t.id)) || {} })));
const allScores = async () => (await Promise.all(JUDGES.map(async j => { const s = await db.get('scores:' + j.id); return s && { id: j.id, name: j.name, ...s }; }))).filter(Boolean);
const status = d => (d.at ? 'submitted' : d.draftAt ? 'draft' : 'none');
function calc(teams, scores) {
  return teams.map(t => {
    const ms = t.d.at ? scores.map(s => ({ n: s.name, m: (s.marks || {})[t.id] })).filter(x => x.m) : [];
    const sum = m => m.reduce((x, y) => x + y, 0), k = ms.length || 1;
    const avg = ms.length ? sum(ms.map(x => sum(x.m))) / k : 0, late = !!(t.d.at && t.d.at > DEADLINE);
    return { id: t.id, name: t.name, prob: t.d.prob || '', submitted: !!t.d.at, n: ms.length, avg: Math.round(avg * 10) / 10, late,
      c: MAX.map((_, i) => Math.round(ms.reduce((a, x) => a + x.m[i], 0) / k * 10) / 10),
      j: Object.fromEntries(ms.map(x => [x.n, sum(x.m)])), total: Math.max(0, Math.round((avg - (late ? 10 : 0)) * 10) / 10) };
  }).sort((x, y) => y.total - x.total);
}
module.exports = async (req, res) => {
  const a = req.query.action, b = req.body || {}, me = who(req);
  const out = (c, o) => res.status(c).json(o);
  try {
    if (a === 'health') return out(200, { db: hasDb, admin: !!process.env.ADMIN_PASSWORD, judge: !!process.env.JUDGE_CODE, secret: !!process.env.SESSION_SECRET });
    if (process.env.VERCEL && !hasDb) return out(500, { error: 'No database is connected. Add a Redis database in the Vercel project.' });
    if (process.env.VERCEL_ENV === 'production' && !process.env.SESSION_SECRET) return out(500, { error: 'Server is missing SESSION_SECRET.' });
    if (a === 'state') {
      const ts = await docs();
      const s = { deadline: DEADLINE, now: Date.now(), role: me && { t: me.t, name: me.name, id: me.id }, results: await db.get('results'), judges: JUDGES,
        teams: ts.map(t => {
          // The leader's name is the first-time sign-in check, so it is only sent to the organizer and to the team itself.
          // Everyone else sees one alphabetical list of people.
          const own = me && (me.t === 'admin' || (me.t === 'team' && me.id === t.id));
          return { id: t.id, name: t.name, people: [t.leader, ...t.members].sort((x, y) => x.localeCompare(y)), ...(own ? { leader: t.leader, members: t.members } : {}),
            claimed: !!t.d.ph, status: status(t.d), late: !!(t.d.at && t.d.at > DEADLINE) };
        }) };
      s.stats = { submitted: ts.filter(t => t.d.at).length, total: ts.length };
      if (me && me.t === 'team') s.me = pub((ts.find(t => t.id === me.id) || {}).d || {});
      if (me && (me.t === 'judge' || me.t === 'admin')) s.subs = Object.fromEntries(ts.filter(t => t.d.at).map(t => [t.id, pub(t.d)]));
      if (me && me.t === 'judge') { const d = (await db.get('scores:' + me.id)) || {}; s.myMarks = d.marks || {}; s.myNotes = d.notes || {}; }
      if (me && me.t === 'admin') { const sc = await allScores(); s.board = calc(ts, sc); const ok = new Set(ts.filter(t => t.d.at).map(t => t.id)); s.prog = JUDGES.map(j => ({ id: j.id, hon: j.hon, name: j.name, n: Object.keys(((sc.find(x => x.id === j.id) || {}).marks) || {}).filter(k => ok.has(k)).length })); }
      return out(200, s);
    }
    if (req.method !== 'POST') return out(405, { error: 'POST required' });
    if (a === 'logout') { cookie(res, '', 0); return out(200, {}); }
    if (/-login$/.test(a) && await blocked(req, a)) return out(429, { error: 'Too many wrong attempts. Wait 10 minutes and try again.' });
    if (a === 'team-login') {
      const T = TEAMS.find(t => t.id === b.teamId), pin = str(b.pin, 60);
      if (!T) return out(400, { error: 'Choose your team.' });
      if (pin.length < 4) return out(400, { error: 'PIN must be at least 4 characters.' });
      const d = (await db.get('team:' + T.id)) || {};
      if (d.ph) { if (!same(hashPin(pin, d.salt), d.ph)) { await fail(req, a); return out(401, { error: 'Wrong PIN.' }); } }
      else {
        if (norm(b.leader || '') !== norm(T.leader)) { await fail(req, a); return out(401, { error: 'The leader’s name does not match the registration.' }); }
        d.salt = crypto.randomBytes(12).toString('hex'); d.ph = hashPin(pin, d.salt); d.id = T.id;
        await db.set('team:' + T.id, d);
      }
      cookie(res, sign({ t: 'team', id: T.id, name: T.name }), 86400); return out(200, {});
    }
    if (a === 'judge-login') {
      const J = JUDGES.find(j => j.id === b.judgeId);
      if (!process.env.JUDGE_CODE) return out(500, { error: 'JUDGE_CODE is not set on the server.' });
      if (!J || !same(b.code || '', process.env.JUDGE_CODE)) { await fail(req, a); return out(401, { error: 'Wrong judge code.' }); }
      cookie(res, sign({ t: 'judge', id: J.id, name: J.name }), 86400); return out(200, {});
    }
    if (a === 'admin-login') {
      if (!process.env.ADMIN_PASSWORD) return out(500, { error: 'ADMIN_PASSWORD is not set on the server.' });
      if (!same(b.password || '', process.env.ADMIN_PASSWORD)) { await fail(req, a); return out(401, { error: 'Wrong password.' }); }
      cookie(res, sign({ t: 'admin', name: 'Organizer' }), 86400); return out(200, {});
    }
    if (!me) return out(401, { error: 'Please sign in first.' });
    if (a === 'team-save' && me.t === 'team') {
      const d = (await db.get('team:' + me.id)) || {}, link = str(b.link, 300).trim(), now = Date.now();
      if (b.submit && !/^https:\/\/\S+$/.test(link)) return out(400, { error: 'Add your public PartyRock link (starting with https://) to submit.' });
      if (link && !/^https:\/\/\S+$/.test(link)) return out(400, { error: 'The app link must start with https://' });
      Object.assign(d, { prob: str(b.prob, 120), link, draftAt: now,
        tests: (Array.isArray(b.tests) ? b.tests : []).slice(0, 5).map(x => [str(x && x[0], 300), str(x && x[1], 300)]) });
      FIELDS.forEach(f => d[f] = str(b[f]));
      if (b.submit || d.at) d.at = now;
      await db.set('team:' + me.id, d);
      return out(200, { at: d.at || 0, draftAt: now, late: !!(d.at && d.at > DEADLINE) });
    }
    if (a === 'judge-save' && me.t === 'judge') {
      const id = str(b.teamId, 60), t = await db.get('team:' + id);
      if (!t || !t.at) return out(404, { error: 'This team has not submitted yet.' });
      const m = MAX.map((mx, i) => Math.max(0, Math.min(mx, Math.round(+(b.marks || [])[i] || 0))));
      const d = (await db.get('scores:' + me.id)) || { marks: {}, notes: {} };
      d.notes = d.notes || {}; d.marks[id] = m; d.notes[id] = str(b.note, 600);
      await db.set('scores:' + me.id, d);
      return out(200, { marks: m });
    }
    if (me.t === 'admin') {
      if (a === 'publish') { await db.set('results', { rows: calc(await docs(), await allScores()), at: Date.now() }); return out(200, {}); }
      if (a === 'unpublish') { await db.del('results'); return out(200, {}); }
      if (a === 'reset-team') {
        const id = str(b.id, 60), d = (await db.get('team:' + id)) || {};
        if (b.what === 'pin') { delete d.ph; delete d.salt; await db.set('team:' + id, d); return out(200, {}); }
        await db.del('team:' + id);
        for (const j of JUDGES) { const sc = await db.get('scores:' + j.id); if (sc && sc.marks && sc.marks[id]) { delete sc.marks[id]; if (sc.notes) delete sc.notes[id]; await db.set('scores:' + j.id, sc); } }
        await db.del('results');
        return out(200, { unpublished: true });
      }
      if (a === 'wipe') {
        if (b.confirm !== 'RESET') return out(400, { error: 'Type RESET to confirm.' });
        for (const t of TEAMS) await db.del('team:' + t.id);
        for (const j of JUDGES) await db.del('scores:' + j.id);
        await db.del('results');
        return out(200, {});
      }
    }
    return out(403, { error: 'Not allowed.' });
  } catch (e) { console.error(e); return out(500, { error: 'Server error. Please try again.' }); }
};
