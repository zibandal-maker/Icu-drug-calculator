/* AbxUI — 항생제 탭 (#tab-abx). 데이터: ABX_DATA · 환자: PatientExt
   한 줄 = 약물명 + "지금 이 환자에게 적용할 용량"(큰 글씨). 눌러서 펼치면 전체 신기능 표·투석·간기능·주의. */
var AbxUI = (function (D) {
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); };
  var st = { cls: 'all', q: '', open: {} };
  var RRT_LABEL = { hd: 'HD', crrt: 'CRRT', pd: 'PD' };

  function patient() {
    var p = (window.PatientExt ? PatientExt.get() : { wt: (typeof bwt === 'function' ? bwt() : 60), rrt: 'none' });
    var man = parseFloat(($('abx-crcl') || {}).value);
    p.crclUse = isFinite(man) && man > 0 ? { value: man, method: '직접 입력' } : p.crcl;
    return p;
  }
  /* [[15|mg/kg|round=250|max=3000]] → "900 mg" + 근거 표기 */
  function fill(str, drug, p) {
    if (!str) return '';
    return esc(str).replace(/\[\[([\d.]+)\|mg\/kg((?:\|[a-z]+=[\d.]+)*)\]\]/g, function (_, perKg, opts) {
      var o = {}; (opts || '').replace(/\|([a-z]+)=([\d.]+)/g, function (_, k, v) { o[k] = parseFloat(v); });
      var basis = drug.wt === 'dose' ? 'dose' : 'actual';
      var w = basis === 'dose' ? p.doseWt : p.wt;
      var lbl = basis === 'dose' ? (p.doseWtLabel || '실체중') : '실체중';
      if (!w) return '<b>' + perKg + ' mg/kg</b>';
      var mg = perKg * w;
      if (o.round) mg = Math.round(mg / o.round) * o.round;
      var capped = o.max && mg > o.max; if (capped) mg = o.max;
      return '<b class="abx-mg">' + mg.toLocaleString() + ' mg</b><small>(' + perKg + ' mg/kg·' + lbl + (capped ? '·최대' : '') + ')</small>';
    });
  }
  function bandFor(drug, crcl) {
    if (crcl == null) return null;
    var c = Math.round(crcl);
    for (var i = 0; i < drug.renal.length; i++) if (c >= drug.renal[i].min) return drug.renal[i];
    return drug.renal[drug.renal.length - 1];
  }
  function current(drug, p) {
    if (p.rrt && p.rrt !== 'none') {
      var v = drug[p.rrt] || (p.rrt === 'pd' ? drug.hd : null);
      return { label: RRT_LABEL[p.rrt] + (drug[p.rrt] ? '' : '(HD 준용)'), dose: v || '자료 없음 — 원내 약제부 확인', kind: 'rrt' };
    }
    var b = bandFor(drug, p.crclUse ? p.crclUse.value : null);
    if (b) return { label: 'CrCl ' + b.lbl + (p.aki ? ' · 참고(AKI)' : ''), dose: b.dose, kind: 'renal', band: b };
    return { label: '신기능 미입력', dose: drug.std, kind: 'std' };
  }

  function headerHtml(p) {
    var c = p.crclUse;
    var crTxt = c ? '<b class="abx-crcl">' + Math.round(c.value) + '</b> <small>' + esc(c.method) + '</small>' : '<span class="abx-miss">미입력</span>';
    var rrt = p.rrt && p.rrt !== 'none' ? '<span class="abx-rrt">' + RRT_LABEL[p.rrt] + ' 중 — 신대체 용량 우선</span>' : '';
    var arc = c && c.value > D.arcThreshold ? '<span class="abx-arc">⚡ ARC(CrCl &gt;' + D.arcThreshold + ') — β-lactam 연장/지속주입·고용량 고려</span>' : '';
    if (p.aki) arc += '<span class="abx-aki" style="display:block;color:var(--orange);font-size:11.5px;font-weight:600;margin-top:4px;">⚠️ AKI·Cr 변동 중: CG CrCl은 Cr이 안정 상태라는 가정입니다. 악화기에는 실제 GFR을 과대, 회복기에는 과소 추정합니다. 자동 용량 구간은 참고만 하고 소변량·Cr 추세·TDM으로 다시 판단하세요. 필요하면 \'CrCl 직접\' 칸에 입력하세요.</span>';
    var miss = (!p.crcl && p.missing && p.missing.length) ? '<button type="button" class="abx-ptbtn" data-abx-pt>' + esc(p.missing.join('·')) + ' 입력 → CrCl 자동 ▸</button>' : '<button type="button" class="abx-ptbtn ghost" data-abx-pt>환자 정보 수정</button>';
    return '<div class="abx-hd">' +
      '<div class="abx-pt">체중 <b>' + (p.wt || '—') + '</b> kg · CrCl ' + crTxt + ' ' + miss + '</div>' +
      '<div class="abx-pt2"><label>CrCl 직접 <input type="number" id="abx-crcl" inputmode="decimal" min="0" max="250" step="1" placeholder="자동"></label>' + rrt + arc + '</div>' +
      '<div class="abx-tools"><div class="abx-chips">' +
        '<button type="button" data-cls="all">전체</button>' + D.classes.map(function (c) { return '<button type="button" data-cls="' + c.id + '">' + esc(c.label) + '</button>'; }).join('') +
      '</div><input type="search" id="abx-q" placeholder="약물 찾기" autocomplete="off"></div>' +
      '<div class="abx-meta"><a href="' + esc(D.coverage.url) + '" target="_blank" rel="noopener">🦠 ' + esc(D.coverage.label) + ' ↗</a><span>' + esc(D.status) + '</span></div>' +
      '</div>' + aucHtml() + '<div id="abx-list"></div>';
  }
  /* ── 반코마이신 AUC (2점 채혈) ── */
  function aucHtml() {
    var A = D.vancoAuc;
    function f(id, lbl, unit, ph, step) { return '<label>' + lbl + '<span><input type="number" id="' + id + '" inputmode="decimal" step="' + (step || 'any') + '" placeholder="' + ph + '"><small>' + unit + '</small></span></label>'; }
    return '<details class="abx-calc" id="abx-vanco-auc"><summary>📈 반코마이신 AUC 계산 <small>2점 채혈 · 목표 ' + A.target[0] + '–' + A.target[1] + '</small></summary><div class="abx-calc-b">' +
      '<div class="auc-grid">' + f('auc-dose', '1회 용량', 'mg', '1000') + f('auc-tau', '투여 간격', 'h', '12') + f('auc-tinf', '주입 시간', 'h', '1', 0.25) +
      f('auc-c1', '농도① (고점)', 'mg/L', '30', 0.1) + f('auc-t1', '① 채혈 시각', 'h', '2', 0.25) + f('auc-c2', '농도② (저점)', 'mg/L', '10', 0.1) + f('auc-t2', '② 채혈 시각', 'h', '11.5', 0.25) + f('auc-mic', 'MIC', 'mg/L', String(A.mic), 0.25) +
      '</div><div class="auc-hint">채혈 시각 = <b>같은 투여의 주입 시작</b>부터 경과 시간 · ①은 주입 종료 1시간 후(분포 완료), ②는 다음 투여 직전 · 정상상태(4–5번째 투여) 권장</div>' +
      '<div id="auc-out"></div><div class="abx-src">' + esc(A.src) + '</div></div></details>';
  }
  function calcAuc() {
    var out = $('auc-out'); if (!out) return;
    var g = function (id) { var v = parseFloat(($(id) || {}).value); return isFinite(v) ? v : null; };
    var A = D.vancoAuc, dose = g('auc-dose'), tau = g('auc-tau'), tinf = g('auc-tinf') || 1, c1 = g('auc-c1'), t1 = g('auc-t1'), c2 = g('auc-c2'), t2 = g('auc-t2'), mic = g('auc-mic') || A.mic;
    if ([dose, tau, c1, t1, c2, t2].some(function (v) { return v == null; })) { out.innerHTML = '<div class="auc-r">용량·간격·두 농도와 채혈 시각을 입력하세요</div>'; return; }
    var err = !(c1 > c2 && c2 > 0) ? '농도①이 농도②보다 커야 합니다' : !(t2 > t1) ? '② 채혈 시각이 ①보다 늦어야 합니다' : t1 < tinf ? '①은 주입 종료 후 채혈해야 합니다' : t2 > tau ? '②가 투여 간격을 넘었습니다(다음 투여 후 채혈?)' : null;
    if (err) { out.innerHTML = '<div class="auc-r bad">' + err + '</div>'; return; }
    var k = Math.log(c1 / c2) / (t2 - t1), half = 0.693 / k;
    var cmax = c1 * Math.exp(k * (t1 - tinf)), cmin = c2 * Math.exp(-k * (tau - t2));
    var aucTau = tinf * (cmax + cmin) / 2 + (cmax - cmin) / k, auc24 = aucTau * 24 / tau, ratio = auc24 / mic;
    var lv = ratio < A.target[0] ? 'warn' : ratio > A.target[1] ? 'bad' : 'ok';
    var nd = Math.max(A.round, Math.round(dose * A.mid / auc24 / A.round) * A.round), nAuc = auc24 * nd / dose, nTr = cmin * nd / dose;
    out.innerHTML = '<div class="auc-r big ' + lv + '">AUC₂₄ <b>' + Math.round(auc24) + '</b> mg·h/L' + (mic !== 1 ? ' · AUC/MIC ' + Math.round(ratio) : '') + ' — ' + (lv === 'ok' ? '목표 범위' : lv === 'warn' ? '목표 미달' : '목표 초과(신독성 위험)') + '</div>' +
      '<div class="auc-r">k ' + k.toFixed(3) + '/h · t½ ' + half.toFixed(1) + ' h · Cmax ' + cmax.toFixed(1) + ' · Cmin(투여 직전) ' + cmin.toFixed(1) + ' mg/L</div>' +
      (lv !== 'ok' ? '<div class="auc-r ' + (lv === 'bad' ? 'bad' : 'warn') + '">조정안: <b>' + nd.toLocaleString() + ' mg q' + tau + 'h</b> → 예상 AUC₂₄ ' + Math.round(nAuc) + ' · 예상 trough ' + nTr.toFixed(1) + ' (선형 비례 가정)</div>' : '') +
      '<div class="auc-hint">1구획 모델 근사 — 신기능 변동 시 재채혈. 베이지안 소프트웨어와 차이 날 수 있음</div>';
  }
  function rowHtml(d, p) {
    var cur = current(d, p), open = !!st.open[d.id];
    var cls = (D.classes.filter(function (c) { return c.id === d.cls; })[0] || {}).label || '';
    var arcB = d.arc && p.crclUse && p.crclUse.value > D.arcThreshold ? '<span class="abx-tag arc">ARC</span>' : '';
    var h = '<div class="abx-row' + (open ? ' open' : '') + '" id="' + d.id + '" data-abx="' + d.id + '">' +
      '<button type="button" class="abx-sum" aria-expanded="' + open + '">' +
        '<span class="abx-name">' + esc(d.name) + ' <small>' + esc(d.kr) + '</small></span>' +
        '<span class="abx-tag">' + esc(cls) + '</span>' + arcB +
        '<span class="abx-now"><em>' + esc(cur.label) + '</em><span class="abx-dose">' + fill(cur.dose, d, p) + '</span></span>' +
      '</button><div class="abx-det">';
    if (d.load) h += line('부하', fill(d.load, d, p));
    h += line('표준', fill(d.std, d, p)) + line('투여', esc(d.admin));
    h += '<table class="abx-tbl"><tr><th>CrCl</th><th>용량</th></tr>' + d.renal.map(function (b) {
      var on = cur.kind === 'renal' && cur.band === b;
      return '<tr' + (on ? ' class="on"' : '') + '><td>' + esc(b.lbl) + '</td><td>' + fill(b.dose, d, p) + '</td></tr>';
    }).join('') +
      ['hd', 'crrt', 'pd'].map(function (k) { if (!d[k]) return ''; var on = p.rrt === k; return '<tr class="rrt' + (on ? ' on' : '') + '"><td>' + RRT_LABEL[k] + '</td><td>' + fill(d[k], d, p) + '</td></tr>'; }).join('') + '</table>';
    h += line('간기능', d.hepatic ? '<span class="abx-hep">' + esc(d.hepatic) + '</span>' : '조절 불필요');
    if (d.tdm) h += line('TDM', esc(d.tdm));
    if (d.notes && d.notes.length) h += '<ul class="abx-notes">' + d.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>';
    if (d.calc) h += '<button type="button" class="abx-calc-go" data-abx-calc="' + d.calc + '">📈 AUC 계산기 열기</button>';
    h += '<div class="abx-src">출처: ' + esc(d.src) + ' · 검토 ' + esc(D.reviewed) + '</div></div></div>';
    return h;
  }
  function line(k, v) { return '<div class="abx-ln"><span>' + k + '</span><div>' + v + '</div></div>'; }

  function norm(s) { return String(s || '').toLowerCase().replace(/[\s·\-()]/g, ''); }
  function list() {
    var box = $('abx-list'); if (!box) return;
    var p = patient(), q = norm(st.q);
    var rows = D.drugs.filter(function (d) {
      return (st.cls === 'all' || d.cls === st.cls) && (!q || norm(d.name + d.kr).indexOf(q) >= 0);
    });
    box.innerHTML = rows.length ? rows.map(function (d) { return rowHtml(d, p); }).join('') : '<div class="abx-empty">해당 약물 없음</div>';
    Array.prototype.forEach.call(document.querySelectorAll('.abx-chips button'), function (b) { b.classList.toggle('on', b.getAttribute('data-cls') === st.cls); });
  }
  function header() {
    var host = $('tab-abx'); if (!host) return;
    var keepCrcl = ($('abx-crcl') || {}).value;
    var s = (typeof activeSess === 'function') ? activeSess() : null;
    if (keepCrcl == null && s && s.doses) keepCrcl = s.doses['abx-crcl'];
    host.innerHTML = headerHtml(patient());
    if (keepCrcl) $('abx-crcl').value = keepCrcl;
    $('abx-q').value = st.q;
    refreshHeaderText();
  }
  function refreshHeaderText() {
    var host = $('tab-abx'); if (!host || !host.firstChild) return;
    var p = patient(); var tmp = document.createElement('div'); tmp.innerHTML = headerHtml(p);
    host.querySelector('.abx-pt').innerHTML = tmp.querySelector('.abx-pt').innerHTML;
    var pt2 = host.querySelector('.abx-pt2'), t2 = tmp.querySelector('.abx-pt2');
    Array.prototype.slice.call(pt2.querySelectorAll('.abx-rrt,.abx-arc,.abx-aki')).forEach(function (e) { e.remove(); });
    Array.prototype.slice.call(t2.querySelectorAll('.abx-rrt,.abx-arc,.abx-aki')).forEach(function (e) { pt2.appendChild(e); });
  }
  function render() { if (!$('tab-abx')) return; if (!$('abx-list')) header(); else refreshHeaderText(); list(); }

  function bind() {
    var host = $('tab-abx'); if (!host) return;
    host.addEventListener('click', function (ev) {
      var t = ev.target;
      var chip = t.closest('.abx-chips button'); if (chip) { st.cls = chip.getAttribute('data-cls'); list(); return; }
      if (t.closest('[data-abx-pt]')) { if (window.PatientExt) PatientExt.open(); return; }
      var cg = t.closest('[data-abx-calc]'); if (cg) { var cd = $(cg.getAttribute('data-abx-calc')); if (cd) { cd.open = true; setTimeout(function () { NavUI.scrollToEl(cd); }, 20); } return; }
      var sum = t.closest('.abx-sum');
      if (sum) { var row = sum.parentNode, id = row.getAttribute('data-abx'); st.open[id] = !row.classList.contains('open'); row.classList.toggle('open', st.open[id]); sum.setAttribute('aria-expanded', st.open[id]); }
    });
    host.addEventListener('input', function (ev) {
      if (ev.target.id === 'abx-q') { st.q = ev.target.value; list(); }
      if (/^auc-/.test(ev.target.id)) calcAuc();
      if (ev.target.id === 'abx-crcl') {
        try { if (typeof snapSession === 'function') snapSession(); if (typeof saveSess === 'function') saveSess(); } catch (e) {}
        refreshHeaderText(); list();
      }
    });
    /* 검색에서 펼친 행(.open 클래스)도 상태에 반영 */
    new MutationObserver(function (ms) { ms.forEach(function (m) { var r = m.target; if (r.classList && r.classList.contains('abx-row')) st.open[r.getAttribute('data-abx')] = r.classList.contains('open'); }); })
      .observe(host, { attributes: true, subtree: true, attributeFilter: ['class'] });
  }
  function searchEntries() {
    return D.drugs.map(function (d) { return { kind: 'drug', label: d.name, extra: [d.kr], path: '항생제 · ' + d.kr, icon: '🦠', tab: 'abx', el: d.id, reveal: 'abxReveal' }; })
      .concat([{ kind: 'section', label: '반코마이신 AUC 계산', extra: ['vancomycin AUC', 'TDM', '반코 농도', 'AUC24'], path: '항생제 · 2점 채혈', icon: '📈', tab: 'abx', el: 'abx-vanco-auc' }]);
  }
  function init() {
    if (!$('tab-abx')) return;
    header(); list(); bind();
    if (window.PatientExt) {
      PatientExt.onChange(function () { if ($('abx-list')) { refreshHeaderText(); list(); } });
      PatientExt.onSwitch(function () { var h = $('tab-abx'); if (h) { var keep = st; h.innerHTML = ''; st = keep; st.open = {}; header(); list(); ['auc-c1', 'auc-c2', 'auc-t1', 'auc-t2'].forEach(function (id) { var el = $(id); if (el) el.value = ''; }); } });
    }
    if (window.NavSearch) NavSearch.register(searchEntries);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  return { render: render, current: current, bandFor: bandFor, fill: fill,
    resetFilter: function () { if (st.cls === 'all' && !st.q) return; st.cls = 'all'; st.q = ''; var q = $('abx-q'); if (q) q.value = ''; list(); } };
})(ABX_DATA);
function renderAbxTab() { AbxUI.render(); }
/* 검색 이동 시 필터(분류·검색어)에 가려진 약물도 보이도록 해제 */
function abxReveal() { AbxUI.resetFilter(); }
