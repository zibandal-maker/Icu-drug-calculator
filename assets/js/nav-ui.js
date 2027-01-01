/* ═══════════════════════════════════════════════════════════════
   NavUI — 상단 메뉴 바 · 드롭다운 서브메뉴 · 전체메뉴/검색 · 라우팅 (v4β)
   원칙: 한 화면 안에서 스크롤 없이 찾는다. 모든 메뉴 정의는 NAV_CONFIG.
   ═══════════════════════════════════════════════════════════════ */
var NavUI = (function (R) {
  var C = R.config, U = C.ui, S = C.search;
  var $ = function (id) { return document.getElementById(id); };
  var state = { tab: null, sheet: null, silent: false, index: null, results: [], sel: 0 };
  var rootRel = (document.querySelector('meta[name="icucalc:root"]') || {}).content || '';
  var homeTab = C.home.tab;   /* 첫 화면 탭 (뒤로가기 목적지) — 진입 페이지와 무관 */
  var isHome = document.documentElement.getAttribute('data-route') === 'home';
  var finePointer = window.matchMedia && window.matchMedia('(pointer:fine)').matches;

  /* ───────── 라우팅 ───────── */
  var ROOT_URL = (function () { try { return new URL(rootRel || './', location.href); } catch (e) { return null; } })();
  function rootPath() { return ROOT_URL ? ROOT_URL.pathname : '/'; }
  function slugFromLocation() {
    var rest = location.pathname.slice(rootPath().length).replace(/index\.html$/, '');
    return rest.split('/')[0] || '';
  }
  function tabFromLocation() {
    var it = R.bySlug(slugFromLocation());
    return it ? it.tab : C.home.tab;
  }
  function urlFor(it) { return new URL((it && it.slug ? it.slug + '/' : ''), ROOT_URL || location.href).href; }
  function pushRoute(it) {
    if (!it || it.noPage || !it.slug) return;
    var target = urlFor(it);
    if (target === location.href) return;
    try { history.pushState({ tab: it.tab }, '', target); } catch (e) { /* file:// 등 */ }
  }

  /* ───────── 뒤로가기 (history.mode) ─────────
     'home': 히스토리를 [base, top] 2단으로 유지.
       · 사용자가 처음 화면을 만지면 top을 1개 쌓음 (브라우저는 사용자 조작 없이 쌓은 기록을 건너뜀)
       · 탭 이동은 top을 '교체'(replace) → 아무리 돌아다녀도 기록은 2단
       · 뒤로 → base 도착 → 첫 화면으로 + 안내 토스트 → 다음 조작 시 top 재적재
       · 첫 화면에서 뒤로 1회 더 → 사이트 종료(정상 동작) */
  var H = C.history || { mode: 'stack' };
  var hist = { top: false, quiet: false };
  function routeUrl(tab) {
    var it = R.byTab(tab);
    if (!it || it.noPage || !it.slug) return location.href;
    return urlFor(it);
  }
  function homeUrl() { return (ROOT_URL || location).href; }
  /* 브라우저(Chrome·TWA)는 '사용자 활성화' 없이 쌓은 기록을 뒤로가기에서 건너뜀 → 그 순간에만 top을 쌓는다.
     활성화 이벤트: 터치는 touchend/pointerup(손가락을 뗄 때), 마우스는 pointerdown, 키보드 keydown. (touchstart·pointerdown(터치)는 해당 안 됨) */
  function activated() { var ua = navigator.userActivation; return !ua || ua.isActive; }
  function ensureTop() {
    if (H.mode !== 'home' || hist.top || !activated()) return;
    try { history.pushState({ nav: 'top', tab: state.tab }, '', location.href); hist.top = true; } catch (e) {}
  }
  function recordRoute(tab) {
    if (H.mode !== 'home') { pushRoute(R.byTab(tab)); return; }
    if (tab === homeTab && hist.top) { hist.quiet = true; history.back(); return; }   /* 첫 화면으로 = 기록 한 칸 비우기 */
    ensureTop();
    try { history.replaceState({ nav: hist.top ? 'top' : 'base', tab: tab }, '', routeUrl(tab)); } catch (e) {}
  }
  function closeOverlays() {
    var closed = false;
    if (state.sheet) { closeSheet(); closed = true; }
    var cl = $('ncl'); if (cl && !cl.hidden) { closeChangelog(); closed = true; }
    var fb = $('fb-overlay');
    if (fb && fb.style.display && fb.style.display !== 'none' && typeof window.closeFeedback === 'function') { window.closeFeedback(); closed = true; }
    return closed;
  }
  function onPop(ev) {
    if (H.mode !== 'home') { go(tabFromLocation(), { silent: true }); return; }
    var st = ev.state || {};
    if (st.nav === 'top') { hist.top = true; go(st.tab || tabFromLocation(), { silent: true }); return; }
    hist.top = false;
    var quiet = hist.quiet; hist.quiet = false;
    if (closeOverlays()) {                     /* 열린 메뉴·팝업만 닫고 화면은 유지 */
      try { history.replaceState({ nav: 'base', tab: state.tab }, '', routeUrl(state.tab)); } catch (e) {}
      return;
    }
    var wasHome = state.tab === homeTab;
    go(homeTab, { silent: true });
    try { history.replaceState({ nav: 'base', tab: homeTab }, '', homeUrl()); } catch (e) {}
    applySeo(R.byTab(homeTab));
    if (!quiet) toast(wasHome ? H.exitHint : H.homeHint);
  }
  function initHistory() {
    if (H.mode === 'home') {
      try { history.replaceState({ nav: 'base', tab: state.tab }, '', location.href); } catch (e) {}
      var arm = function () { ensureTop(); };
      (H.armEvents || ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']).forEach(function (t) { document.addEventListener(t, arm, { capture: true, passive: true }); });
    }
    window.addEventListener('popstate', onPop);
  }

  /* ───────── 모바일 스크롤 시 환자정보 숨김 (stickyCollapse) ───────── */
  var SC = C.stickyCollapse || {};
  var sc = { collapsed: false, lastY: 0, mq: null, bar: null, nav: null, chip: null };
  function chipText() {
    var ch = SC.chip || {};
    var n = ($(ch.nameId) || {}).value; var w = ($(ch.weightId) || {}).value;
    var s = (typeof activeSess === 'function') ? activeSess() : null;
    var p = window.PatientExt ? PatientExt.get() : null;
    var cr = p && p.crcl ? ' · CrCl ' + Math.round(p.crcl.value) : '';
    var rr = p && p.rrt && p.rrt !== 'none' ? ' · ' + p.rrt.toUpperCase() : '';
    return '<span class="pt-mini-tx">👤 ' + escH((n && n.trim()) || (s && s.name) || ch.fallbackName) + ' · ' + escH(w || '—') + ' ' + escH(ch.unit) + cr + rr + '</span><span class="pt-mini-act">' + escH(ch.action || '▾ 펼치기') + '</span>';
  }
  function escH(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function setCollapsed(on) {
    if (!sc.bar || on === sc.collapsed) return;
    sc.collapsed = on;
    if (on) {
      var off = sc.nav.offsetTop - 2;          /* 메뉴 위쪽(환자 정보) 높이만큼 위로 밀어 올림 — 레이아웃 높이는 그대로라 화면이 튀지 않음 */
      sc.bar.style.top = (-off) + 'px';
      sc.chip.innerHTML = chipText();
    } else {
      sc.bar.style.top = '';
    }
    sc.bar.classList.toggle('is-collapsed', on);
    sc.chip.hidden = !on;
  }
  function keepOpen() {
    if (state.sheet) return true;
    var ae = document.activeElement;
    if (ae && sc.bar.contains(ae) && /INPUT|SELECT|TEXTAREA/.test(ae.tagName)) return true;
    return (SC.keepOpenIds || []).some(function (id) { var el = $(id); return el && el.offsetParent !== null; });
  }
  function onScrollCollapse() {
    if (sc.lock) return;
    var y = window.scrollY || 0;
    if (!sc.mq || !sc.mq.matches) { setCollapsed(false); sc.lastY = y; return; }
    if (keepOpen()) { setCollapsed(false); sc.lastY = y; return; }
    if (SC.expandOn === 'top') {
      /* 위로 스크롤해도 펼치지 않음(펼쳐지는 바가 보던 내용을 덮어 시점이 바뀌는 문제) →
         바가 원래 자리로 돌아오는 맨 위에서만 펼침. 중간에서는 슬림바(▾ 펼치기)로 수동 */
      if (y <= naturalTop() + (SC.expandSlack || 0)) { setCollapsed(false); sc.lastY = y; return; }
      var d1 = y - sc.lastY;
      if (Math.abs(d1) < SC.delta) return;
      if (d1 > 0 && y >= SC.minScroll) setCollapsed(true);
      sc.lastY = y; return;
    }
    if (y < SC.minScroll) { setCollapsed(false); sc.lastY = y; return; }
    var d = y - sc.lastY;
    if (Math.abs(d) < SC.delta) return;
    setCollapsed(d > 0);
    sc.lastY = y;
  }
  function naturalTop() {   /* 바가 고정되기 시작하는 스크롤 위치 (= 바 바로 앞 기준점의 문서상 위치) */
    if (!sc.anchor) return 0;
    return sc.anchor.getBoundingClientRect().top + (window.scrollY || 0);
  }
  function initStickyCollapse() {
    if (!SC.enabled) return;
    sc.bar = $(SC.barId); sc.nav = $(SC.navId);
    if (!sc.bar || !sc.nav) return;
    sc.mq = window.matchMedia ? window.matchMedia(SC.media) : null;
    sc.anchor = document.createElement('div'); sc.anchor.setAttribute('aria-hidden', 'true'); sc.anchor.style.height = '0';
    sc.bar.parentNode.insertBefore(sc.anchor, sc.bar);
    sc.chip = document.createElement('button');
    sc.chip.type = 'button'; sc.chip.className = 'pt-mini'; sc.chip.hidden = true;
    sc.chip.setAttribute('aria-label', '환자 정보 펼치기');
    sc.chip.addEventListener('click', function () { setCollapsed(false); sc.lastY = window.scrollY || 0; });
    sc.bar.appendChild(sc.chip);
    window.addEventListener('scroll', onScrollCollapse, { passive: true });
    if (sc.mq && sc.mq.addEventListener) sc.mq.addEventListener('change', onScrollCollapse);
  }

  /* ───────── 업데이트 안내 팝업 (CHANGELOG) ───────── */
  var CL = window.CHANGELOG || null;
  function seenVer() { try { return localStorage.getItem(CL.storageKey); } catch (e) { return null; } }
  function isReturning() { return !!CL.isReturning; }   /* changelog.js 로드 시점(세션 생성 전)에 판정 */
  function unseenEntries() {
    var seen = seenVer(), out = [];
    for (var i = 0; i < CL.entries.length; i++) { if (CL.entries[i].version === seen) break; out.push(CL.entries[i]); }
    return out.slice(0, CL.maxShow || 3);
  }
  function renderChangelog(entries) {
    var box = $('ncl');
    if (!box) {
      box = document.createElement('div'); box.id = 'ncl'; box.className = 'ncl-bd'; box.hidden = true;
      box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', CL.title);
      document.body.appendChild(box);
      box.addEventListener('click', function (ev) { if (ev.target === box || ev.target.closest('[data-ncl-close]')) closeChangelog(); });
    }
    var E = NavMarkup.esc;
    box.innerHTML = '<div class="ncl"><div class="ncl-hd">' + E(CL.title) + '</div><div class="ncl-body">' +
      entries.map(function (en) {
        return '<div class="ncl-ver"><div class="ncl-vh"><b>v' + E(en.version) + '</b> · ' + E(en.date) + (en.headline ? ' — ' + E(en.headline) : '') + '</div><ul>' +
          en.items.map(function (x) { return '<li' + (x.key ? ' class="key"' : '') + '>' + (x.icon ? '<span class="ncl-ic">' + E(x.icon) + '</span>' : '') + E(x.text) + '</li>'; }).join('') +
          '</ul></div>';
      }).join('') + '</div><button type="button" class="ncl-ok" data-ncl-close>' + E(CL.okLabel) + '</button></div>';
    box.hidden = false;
  }
  function closeChangelog() {
    var box = $('ncl'); if (box) box.hidden = true;
    try { localStorage.setItem(CL.storageKey, CL.entries[0].version); } catch (e) {}
  }
  function openChangelog(all) { if (CL) renderChangelog(all ? CL.entries.slice(0, CL.maxShow || 3) : unseenEntries()); }
  function initChangelog() {
    if (!CL || !CL.entries || !CL.entries.length) return;
    document.addEventListener('click', function (ev) { var t = ev.target.closest && ev.target.closest('[data-open-changelog]'); if (t) { ev.preventDefault(); openChangelog(true); } });
    if (seenVer() === CL.entries[0].version) return;
    if (!isReturning() && !CL.showToNewUsers) { try { localStorage.setItem(CL.storageKey, CL.entries[0].version); } catch (e) {} return; }
    var list = unseenEntries();
    if (list.length) setTimeout(function () { renderChangelog(list); }, CL.delayMs || 400);
  }
  function applySeo(it) {
    var seo = (isHome && it && it.tab === homeTab && slugFromLocation() === '') ? C.home.seo : (it && it.seo);
    if (!seo) return;
    document.title = seo.title === C.home.seo.title ? seo.title : seo.title + C.site.titleSuffix;
    var h1 = document.querySelector('[data-page-h1]'); if (h1) h1.textContent = seo.h1;
    var p = document.querySelector('[data-page-intro]'); if (p) p.textContent = seo.intro;
    var dl = document.querySelector('[data-page-drugs]');
    if (dl) {
      var names = (window.DRUGS || []).filter(function (d) { return it && d.tab === it.tab; })
        .map(function (d) { return d.name + (d.nameKr ? ' (' + d.nameKr.split('·')[0].trim() + ')' : ''); });
      dl.textContent = names.length ? '포함 약물: ' + names.join(', ') : '';
    }

    var dg = document.querySelector('[data-page-digest]');
    if (dg) dg.hidden = !(it && dg.getAttribute('data-digest-tab') === it.tab);
  }

  /* ───────── 상태 표시 ───────── */
  function lastMap() { try { return JSON.parse(localStorage.getItem(U.storageKey) || '{}'); } catch (e) { return {}; } }
  function remember(it) {
    if (!U.rememberLastPerGroup || !it || !it.group) return;
    var m = lastMap(); m[it.group] = it.id;
    try { localStorage.setItem(U.storageKey, JSON.stringify(m)); } catch (e) {}
  }
  function paint(tab) {
    var it = R.byTab(tab);
    Array.prototype.forEach.call(document.querySelectorAll('.gnav-btn[data-group]'), function (b) {
      var on = !!it && b.getAttribute('data-group') === it.group;
      b.classList.toggle('on', on);
      if (b.hasAttribute('data-direct')) { if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
      var cur = b.querySelector('[data-cur]'); if (cur) cur.textContent = on ? it.label : '';
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (a) {
      var on = a.getAttribute('data-tab') === tab;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  /* core.switchTab이 호출 */
  function onTabChange(tab) {
    var it = R.byTab(tab);
    state.tab = tab;
    paint(tab);
    remember(it);
    if (!state.silent) recordRoute(tab);
    if (it && !it.noPage) applySeo(it);
    if (window.IcuAnalytics) window.IcuAnalytics.route();
  }

  function go(tab, opts) {
    opts = opts || {};
    closeSheet();
    if (!R.isTab(tab)) return;
    state.silent = !!opts.silent;
    try { switchTab(tab); } finally { state.silent = false; }
    if (!opts.keepScroll) window.scrollTo(0, 0);
  }

  /* ───────── 시트 ───────── */
  function openSheet(id) {
    if (state.sheet === id) { closeSheet(); return; }
    closeSheet(true);
    var el = $('nsheet-' + id); if (!el) return;
    el.hidden = false; $('nsheet-bd').hidden = false;
    state.sheet = id;
    document.body.classList.add('nsheet-open');
    var btn = document.querySelector('.gnav-btn[data-group="' + id + '"],.gnav-btn[data-menu="' + id + '"]');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    place();
    if (id === C.menuButton.id) {
      buildIndex();
      if (finePointer) setTimeout(function () { $('nsearch-inp').focus(); }, 30);
    }
  }
  function closeSheet(keepBd) {
    if (!state.sheet) return;
    var el = $('nsheet-' + state.sheet); if (el) el.hidden = true;
    if (!keepBd) $('nsheet-bd').hidden = true;
    Array.prototype.forEach.call(document.querySelectorAll('.gnav-btn[aria-expanded]'), function (b) { b.setAttribute('aria-expanded', 'false'); });
    document.body.classList.remove('nsheet-open');
    if (state.sheet === C.menuButton.id) { var inp = $('nsearch-inp'); inp.value = ''; inp.blur(); renderResults([]); }
    state.sheet = null;
  }
  /* 드롭다운 위치: 메뉴 바 바로 아래. 넓은 화면은 버튼 기준 고정폭, 좁은 화면은 바 전체 폭 */
  function place() {
    if (!state.sheet || state.sheet === C.menuButton.id) return;
    var el = $('nsheet-' + state.sheet), bar = $('gnav');
    var btn = document.querySelector('.gnav-btn[data-group="' + state.sheet + '"]');
    if (!el || !bar || !btn) return;
    var br = bar.getBoundingClientRect(), bt = btn.getBoundingClientRect(), vw = document.documentElement.clientWidth;
    el.style.top = Math.round(br.bottom + 6) + 'px';
    if (vw >= U.wideBreakpoint) {
      var w = Math.min(U.dropdownWidth, vw - 16);
      el.style.width = w + 'px';
      el.style.left = Math.round(Math.max(8, Math.min(bt.left, vw - w - 8))) + 'px';
    } else {
      el.style.width = Math.round(br.width) + 'px';
      el.style.left = Math.round(br.left) + 'px';
    }
  }
  function toast(msg) {
    var t = $('ntoast'); if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, 1600);
  }

  /* ───────── 검색 ───────── */
  /* 외부 모듈(항생제·중독 등)이 검색 항목을 등록: NavSearch.register(fn → [{kind,label,extra,path,icon,tab,el}]) */
  var extSources = [];
  window.NavSearch = { register: function (fn) { extSources.push(fn); state.index = null; } };
  var CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  /* 비교용 정규화: 소문자 + 한글·영문·숫자만 (이모지·기호 제거 → '⏱️ SBT'도 SBT로 시작) */
  function norm(s) { return String(s || '').toLowerCase().replace(/[^0-9a-z\u3131-\u318e\uac00-\ud7a3]/g, ''); }
  function cho(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      out += (c >= 0xAC00 && c <= 0xD7A3) ? CHO[Math.floor((c - 0xAC00) / 588)] : s[i];
    }
    return out;
  }
  function entry(kind, label, extra, path, icon, act) {
    var fields = [label].concat(extra || []).filter(Boolean).map(norm);
    return { kind: kind, label: label, path: path, icon: icon, act: act, f: fields, c: fields.map(cho) };
  }
  function cleanText(el) {
    var c = el.cloneNode(true);
    S.sectionStrip.forEach(function (sel) { Array.prototype.forEach.call(c.querySelectorAll(sel), function (x) { x.remove(); }); });
    var t = c.textContent.replace(/\s+/g, ' ').trim();
    return t.length > S.sectionMaxLen ? t.slice(0, S.sectionMaxLen - 1) + '…' : t;
  }
  function buildIndex() {
    if (state.index) return state.index;
    var idx = [];
    extSources.forEach(function (fn) {
      try { (fn() || []).forEach(function (x) { idx.push(entry(x.kind || 'section', x.label, x.extra, x.path, x.icon, { tab: x.tab, el: x.el, reveal: x.reveal })); }); } catch (e) {}
    });
    C.items.forEach(function (it) {
      var g = R.group(it.group);
      idx.push(entry('menu', it.label, it.keywords, (g && g.label) || '', it.icon, { item: it }));
    });
    (window.DRUGS || []).forEach(function (d) {
      var it = R.byTab(d.tab); if (!it) return;
      idx.push(entry('drug', d.name, [d.nameKr].concat(S.aliases[d.id] || [], [d.sub]), it.label + (d.nameKr ? ' · ' + d.nameKr : ''), it.icon, { tab: d.tab, el: d.id }));
    });
    var sel = S.sectionSelectors.join(',');
    R.tabIds().forEach(function (tab) {
      if ((S.sectionExcludeTabs || []).indexOf(tab) >= 0) return;
      var host = $('tab-' + tab), it = R.byTab(tab); if (!host) return;
      Array.prototype.forEach.call(host.querySelectorAll(sel), function (el) {
        var t = cleanText(el); if (!t) return;
        var al = [];
        (S.sectionAliases || []).forEach(function (a) { if (t.toLowerCase().indexOf(a[0].toLowerCase()) >= 0) al = al.concat(a[1].split(' ')); });
        idx.push(entry('section', t, al, it.label, it.icon, { tab: tab, node: el }));
      });
    });
    state.index = idx;
    return idx;
  }
  /* 점수: 완전일치 > 이름 앞부분 > 별칭 앞부분 > 포함(짧은 영문 약어는 포함 불인정) > 초성 */
  function score(e, q, qc, choOnly, hasJamo) {
    var best = 0, shortLatin = q.length <= 2 && /^[a-z0-9]+$/.test(q);
    for (var i = 0; i < e.f.length; i++) {
      var f = e.f[i], c = e.c[i], s = 0, pos = choOnly ? -1 : f.indexOf(q);
      if (!choOnly && f === q) s = 1000;
      else if (pos === 0) s = i === 0 ? 300 : 250;
      else if (pos > 0 && !shortLatin) s = i === 0 ? 150 : 80;
      if (!s && hasJamo) { var cp = c.indexOf(qc); if (cp === 0) s = 120; else if (cp > 0) s = 60; }
      if (i > 0 && S.kinds[e.kind].keywordCap) s = Math.min(s, S.kinds[e.kind].keywordCap);
      if (s > best) best = s;
    }
    return best ? best + S.kinds[e.kind].weight : 0;
  }
  function search(q) {
    var nq = norm(q); if (nq.length < S.minChars) return [];
    var choOnly = /^[ㄱ-ㅎ]+$/.test(nq), hasJamo = /[ㄱ-ㅎ]/.test(nq), qc = cho(nq);
    return buildIndex().map(function (e) { return { e: e, s: score(e, nq, qc, choOnly, hasJamo) }; })
      .filter(function (r) { return r.s > 0; })
      .sort(function (a, b) { return b.s - a.s || a.e.label.length - b.e.label.length; })
      .slice(0, S.maxResults).map(function (r) { return r.e; });
  }
  function renderResults(list) {
    state.results = list; state.sel = 0;
    var box = $('nsearch-res'), all = $('nall'), q = $('nsearch-inp').value.trim();
    if (!q) { box.hidden = true; all.hidden = false; return; }
    all.hidden = true; box.hidden = false;
    if (!list.length) { box.innerHTML = '<div class="nres-empty">결과 없음</div>'; return; }
    box.innerHTML = list.map(function (e, i) {
      var planned = e.act.item && !R.isLive(e.act.item);
      return '<button type="button" class="nres' + (i === 0 ? ' sel' : '') + (planned ? ' is-planned' : '') + '" role="option" data-i="' + i + '">' +
        '<span class="nres-ic" aria-hidden="true">' + NavMarkup.esc(e.icon) + '</span>' +
        '<span class="nres-tx"><span class="nres-lb">' + NavMarkup.esc(e.label) + '</span><span class="nres-path">' + NavMarkup.esc(e.path) + '</span></span>' +
        '<span class="nres-kind k-' + e.kind + '">' + (planned ? C.ui.plannedLabel : S.kinds[e.kind].label) + '</span></button>';
    }).join('');
  }
  function openAncestors(node) {
    for (var p = node; p && p !== document.body; p = p.parentElement) {
      if (p.tagName === 'DETAILS') p.open = true;
    }
    if (node.tagName === 'SUMMARY' && node.parentElement) node.parentElement.open = true;
    S.expanders.forEach(function (x) {
      var btns = [];
      if (node.matches && node.matches(x.selector)) btns.push(node);
      for (var p = node.parentElement; p; p = p.parentElement) {
        var prev = p.previousElementSibling;
        if (prev && prev.matches && prev.matches(x.selector)) btns.push(prev);
      }
      btns.forEach(function (b) { if (!b.classList.contains(x.openClass) && typeof window[x.fn] === 'function') window[x.fn](b); });
    });
  }
  /* 상단 고정바에 가리지 않도록 오프셋 스크롤 */
  function scrollToEl(el) {
    if (!el) return;
    var bar = $(SC.barId || 'sticky-bar');
    var abs = el.getBoundingClientRect().top + window.scrollY;
    var full = bar ? bar.offsetHeight : 0, y;
    var mobile = sc && sc.bar && sc.mq && sc.mq.matches;
    if (mobile && abs - full - 8 > SC.minScroll) {
      /* 모바일: 이동하는 동안 환자줄 숨김 고정(위로 스크롤돼도 다시 펼쳐져 대상을 가리지 않게) */
      sc.lock = true; setCollapsed(true);
      y = abs - ($('gnav') ? $('gnav').offsetHeight : 0) - (sc.chip ? (sc.chip.offsetHeight || 30) : 0) - 16;
      clearTimeout(sc.lockT); sc.lockT = setTimeout(function () { sc.lock = false; sc.lastY = window.scrollY || 0; }, 900);
    } else {
      if (mobile) setCollapsed(false);
      y = abs - full - 8;
    }
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  }
  function pick(e) {
    if (!e) return;
    var a = e.act;
    if (a.item) {
      if (!R.isLive(a.item)) { toast(a.item.label + ' — ' + C.ui.plannedLabel + '인 메뉴입니다'); return; }
      go(a.item.tab); return;
    }
    go(a.tab, { keepScroll: true });
    if (a.reveal && typeof window[a.reveal] === 'function') try { window[a.reveal](a.el); } catch (er) {}
    var node = a.node || (a.el && $(a.el));
    if (!node) { window.scrollTo(0, 0); return; }
    if (a.el && !node.classList.contains('open')) node.classList.add('open');
    openAncestors(node);
    setTimeout(function () {
      scrollToEl(node);
      node.classList.add('nflash'); setTimeout(function () { node.classList.remove('nflash'); }, 1400);
    }, 30);
  }

  /* ───────── 맨 위로 (scrollTop) ───────── */
  var ST = C.scrollTop || {}, fab = null;
  function toTop() {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try { window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
  }
  function retapTop(btn) {   /* 지금 보고 있는 화면의 메뉴를 다시 누름 + 아래로 내려가 있음 → 맨 위로 */
    if (!ST.retapActive || state.sheet || !btn.classList.contains('on')) return false;
    if ((window.scrollY || 0) < (ST.retapMinScroll || 0)) return false;
    toTop(); return true;
  }
  function typing() { var ae = document.activeElement; return !!(ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName) && ae.type !== 'checkbox' && ae.type !== 'radio' && ae.type !== 'button'); }
  function updateFab() {
    if (!fab) return;
    var F = ST.fab, show = (window.scrollY || 0) > (window.innerHeight || 600) * (F.showAfter || 2) && !(F.hideWhileTyping && typing()) && !state.sheet;
    if (show === !fab.hidden) return;
    fab.hidden = !show;
  }
  function initFab() {
    var F = ST.fab; if (!F || !F.enabled) return;
    fab = document.createElement('button');
    fab.type = 'button'; fab.className = 'ntop'; fab.hidden = true;
    fab.setAttribute('aria-label', F.label); fab.title = F.label; fab.textContent = F.icon;
    fab.addEventListener('click', function () { fab.blur(); toTop(); });
    document.body.appendChild(fab);
    window.addEventListener('scroll', updateFab, { passive: true });
    window.addEventListener('resize', updateFab);
    document.addEventListener('focusin', updateFab); document.addEventListener('focusout', function () { setTimeout(updateFab, 0); });
  }

  /* ───────── 바인딩 ───────── */
  function bind() {
    document.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.nodeType === 1 ? ev.target : (ev.target && ev.target.parentElement);
      if (!t || !t.closest) return;
      var gb = t.closest('.gnav-btn[data-group]');
      if (gb) {
        if (retapTop(gb)) { ev.preventDefault(); return; }
        if (gb.hasAttribute('data-direct')) { ev.preventDefault(); go(gb.getAttribute('data-direct')); return; }
        openSheet(gb.getAttribute('data-group')); return;
      }
      if (t.closest('.gnav-btn[data-menu]')) { openSheet(C.menuButton.id); return; }
      var a = t.closest('.nsheet [data-tab]');
      if (a) { ev.preventDefault(); go(a.getAttribute('data-tab')); return; }
      var pl = t.closest('.nsheet [data-planned]');
      if (pl) { var it = R.item(pl.getAttribute('data-planned')); toast((it ? it.label : '') + ' — ' + U.plannedLabel + '인 메뉴입니다'); return; }
      var r = t.closest('.nres');
      if (r) { pick(state.results[+r.getAttribute('data-i')]); return; }
      if (t.id === 'nsheet-bd' || t.closest('#nsearch-close')) { closeSheet(); return; }
    });
    var inp = $('nsearch-inp');
    inp.addEventListener('input', function () { renderResults(search(inp.value)); });
    inp.addEventListener('keydown', function (ev) {
      var n = state.results.length;
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        if (!n) return; ev.preventDefault();
        state.sel = (state.sel + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n;
        Array.prototype.forEach.call(document.querySelectorAll('.nres'), function (b, i) { b.classList.toggle('sel', i === state.sel); });
      } else if (ev.key === 'Enter') { ev.preventDefault(); pick(state.results[state.sel]); }
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') closeSheet();
      if (ev.key === '/' && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) { ev.preventDefault(); openSheet(C.menuButton.id); $('nsearch-inp').focus(); }
    });
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { passive: true });
    initHistory();
    initFab();
  }

  /* 설정된 접힘 영역을 기본 펼침 (details → open, 그 외 → expanders 규칙).
     media 조건이 있으면 그 화면에서만 — 창을 넓히면 그때 펼침, 좁힐 때 강제로 접지는 않음 */
  function openDefaults() {
    (U.openOnLoad || []).forEach(function (rule) {
      if (typeof rule === 'string') rule = { selector: rule };
      function apply() {
        Array.prototype.forEach.call(document.querySelectorAll(rule.selector), function (el) {
          if (el.tagName === 'DETAILS') el.open = true; else openAncestors(el);
        });
      }
      if (!rule.media || !window.matchMedia) { apply(); return; }
      var mq = window.matchMedia(rule.media);
      if (mq.matches) apply();
      var onChange = function (e) { if (e.matches) apply(); };
      if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
    });
  }
  function boot() {
    document.body.classList.add('has-gnav');
    openDefaults();
    bind();
    var tab = tabFromLocation();
    if (!R.isTab(tab)) tab = homeTab;
    go(tab, { silent: true, keepScroll: true });
    if (H.mode === 'home') { try { history.replaceState({ nav: 'base', tab: state.tab }, '', location.href); } catch (e) {} }
    initStickyCollapse();
    initChangelog();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  return { scrollToEl: scrollToEl, reapplyOpenDefaults: function () { (U.openOnLoad || []).forEach(function (r) { if (typeof r === 'string') r = { selector: r }; if (r.media && window.matchMedia && !window.matchMedia(r.media).matches) return; Array.prototype.forEach.call(document.querySelectorAll(r.selector), function (el) { if (el.tagName === 'DETAILS') el.open = true; }); }); },
    onTabChange: onTabChange, go: go, open: openSheet, close: closeSheet, search: search, state: state, openChangelog: openChangelog, setCollapsed: setCollapsed };
})(NavRegistry);
