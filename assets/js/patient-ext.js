/* PatientExt — 환자 세부정보 패널 · 파생값(IBW·AdjBW·BSA·CrCl·eGFR) · 기존 계산기 연동
   다른 모듈은 PatientExt.get() / PatientExt.onChange(fn) 만 사용. */
var PatientExt = (function (P) {
  var $ = function (id) { return document.getElementById(id); };
  var subs = [], switchSubs = [], syncing = false, wtTimer = null;
  function num(id) { var el = $(id); var v = el ? parseFloat(el.value) : NaN; return isFinite(v) && v > 0 ? v : null; }
  function opt(group, v) { return group.options.filter(function (o) { return o.v === v; })[0] || null; }

  function get() {
    var r = { wt: (typeof bwt === 'function') ? bwt() : null };
    P.fields.forEach(function (f) { r[f.key] = num(f.id); });
    var sx = opt(P.sex, num(P.sex.id)); r.sex = sx ? sx.code : null;
    var rr = opt(P.rrt, num(P.rrt.id) || 0); r.rrt = rr ? rr.code : 'none';
    r.ibw = (r.height && r.sex && typeof calcIBW === 'function') ? calcIBW(r.height, r.sex === 'M' ? 'male' : 'female') : null;
    if (r.ibw != null && r.ibw <= 0) r.ibw = null;
    var DW = P.dosingWeight;
    r.obese = !!(r.ibw && r.wt > DW.obeseRatio * r.ibw);
    r.adjbw = r.ibw ? r.ibw + DW.adjFactor * (r.wt - r.ibw) : null;
    r.bsa = (r.height && r.wt) ? Math.sqrt(r.height * r.wt / 3600) : null;
    /* 용량용 체중 */
    if (!r.ibw) { r.doseWt = r.wt; r.doseWtLabel = '실체중'; }
    else if (r.wt < r.ibw) { r.doseWt = r.wt; r.doseWtLabel = '실체중'; }
    else if (r.obese) { r.doseWt = r.adjbw; r.doseWtLabel = 'AdjBW'; }
    else { r.doseWt = r.ibw; r.doseWtLabel = 'IBW'; }
    r.crcl = null; r.egfr = null;
    if (r.age && r.scr && r.sex && typeof RENAL_EQ !== 'undefined') {
      var sf = RENAL_EQ.cg.sexFactor[r.sex];
      r.crcl = { value: (140 - r.age) * r.doseWt / (72 * r.scr) * sf, method: 'CG·' + r.doseWtLabel,
                 actual: (140 - r.age) * r.wt / (72 * r.scr) * sf };
      var p = RENAL_EQ.ckdepi[r.sex];
      r.egfr = RENAL_EQ.ckdepi.base * Math.pow(Math.min(r.scr / p.kappa, 1), p.alpha)
        * Math.pow(Math.max(r.scr / p.kappa, 1), RENAL_EQ.ckdepi.expLow) * Math.pow(RENAL_EQ.ckdepi.ageCoef, r.age) * p.sexCoef;
      r.arc = r.crcl.value > RENAL_EQ.arc.threshold;
    }
    r.aki = akiFlag();
    r.missing = []
      .concat(r.age ? [] : ['나이']).concat(r.scr ? [] : ['Cr']).concat(r.sex ? [] : ['성별']).concat(r.height ? [] : ['키']);
    return r;
  }

  /* AKI 표시 = Daily Check 'aki' 상태 토글 (환자 세션별 저장값). Cr 비정상상태에서 CG·eGFR 추정치는 부정확 */
  function akiFlag() {
    try {
      var key = (typeof CARE_DATA !== 'undefined' && CARE_DATA.storageKey) || 'icucalc-care';
      var s = (typeof activeSess === 'function') ? activeSess() : null;
      var p = (JSON.parse(localStorage.getItem(key)) || {})[s ? String(s.id) : 'default'];
      return !!(p && p.flags && p.flags.aki);
    } catch (e) { return false; }
  }
  function fmt(v, d) { return v == null ? '—' : (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toString(); }
  function summaryHtml(r) {
    r = r || get();
    var parts = [];
    if (r.ibw) parts.push('IBW <b>' + fmt(r.ibw, 1) + '</b>');
    if (r.obese) parts.push('AdjBW <b>' + fmt(r.adjbw, 1) + '</b>');
    if (r.bsa) parts.push('BSA <b>' + fmt(r.bsa, 2) + '</b>');
    if (r.crcl) parts.push('CrCl <b class="ptx-key">' + fmt(r.crcl.value, 0) + '</b> <small>' + r.crcl.method + '</small>' + (r.aki ? ' <b style="color:var(--orange);">⚠️ AKI: 추정치 부정확</b>' : ''));
    if (r.egfr) parts.push('eGFR <b>' + fmt(r.egfr, 0) + '</b>');
    if (r.rrt !== 'none') parts.push('<b class="ptx-rrt">' + P.rrt.options.filter(function (o) { return o.code === r.rrt; })[0].label + '</b>');
    var miss = r.missing.length ? '<span class="ptx-miss">' + r.missing.join('·') + ' 입력 시 자동 계산</span>' : '';
    return parts.join(' · ') + (parts.length && miss ? ' · ' : '') + miss;
  }

  function seg(group) {
    return '<div class="ptx-seg" data-seg="' + group.id + '">' + group.options.map(function (o) {
      return '<button type="button" data-v="' + o.v + '">' + o.label + '</button>';
    }).join('') + '<input type="number" id="' + group.id + '" hidden></div>';
  }
  function render() {
    var after = $(P.containerAfterId); if (!after || $('pt-detail')) return;
    var box = document.createElement('div'); box.id = 'pt-detail'; box.className = 'ptx'; box.hidden = true;
    box.innerHTML =
      '<div class="ptx-row">' + P.fields.map(function (f) {
        return '<label class="ptx-f"><span>' + f.label + '</span><input type="number" id="' + f.id + '" inputmode="decimal" min="' + f.min +
          '" max="' + f.max + '" step="' + f.step + '" placeholder="' + f.ph + '"><em>' + f.unit + '</em></label>';
      }).join('') + '<div class="ptx-f ptx-sx"><span>' + P.sex.label + '</span>' + seg(P.sex) + '</div></div>' +
      '<div class="ptx-row"><div class="ptx-f ptx-rr"><span>' + P.rrt.label + '</span>' + seg(P.rrt) + '</div></div>' +
      '<div class="ptx-sum" id="ptx-sum"></div>';
    after.parentNode.insertBefore(box, after.nextSibling);
  }
  function paintSeg(group) {
    var v = num(group.id) || (group === P.rrt ? 0 : null);
    Array.prototype.forEach.call(document.querySelectorAll('[data-seg="' + group.id + '"] button'), function (b) {
      b.classList.toggle('on', +b.getAttribute('data-v') === v);
    });
  }
  function setVal(id, v) { var el = $(id); if (el) el.value = (v == null ? '' : v); }

  /* 환자 정보 → 기존 계산기 */
  function pushToCalculators(changedKey) {
    var S = P.sync, r = get(), prevSync = syncing; syncing = true;   /* 중첩 호출에도 바깥 상태 유지 */
    try {
      S.inputs.forEach(function (m) { if (changedKey && changedKey !== m.key) return; if (r[m.key] != null) m.ids.forEach(function (id) { setVal(id, r[m.key]); }); });
      if (r.sex && (!changedKey || changedKey === 'sex')) {
        S.sexSetters.forEach(function (s) { if (typeof window[s.fn] === 'function') try { window[s.fn](s.map[r.sex]); } catch (e) {} });
        S.sexSelects.forEach(function (s) { setVal(s.id, s.map[r.sex]); });
      }
      if (r.height != null && $('ibw-height-sl')) $('ibw-height-sl').value = r.height;
      S.after.forEach(function (fn) { if (typeof window[fn] === 'function') try { window[fn](); } catch (e) {} });
    } finally { syncing = prevSync; }
  }
  /* 기존 계산기에서 직접 수정 → 환자 정보 */
  function pullFromCalculators() {
    P.sync.inputs.forEach(function (m) {
      m.ids.forEach(function (id) {
        var el = $(id); if (!el) return;
        el.addEventListener('input', function () { if (syncing) return; var f = P.fields.filter(function (x) { return x.key === m.key; })[0]; setVal(f.id, el.value); changed(m.key); });
      });
    });
    P.sync.sexSetters.forEach(function (s) {
      var orig = window[s.fn]; if (typeof orig !== 'function') return;
      window[s.fn] = function (val) {
        var r = orig.apply(this, arguments);
        if (!syncing) { for (var code in s.map) if (s.map[code] === val) { var o = P.sex.options.filter(function (x) { return x.code === code; })[0]; setVal(P.sex.id, o.v); paintSeg(P.sex); changed('sex'); } }
        return r;
      };
    });
  }
  function persist() {
    try { if (typeof snapSession === 'function') snapSession(); if (typeof saveSess === 'function') saveSess(); } catch (e) {}
  }
  function changed(key, fromCalc) {
    var r = get();
    var sum = $('ptx-sum'); if (sum) sum.innerHTML = summaryHtml(r);
    if (!fromCalc) pushToCalculators(key);
    persist();
    subs.forEach(function (fn) { try { fn(r); } catch (e) {} });
  }
  function restoreFromSession() {
    var s = (typeof activeSess === 'function') ? activeSess() : null, d = (s && s.doses) || {};
    P.fields.concat([P.sex, P.rrt]).forEach(function (f) { setVal(f.id, d[f.id] != null ? d[f.id] : ''); });
    paintSeg(P.sex); paintSeg(P.rrt);
    var r = get(); var sum = $('ptx-sum'); if (sum) sum.innerHTML = summaryHtml(r);
    if (r.age || r.scr || r.height || r.sex) pushToCalculators(null);
    subs.forEach(function (fn) { try { fn(r); } catch (e) {} });
  }
  function bind() {
    P.fields.forEach(function (f) { $(f.id).addEventListener('input', function () { if (syncing) return; changed(f.key); }); });
    [P.sex, P.rrt].forEach(function (g) {
      document.querySelector('[data-seg="' + g.id + '"]').addEventListener('click', function (ev) {
        var b = ev.target.closest('button'); if (!b) return;
        setVal(g.id, b.getAttribute('data-v')); paintSeg(g); changed(g === P.sex ? 'sex' : 'rrt');
      });
    });
    /* ⚙️ 빠른설정과 함께 열고 닫기 */
    var orig = window.togPtPanel;
    if (typeof orig === 'function') window.togPtPanel = function () {
      var r = orig.apply(this, arguments);
      var w = $(P.containerAfterId); $('pt-detail').hidden = !(w && w.style.display !== 'none');
      return r;
    };
    /* 환자(세션) 전환 시 해당 환자 값으로 */
    var origApply = window.applySession;
    if (typeof origApply === 'function') window.applySession = function () {
      /* 전환 중 계산기 입력 복원·재계산이 환자 정보로 역류하지 않게 (이전 환자/예시값 혼입 방지) */
      var r; syncing = true;
      try { r = origApply.apply(this, arguments); } finally { syncing = false; }
      restoreFromSession();   /* 새 환자 정보 먼저 복원 → 그 다음 모듈 초기화(새 값으로 자동 채움) */
      switchSubs.forEach(function (fn) { try { fn(); } catch (e) {} });
      return r;
    };
    /* 체중 변경(±버튼·빠른체중·직접입력·환자전환)은 모두 updateAll()을 거침 → 모든 모듈에 알림 */
    var origUpd = window.updateAll;
    if (typeof origUpd === 'function') window.updateAll = function () {
      var r = origUpd.apply(this, arguments);
      clearTimeout(wtTimer); wtTimer = setTimeout(function () { changed('weight', true); }, 30);
      return r;
    };
    /* 전해질 CrCl 계산기: 용량용 CrCl(체중 보정)이 다르면 함께 표시 — 탭 간 값 불일치 혼동 방지 */
    var origCrCl = window.calcCrCl;
    if (typeof origCrCl === 'function') window.calcCrCl = function () {
      var r = origCrCl.apply(this, arguments);
      try {
        var p = get(), out = $('crcl-out');
        if (out && out.innerHTML && p.crcl && p.doseWtLabel !== '실체중')
          out.insertAdjacentHTML('beforeend', '<div class="elyte-flag-note">💊 약물 용량용 CrCl <b>' + Math.round(p.crcl.value) + '</b> mL/min (CG·' + p.doseWtLabel + ' ' + Math.round(p.doseWt) + ' kg) — 항생제 탭에 적용되는 값</div>');
      } catch (e) {}
      return r;
    };
    pullFromCalculators();
  }
  function init() { render(); if (!$('pt-detail')) return; bind(); restoreFromSession(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  function refresh() { var r = get(); var sum = $('ptx-sum'); if (sum) sum.innerHTML = summaryHtml(r); subs.forEach(function (fn) { try { fn(r); } catch (e) {} }); }
  return { get: get, summaryHtml: summaryHtml, refresh: refresh, onChange: function (fn) { subs.push(fn); }, onSwitch: function (fn) { switchSubs.push(fn); }, open: function () {
    var w = $(P.containerAfterId); if (w && w.style.display === 'none' && typeof window.togPtPanel === 'function') window.togPtPanel();
    if (window.NavUI && NavUI.setCollapsed) NavUI.setCollapsed(false);
    window.scrollTo(0, 0); var f = $(P.fields[0].id); if (f) f.focus();
  } };
})(PATIENT_CONFIG);
