/* CareUI — ICU Daily Check 탭 (#tab-care). 데이터: CARE_DATA · 환자: PatientExt · 상태: 환자(세션)별 localStorage
   해당 항목만 강조, 나머지는 접힘. 체크는 날짜 단위(매일 초기화). */
var CareUI = (function (D) {
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); };
  var HOST = 'tab-care', bound = false;

  /* ── 저장 (환자 세션별) ── */
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function sid() { var s = (typeof activeSess === 'function') ? activeSess() : null; return s ? String(s.id) : 'default'; }
  function loadAll() { try { return JSON.parse(localStorage.getItem(D.storageKey)) || {}; } catch (e) { return {}; } }
  function saveAll(a) { try { localStorage.setItem(D.storageKey, JSON.stringify(a)); } catch (e) {} }
  function pState() {
    var a = loadAll(), p = a[sid()] || {};
    p.flags = p.flags || {}; p.dates = p.dates || {}; p.checks = p.checks || {};
    return p;
  }
  function save(p) {
    var keys = Object.keys(p.checks).sort(); while (keys.length > D.keepDays) delete p.checks[keys.shift()];
    var a = loadAll(); a[sid()] = p; saveAll(a);
  }

  /* ── 사실(fact) 계산 ── */
  function patient() {
    var p = window.PatientExt ? PatientExt.get() : {};
    var h = p.height ? p.height / 100 : null;
    return { wt: p.wt, height: p.height, bmi: (h && p.wt) ? p.wt / (h * h) : null, obese: !!p.obese, ibw: p.ibw, doseWt: p.doseWt,
             crcl: p.crcl ? p.crcl.value : null, rrt: p.rrt || 'none', raw: p };
  }
  function togOn(id) { var t = $(id); return !!(t && t.classList.contains('on')); }
  function autoOn(f) { return !!(f.auto && f.auto.togs && f.auto.togs.some(togOn)); }
  function facts(st, pt) {
    var F = {};
    D.flags.forEach(function (f) { F[f.id] = !!st.flags[f.id] || autoOn(f); });
    D.derive.forEach(function (r) {
      var v = pt[r.key]; if (v == null) return;
      if ('ne' in r) F[r.id] = v !== r.ne;
      else if ('eq' in r) F[r.id] = v === r.eq;
      else if ('lt' in r) F[r.id] = v < r.lt;
      else if ('gte' in r) F[r.id] = v >= r.gte;
    });
    return F;
  }
  function match(w, F) {
    if (!w) return false;
    if (w === 'always') return true;
    var has = function (k) { return !!F[k]; };
    if (w.any && !w.any.some(has)) return false;
    if (w.all && !w.all.every(has)) return false;
    if (w.none && w.none.some(has)) return false;
    return true;
  }
  function level(it, F) { return it.when === 'always' ? 'core' : match(it.when, F) ? 'act' : 'na'; }
  function first(list, F) { return (list || []).filter(function (r) { return match(r.when, F); })[0] || null; }

  /* ── 체중 환산 ── */
  function basisWt(b, pt) {
    if (b === 'dosing') return pt.doseWt;
    if (b === 'nutrition') return pt.obese && pt.ibw ? pt.ibw : pt.wt;
    return pt.wt;
  }
  function pickHtml(r, pt) {
    if (!r) return '';
    var out = r.text ? '<b>' + esc(r.text) + '</b>' : '';
    if (r.perKg) {
      var w = basisWt(r.basis, pt);
      if (w) {
        var lo = Math.round(r.perKg[0] * w), hi = Math.round(r.perKg[1] * w);
        out += (out ? ' · ' : '') + '<b>' + (lo === hi ? lo : lo + '–' + hi) + ' ' + esc(r.unit) + '</b> <small>(' + r.perKg.filter(function (v, i, a) { return i === 0 || v !== a[0]; }).join('–') + '/kg × ' + Math.round(w) + ' kg)</small>';
      } else out += (out ? ' · ' : '') + r.perKg.join('–') + ' ' + esc(r.unit.replace(/\/일$/, '')) + '/kg <small>(체중 입력 시 환산)</small>';
    }
    return '<div class="cd-pick"><span class="cd-pl">' + esc(r.label || '권장') + '</span> ' + out + (r.note ? ' <small class="cd-pn">— ' + esc(r.note) + '</small>' : '') + '</div>';
  }
  function dplus(d) {
    if (!d) return null;
    var t = new Date(today() + 'T00:00:00'), s = new Date(d + 'T00:00:00');
    var n = Math.round((t - s) / 86400000); return isFinite(n) && n >= 0 ? n : null;
  }
  function dBadge(id, st) {
    var n = dplus(st.dates[id]); if (n == null) return '';
    var warn = D.dateWarn[id] != null && n >= D.dateWarn[id];
    return '<em class="cd-dn' + (warn ? ' warn' : '') + '">D+' + n + '</em>';
  }

  /* ── 렌더 ── */
  function flagsHtml(st, F) {
    return D.flags.map(function (f) {
      var auto = autoOn(f), on = F[f.id];
      return '<span class="cd-flag' + (on ? ' on' : '') + (auto ? ' auto' : '') + '">' +
        '<button type="button" data-cd-flag="' + f.id + '" aria-pressed="' + on + '"' + (f.hint ? ' title="' + esc(f.hint) + '"' : '') + (auto ? ' disabled' : '') + '>' +
        esc(f.icon) + ' ' + esc(f.label) + (auto ? ' <small>💉자동</small>' : '') + (f.date && on ? ' ' + dBadge(f.id, st) : '') + '</button>' +
        (f.date && on ? '<input type="date" data-cd-date="' + f.id + '" value="' + esc(st.dates[f.id] || '') + '" max="' + today() + '" aria-label="' + esc(f.label) + ' 시작일">' : '') +
        '</span>';
    }).join('');
  }
  /* 환자 상태: 하나라도 켜져 있으면(모바일) 한 줄 요약으로 접어 항목이 바로 보이게. 넓은 화면은 항상 펼침 */
  var fOpen = null;
  function wide() { return !!(D.ui.openMedia && window.matchMedia && window.matchMedia(D.ui.openMedia).matches); }
  function flagsWrap(st, F) {
    var on = D.flags.filter(function (f) { return F[f.id]; });
    var open = fOpen != null ? fOpen : (wide() || !on.length);
    var sum = on.length ? on.map(function (f) { return esc(f.icon + ' ' + f.label) + (f.date ? ' ' + dBadge(f.id, st) : ''); }).join(' · ') : '해당하는 상태를 켜세요';
    return '<details class="cd-fwrap"' + (open ? ' open' : '') + '><summary><span class="cd-fl">환자 상태</span><span class="cd-fsum">' + sum + '</span><span class="cd-fed" aria-hidden="true"></span></summary>' +
      '<div class="cd-flags" role="group" aria-label="환자 상태">' + flagsHtml(st, F) + '</div></details>';
  }
  function usesCrcl(it) {
    var refs = function (w) { return w && w !== 'always' ? [].concat(w.any || [], w.all || [], w.none || []) : []; };
    return [it.when, it.hold && it.hold.when].concat((it.pick || []).map(function (p) { return p.when; }), (it.pick2 || []).map(function (p) { return p.when; }))
      .some(function (w) { return refs(w).some(function (r) { return /^crcl/.test(r); }); });
  }
  function itemHtml(it, lv, F, st, pt, chk) {
    var hold = it.hold && match(it.hold.when, F);
    var body = '';
    if (F.aki && usesCrcl(it)) body += '<div class="cd-pit">⚠ AKI 표시 중: CrCl 추정 부정확 — Cr 추세·소변량으로 재판단</div>';
    if (hold) body += '<div class="cd-hold">⛔ ' + esc(it.hold.text) + '</div>';
    if (!hold) body += pickHtml(first(it.pick, F), pt);
    body += pickHtml(first(it.pick2, F), pt);
    if (it.showDates) body += '<div class="cd-dates">' + it.showDates.filter(function (k) { return F[k]; }).map(function (k) {
      var f = D.flags.filter(function (x) { return x.id === k; })[0]; return esc(f.icon + ' ' + f.label) + ' ' + (dBadge(k, st) || '<small>삽입일 미입력</small>');
    }).join(' · ') + '</div>';
    if (it.body) body += '<ul class="cd-body">' + it.body.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>';
    if (it.billing) body += '<div class="cd-bill">💳 ' + esc(it.billing) + '</div>';
    if (it.stop) body += '<div class="cd-stop">⏹ 중단: ' + esc(it.stop) + '</div>';
    if (it.pitfall) body += '<div class="cd-pit">⚠ ' + esc(it.pitfall) + '</div>';
    if (it.link) body += '<button type="button" class="cd-link" data-cd-go="' + esc(it.link.tab) + '">→ ' + esc(it.link.label) + '</button>';
    body += '<div class="cd-src">출처: ' + esc(it.src) + '</div>';
    var openMq = D.ui.openMedia && window.matchMedia && window.matchMedia(D.ui.openMedia).matches;
    var open = openMq && D.ui.openLevels.indexOf(lv) >= 0;
    return '<details class="cd-item lv-' + lv + (chk ? ' done' : '') + (hold ? ' held' : '') + '" id="cd-' + it.id + '"' + (open ? ' open' : '') + '>' +
      '<summary><span class="cd-code">' + esc(it.code) + '</span><span class="cd-tt"><b>' + esc(it.title) + '</b>' + (hold ? ' <em class="cd-hb">보류</em>' : '') +
      '<span class="cd-short">' + esc(it.short) + '</span></span>' +
      '<button type="button" class="cd-chk' + (chk ? ' on' : '') + '" data-cd-chk="' + it.id + '" aria-pressed="' + !!chk + '" aria-label="' + esc(it.title) + ' 오늘 확인">' + (chk ? '✓' : '') + '</button>' +
      '</summary><div class="cd-bd">' + body + '</div></details>';
  }
  function render() {
    var host = $(HOST); if (!host) return;
    var st = pState(), pt = patient(), F = facts(st, pt), dayChk = st.checks[today()] || {};
    var rows = D.items.map(function (it, i) { return { it: it, i: i, lv: level(it, F) }; });
    var order = { act: 0, core: 1, na: 2 };
    rows.sort(function (a, b) { return order[a.lv] - order[b.lv] || a.i - b.i; });
    var todo = rows.filter(function (r) { return r.lv !== 'na'; });
    var done = todo.filter(function (r) { return dayChk[r.it.id]; }).length;
    var nAct = rows.filter(function (r) { return r.lv === 'act'; }).length;
    var html = '<div class="cd-hd"><div class="cd-status">📋 ' + esc(D.status) + '</div>' +
      '<div class="cd-pt">' + (window.PatientExt ? PatientExt.summaryHtml(pt.raw) : '') + (pt.bmi ? ' · BMI <b>' + pt.bmi.toFixed(1) + '</b>' : '') + '</div>' +
      flagsWrap(st, F) +
      '<div class="cd-sum"><span>해당 <b class="cd-n-act">' + nAct + '</b></span><span>오늘 확인 <b>' + done + '</b>/' + todo.length + '</span>' +
      '<div class="cd-bar"><i style="width:' + (todo.length ? Math.round(done / todo.length * 100) : 0) + '%"></i></div></div></div>';
    var cur = null;
    rows.forEach(function (r) {
      if (r.lv !== cur) { html += (cur ? '</div>' : '') + '<div class="cd-sec cd-sec-' + r.lv + '">' + esc(D.levels[r.lv].label) + '</div><div class="cd-grid">'; cur = r.lv; }
      html += itemHtml(r.it, r.lv, F, st, pt, dayChk[r.it.id]);
    });
    if (cur) html += '</div>';
    /* 펼침 상태 유지(재렌더 시) */
    var opened = {}; host.querySelectorAll('details.cd-item').forEach(function (d) { opened[d.id] = d.open; });
    host.innerHTML = html;
    Object.keys(opened).forEach(function (id) { var d = $(id); if (d) d.open = opened[id]; });
    bind();
  }

  /* ── 이벤트 ── */
  function bind() {
    if (bound) return; bound = true;
    var host = $(HOST);
    host.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-cd-chk]');
      if (b) {
        ev.preventDefault(); ev.stopPropagation();
        var st = pState(), d = today(); st.checks[d] = st.checks[d] || {};
        var id = b.getAttribute('data-cd-chk'); if (st.checks[d][id]) delete st.checks[d][id]; else st.checks[d][id] = 1;
        save(st); render(); return;
      }
      var f = ev.target.closest('[data-cd-flag]');
      if (f) {
        fOpen = true;
        var s2 = pState(), k = f.getAttribute('data-cd-flag'); s2.flags[k] = !s2.flags[k];
        if (s2.flags[k] && D.flags.some(function (x) { return x.id === k && x.date; }) && !s2.dates[k]) s2.dates[k] = today();
        save(s2); render(); if (window.PatientExt && PatientExt.refresh) PatientExt.refresh(); return;
      }
      var g = ev.target.closest('[data-cd-go]');
      if (g && window.NavUI) NavUI.go(g.getAttribute('data-cd-go'));
    });
    host.addEventListener('toggle', function (ev) { if (ev.target.classList && ev.target.classList.contains('cd-fwrap')) fOpen = ev.target.open; }, true);
    host.addEventListener('change', function (ev) {
      var t = ev.target; if (!t.hasAttribute('data-cd-date')) return;
      var st = pState(); st.dates[t.getAttribute('data-cd-date')] = t.value || ''; save(st); render();
    });
  }
  function searchEntries() {
    return D.items.map(function (it) {
      return { kind: 'section', label: it.title, extra: (it.alias || []).concat([it.short]), path: 'ICU Daily Check · ' + it.code, icon: '📋', tab: 'care', el: 'cd-' + it.id, reveal: 'careReveal' };
    });
  }
  function reveal(id) { render(); var d = $(id); if (d) d.open = true; }
  function init() {
    if (!$(HOST)) return;
    if (window.PatientExt) {
      PatientExt.onChange(function () { if (isVisible()) render(); });
      PatientExt.onSwitch(function () { fOpen = null; var h = $(HOST); if (h) h.innerHTML = ''; if (isVisible()) render(); });
    }
    if (window.NavSearch) NavSearch.register(searchEntries);
  }
  function isVisible() { var h = $(HOST); return !!(h && h.style.display !== 'none' && h.offsetParent !== null); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  return { render: render, reveal: reveal, facts: function () { return facts(pState(), patient()); } };
})(CARE_DATA);
function renderCareTab() { CareUI.render(); }
function careReveal(id) { CareUI.reveal(id); }
