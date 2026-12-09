/* ScoreUI — Scores 탭 (#tab-score). 데이터: SCORES_DATA · 환자: PatientExt
   카드는 접혀 있어도 '점수 + 해석'이 보임. 항목 변경 즉시 재계산. */
var ScoreUI = (function (D) {
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); };
  var touched = {};   /* 사용자가 직접 바꾼 항목은 자동 채움 중지 */
  function iid(s, it) { return s.id + '-' + it.id; }
  function num(id) { var el = $(id); var v = el ? parseFloat(el.value) : NaN; return isFinite(v) ? v : null; }
  function band(it, v) {
    if (v == null) return null;
    for (var i = 0; i < it.bands.length; i++) { var b = it.bands[i]; if ((b[0] == null || v >= b[0]) && (b[1] == null || v < b[1])) return b[2]; }
    return null;
  }

  /* ── 항목 값 읽기 ── */
  function val(s, it) {
    var el = $(iid(s, it)); if (!el) return null;
    if (it.type === 'sel') return parseFloat(el.value);
    if (it.type === 'chk') return el.checked;
    return num(iid(s, it));
  }
  function sumDefault(s) {
    var t = 0;
    s.items.forEach(function (it) {
      if (it.calcOnly) return;
      var v = val(s, it);
      if (it.type === 'sel') t += v || 0;
      else if (it.type === 'chk') t += v ? it.pts : 0;
      else { var p = band(it, v); if (p != null) t += p; }
    });
    return t;
  }
  function interp(s, total) {
    if (!s.interp) return null;
    for (var i = 0; i < s.interp.length; i++) if (total >= s.interp[i].min) return s.interp[i];
    return s.interp[s.interp.length - 1];
  }
  function it(s, id) { return s.items.filter(function (x) { return x.id === id; })[0]; }

  /* ── 특수 계산 ── */
  var CALC = {
    cam: function (s) {
      var f = {}; ['f1', 'f2', 'f3', 'f4'].forEach(function (k) { f[k] = val(s, it(s, k)); });
      var pos = f.f1 && f.f2 && (f.f3 || f.f4);
      return { total: pos ? '양성' : '음성', txt: pos ? '섬망 양성 — 원인 평가(감염·약물·대사·저산소), 비약물 중재' : '섬망 음성 (재평가 매 근무조)', lv: pos ? 'bad' : 'ok' };
    },
    sofa: function (s) { var t = sumDefault(s), ip = interp(s, t); return { total: t, txt: ip && ip.txt, lv: t >= 8 ? 'bad' : t >= 2 ? 'warn' : 'ok' }; },
    apache: function (s) {
      var aps = 0, parts = [];
      s.items.forEach(function (x) {
        if (x.calcOnly || x.type !== 'num' || x.id === 'age' || x.id === 'ph' || x.id === 'hco3' || x.id === 'cr') return;
        var p = band(x, val(s, x)); if (p != null) aps += p;
      });
      var ph = val(s, it(s, 'ph')), hco3 = val(s, it(s, 'hco3'));
      aps += (ph != null ? band(it(s, 'ph'), ph) : band(it(s, 'hco3'), hco3)) || 0;
      var crp = band(it(s, 'cr'), val(s, it(s, 'cr'))) || 0; if (val(s, it(s, 'arf'))) crp *= 2; aps += crp;
      var fio2 = val(s, it(s, 'fio2')), pao2 = val(s, it(s, 'pao2')), paco2 = val(s, it(s, 'paco2')), ox = 0;
      if (fio2 != null && fio2 > 1) fio2 = fio2 / 100;
      if (fio2 != null && fio2 >= 0.5 && pao2 != null && paco2 != null) {
        var aa = fio2 * 713 - paco2 / 0.8 - pao2; ox = aa >= 500 ? 4 : aa >= 350 ? 3 : aa >= 200 ? 2 : 0; parts.push('A-a ' + Math.round(aa));
      } else if (pao2 != null) { ox = pao2 > 70 ? 0 : pao2 >= 61 ? 1 : pao2 >= 55 ? 3 : 4; }
      aps += ox;
      var gcs = val(s, it(s, 'gcs')); if (gcs != null && gcs >= 3 && gcs <= 15) aps += 15 - gcs;
      var agep = band(it(s, 'age'), val(s, it(s, 'age'))) || 0, ch = val(s, it(s, 'chronic')) || 0;
      var t = aps + agep + ch, ip = interp(s, t);
      return { total: t, txt: (ip ? ip.txt : '') + ' · APS ' + aps + ' + 나이 ' + agep + ' + 만성 ' + ch + (parts.length ? ' (' + parts.join(', ') + ')' : ''), lv: ip && ip.lv, note: s.interpNote };
    },
    meld: function (s) {
      var bili = val(s, it(s, 'bili')), cr = val(s, it(s, 'cr')), inr = val(s, it(s, 'inr')), na = val(s, it(s, 'na')), alb = val(s, it(s, 'alb'));
      var fem = val(s, it(s, 'female')), dial = val(s, it(s, 'dial'));
      if (bili == null || cr == null || inr == null || na == null) return { total: '—', txt: '빌리루빈·Cr·INR·Na 입력', lv: 'info' };
      var clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }, ln = Math.log;
      var B = Math.max(bili, 1), I = Math.max(inr, 1), N = clamp(na, 125, 137);
      /* MELD-Na (OPTN 2016) */
      var C4 = dial ? 4 : clamp(cr, 1, 4);
      var mi = Math.round((0.957 * ln(C4) + 0.378 * ln(B) + 1.120 * ln(I) + 0.643) * 10) / 10, meld = Math.round(mi * 10);
      var meldNa = meld > 11 ? Math.round(meld + 1.32 * (137 - N) - 0.033 * meld * (137 - N)) : meld;
      /* MELD 3.0 */
      var m3 = null, surv = null;
      if (alb != null) {
        var C3 = dial ? 3 : clamp(cr, 1, 3), A = clamp(alb, 1.5, 3.5);
        m3 = Math.round((fem ? 1.33 : 0) + 4.56 * ln(B) + 0.82 * (137 - N) - 0.24 * (137 - N) * ln(B) + 9.09 * ln(I) + 11.14 * ln(C3) + 1.85 * (3.5 - A) - 1.83 * (3.5 - A) * ln(C3) + 6);
        surv = 100 * Math.pow(0.946, Math.exp(0.17698 * m3 - 3.56));
      }
      var main = m3 != null ? m3 : meldNa;
      return { total: main, txt: (m3 != null ? 'MELD 3.0 ' + m3 + ' (90일 생존 약 ' + surv.toFixed(0) + '%) · ' : '알부민 입력 시 MELD 3.0 · ') + 'MELD-Na ' + meldNa + ' · MELD ' + meld,
               lv: main >= 30 ? 'bad' : main >= 20 ? 'warn' : 'ok' };
    }
  };
  function compute(s) {
    if (s.calc && CALC[s.calc]) return CALC[s.calc](s);
    var t = sumDefault(s), ip = interp(s, t);
    return { total: (s.signed && t > 0 ? '+' : '') + t, txt: ip && ip.txt, lv: ip && ip.lv };
  }

  /* ── 승압제 보조 (SOFA 심혈관) ── */
  function vasoState() {
    var on = function (id) { var t = $(id); return !!(t && t.classList.contains('on')); };
    var parts = [], sum = 0;
    D.vaso.sum.forEach(function (v) { if (on(v.tog)) { var d = num(v.input) || 0; sum += d; parts.push(v.label + ' ' + d); } });
    var others = D.vaso.other.filter(function (v) { return on(v.tog); }).map(function (v) { return v.label; });
    var dopa = on('tog-c-dopa') ? (num('dopa-d') || 0) : 0;
    return { sum: Math.round(sum * 1000) / 1000, parts: parts, others: others, dopa: dopa };
  }
  function vasoSuggest(s, v) {
    if (s.id === 'sc-sofa2') {
      var other = v.others.length > 0;
      if (!v.parts.length && !other) return null;
      if (v.sum > 0.4 || (v.sum > 0.2 && other)) return 4;
      if (v.sum > 0.2 || (v.sum > 0 && other)) return 3;
      return 2;
    }
    if (v.sum > 0.1) return 4;
    if (v.sum > 0) return 3;
    if (v.dopa > 15) return 4; if (v.dopa > 5) return 3;
    if (v.dopa > 0 || v.others.indexOf('도부타민') >= 0) return 2;
    return null;
  }
  function vasoHtml(s) {
    var v = vasoState(), sg = vasoSuggest(s, v);
    var txt = v.parts.length || v.others.length
      ? '💉 현재약물: ' + (v.parts.length ? v.parts.join(' + ') + ' = <b>' + v.sum + '</b> mcg/kg/min' : 'NE·Epi 없음') + (v.others.length ? ' · 기타 ' + esc(v.others.join('·')) : '')
      : '💉 현재약물에 켜진 승압·강심제 없음';
    return '<div class="sc-vaso" data-vaso="' + s.id + '">' + txt + (sg != null ? ' → 제안 <b>' + sg + '점</b> <button type="button" data-vaso-apply="' + s.id + '" data-v="' + sg + '">적용</button>' : '') + '</div>';
  }

  /* ── 자동 채움 ── */
  function autoFill(p) {
    p = p || (window.PatientExt ? PatientExt.get() : {});
    D.scores.forEach(function (s) {
      s.items.forEach(function (x) {
        if (!x.auto) return; var id = iid(s, x), el = $(id); if (!el || touched[id]) return;
        var a = x.auto;
        if (a === 'age' && p.age != null) el.value = p.age;
        else if (a === 'scr' && p.scr != null) el.value = p.scr;
        else if (a === 'age65') el.checked = !!(p.age != null && p.age >= 65);
        else if (a === 'female') el.checked = p.sex === 'F';
        else if (a === 'rrt') el.checked = p.rrt === 'hd' || p.rrt === 'crrt';
        else if (a === 'sofa2kidney') { if (p.rrt && p.rrt !== 'none') el.value = 4; else if (p.scr != null) el.value = p.scr <= 1.2 ? 0 : p.scr <= 2 ? 1 : p.scr <= 3.5 ? 2 : 3; }
        else if (a === 'sofa1renal' && p.scr != null) el.value = p.scr < 1.2 ? 0 : p.scr < 2 ? 1 : p.scr < 3.5 ? 2 : p.scr < 5 ? 3 : 4;
        el.classList.toggle('sc-auto', true);
      });
    });
  }

  /* ── 렌더 ── */
  function itemHtml(s, x) {
    var id = iid(s, x), lab = '<span class="sc-lb">' + esc(x.label) + (x.auto ? ' <em>자동</em>' : '') + '</span>';
    if (x.type === 'sel') {
      var def = x.def != null ? x.def : x.opts[0][0];
      return '<label class="sc-it sc-sel">' + lab + '<select id="' + id + '">' + x.opts.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === def ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>';
    }
    if (x.type === 'chk') return '<label class="sc-it sc-chk"><input type="checkbox" id="' + id + '">' + lab + '</label>';
    return '<label class="sc-it sc-num">' + lab + '<span class="sc-in"><input type="number" id="' + id + '" inputmode="decimal" step="' + (x.step || 1) + '"><small>' + esc(x.unit || '') + '</small><b class="sc-pt" id="' + id + '-pt"></b></span></label>';
  }
  function cardHtml(s) {
    return '<details class="sc-card" id="' + s.id + '"><summary><span class="sc-name">' + esc(s.name) + ' <small>' + esc(s.full) + '</small></span>' +
      '<span class="sc-res"><b class="sc-total" id="' + s.id + '-tot">0</b><span class="sc-txt" id="' + s.id + '-txt"></span></span></summary><div class="sc-body">' +
      (s.vasoHelper ? '<div id="' + s.id + '-vaso"></div>' : '') +
      '<div class="sc-grid' + (s.items.some(function (x) { return x.type === 'num'; }) ? ' sc-grid2' : '') + '">' + s.items.map(function (x) { return itemHtml(s, x); }).join('') + '</div>' +
      (s.note ? '<div class="sc-note">' + esc(s.note) + '</div>' : '') +
      (s.notes ? '<ul class="sc-notes">' + s.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' : '') +
      '<div class="sc-src">출처: ' + esc(s.src) + '</div></div></details>';
  }
  function update(s) {
    var r = compute(s);
    var tot = $(s.id + '-tot'), tx = $(s.id + '-txt');
    if (tot) { tot.textContent = r.total; tot.className = 'sc-total lv-' + (r.lv || 'info'); }
    if (tx) tx.textContent = (r.txt || '') + (r.note ? ' — ' + r.note : '');
    s.items.forEach(function (x) { if (x.type !== 'num' || !x.bands) return; var pt = $(iid(s, x) + '-pt'); if (pt) { var p = band(x, val(s, x)); pt.textContent = p != null ? '+' + p : ''; } });
    if (s.vasoHelper && $(s.id + '-vaso')) $(s.id + '-vaso').innerHTML = vasoHtml(s);
  }
  function updateAllScores() { D.scores.forEach(update); }
  function render() {
    var host = $('tab-score'); if (!host) return;
    if (!host.firstChild) {
      host.innerHTML = '<div class="sc-hd"><div class="sc-status">📊 ' + esc(D.status) + '</div><div class="sc-idx">' +
        D.scores.map(function (s) { return '<button type="button" data-sc-go="' + s.id + '">' + esc(s.name) + '</button>'; }).join('') + '</div></div>' +
        D.scores.map(cardHtml).join('');
      bind();
    }
    autoFill(); updateAllScores();
  }
  var bound = false;
  function bind() {
    if (bound) return; bound = true;   /* 호스트에 1회만 (환자 전환 재렌더 시 중복 방지) */
    var host = $('tab-score');
    host.addEventListener('input', function (ev) { var s = scoreOf(ev.target); if (s) { touched[ev.target.id] = true; ev.target.classList.remove('sc-auto'); update(s); } });
    host.addEventListener('change', function (ev) { var s = scoreOf(ev.target); if (s) { touched[ev.target.id] = true; ev.target.classList.remove('sc-auto'); update(s); } });
    host.addEventListener('click', function (ev) {
      var g = ev.target.closest('[data-sc-go]');
      if (g) { var d = $(g.getAttribute('data-sc-go')); d.open = true; setTimeout(function () { NavUI.scrollToEl(d); }, 20); return; }
      var a = ev.target.closest('[data-vaso-apply]');
      if (a) { var sid = a.getAttribute('data-vaso-apply'), sel = $(sid + '-cv'); if (sel) { sel.value = a.getAttribute('data-v'); touched[sel.id] = true; update(D.scores.filter(function (x) { return x.id === sid; })[0]); } }
    });
  }
  function scoreOf(el) { var c = el.closest && el.closest('.sc-card'); return c ? D.scores.filter(function (s) { return s.id === c.id; })[0] : null; }
  function searchEntries() {
    return D.scores.map(function (s) {
      var labels = s.items.map(function (x) { return x.label.replace(/[()·]/g, ' '); });
      return { kind: 'section', label: s.name, extra: [s.full].concat(s.alias || [], labels), path: 'Scores · ' + s.full, icon: '📊', tab: 'score', el: s.id };
    });
  }
  function init() {
    if (!$('tab-score')) return;
    render();
    if (window.PatientExt) {
      PatientExt.onChange(function (p) { autoFill(p); updateAllScores(); });
      /* 환자 전환: 이전 환자 값이 남지 않도록 전부 초기화 후 새 환자 정보로 자동 채움 */
      PatientExt.onSwitch(function () { touched = {}; var h = $('tab-score'); if (h) { h.innerHTML = ''; render(); } });
    }
    if (window.NavSearch) NavSearch.register(searchEntries);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  return { render: render, compute: compute, calc: CALC };
})(SCORES_DATA);
function renderScoreTab() { ScoreUI.render(); }
