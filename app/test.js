// Smoke test of the API using the in-memory fallback. Run: npm install && npm test
process.env.ADMIN_PASSWORD = 'adminpw'; process.env.JUDGE_CODE = 'judge1'; process.env.SESSION_SECRET = 'x';
const h = require('./api/[action].js'); const assert = require('assert');
let cookie = '';
const call = async (action, body, ck = cookie) => {
  let status, data, set;
  const res = { setHeader: (k, v) => { if (k === 'Set-Cookie') set = v; }, status: c => ({ json: o => { status = c; data = o; } }) };
  await h({ method: body ? 'POST' : 'GET', query: { action }, body, headers: { cookie: ck } }, res);
  if (set) cookie = set.split(';')[0];
  return { status, data };
};
(async () => {
  let r = await call('team-login', { name: 'EduNova', lead: 'Tyaba', pin: '1234' }); assert.equal(r.status, 200);
  r = await call('team-save', { prob: '3.1 Bangla study partner', link: 'https://partyrock.aws/u/x', user: 'students', tests: [['a', 'b']] }); assert.equal(r.status, 200);
  r = await call('team-save', { link: 'javascript:alert(1)' }); assert.equal(r.status, 400);
  r = await call('team-login', { name: 'EduNova', pin: 'wrong' }, ''); assert.equal(r.status, 401);
  r = await call('state'); assert.equal(r.data.me.name, 'EduNova'); assert.ok(!r.data.me.ph);
  r = await call('judge-login', { name: 'Judge A', code: 'bad' }, ''); assert.equal(r.status, 401);
  r = await call('judge-login', { name: 'Judge A', code: 'judge1' }); assert.equal(r.status, 200);
  r = await call('judge-save', { teamId: 't_edunova', marks: [20, 99, 15, 20, 10, 10] }); assert.deepEqual(r.data.marks, [20, 25, 15, 20, 10, 10]);
  r = await call('state'); assert.equal(r.data.teams.length, 1); assert.ok(!r.data.board);
  r = await call('publish', {}); assert.equal(r.status, 403);
  r = await call('admin-login', { password: 'adminpw' }); assert.equal(r.status, 200);
  r = await call('state'); assert.equal(r.data.board[0].avg, 100);
  r = await call('publish', {}); r = await call('state', null, ''); assert.equal(r.data.results.rows[0].name, 'EduNova');
  assert.equal(r.data.teams.length, 0);
  console.log('All API checks passed');
})().catch(e => { console.error(e); process.exit(1); });
