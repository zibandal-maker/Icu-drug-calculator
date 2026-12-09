/* NavRegistry — NAV_CONFIG 조회 헬퍼 (core.js보다 먼저 로드) */
var NavRegistry = (function (C) {
  var byId = {}, byTab = {}, bySlug = {};
  C.items.forEach(function (it) {
    byId[it.id] = it;
    if (it.tab) byTab[it.tab] = it;
    if (it.slug) bySlug[it.slug] = it;
  });
  function live(it) { return !!it && it.status !== 'planned' && !!it.tab; }
  return {
    config: C,
    item: function (id) { return byId[id] || null; },
    byTab: function (tab) { return byTab[tab] || null; },
    bySlug: function (slug) { return bySlug[slug] || null; },
    isLive: live,
    isTab: function (tab) { return live(byTab[tab]); },
    tabIds: function () { return C.items.filter(live).map(function (it) { return it.tab; }); },
    group: function (gid) { return C.groups.filter(function (g) { return g.id === gid; })[0] || null; },
    itemsOf: function (gid) { return C.items.filter(function (it) { return it.group === gid; }); },
    liveItemsOf: function (gid) { return C.items.filter(function (it) { return it.group === gid && live(it); }); },
    /* 탭 진입 훅: 설정된 전역 함수명을 순서대로, 개별 격리 실행 */
    runEnter: function (tab) {
      var it = byTab[tab]; if (!it || !it.enter) return;
      it.enter.forEach(function (fn) {
        try { if (typeof window[fn] === 'function') window[fn](); }
        catch (e) { if (window.console) console.warn('[enter]', tab, fn, e); }
      });
    }
  };
})(window.NAV_CONFIG);
