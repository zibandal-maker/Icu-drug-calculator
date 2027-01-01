/* ═══════════════════════════════════════════════════════════════
   ICU 계산기 — 누적 방문 카운터 API (Vercel Function · Upstash Redis REST)
   POST {n:0|1} → 오늘 방문 +1, n=1(이 브라우저 첫 방문)이면 신규 방문자 +1. 식별자·입력값 없음.
   GET [?days=30] → 누적·일별 통계 JSON. STATS_KEY 환경변수가 있으면 ?key= 일치 필요.
   환경변수: KV_REST_API_URL·KV_REST_API_TOKEN (또는 UPSTASH_REDIS_REST_URL·_TOKEN)
            COUNTER_PREFIX(기본 icucalc) · COUNTER_TZ(기본 Asia/Seoul) · STATS_KEY(선택)
   저장소 미연결 시: POST 204(무동작), GET {configured:false}
   ═══════════════════════════════════════════════════════════════ */
const CFG = {
  prefix: process.env.COUNTER_PREFIX || 'icucalc',
  tz: process.env.COUNTER_TZ || 'Asia/Seoul',
  defaultDays: 30, maxDays: 400, ttlDays: 800
};
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const P = CFG.prefix;
const KEY = {
  since: `${P}:since`, visits: `${P}:visits`, fresh: `${P}:new`,
  dayVisits: d => `${P}:visits:${d}`, dayFresh: d => `${P}:new:${d}`
};

async function pipe(cmds) {
  const r = await fetch(URL_.replace(/\/$/, '') + '/pipeline', {
    method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds)
  });
  if (!r.ok) throw new Error('store ' + r.status);
  return (await r.json()).map(x => x.result);
}
const dayOf = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: CFG.tz });
const num = v => parseInt(v, 10) || 0;
function parseBody(b) { if (typeof b === 'string') { try { return JSON.parse(b); } catch (e) { return {}; } } return b || {}; }

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const ready = !!(URL_ && TOKEN);
  try {
    if (req.method === 'POST') {
      if (!ready) return res.status(204).end();
      const isNew = [1, '1', true].includes(parseBody(req.body).n);
      const d = dayOf(Date.now()), ttl = CFG.ttlDays * 86400;
      const cmds = [['SETNX', KEY.since, d], ['INCR', KEY.visits], ['INCR', KEY.dayVisits(d)], ['EXPIRE', KEY.dayVisits(d), ttl]];
      if (isNew) cmds.push(['INCR', KEY.fresh], ['INCR', KEY.dayFresh(d)], ['EXPIRE', KEY.dayFresh(d), ttl]);
      await pipe(cmds);
      return res.status(204).end();
    }
    if (req.method === 'GET') {
      if (process.env.STATS_KEY && (req.query || {}).key !== process.env.STATS_KEY) return res.status(401).json({ error: 'key required' });
      if (!ready) return res.status(200).json({ configured: false });
      const n = Math.min(Math.max(num((req.query || {}).days) || CFG.defaultDays, 1), CFG.maxDays);
      const now = Date.now(), days = [];
      for (let i = n - 1; i >= 0; i--) days.push(dayOf(now - i * 86400000));
      const r = await pipe([['GET', KEY.since], ['GET', KEY.visits], ['GET', KEY.fresh],
        ...days.map(d => ['GET', KEY.dayVisits(d)]), ...days.map(d => ['GET', KEY.dayFresh(d)])]);
      const daily = days.map((d, i) => ({ date: d, visits: num(r[3 + i]), newVisitors: num(r[3 + n + i]) }));
      return res.status(200).json({
        configured: true, tz: CFG.tz, since: r[0] || null,
        total: { visits: num(r[1]), newVisitors: num(r[2]) },
        today: daily[daily.length - 1],
        note: 'visits = 브라우저별 하루 1회 방문(일 순방문 합계) · newVisitors = 처음 방문한 브라우저 수(저장소 삭제 시 재집계)',
        daily
      });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).end();
  } catch (e) {
    return res.status(502).json({ error: 'store unavailable' });
  }
};
