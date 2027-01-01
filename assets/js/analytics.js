/* ═══════════════════════════════════════════════════════════════
   ICU 계산기 — 사용 통계 (설정: NAV_CONFIG.analytics)
   1) Vercel Web Analytics 수동 pageview: 첫 로드 + 메뉴 이동(nav-ui onTabChange → IcuAnalytics.route)
   2) 누적 방문 카운터: 배포 도메인에서 브라우저당 하루 1회 '방문' 신호 (식별자·입력값 없음)
   ═══════════════════════════════════════════════════════════════ */
(function () {
  var C = window.NAV_CONFIG || {}, A = C.analytics || {};
  var V = A.vercel || {}, K = A.counter || {};
  var live = !!(C.site && C.site.origin && location.origin === C.site.origin);
  var last = null;

  function route() {
    if (!V.enabled || !V.manual || typeof window.va !== 'function') return;
    setTimeout(function () {                      /* URL 교체(replaceState)가 끝난 뒤 경로를 읽는다 */
      var p = location.pathname;
      if (p === last) return;
      last = p;
      window.va('pageview', { route: p, path: p });
    }, 0);
  }

  function today() {
    try { return new Date().toLocaleDateString('sv-SE', { timeZone: K.tz || 'UTC' }); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function ping() {
    if (!K.enabled || !K.endpoint || !live || navigator.webdriver || !window.fetch) return;
    var ls, d = today(), isNew;
    try { ls = window.localStorage; if (ls.getItem(K.dayKey) === d) return; isNew = !ls.getItem(K.seenKey); }
    catch (e) { return; }                         /* 저장소 불가 → 중복 방지 못 하므로 보내지 않음 */
    fetch(K.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ n: isNew ? 1 : 0 }), keepalive: true })
      .then(function (r) { if (r.ok) { try { ls.setItem(K.dayKey, d); ls.setItem(K.seenKey, '1'); } catch (e) {} } })
      .catch(function () {});
  }

  window.IcuAnalytics = { route: route };
  function boot() { route(); setTimeout(ping, K.delayMs || 0); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
