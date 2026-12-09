/* NavMarkup — 메뉴 HTML 생성기 (UMD). 빌드 시 정적 삽입(크롤러가 링크 발견), 런타임은 바인딩만.
   renderBar: 상단 sticky 바 안 / renderOverlays: body 끝(드롭다운·전체메뉴·토스트, fixed) */
(function (root) {
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function href(it, rootRel) { return it.slug ? rootRel + it.slug + '/' : '#'; }
  function live(it) { return it.status !== 'planned' && !!it.tab; }
  function itemsOf(C, gid) { return C.items.filter(function (it) { return it.group === gid; }); }
  function beta(C, on) { return on ? '<sup class="ni-beta">' + esc(C.ui.betaLabel) + '</sup>' : ''; }

  function itemEl(it, C, rootRel, cls) {
    var ic = '<span class="ni-ic" aria-hidden="true">' + esc(it.icon) + '</span>';
    var lb = '<span class="ni-lb">' + esc(it.label) + beta(C, it.beta) + '</span>';
    if (!live(it)) {
      return '<button type="button" class="' + cls + ' is-planned" data-planned="' + esc(it.id) + '" aria-disabled="true">' + ic + lb +
        '<span class="ni-tag">' + esc(C.ui.plannedLabel) + '</span></button>';
    }
    return '<a class="' + cls + '" href="' + esc(href(it, rootRel)) + '" data-tab="' + esc(it.tab) + '">' + ic + lb + '</a>';
  }

  /* 상단 메뉴 바: 단독 그룹은 실제 링크(<a>), 다항목 그룹은 드롭다운 버튼 */
  function renderBar(C, rootRel) {
    rootRel = rootRel || '';
    var h = ['<nav class="gnav" id="gnav" aria-label="주 메뉴">'];
    C.groups.forEach(function (g) {
      if (g.hiddenInBar) return;
      var items = itemsOf(C, g.id), liveItems = items.filter(live);
      var inner = '<span class="gnav-ic" aria-hidden="true">' + esc(g.icon) + '</span><span class="gnav-lb">' + esc(g.label) + beta(C, g.beta) + '</span>';
      if (C.ui.directIfSingle && liveItems.length === 1) {
        var it = liveItems[0];
        h.push('<a class="gnav-btn" href="' + esc(href(it, rootRel)) + '" data-group="' + esc(g.id) + '" data-direct="' + esc(it.tab) + '">' + inner + '</a>');
      } else {
        h.push('<button type="button" class="gnav-btn" data-group="' + esc(g.id) + '" aria-haspopup="true" aria-expanded="false">' + inner +
          '<span class="gnav-cur" data-cur></span><span class="gnav-caret" aria-hidden="true">▾</span></button>');
      }
    });
    var mb = C.menuButton;
    h.push('<button type="button" class="gnav-btn gnav-all" data-menu="' + esc(mb.id) + '" aria-haspopup="dialog" aria-expanded="false" title="전체 메뉴·검색 ( / )">' +
      '<span class="gnav-ic" aria-hidden="true">' + esc(mb.icon) + '</span><span class="gnav-lb">' + esc(mb.label) + '</span></button>');
    h.push('</nav>');
    return h.join('\n');
  }

  function renderOverlays(C, rootRel) {
    rootRel = rootRel || '';
    var h = ['<div class="nsheet-bd" id="nsheet-bd" hidden></div>'];
    /* 그룹 드롭다운 — 격자, 스크롤 없음 (다항목 그룹만) */
    C.groups.forEach(function (g) {
      var items = itemsOf(C, g.id);
      if (g.hiddenInBar || (C.ui.directIfSingle && items.filter(live).length === 1)) return;
      h.push('<div class="nsheet nsheet-group" id="nsheet-' + esc(g.id) + '" data-sheet="' + esc(g.id) + '" role="menu" aria-label="' + esc(g.label) + ' 메뉴" hidden>');
      h.push('<div class="nsheet-grid" style="--cols:' + (C.ui.sheetColumns || 3) + '">');
      items.forEach(function (it) { h.push(itemEl(it, C, rootRel, 'nsheet-item')); });
      h.push('</div></div>');
    });
    /* 전체 메뉴 + 검색 — 상단 패널, 한 화면 */
    h.push('<div class="nsheet nsheet-all" id="nsheet-all" data-sheet="all" role="dialog" aria-label="전체 메뉴와 검색" hidden>');
    h.push('<div class="nsearch"><span class="nsearch-ic" aria-hidden="true">🔍</span>' +
      '<input type="search" id="nsearch-inp" autocomplete="off" enterkeyhint="go" placeholder="' + esc(C.search.placeholder) + '" aria-label="검색">' +
      '<button type="button" class="nsearch-x" id="nsearch-close" aria-label="닫기">✕</button></div>');
    h.push('<div class="nsearch-res" id="nsearch-res" role="listbox" hidden></div>');
    h.push('<div class="nall" id="nall">');
    /* 항목 1개짜리 그룹이 연속되면 한 줄로 합침 (Vent·CRRT·수액·영양) — 라벨 중복 제거 */
    var rows = [];
    C.groups.forEach(function (g) {
      var items = itemsOf(C, g.id);
      if (!items.length) return;
      var single = items.length === 1, last = rows[rows.length - 1];
      if (single && last && last.single) { last.items = last.items.concat(items); return; }
      rows.push({ g: g, items: items, single: single });
    });
    rows.forEach(function (r) {
      var lbl = r.single ? '' : esc(r.g.icon) + (r.g.label ? ' ' + esc(r.g.label) : '');
      h.push('<div class="nall-row"><div class="nall-g">' + lbl + '</div><div class="nall-items">');
      r.items.forEach(function (it) { h.push(itemEl(it, C, rootRel, 'nall-item')); });
      h.push('</div></div>');
    });
    h.push('</div></div>');
    h.push('<div class="ntoast" id="ntoast" role="status" aria-live="polite" hidden></div>');
    return h.join('\n');
  }

  var api = { renderBar: renderBar, renderOverlays: renderOverlays, esc: esc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NavMarkup = api;
})(typeof window !== 'undefined' ? window : this);
