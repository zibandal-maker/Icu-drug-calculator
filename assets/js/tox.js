/* ToxUI — 중독·해독제 탭 (#tab-tox). 데이터: TOX_DATA · 체중: bwt()
   구성: 바로가기(한 화면) → 계산기(APAP·NAC / 디곡신 Fab) → 중독 카드(접혀도 핵심 1줄 보임) → 해독제 → 독성증후군 → 출처 */
var ToxUI = (function (D) {
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); };
  var UNIT = { mg: 'mg', U: 'U', mL: 'mL', mEq: 'mEq' };
  function wt() { return (typeof bwt === 'function') ? bwt() : null; }
  function fill(str) {
    var w0 = wt();
    return esc(str).replace(/\[\[([\d.]+)\|(mg|U|mL|mEq)\/kg((?:\|[a-z]+=[\d.]+)*)\]\]/g, function (_, perKg, u, opts) {
      var o = {}; (opts || '').replace(/\|([a-z]+)=([\d.]+)/g, function (_, k, v) { o[k] = parseFloat(v); });
      if (!w0) return '<b>' + perKg + ' ' + u + '/kg</b>';
      var w = o.wmax ? Math.min(w0, o.wmax) : w0;
      var v = perKg * w; if (o.round) v = Math.round(v / o.round) * o.round; else v = Math.round(v * 10) / 10;
      var capped = o.max && v > o.max; if (capped) v = o.max;
      return '<b class="tx-v">' + v.toLocaleString() + ' ' + UNIT[u] + '</b><small>(' + perKg + ' ' + u + '/kg' + (w < w0 ? '·체중상한 ' + o.wmax : '') + (capped ? '·최대' : '') + ')</small>';
    });
  }
  function ad(id) { return D.antidotes.filter(function (a) { return a.id === id; })[0]; }

  function quickHtml() {
    return '<div class="tx-quick">' + D.groups.map(function (g) {
      var ps = D.poisons.filter(function (p) { return p.group === g.id; });
      return '<div class="tx-qrow"><span class="tx-qg">' + esc(g.label) + '</span><div class="tx-qitems">' +
        ps.map(function (p) { return '<button type="button" data-tx-go="' + p.id + '">' + esc(p.name.replace(/\s*\(.*\)$/, '')) + '</button>'; }).join('') + '</div></div>';
    }).join('') + '<div class="tx-qrow"><span class="tx-qg">바로가기</span><div class="tx-qitems">' +
      '<button type="button" data-tx-go="tx-calc-apap">APAP·NAC 계산</button><button type="button" data-tx-go="tx-calc-fab">디곡신 Fab</button>' +
      '<button type="button" data-tx-go="tx-antidotes">해독제 전체</button><button type="button" data-tx-go="tx-tox">독성증후군</button></div></div></div>';
  }
  function calcApapHtml() {
    return '<details class="tx-acc tx-calc" id="tx-calc-apap"><summary>🧮 아세트아미노펜 노모그램 · NAC 용량 <span class="tx-sub">150 라인</span></summary><div class="tx-body">' +
      '<div class="tx-inputs">' +
      '<label>섭취 후 <input type="number" id="tx-apap-h" inputmode="decimal" min="0" max="48" step="0.5" placeholder="4"> 시간</label>' +
      '<label>농도 <input type="number" id="tx-apap-lv" inputmode="decimal" min="0" step="1" placeholder="mg/L"> mg/L(µg/mL)</label>' +
      '<label>섭취량 <input type="number" id="tx-apap-g" inputmode="decimal" min="0" step="0.5" placeholder="g"> g</label>' +
      '<label>NAC 농도 <input type="number" id="tx-nac-conc" inputmode="decimal" min="1" step="1" value="200"> mg/mL</label></div>' +
      '<div id="tx-apap-out" class="tx-out"></div><div id="tx-nac-out" class="tx-out"></div></div></details>';
  }
  function calcFabHtml() {
    return '<details class="tx-acc tx-calc" id="tx-calc-fab"><summary>🧮 디곡신 Fab vial 수 <span class="tx-sub">40 mg/vial</span></summary><div class="tx-body">' +
      '<div class="tx-inputs"><label>혈중농도 <input type="number" id="tx-fab-lv" inputmode="decimal" min="0" step="0.1" placeholder="ng/mL"> ng/mL</label>' +
      '<label>또는 섭취량 <input type="number" id="tx-fab-mg" inputmode="decimal" min="0" step="0.25" placeholder="mg"> mg</label></div>' +
      '<div id="tx-fab-out" class="tx-out"></div></div></details>';
  }
  function poisonHtml(p) {
    var ads = (p.antidotes || []).map(ad).filter(Boolean);
    return '<details class="tx-card" id="' + p.id + '"><summary><span class="tx-pn">' + esc(p.icon) + ' ' + esc(p.name) + '</span><span class="tx-key">' + esc(p.key) + '</span></summary><div class="tx-body">' +
      '<ul class="tx-lines">' + p.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' +
      (ads.length ? '<div class="tx-ads">' + ads.map(function (a) {
        return '<div class="tx-ad"><b>' + (a.stock ? '★ ' : '') + esc(a.name) + '</b><span>' + fill(a.main) + '</span><button type="button" data-tx-go="' + a.id + '">상세</button></div>';
      }).join('') + '</div>' : '') +
      (p.elim && p.elim !== '—' ? '<div class="tx-elim">🩸 ' + esc(p.elim) + '</div>' : '') +
      (p.calc ? '<button type="button" class="tx-link" data-tx-go="tx-calc-' + p.calc + '">🧮 계산기 열기</button>' : '') +
      (p.goto ? '<button type="button" class="tx-link" data-tx-tab="' + p.goto + '">🧪 삼투압 gap 계산 (전해질 탭) ›</button>' : '') +
      '<div class="tx-src">출처: ' + esc(p.src) + '</div></div></details>';
  }
  function antidoteHtml(a) {
    return '<details class="tx-card tx-adc" id="' + a.id + '"><summary><span class="tx-pn">' + (a.stock ? '<span class="tx-star" title="거점병원 비축">★</span> ' : '') + esc(a.name) + ' <small>' + esc(a.kr) + '</small></span>' +
      '<span class="tx-for">' + esc(a.for) + '</span><span class="tx-main">' + fill(a.main) + '</span></summary><div class="tx-body">' +
      '<ul class="tx-lines">' + a.dose.map(function (d) { return '<li>' + fill(d) + '</li>'; }).join('') + '</ul>' +
      (a.notes.length ? '<ul class="tx-notes">' + a.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' : '') +
      '<div class="tx-src">출처: ' + esc(a.src) + '</div></div></details>';
  }
  function render() {
    var host = $('tab-tox'); if (!host) return;
    var open = {}; Array.prototype.forEach.call(host.querySelectorAll('details[open]'), function (d) { open[d.id] = 1; });
    var keep = {}; ['tx-apap-h', 'tx-apap-lv', 'tx-apap-g', 'tx-nac-conc', 'tx-fab-lv', 'tx-fab-mg'].forEach(function (id) { var el = $(id); if (el) keep[id] = el.value; });
    host.innerHTML =
      '<div class="tx-hd"><div class="tx-status">☠️ ' + esc(D.status) + '</div><div class="tx-stock">' + esc(D.stockNote) + ' · 체중 <b>' + (wt() || '—') + ' kg</b> 기준 계산</div></div>' +
      quickHtml() + calcApapHtml() + calcFabHtml() +
      D.groups.map(function (g) {
        return '<div class="tx-sec">' + esc(g.label) + '</div>' + D.poisons.filter(function (p) { return p.group === g.id; }).map(poisonHtml).join('');
      }).join('') +
      '<div class="tx-sec" id="tx-antidotes">해독제 <small>(성인 · 체중 자동 계산)</small></div>' + D.antidotes.map(antidoteHtml).join('') +
      '<details class="tx-acc" id="tx-tox"><summary>👁 독성증후군 감별</summary><div class="tx-body"><table class="tx-tbl">' +
      D.toxidromes.map(function (t) { return '<tr><th>' + esc(t.name) + '</th><td>' + esc(t.signs) + '<small>' + esc(t.ex) + '</small></td></tr>'; }).join('') + '</table></div></details>' +
      '<details class="tx-acc"><summary>📚 근거 자료</summary><div class="tx-body"><ul class="tx-notes">' + D.sources.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul><div class="tx-src">검토 ' + esc(D.reviewed) + '</div></div></details>';
    Object.keys(keep).forEach(function (id) { if (keep[id] != null && $(id)) $(id).value = keep[id]; });
    Object.keys(open).forEach(function (id) { var d = $(id); if (d) d.open = true; });
    if (window.NavUI && NavUI.reapplyOpenDefaults) NavUI.reapplyOpenDefaults();
    calcApap(); calcFab();
  }

  /* ── 계산기 ── */
  function n(id) { var v = parseFloat(($(id) || {}).value); return isFinite(v) ? v : null; }
  function calcApap() {
    var out = $('tx-apap-out'), nac = $('tx-nac-out'); if (!out) return;
    var h = n('tx-apap-h'), lv = n('tx-apap-lv'), g = n('tx-apap-g'), w = wt(), html = '';
    if (g && w) {
      var mgkg = g * 1000 / w;
      html += '<div class="tx-r ' + (mgkg >= 150 ? 'bad' : 'ok') + '">섭취량 <b>' + Math.round(mgkg) + ' mg/kg</b> ' + (mgkg >= 150 ? '— 독성 용량(≥150 mg/kg)' : '— 150 mg/kg 미만') + '</div>';
    }
    if (h != null) {
      if (h < 4) html += '<div class="tx-r warn">4시간 이전 농도는 노모그램 적용 불가 — 4시간 이후 재채혈</div>';
      else if (h > 24) html += '<div class="tx-r warn">24시간 초과 — 노모그램 적용 불가. 농도 검출 또는 간수치 상승 시 NAC</div>';
      else {
        var line = 150 * Math.pow(2, -(h - 4) / 4);
        html += '<div class="tx-r">' + h + '시간 치료선 <b>' + Math.round(line) + ' mg/L</b> (300 라인 ' + Math.round(line * 2) + ')</div>';
        if (lv != null) {
          var r = lv / line;
          html += '<div class="tx-r ' + (r >= 1 ? 'bad' : 'ok') + '">' + (r >= 2 ? '🚨 300 라인 초과 — NAC + 대량 섭취(고용량 NAC·포메피졸) 고려'
            : r >= 1 ? '🚨 치료선 이상 — NAC 투여' : '✓ 치료선 미만 — 단일 급성 섭취·시간 확실할 때만 NAC 불필요') + ' <small>(농도/치료선 ' + r.toFixed(2) + ')</small></div>';
        }
      }
    }
    html += '<div class="tx-note">시간 불명·분할 섭취·서방형은 노모그램 무효 → 독성 용량이면 즉시 NAC</div>';
    out.innerHTML = html;
    /* NAC bag 계산 */
    var c = n('tx-nac-conc') || 200;
    if (!w) { nac.innerHTML = ''; return; }
    var wc = Math.min(w, 100);
    function bag(perKg, dil, hr) { var mg = Math.round(perKg * wc / 100) * 100, ml = mg / c, tot = dil + ml; return { mg: mg, ml: ml, dil: dil, hr: hr, rate: tot / hr }; }
    function row(lbl, b) { return '<tr><td>' + lbl + '</td><td><b>' + b.mg.toLocaleString() + ' mg</b> (' + b.ml.toFixed(1) + ' mL)</td><td>D5W ' + b.dil + ' mL</td><td>' + b.hr + 'h · <b>' + Math.round(b.rate) + ' mL/h</b></td></tr>'; }
    nac.innerHTML = '<div class="tx-r">NAC 용량 (체중 ' + wc + ' kg' + (w > 100 ? ', 상한 적용' : '') + ' · 제품 ' + c + ' mg/mL)</div>' +
      '<table class="tx-tbl tx-nac"><tr class="h"><td colspan="4">2-bag (20h)</td></tr>' + row('1', bag(200, 500, 4)) + row('2', bag(100, 1000, 16)) +
      '<tr class="h"><td colspan="4">3-bag (21h)</td></tr>' + row('1', bag(150, 200, 1)) + row('2', bag(50, 500, 4)) + row('3', bag(100, 1000, 16)) + '</table>' +
      '<div class="tx-note">희석량은 성인 표준 예시 — 원내 프로토콜·제품 농도 확인</div>';
  }
  function calcFab() {
    var out = $('tx-fab-out'); if (!out) return;
    var lv = n('tx-fab-lv'), mg = n('tx-fab-mg'), w = wt(), html = '';
    if (lv && w) html += '<div class="tx-r bad">만성/정상상태: <b>' + Math.ceil(lv * w / 100) + ' vial</b> <small>(' + lv + ' × ' + w + ' ÷ 100 = ' + (lv * w / 100).toFixed(1) + ')</small></div>';
    if (mg) html += '<div class="tx-r bad">급성 섭취량 기준: <b>' + Math.ceil(mg * 0.8 / 0.5) + ' vial</b> <small>(' + mg + ' mg × 0.8 ÷ 0.5)</small></div>';
    html += '<div class="tx-note">경험적: 급성 10 vial · 만성 3–6 vial · 정상상태 농도는 투여 6시간 이후 채혈</div>';
    out.innerHTML = html;
  }

  function go(id) {
    var el = $(id); if (!el) return;
    if (el.tagName === 'DETAILS') el.open = true;
    setTimeout(function () { NavUI.scrollToEl(el); el.classList.add('nflash'); setTimeout(function () { el.classList.remove('nflash'); }, 1400); }, 30);
  }
  function bind() {
    var host = $('tab-tox');
    host.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-tx-go]'); if (b) { ev.preventDefault(); go(b.getAttribute('data-tx-go')); return; }
      var t = ev.target.closest('[data-tx-tab]'); if (t && window.NavUI) NavUI.go(t.getAttribute('data-tx-tab'));
    });
    host.addEventListener('input', function (ev) {
      if (/^tx-(apap|nac)/.test(ev.target.id)) calcApap();
      if (/^tx-fab/.test(ev.target.id)) calcFab();
    });
  }
  function searchEntries() {
    return D.poisons.map(function (p) { return { kind: 'section', label: p.name, extra: [p.key], path: '중독 · ' + (D.groups.filter(function (g) { return g.id === p.group; })[0] || {}).label, icon: p.icon, tab: 'tox', el: p.id }; })
      .concat(D.antidotes.map(function (a) { return { kind: 'drug', label: a.name, extra: [a.kr, a.for], path: '해독제 · ' + a.for, icon: '🧯', tab: 'tox', el: a.id }; }));
  }
  function init() {
    if (!$('tab-tox')) return;
    render(); bind();
    if (window.PatientExt) {
      PatientExt.onChange(function () { render(); });   /* 체중 변경 즉시 해독제 용량 갱신 */
      PatientExt.onSwitch(function () { ['tx-apap-h', 'tx-apap-lv', 'tx-apap-g', 'tx-fab-lv', 'tx-fab-mg'].forEach(function (id) { var el = $(id); if (el) el.value = ''; }); });
    }
    if (window.NavSearch) NavSearch.register(searchEntries);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  return { render: render, fill: fill };
})(TOX_DATA);
function renderToxTab() { ToxUI.render(); }
