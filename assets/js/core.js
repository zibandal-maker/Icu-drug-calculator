/* ICU 약물 계산기 core — extracted from index.html v3.20, switchTab 레지스트리화(v4β) */
// ══════════════════════════════════════════════
//  💧 수액·IO 모듈 v1.0
//  ICU Drug Calculator
// ══════════════════════════════════════════════

// ── 상수 ──
// 체액 구획 분포 테이블
// ivf=혈관내, isf=간질액, icf=세포내액 (비율, 합계 1.0 또는 삼투 이동시 ≠1)
// 출처: Norberg 2010 JCP, Chappell 2008 Anesthesiology, Caironi 2014 NEJM,
//       Bhardwaj 2006 Neurocrit Care, Boddy 1974 Clin Sci
var IVR_TABLE = {
  'NS':   {ivf:0.25, isf:0.75,  icf:0.00,  label:'0.9% NS',          desc:'ECF 분포 (Na 등장액)', ref:'Norberg 2010'},
  'LR':   {ivf:0.25, isf:0.75,  icf:0.00,  label:'Hartmann (LR)',     desc:'ECF 분포 (생리적 등장액)', ref:'Chappell 2008'},
  'PLA':  {ivf:0.25, isf:0.75,  icf:0.00,  label:'Plasma Solution A', desc:'균형결정질액 · Na140/Cl98/K5/Mg3/acetate27/gluconate23 · 294mOsm · ECF 분포 · 저염소·알칼리화', ref:'Plasma-Lyte 148 PI'},
  'D5W':  {ivf:0.083,isf:0.25,  icf:0.667, label:'5% Dextrose',       desc:'TBW 균등분포 (자유수 전환)', ref:'Boddy 1974'},
  'D10W': {ivf:0.083,isf:0.25,  icf:0.667, label:'10% Dextrose',      desc:'TBW 균등분포', ref:'D5W 동일'},
  'D5NS': {ivf:0.17, isf:0.50,  icf:0.33,  label:'D5 0.9%NS',         desc:'NS+D5W 혼합 분포', ref:'혼합계산'},
  'HTS':  {ivf:0.50, isf:0.50,  icf:-1.00, label:'3% NaCl (고장식염수)', desc:'ECF osmotic pull (ICF→ECF)', ref:'Bhardwaj 2006'},
  'Alb5': {ivf:0.50, isf:0.50,  icf:0.00,  label:'5% Albumin',        desc:'콜로이드: 혈관내+간질', ref:'Caironi 2014 ALBIOS'},
  'Alb20':{ivf:4.00, isf:-3.00, icf:0.00,  label:'20% Albumin',       desc:'Hyperoncotic: ISF→IVF 동원', ref:'Finfer 2011'},
  'pRBC': {ivf:1.00, isf:0.00,  icf:0.00,  label:'pRBC (220mL/U)',              desc:'100% 혈관내', ref:'Harvey 2015'},
  'FFP':  {ivf:0.75, isf:0.25,  icf:0.00,  label:'FFP (150mL/U)',               desc:'혈장: 대부분 혈관내', ref:'Yazer 2018'},
  'PLT':  {ivf:0.90, isf:0.10,  icf:0.00,  label:'PLT 농축 (40mL/U)',               desc:'혈소판: 대부분 혈관내', ref:'Croskerry 2010'},
  'Cryo': {ivf:0.75, isf:0.25,  icf:0.00,  label:'Cryo (15mL/U)',   desc:'FFP 유사', ref:'FFP 동일'},
  'Other':{ivf:0.25, isf:0.75,  icf:0.00,  label:'기타 (NS 기준)',     desc:'ECF 분포 추정', ref:'NS 기준 추정'},
};

var VASOPRESSOR_IDS = ['c-norepi','c-vaso','c-epi','c-phe','c-dobu','c-dopa','c-esmo'];

var fluidDutyMode   = '12hr';
var fluidOutputMode = 'simple';
var fluidRowCount   = 0;
var bloodRowCount   = 0;
var dutyCardCount   = 0;

// ── 설정 함수 ──
function dutyHours(){
  if(fluidDutyMode==='24hr') return 24;
  if(fluidDutyMode==='8hr') return 8;
  return 12;
}
function setDutyMode(mode, btn){
  fluidDutyMode = mode;
  document.querySelectorAll('[id^="duty-btn-"]').forEach(function(b){b.classList.remove('active');});
  btn.classList.add('active');
  updateFluidCalc();
}

function setOutputMode(mode, btn){
  fluidOutputMode = mode;
  document.querySelectorAll('[id^="out-btn-"]').forEach(function(b){b.classList.remove('active');});
  btn.classList.add('active');
  var detailOpts = document.getElementById('output-detail-opts');
  if(detailOpts) detailOpts.style.display = mode==='detail' ? 'block' : 'none';
  updateFluidCalc();
}

// ── 승압제 자동 계산 ──
// 활성 약물 1개의 현재 mL/hr 읽기 (모든 유형 대응)
function getDrugRateMLhr(cid){
  var card=document.getElementById(cid);
  // 1) 계산형: res-big-num, 2) 인슐린: res-rate
  if(card){
    var numEl=card.querySelector('.res-big-num')||card.querySelector('.res-rate');
    if(numEl){
      var t=numEl.textContent;
      if(t.indexOf('체중')<0 && t.indexOf('계산')<0 && t.indexOf('대기')<0 && t.indexOf('입력')<0){
        var r=parseFloat(t);
        if(r && !isNaN(r)) return r;
      }
    }
  }
  // 3) 고정용량 슬라이더/vaso: ocSelectedRate
  if(ocSelectedRate[cid] && ocSelectedRate[cid].rate){
    var r2=parseFloat(ocSelectedRate[cid].rate);
    if(r2 && !isNaN(r2)) return r2;
  }
  return 0;
}
function calcVasopressorInput(dutyHr){
  var s = activeSess(); if(!s) return {total:0, items:[]};
  var act = s.active || [];
  var items = [];
  var total = 0;
  // 현재약물에 켜진 모든 인퓨전 약물 합산 (DRUGS 순서)
  for(var i=0;i<DRUGS.length;i++){
    var d=DRUGS[i];
    if(act.indexOf(d.id) < 0) continue;
    var rate=getDrugRateMLhr(d.id);
    if(!rate) continue;
    var vol = Math.round(rate * dutyHr);
    var nm=(d.name||d.id);
    var mEng=nm.match(/^([A-Za-z0-9\s\-]+?)\s*\(/);
    if(mEng) nm=mEng[1].trim(); else nm=nm.split(' ')[0];
    items.push({name:nm, rate:rate, vol:vol});
    total += vol;
  }
  return {total:total, items:items};
}

// ── Insensible Loss 계산 ──
// 출처: Malbrain 2014 AAC; Oh's ICU Manual 8th ed.
// 기계환기 호흡 손실: Williams 1996, Lellouche 2009, Hammarqvist 2001
function calcInsensibleLoss(dutyHr){
  var tempC = parseFloat((document.getElementById('fluid-temp')||{}).value) || 37.0;
  var vent  = (document.getElementById('fluid-vent')||{}).checked !== false;
  var skin  = 500;  // mL/day 피부증발 (정상)
  var fever = Math.max(0, tempC - 37) * 150;  // mL/day per °C

  var resp;
  if(!vent){
    // 자발호흡: TV기반 정밀계산
    resp = 300;  // mL/day 기본값
  } else {
    // 기계환기: TV × RR × (44 - 흡기습도) × 60min × 24hr / 1000
    var tv   = parseFloat((document.getElementById('fluid-tv')||{}).value) || 450;  // mL
    var rr   = parseFloat((document.getElementById('fluid-rr')||{}).value) || 14;
    var humid = (document.getElementById('fluid-humid')||{}).value || 'hme';
    // 흡기 가습도 (mgH2O/L): HME=30, Heated=44(완전가습=손실0), 없음=실내공기약11
    var inhHumid = {hme: 30, heated: 44, none: 11}[humid] || 30;
    var exhaleHumid = 44;  // 호기는 체온 기준 포화 (37°C = 44 mgH2O/L)
    // 손실 = (호기습도 - 흡기습도) × TV(L) × RR × 1440min / 1000
    var tvL = tv / 1000;
    resp = Math.max(0, (exhaleHumid - inhHumid) * tvL * rr * 1440 / 1000);
    // Heated humidifier: 회로 응결수 손실 약 100mL/day 추가
    if(humid === 'heated') resp += 100;
  }

  var total = skin + resp + fever;
  return {
    total: Math.round(total * dutyHr / 24),
    breakdown: {
      skin:  Math.round(skin * dutyHr / 24),
      resp:  Math.round(resp * dutyHr / 24),
      fever: Math.round(fever * dutyHr / 24),
      perDay: Math.round(total)
    }
  };
}

function onVentChange(){
  var vent = document.getElementById('fluid-vent');
  var show = vent && vent.checked;
  var dg = document.getElementById('vent-detail-group');
  var tg = document.getElementById('vent-tv-group');
  if(dg) dg.style.display = show ? '' : 'none';
  if(tg) tg.style.display = show ? '' : 'none';
  updateFluidCalc();
}

// ── 수액 행 추가 ──
function addFluidRow(){
  fluidRowCount++;
  var id = 'fl-' + fluidRowCount;
  var opts = Object.keys(IVR_TABLE).filter(function(k){return k!=='pRBC'&&k!=='FFP'&&k!=='PLT'&&k!=='Cryo'&&k!=='Alb5'&&k!=='Alb20';});
  var selHtml = '<select class="fluid-select" id="'+id+'-type" onchange="updateFluidCalc()">';
  opts.forEach(function(k){ selHtml += '<option value="'+k+'">'+IVR_TABLE[k].label+'</option>'; });
  selHtml += '</select>';

  var row = document.createElement('div');
  row.className = 'fluid-item-row';
  row.id = id;
  row.innerHTML = selHtml
    + '<input type="number" id="'+id+'-rate" class="fluid-num-inp" style="width:60px;" value="50" min="0" step="10" inputmode="decimal" oninput="updateFluidCalc()">'
    + '<span class="fluid-unit">mL/hr</span>'
    + '<span class="fluid-unit">×</span>'
    + '<span id="'+id+'-dur" class="fluid-unit duty-auto-hr">'+fluidDutyMode.replace('hr','')+'hr</span>'
    + '<span class="fluid-unit">=</span>'
    + '<span id="'+id+'-vol" class="fluid-mono" style="font-size:13px;min-width:50px;">—</span>'
    + '<button class="fluid-del-btn" type="button" onclick="delRow(\''+id+'\')">×</button>';
  document.getElementById('fluid-rows').appendChild(row);
  updateFluidCalc();
}

// ── 혈액제제 행 추가 ──
function addBloodRow(){
  bloodRowCount++;
  var id = 'bl-' + bloodRowCount;
  var btypes = ['pRBC','FFP','PLT','Cryo','Alb5','Alb20'];
  var bvols  = {pRBC:220, FFP:150, PLT:40, Cryo:15, Alb5:250, Alb20:100};
  var selHtml = '<select class="fluid-select" id="'+id+'-type" onchange="setBloodVol(\''+id+'\')">';
  btypes.forEach(function(k){ selHtml += '<option value="'+k+'">'+IVR_TABLE[k].label+'</option>'; });
  selHtml += '</select>';

  var row = document.createElement('div');
  row.className = 'fluid-item-row';
  row.id = id;
  row.innerHTML = selHtml
    + '<input type="number" id="'+id+'-units" class="fluid-num-inp" style="width:45px;" value="1" min="0" step="1" inputmode="decimal" oninput="updateFluidCalc()"> <span class="fluid-unit">단위</span>'
    + '<span class="fluid-unit">×</span>'
    + '<input type="number" id="'+id+'-vol" class="fluid-num-inp" style="width:55px;" value="250" min="0" step="10" inputmode="decimal" oninput="updateFluidCalc()"> <span class="fluid-unit">mL</span>'
    + '<span class="fluid-unit">=</span>'
    + '<span id="'+id+'-total" class="fluid-mono" style="font-size:13px;min-width:50px;">250 mL</span>'
    + '<button class="fluid-del-btn" type="button" onclick="delRow(\''+id+'\')">×</button>';
  document.getElementById('blood-rows').appendChild(row);
  setBloodVol(id);
  updateFluidCalc();
}

function setBloodVol(id){
  var type = (document.getElementById(id+'-type')||{}).value;
  var vols = {pRBC:220,FFP:150,PLT:40,Cryo:15,Alb5:250,Alb20:100};
  var el = document.getElementById(id+'-vol');
  if(el && vols[type]) el.value = vols[type];
  updateFluidCalc();
}

function delRow(id){
  var el = document.getElementById(id);
  if(el) el.parentNode.removeChild(el);
  updateFluidCalc();
}

// ── 듀티 카드 추가 ──
function addDutyCard(){
  dutyCardCount++;
  var dc = dutyCardCount;
  var dutyHr = dutyHours();
  var startHr = ((dc-1) * dutyHr) % 24;
  var endHr   = startHr + dutyHr;
  var fmtHr = function(h){ return String(h%24).padStart(2,'0')+':00'; };
  var title = (fluidDutyMode==='24hr') ? (dc===1?'하루 전체 (24h)':dc+'일째 (24h)') : (dc+'교대 ('+fmtHr(startHr)+'–'+fmtHr(endHr)+')');

  var vpData = calcVasopressorInput(dutyHr);
  var insensData = calcInsensibleLoss(dutyHr);
  var insens = insensData.total;
  var minUO  = Math.round(bwt() * 0.5 * dutyHr);

  var detailInputs = '';
  var showDetail = fluidOutputMode === 'detail';
  var activeOuts = getActiveOutputs();

  // Output 행 HTML
  var outRows = '<div class="duty-io-row"><span class="duty-io-label">소변 (UO)</span><div class="duty-io-val"><input type="number" id="dc'+dc+'-urine" class="duty-io-inp" value="'+minUO+'" min="0" step="10" inputmode="decimal" oninput="calcDutyBalance('+dc+')"><span class="fluid-unit">mL</span></div></div>';
  if(showDetail && activeOuts.indexOf('insensible')>=0){
    outRows += '<div class="duty-io-row"><span class="duty-io-label">Insensible <span style="font-size:10px;color:var(--muted);">(자동)</span></span><div class="duty-io-val"><span class="duty-auto-val" id="dc'+dc+'-insens">'+insens+' mL</span></div></div>';
  }
  if(showDetail && activeOuts.indexOf('drain')>=0){
    outRows += '<div class="duty-io-row"><span class="duty-io-label">Drain</span><div class="duty-io-val"><input type="number" id="dc'+dc+'-drain" class="duty-io-inp" value="0" min="0" step="10" inputmode="decimal" oninput="calcDutyBalance('+dc+')"><span class="fluid-unit">mL</span></div></div>';
  }
  if(showDetail && activeOuts.indexOf('ng')>=0){
    outRows += '<div class="duty-io-row"><span class="duty-io-label">NG/OG Tube</span><div class="duty-io-val"><input type="number" id="dc'+dc+'-ng" class="duty-io-inp" value="0" min="0" step="10" inputmode="decimal" oninput="calcDutyBalance('+dc+')"><span class="fluid-unit">mL</span></div></div>';
  }
  if(showDetail && activeOuts.indexOf('stoma')>=0){
    outRows += '<div class="duty-io-row"><span class="duty-io-label">Stoma/Wound</span><div class="duty-io-val"><input type="number" id="dc'+dc+'-stoma" class="duty-io-inp" value="0" min="0" step="10" inputmode="decimal" oninput="calcDutyBalance('+dc+')"><span class="fluid-unit">mL</span></div></div>';
  }
  if(showDetail && activeOuts.indexOf('other_out')>=0){
    outRows += '<div class="duty-io-row"><span class="duty-io-label">기타 Output</span><div class="duty-io-val"><input type="number" id="dc'+dc+'-otherout" class="duty-io-inp" value="0" min="0" step="10" inputmode="decimal" oninput="calcDutyBalance('+dc+')"><span class="fluid-unit">mL</span></div></div>';
  }

  var card = document.createElement('div');
  card.className = 'duty-card';
  card.id = 'duty-card-'+dc;
  card.innerHTML =
    '<div class="duty-card-hdr">'
    +'<span>'+title+'</span>'
    +'<span style="font-size:11px;color:var(--muted);font-weight:400;">목표 UO: '+minUO+' mL (0.5 mL/kg/hr × '+dutyHr+'hr)</span>'
    +'<button class="fluid-del-btn" type="button" onclick="delDutyCard('+dc+')">×</button>'
    +'</div>'
    +'<div class="duty-body">'
    // Input 열
    +'<div class="duty-col">'
    +'<div class="duty-col-hdr">📥 Input</div>'
    +'<div class="duty-io-row"><span class="duty-io-label">약물 carrier</span><div class="duty-io-val"><span class="duty-auto-val" id="dc'+dc+'-vp">'+vpData.total+' mL</span></div></div>'
    +'<div class="duty-io-row"><span class="duty-io-label">유지수액</span><div class="duty-io-val"><input type="number" id="dc'+dc+'-fluid" class="duty-io-inp" value="0" min="0" step="50" inputmode="decimal" oninput="calcDutyBalance('+dc+')"><span class="fluid-unit">mL</span></div></div>'
    +'<div class="duty-io-row"><span class="duty-io-label">혈액제제</span><div class="duty-io-val"><input type="number" id="dc'+dc+'-blood" class="duty-io-inp" value="0" min="0" step="50" inputmode="decimal" oninput="calcDutyBalance('+dc+')"><span class="fluid-unit">mL</span></div></div>'
    +'<div class="duty-io-row"><span class="duty-io-label">기타</span><div class="duty-io-val"><input type="number" id="dc'+dc+'-otherin" class="duty-io-inp" value="0" min="0" step="10" inputmode="decimal" oninput="calcDutyBalance('+dc+')"><span class="fluid-unit">mL</span></div></div>'
    +'<div class="duty-io-row" style="margin-top:4px;border-top:1.5px solid var(--border);padding-top:4px;font-weight:700;"><span class="duty-io-label">Total In</span><div class="duty-io-val"><span class="duty-auto-val" id="dc'+dc+'-totalin" style="color:var(--accent);">—</span></div></div>'
    +'</div>'
    // Output 열
    +'<div class="duty-col duty-col-sep">'
    +'<div class="duty-col-hdr">📤 Output</div>'
    + outRows
    +'<div class="duty-io-row" style="margin-top:4px;border-top:1.5px solid var(--border);padding-top:4px;font-weight:700;"><span class="duty-io-label">Total Out</span><div class="duty-io-val"><span class="duty-auto-val" id="dc'+dc+'-totalout" style="color:var(--red);">—</span></div></div>'
    +'</div>'
    +'</div>'
    // Balance 바
    +'<div class="duty-balance-bar">'
    +'<span class="duty-bal-lbl">Net Balance</span>'
    +'<span class="duty-bal-val" id="dc'+dc+'-net">—</span>'
    +'<span class="duty-bal-target" id="dc'+dc+'-target-lbl">목표: '+document.getElementById('fluid-target').value+' mL</span>'
    +'</div>';

  document.getElementById('duty-cards-container').appendChild(card);
  calcDutyBalance(dc);
}

function delDutyCard(dc){
  var el = document.getElementById('duty-card-'+dc);
  if(el) el.parentNode.removeChild(el);
}

function getActiveOutputs(){
  if(fluidOutputMode === 'simple') return ['urine'];
  var chks = document.querySelectorAll('.out-chk');
  var active = ['urine'];
  chks.forEach(function(c){ if(c.checked) active.push(c.value); });
  return active;
}

function calcDutyBalance(dc){
  var g = function(id){ return parseFloat((document.getElementById(id)||{}).value)||0; };
  var t = function(id){ return parseFloat(((document.getElementById(id)||{}).textContent||'').replace(/[^0-9.-]/g,''))||0; };

  var dutyHr = dutyHours();
  var vp     = t('dc'+dc+'-vp');
  var fluid  = g('dc'+dc+'-fluid');
  var blood  = g('dc'+dc+'-blood');
  var otherIn = g('dc'+dc+'-otherin');
  var totalIn = vp + fluid + blood + otherIn;

  var urine   = g('dc'+dc+'-urine');
  var insensData = calcInsensibleLoss(dutyHr);
  var insens = insensData.total;
  var drain   = g('dc'+dc+'-drain');
  var ng      = g('dc'+dc+'-ng');
  var stoma   = g('dc'+dc+'-stoma');
  var otherOut = g('dc'+dc+'-otherout');

  var activeOuts = getActiveOutputs();
  var totalOut = urine;
  if(fluidOutputMode==='detail'){
    if(activeOuts.indexOf('insensible')>=0) totalOut += insens;
    if(activeOuts.indexOf('drain')>=0) totalOut += drain;
    if(activeOuts.indexOf('ng')>=0) totalOut += ng;
    if(activeOuts.indexOf('stoma')>=0) totalOut += stoma;
    if(activeOuts.indexOf('other_out')>=0) totalOut += otherOut;
    var insEl = document.getElementById('dc'+dc+'-insens');
    if(insEl){
      var bd = insensData.breakdown;
      insEl.innerHTML = insens + ' mL'
        + '<span style="display:block;font-size:10px;color:var(--muted);margin-top:1px;">'
        + '피부 '+bd.skin+'·호흡 '+bd.resp+(bd.fever>0?'·발열 +'+bd.fever:'')+'</span>';
    }
  }

  var net = totalIn - totalOut;
  var target = parseFloat((document.getElementById('fluid-target')||{}).value)||0;

  var setEl = function(id, val){ var el=document.getElementById(id); if(el) el.textContent=val; };
  setEl('dc'+dc+'-totalin',  Math.round(totalIn)  + ' mL');
  setEl('dc'+dc+'-totalout', Math.round(totalOut) + ' mL');

  var netEl = document.getElementById('dc'+dc+'-net');
  if(netEl){
    netEl.textContent = (net>=0?'+':'')+Math.round(net)+' mL';
    var diff = Math.abs(net - target);
    netEl.className = 'duty-bal-val ' + (diff<=200?'bal-ok':(net>target?'bal-pos':'bal-neg'));
  }
  var tgtLbl = document.getElementById('dc'+dc+'-target-lbl');
  if(tgtLbl) tgtLbl.textContent = '목표: '+(target>=0?'+':'')+target+' mL';
}

// ── 전체 수액 계획 계산 ──
function updateFluidCalc(){
  if(!document.getElementById('tab-fluid') ||
     document.getElementById('tab-fluid').style.display==='none') return;

  var dutyHr = dutyHours();

  // 1. 승압제 자동
  var vpData = calcVasopressorInput(dutyHr);
  var vpList = document.getElementById('vp-auto-list');
  if(vpList){
    if(vpData.items.length===0){
      vpList.innerHTML='<span style="color:var(--muted2);font-size:12px;">현재약물에 켜진 인퓨전 약물의 mL/hr 자동 합산</span>';
    } else {
      vpList.innerHTML = vpData.items.map(function(it){
        return '<div class="fluid-auto-item"><span>'+it.name+'</span><span class="fluid-mono" style="font-size:12px;">'+it.rate.toFixed(1)+' mL/hr × '+dutyHr+'hr = <b>'+it.vol+'</b> mL</span></div>';
      }).join('');
    }
  }
  var vpTotalEl = document.getElementById('vp-total');
  if(vpTotalEl) vpTotalEl.textContent = vpData.total + ' mL';

  // 2. 수액 행 업데이트
  var fluidTotal = 0;
  document.querySelectorAll('[id^="fl-"]').forEach(function(row){
    if(!row.id.match(/^fl-\d+$/)) return;
    var id = row.id;
    var rate = parseFloat((document.getElementById(id+'-rate')||{}).value)||0;
    var vol  = Math.round(rate * dutyHr);
    var volEl = document.getElementById(id+'-vol');
    if(volEl) volEl.textContent = vol + ' mL';
    var durEl = document.getElementById(id+'-dur');
    if(durEl) durEl.textContent = dutyHr + 'hr';
    fluidTotal += vol;
  });

  // 3. 혈액제제 행
  var bloodTotal = 0;
  document.querySelectorAll('[id^="bl-"]').forEach(function(row){
    if(!row.id.match(/^bl-\d+$/)) return;
    var id = row.id;
    var units = parseFloat((document.getElementById(id+'-units')||{}).value)||0;
    var vol   = parseFloat((document.getElementById(id+'-vol')||{}).value)||0;
    var total = Math.round(units * vol);
    var totEl = document.getElementById(id+'-total');
    if(totEl) totEl.textContent = total + ' mL';
    bloodTotal += total;
  });

  // 4. 기타
  var otherIn = parseFloat((document.getElementById('fluid-other-input')||{}).value)||0;

  // 5. 총 Input
  var totalIn = vpData.total + fluidTotal + bloodTotal + otherIn;

  // 6. 예상 Output
  var insensData = calcInsensibleLoss(dutyHr);
  var insens = insensData.total;
  var minUO   = Math.round(bwt() * 0.5 * dutyHr);
  var estOut  = minUO + (fluidOutputMode==='detail' ? insens : 0);

  // 7. Net & 권고 수액
  var target  = parseFloat((document.getElementById('fluid-target')||{}).value)||0;
  var net     = totalIn - estOut;
  var sugRate = Math.max(0, Math.round((target - totalIn + estOut) / dutyHr));

  var setEl = function(id, val, cls){
    var el=document.getElementById(id);
    if(!el) return;
    el.textContent=val;
    if(cls) el.className='fluid-mono '+(cls||'');
  };
  setEl('plan-total-in',  Math.round(totalIn)+' mL', 'plan-val');
  setEl('plan-total-out', Math.round(estOut)+' mL');
  // Insensible breakdown 표시
  var insBreakEl = document.getElementById('plan-insens-detail');
  if(insBreakEl){
    var bd2 = insensData.breakdown;
    var vent2 = (document.getElementById('fluid-vent')||{}).checked;
    var humid2 = (document.getElementById('fluid-humid')||{}).value || 'hme';
    var humidLabel = {hme:'HME',heated:'Heated HMF',none:'가습없음'}[humid2]||'';
    insBreakEl.textContent = 'Insensible: 피부 '+bd2.skin+'mL'
      + (vent2 ? ' + 호흡('+humidLabel+') '+bd2.resp+'mL' : ' + 호흡 '+bd2.resp+'mL')
      + (bd2.fever>0 ? ' + 발열 +'+bd2.fever+'mL' : '')
      + ' = '+insens+'mL';
  }
  var diff = net - target;
  setEl('plan-net', (net>=0?'+':'')+Math.round(net)+' mL',
    Math.abs(diff)<=200?'bal-ok':net>target?'bal-pos':'bal-neg');
  setEl('plan-suggest', sugRate+' mL/hr');

  // 체중대비 누적 balance (mL/kg) — 절대량보다 임상 의미 큼
  var balWt = bwt();
  var kgEl = document.getElementById('plan-net-kg');
  if(kgEl){
    if(balWt>0){
      var perKg = net / balWt;
      var perKgR = Math.round(perKg*10)/10;
      var band = FLUID_BAL_KG.classify(perKg);
      kgEl.innerHTML = '<b style="color:'+band.color+';">'+(perKg>=0?'+':'')+perKgR+' mL/kg</b>'
        + ' <span style="color:var(--muted);font-size:10.5px;">· '+balWt+'kg · '+band.label+'</span>';
      kgEl.title = band.note;
    } else { kgEl.textContent='— (체중 입력 필요)'; }
  }

  // 하루 최소 유지 필요량 (참고용)
  var wt=bwt();
  // 4-2-1 룰 (Holliday-Segar)
  var h421;
  if(wt<=FLUID_421.t1Wt) h421=wt*FLUID_421.t1;
  else if(wt<=FLUID_421.t2Wt) h421=FLUID_421.t1*FLUID_421.t1Wt+(wt-FLUID_421.t1Wt)*FLUID_421.t2;
  else h421=FLUID_421.t1*FLUID_421.t1Wt+FLUID_421.t2*(FLUID_421.t2Wt-FLUID_421.t1Wt)+(wt-FLUID_421.t2Wt)*FLUID_421.t3;
  var day421=Math.round(h421*24);
  // NICE 성인 25-30 mL/kg/day
  var niceLo=Math.round(wt*25), niceHi=Math.round(wt*30);
  var maintEl=document.getElementById('plan-maint');
  if(maintEl){
    maintEl.textContent='4-2-1: '+Math.round(h421)+' mL/hr ('+day421+' mL/d) · NICE: '+niceLo+'–'+niceHi+' mL/d';
  }

  // 8. 분포 계산 테이블
  updateDistTable(vpData.total, fluidTotal, bloodTotal, dutyHr);

  // 9. 듀티 카드 승압제 업데이트
  for(var i=1; i<=dutyCardCount; i++){
    var vpEl = document.getElementById('dc'+i+'-vp');
    if(vpEl) vpEl.textContent = vpData.total + ' mL';
    calcDutyBalance(i);
  }
}

function updateDistTable(vpMl, fluidMl, bloodMl, dutyHr){
  var tbody = document.getElementById('dist-tbody');
  if(!tbody) return;
  tbody.innerHTML='';

  var totIVF=0, totISF=0, totICF=0, totIn=0;
  var rows = [];

  // 승압제 carrier (NS 기준)
  if(vpMl > 0) rows.push({type:'NS', vol:vpMl, label:'약물 carrier'});

  // 일반 수액
  document.querySelectorAll('[id^="fl-"]').forEach(function(row){
    if(!row.id.match(/^fl-\d+$/)) return;
    var id=row.id;
    var type=(document.getElementById(id+'-type')||{}).value||'NS';
    var rate=parseFloat((document.getElementById(id+'-rate')||{}).value)||0;
    var vol=Math.round(rate*dutyHr);
    if(vol>0) rows.push({type:type, vol:vol, label:(IVR_TABLE[type]||{}).label||type});
  });

  // 혈액제제
  document.querySelectorAll('[id^="bl-"]').forEach(function(row){
    if(!row.id.match(/^bl-\d+$/)) return;
    var id=row.id;
    var type=(document.getElementById(id+'-type')||{}).value||'pRBC';
    var units=parseFloat((document.getElementById(id+'-units')||{}).value)||0;
    var vol=parseFloat((document.getElementById(id+'-vol')||{}).value)||0;
    var total=Math.round(units*vol);
    if(total>0) rows.push({type:type, vol:total, label:(IVR_TABLE[type]||{}).label||type});
  });

  rows.forEach(function(r){
    var e = IVR_TABLE[r.type]||{ivf:0.25,isf:0.75,icf:0.00};
    var ivf = Math.round(r.vol * e.ivf);
    var isf = Math.round(r.vol * e.isf);
    var icf = Math.round(r.vol * e.icf);
    totIVF += ivf; totISF += isf; totICF += icf; totIn += r.vol;

    // ICF/ISF 음수 = 삼투 이동 표시
    var fmtVol = function(v){
      if(v===0) return '<span style="color:var(--muted2);">—</span>';
      var cls = v<0 ? 'style="color:var(--orange);"' : 'style="color:var(--accent);"';
      return '<b '+cls+'>'+(v>0?'+':'')+v+' mL</b>';
    };
    var descEl = e.desc ? '<div style="font-size:10px;color:var(--muted);margin-top:1px;">'+e.desc+'</div>' : '';
    var tr = '<tr>'
      +'<td><div style="font-size:12px;font-weight:600;">'+r.label+'</div>'+descEl+'</td>'
      +'<td class="dist-num">'+r.vol+' mL</td>'
      +'<td class="dist-ivf">'+fmtVol(ivf)
        +'<div style="font-size:10px;color:var(--muted);">'+(e.ivf*100).toFixed(0)+'%</div></td>'
      +'<td class="dist-isf">'+fmtVol(isf)
        +'<div style="font-size:10px;color:var(--muted);">'+(e.isf*100).toFixed(0)+'%</div></td>'
      +'<td class="dist-icf">'+fmtVol(icf)
        +'<div style="font-size:10px;color:var(--muted);">'+(e.icf*100).toFixed(0)+'%</div></td>'
      +'</tr>';
    tbody.innerHTML += tr;
  });

  // 합계 행
  var fmtTotal = function(v,cls){
    return '<b style="color:'+cls+';font-family:var(--mono);">'+(v>=0?'+':'')+v+' mL</b>';
  };
  tbody.innerHTML += '<tr class="dist-sum-row">'
    +'<td><b>합계</b></td>'
    +'<td class="dist-num"><b>'+totIn+' mL</b></td>'
    +'<td>'+fmtTotal(totIVF,'var(--accent)')+'</td>'
    +'<td>'+fmtTotal(totISF,'#7c3aed')+'</td>'
    +'<td>'+fmtTotal(totICF,'#0891b2')+'</td>'
    +'</tr>';

  // 현재 환자 체액 구획 (참조)
  var w = bwt();
  var tbw = Math.round(w * 0.6 * 10)/10;  // 남성 기준 0.6
  var ecf = Math.round(tbw / 3 * 10)/10;
  var icf0 = Math.round(tbw * 2/3 * 10)/10;
  var ivf0 = Math.round(ecf / 4 * 10)/10;
  var isf0 = Math.round(ecf * 3/4 * 10)/10;

  var refEl = document.getElementById('dist-compartment-ref');
  if(refEl){
    refEl.innerHTML =
      '<div class="comp-title">📊 현재 예상 기저 체액 구획 (BWT '+w+'kg, 남성 기준)</div>'
      +'<div class="comp-grid">'
      +'<div class="comp-item comp-tbw"><span>TBW</span><b>'+tbw+'L</b><span class="comp-sub">체중×0.6</span></div>'
      +'<div class="comp-item comp-ecf"><span>ECF</span><b>'+ecf+'L</b><span class="comp-sub">TBW÷3</span></div>'
      +'<div class="comp-item comp-icf"><span>ICF</span><b>'+icf0+'L</b><span class="comp-sub">TBW×⅔</span></div>'
      +'<div class="comp-item comp-ivf"><span>IVF (혈장)</span><b>'+ivf0+'L</b><span class="comp-sub">ECF÷4</span></div>'
      +'<div class="comp-item comp-isf"><span>ISF (간질)</span><b>'+isf0+'L</b><span class="comp-sub">ECF×¾</span></div>'
      +'</div>'
      +'<div class="comp-note">여성은 TBW × 0.5 적용 시 약 10% 감소</div>';
  }
}

// ── switchTab 'fluid' 처리 ──
// updateAll 호출 시 fluid 모듈도 갱신
var _origUpdateAll = null;
function initFluidModule(){
  // switchTab 'fluid' 시 updateFluidCalc 호출됨 (아래 패치)
  // 기본 듀티 카드 1개 추가
  if(document.getElementById('duty-cards-container') &&
     document.getElementById('duty-cards-container').children.length === 0){
    addDutyCard();
  }
}


// ── OC 카드 커스텀 농도 재계산 ──
function toggleCustomMixVaso(btn){
  var wrap=document.getElementById('mix-custom-vaso');if(!wrap)return;
  var isOpen=wrap.classList.contains('open');
  wrap.classList.toggle('open',!isOpen);
  btn.classList.toggle('active',!isOpen);
  btn.textContent=isOpen?'커스텀':'✓ 커스텀';
  if(!isOpen) calcVasoCustom(); else buildVasoTable();
}

function calcOcTable(drugId){
  var wrap = document.getElementById('mix-custom-'+drugId);
  var isCustom = wrap && wrap.classList.contains('open');
  var drugEl = document.getElementById('mix-drug-'+drugId);
  var volEl  = document.getElementById('mix-vol-'+drugId);
  var unitEl = document.getElementById('mix-unit-'+drugId);
  if(!drugEl||!volEl) return;
  
  var drug = parseFloat(drugEl.value)||0;
  var vol  = parseFloat(volEl.value)||1;
  var unit = unitEl ? unitEl.value : 'mg';  // 'mcg' or 'mg'
  var conc = unit==='mcg' ? (drug*1000/vol) : (drug/vol); // mcg/mL or mg/mL
  
  // 테이블 셀 업데이트 - data-dose-rate 속성 사용
  var tbl = document.getElementById(drugId+'-rate-tbl');
  if(!tbl) return;
  var rows = tbl.querySelectorAll('tr[data-dose]');
  for(var i=0;i<rows.length;i++){
    var row = rows[i];
    var dose = parseFloat(row.getAttribute('data-dose')); // mg/hr 또는 mcg/min
    var doseUnit = row.getAttribute('data-dose-unit')||'mghr';
    var rate;
    if(doseUnit==='mgmin') rate = dose*60/conc;        // mg/min → mg/hr / conc
    else if(doseUnit==='mcgmin') rate = dose*60/conc;  // mcg/min / conc(mcg/mL) → mL/hr  
    else rate = dose/conc;                              // mg/hr / conc(mg/mL)
    var cell = row.querySelector('.rate-cell');
    if(cell) cell.textContent = Math.round(rate*10)/10 + ' mL/hr';
  }
}

// Vasopressin 커스텀: buildVasoTable 재계산
function calcVasoCustom(){
  var wrap = document.getElementById('mix-custom-vaso');
  if(!wrap || !wrap.classList.contains('open')){buildVasoTable();return;}
  var drug = parseFloat((document.getElementById('mix-drug-vaso')||{}).value)||20;
  var vol  = parseFloat((document.getElementById('mix-vol-vaso')||{}).value)||100;
  // unit: u (units), conc = drug/vol (u/mL)
  var conc = drug/vol; // u/mL
  var tb = document.getElementById('vaso-tb'); if(!tb)return;
  tb.innerHTML='';
  for(var i=0;i<VASO_D.length;i++){
    var d=VASO_D[i];
    var rate=Math.round(d.dose/conc*1000)/1000*60; // dose(u/min)/conc(u/mL)*60 = mL/hr
    rate = Math.round(rate*10)/10;
    var bg=d.salvage?'#fef2f2':d.warn?'#fff7ed':'';
    var rc=d.salvage?'var(--red)':d.warn?'var(--orange)':'var(--accent)';
    var badge=d.salvage?'<span class="bd bd-red">🚨 SALVAGE ONLY</span>':d.warn?'<span class="bd bd-orange">⚠️ 권장 상한</span>':'<span class="bd bd-green">✓ 표준</span>';
    tb.innerHTML+='<tr style="background:'+bg+';border-bottom:0.5px solid var(--border);">'
      +'<td style="font-family:var(--mono);font-weight:700;padding:8px 12px;">'+d.dose+' <span style="font-size:11px;color:var(--muted);font-weight:400;">u/min</span></td>'
      +'<td style="text-align:center;font-family:var(--mono);font-weight:800;font-size:16px;color:'+rc+';padding:8px 12px;">'+rate+' <span style="font-size:11px;font-weight:400;color:var(--muted);">mL/hr</span></td>'
      +'<td style="text-align:center;padding:8px 12px;">'+badge+'</td>'
      +'<td style="text-align:right;font-size:11px;color:var(--muted);padding:8px 12px;">'+(d.salvage?'허혈위험':d.warn?'통상 상한':'통상 범위')+'</td></tr>';
  }
  // 농도 표시 업데이트
  var info = document.querySelector('.vaso-info-row');
  if(info) info.textContent = drug+'u/'+vol+'mL = 농도 '+Math.round(conc*1000)/1000+' u/mL';
}

// ── 커스텀 농도 헬퍼 ──
function toggleCustomMixNorepi(btn){
  var wrap = document.getElementById('mix-custom-norepi');
  if(!wrap) return;
  var isOpen = wrap.classList.contains('open');
  // 커스텀 열 때 프리셋 버튼 비활성화
  if(!isOpen){
    ['norepi-f-a','norepi-f-b','norepi-f-c'].forEach(function(id){
      var el=document.getElementById(id);
      if(el){el.classList.remove('active');el.style.color='';el.style.borderColor='';}
    });
    var info=document.getElementById('norepi-info');
    if(info) info.innerHTML='<span class="ic">💉 커스텀 믹스 활성</span>';
  } else {
    // 커스텀 닫을 때 첫 프리셋 복원
    selF('norepi','a');
  }
  wrap.classList.toggle('open',!isOpen);
  btn.classList.toggle('active',!isOpen);
  btn.textContent = isOpen ? '커스텀' : '✓ 커스텀';
  cNorepi();
}

/* ═══ P0-1: 약물 DATA 단일소스 헬퍼 (가산·무손상) ═══
   용량 메타(농도·범위·임계)를 DRUGS 객체에서 읽어 하드코딩 제거.
   drugById: 로컬ID로 DRUGS 객체 조회 / doseMeta: dose 메타 반환 */
function drugById(id){
  for(var i=0;i<DRUGS.length;i++){ if(DRUGS[i].id===id) return DRUGS[i]; }
  return null;
}
function doseMeta(id){ var d=drugById(id); return (d&&d.dose)?d.dose:null; }

/* 다단계 임상 용량경고 (전문가용) — dose.thresholds 기반.
   세팅·농도와 무관하게 mcg/kg/min 등 임상용량만으로 판정 */
function renderDoseWarn(warnElId, id, dose){
  var el=document.getElementById(warnElId); if(!el) return;
  var m=doseMeta(id);
  if(!m||!m.thresholds){ el.innerHTML=''; return; }
  var hit=null;
  for(var i=0;i<m.thresholds.length;i++){ if(dose>=m.thresholds[i].at) hit=m.thresholds[i]; }
  if(!hit){ el.innerHTML=''; return; }
  var clsMap={info:'ban-info',caution:'ban-caution',danger:'ban-salvage'};
  var cls=clsMap[hit.level]||'ban-info';
  el.innerHTML='<div class="ban '+cls+'"><span class="ban-icon">⚠️</span><span>≥'
    +hit.at+' '+(m.unit||'')+' — '+hit.msg+'</span></div>';
}

function getConc(drugId, defaultConc, unit){
  var wrap = document.getElementById('mix-custom-'+drugId);
  if(!wrap || !wrap.classList.contains('open')) return defaultConc;
  var drugEl = document.getElementById('mix-drug-'+drugId);
  var volEl  = document.getElementById('mix-vol-'+drugId);
  if(!drugEl || !volEl) return defaultConc;
  var drug = parseFloat(drugEl.value) || 0;
  var vol  = parseFloat(volEl.value)  || 1;
  if(vol <= 0) return defaultConc;
  // unit: 'mcg' → drug(mg)*1000/vol, 'mg' → drug/vol
  return unit === 'mcg' ? (drug * 1000 / vol) : (drug / vol);
}

function toggleCustomMix(drugId, btn){
  var wrap = document.getElementById('mix-custom-'+drugId);
  if(!wrap) return;
  var isOpen = wrap.classList.contains('open');
  wrap.classList.toggle('open', !isOpen);
  btn.classList.toggle('active', !isOpen);
  btn.textContent = isOpen ? '커스텀' : '✓ 커스텀';
  // 재계산
  var calcMap = {
    'epi':'cEpi','dobu':'cDobu','dex':'cDex','midaz':'cMidaz',
    'ultiva':'cUltiva','bec':'cBec','roc':'cRoc','lasix':'cLasix','prop':'cProp','pento':'cPento',
    'fent':'cFent','esmo':'cEsmo',
    'milri':'cMilri','dilti':'cDilti','octreo':'cOctreo','ppi':'cPpi','hep':'cHep','labet':'cLabet','ins':'cIns','keppra':'cKeppra','bicarb':'cBicarb'
  };
  var fn = window[calcMap[drugId]];
  if(fn) fn();
}

/* 커스텀 믹스 가드 — 기본 농도 대비 ratio배 이상 차이 = 단위 착오(mg↔mcg) 가능성 → 결과 줄에 경고 */
var MIX_GUARD = { ratio:10, msg:'기본 농도의 {x}배 — 약물량 단위(mg) 확인' };
function mixDefaultConc(drugId){
  for(var i=0;i<DRUGS.length;i++){ var d=DRUGS[i]; if((d.id==='c-'+drugId||d.id===drugId) && d.dose && d.dose.conc) return d.dose.conc; }
  return null;
}
function mixGuardHtml(drugId, conc){
  var def=mixDefaultConc(drugId); if(!def||!(conc>0)) return '';
  var r=conc/def; if(r<MIX_GUARD.ratio && r>1/MIX_GUARD.ratio) return '';
  var x=r>=1?Math.round(r):'1/'+Math.round(1/r);
  return ' <b class="mix-guard">⚠ '+MIX_GUARD.msg.replace('{x}',x)+'</b>';
}
function updateCustomConc(drugId, calcFn){
  var drugEl = document.getElementById('mix-drug-'+drugId);
  var volEl  = document.getElementById('mix-vol-'+drugId);
  var resEl  = document.getElementById('mix-res-'+drugId);
  if(!drugEl||!volEl||!resEl) return;
  var drug = parseFloat(drugEl.value)||0;
  var vol  = parseFloat(volEl.value)||1;
  if(vol <= 0) return;
  // 단위 확인
  var unitEl = document.getElementById('mix-unit-'+drugId);
  var unit = unitEl ? unitEl.value : 'mcg';
  var conc = unit === 'mcg' ? (drug*1000/vol) : (drug/vol);
  var unitLabel = unit === 'mcg' ? 'mcg/mL' : 'mg/mL';
  var dp = conc>0 && conc<0.1 ? 3 : conc<1 ? 2 : 1;   /* 저농도(예: flumazenil 0.02 mg/mL)도 0.0으로 보이지 않게 */
  resEl.innerHTML = '= ' + conc.toFixed(dp) + ' ' + unitLabel + mixGuardHtml(drugId, conc);
  if(calcFn) calcFn();
}

var DOPA_F=[
  {drug:400,vol:200,conc_mgml:2.0},
  {drug:800,vol:500,conc_mgml:1.6},
  {drug:1600,vol:500,conc_mgml:3.2}
];
var NOREPI_F=[
  {drug:16,vol:500,conc_ugml:32,amp:'4A'},
  {drug:32,vol:500,conc_ugml:64,amp:'8A'},
  {drug:64,vol:500,conc_ugml:128,amp:'16A'}
];
var VASO_D=[
  {dose:0.01,rate:3},
  {dose:0.02,rate:6},
  {dose:0.03,rate:9,warn:true},
  {dose:0.04,rate:12,salvage:true}
];
// ── 전역 상태 변수 ──
var norepiFi = 0;   // Norepi 세팅 인덱스 (0=일반, 1=더블링, 2=Quad)
var dopaFi   = 0;   // Dopamine 세팅 인덱스
var ibwSex   = 'male';
var tvBasis  = 'ibw';

// ══════════════════════════════════════════════
//  DRUG DATA — 모든 약물 정의 (완전 모듈화)
//  각 약물은 독립 객체: id, meta, body(HTML)
// ══════════════════════════════════════════════

/* ── v3.20 PPI 지속주입 (비정맥류 상부위장관 출혈 · 내시경 지혈 후) — DATA 단일소스 ──
   근거: Nexium I.V. 라벨(80 mg/30분 → 8 mg/h × 72h · 간기능 Child A·B ≤6, C ≤4 mg/h · 희석 후 NS 12h/D5W 6h),
         Protonix I.V. 라벨(재구성 후 24h 이내 사용), ACG 2021 Laine(지속 또는 간헐 고용량 3일 → PO BID 2주), ESGE 2021.
   제제 추가 시 presets 배열에 push만 하면 탭·안정성·계산 자동 반영. */
/* ── Heparin(UFH) 적응증별 초기 용량 — DATA 단일소스 ──
   근거: VTE = Raschke 체중기반 노모그램(80 U/kg → 18 U/kg/h), ACS = ACC/AHA(60 U/kg max 4,000 → 12 U/kg/h max 1,000 U/h).
   bolusMax·rateMaxUh 는 원내 노모그램과 다를 수 있음 → note로 원내 기준 우선 명시. 적응증 추가 = 객체 1개 추가 */
var HEP_PROTO = {
  order:['vte','acs'], def:'vte',
  vte:{ label:'VTE (DVT·PE)', bolusPerKg:80, bolusMax:10000, rate:18, rateMaxUh:null, range:[8,28],
        nomo:'아래 aPTT 노모그램 = VTE 기준' },
  acs:{ label:'ACS (NSTEMI·STEMI 용해제 병용)', bolusPerKg:60, bolusMax:4000, rate:12, rateMaxUh:1000, range:[8,18],
        nomo:'ACS 재볼루스는 60·30 U/kg(최대 2,000) — 원내 ACS 노모그램 우선' },
  note:'원내 헤파린 노모그램·aPTT 목표가 있으면 그 기준 우선. 일차 PCI 중 용량은 시술 프로토콜 따름.',
  src:'Raschke 1993 · ACC/AHA ACS · Garcia CHEST 2012'
};
/* Norepinephrine 용량 범위 — 카드 부제·슬라이더·입력칸·상태 판정 단일 소스
   max = 표시·입력 상한(난치성 쇼크에서 드물게 사용하는 구간 포함, 2027-01 결정). 고용량 경고는 dose.thresholds(danger)가 따로 담당 */
var NOREPI_DOSE = { default:0.1, unit:'mcg/kg/min', min:0.025, max:3, step:0.025 };
var PPI_CFG = {
  key:'ppi', cardId:'c-ppi',
  dose:{ default:8, unit:'mg/hr', min:2, max:8, step:1, concUnit:'mg', mode:'hr', quick:[4,6,8] },
  load:{ mg:80, minutes:30 },
  durationHr:72,
  intermittent:'간헐 고용량 대안: 80 mg 후 40 mg 하루 2–4회 (ACG 2021 — 지속·간헐 모두 권고)',
  stepDown:'72h 후 PO PPI 하루 2회 — 고위험 궤양은 내시경 후 2주까지',
  presets:[
    { id:'eso',   name:'Esomeprazole', kr:'에소메프라졸 · 넥시움주 등', vialMg:40, mixMg:80, mixMl:100,
      stable:[{fluid:'NS', hr:12, primary:true},{fluid:'D5W', hr:6}],
      hepatic:[{cls:'Child-Pugh A·B', max:6},{cls:'Child-Pugh C', max:4}] },
    { id:'panto', name:'Pantoprazole', kr:'판토프라졸 · 판토록주 등', vialMg:40, mixMg:80, mixMl:100,
      stable:[{fluid:'재구성 후', hr:24, primary:true}],
      hepatic:[] }
  ],
  defaultPreset:'eso'
};
var PPI_STATE = { preset: PPI_CFG.defaultPreset };
function ppiPresetById(id){ for(var i=0;i<PPI_CFG.presets.length;i++){ if(PPI_CFG.presets[i].id===id) return PPI_CFG.presets[i]; } return PPI_CFG.presets[0]; }
function ppiConcOf(pr){ return pr.mixMg/pr.mixMl; }

var DRUGS = [
// ─────────────────────────────────────
// TAB: 승압제/강심제 (tab-vp)
// ─────────────────────────────────────
{
  id:'c-norepi', tab:'vp',
  mapId:'drug:norepinephrine',          /* P0-1: 통합 대비 전역 ID 매핑 */
  color:'#dc2626',
  name:'Norepinephrine',
  nameKr:'Norpin · 큐프린',
  sub:NOREPI_DOSE.min+'–'+NOREPI_DOSE.max+' '+NOREPI_DOSE.unit+' · 3가지 세팅',
  badges:[['bd-red','🔴 1st Line']],
  /* P0-1: 용량 메타 — DATA 단일소스 (농도세팅과 무관한 임상 상한·다단계 임계)
     근거: SSC 2026(스테로이드 시작 NE ≥0.25 ≥4h), SSC 2021(Vasopressin 시점·용량), SCCM(0.01–3), StatPearls, ACEP Refractory Shock 2025, Martin/PulmCrit */
  dose:{
    default:NOREPI_DOSE.default, unit:NOREPI_DOSE.unit, min:NOREPI_DOSE.min, max:NOREPI_DOSE.max, step:NOREPI_DOSE.step,
    thresholds:[
      { at:0.25, level:'caution', msg:'≥4시간 지속 시 hydrocortisone 200 mg/일(50 mg q6h 또는 지속주입) 추가 고려 (SSC 2026) · Vasopressin 0.03 u/min 추가 고려 (SSC 2021·실무, 2026은 시점·용량 미명시)', src:'ssc2026,ssc2021' },
      { at:1.0,  level:'danger',  msg:'고용량 — 원인 재평가·다약제 병용', src:'martin,pulmcrit' }
    ]
  },
  body:`
    <div class="info-row" style="gap:10px;">
      <button class="ftab active" type="button" id="norepi-f-a" onclick="selF('norepi','a')">일반</button>
      <button class="ftab" type="button" id="norepi-f-b" onclick="selF('norepi','b')">더블링</button>
      <button class="ftab" type="button" id="norepi-f-c" onclick="selF('norepi','c')">Quad</button>
      <button class="mix-ftab-custom" type="button" id="mix-btn-norepi" onclick="toggleCustomMixNorepi(this)">커스텀</button>
    </div>
    <div id="norepi-info" class="info-row" style="margin-top:-4px;"></div>
    <div class="mix-custom-wrap" id="mix-custom-norepi">
      <div class="mix-custom-row">
        <span class="mix-custom-label">약물량</span>
        <input class="mix-custom-inp" type="number" id="mix-drug-norepi" value="16" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('norepi',cNorepi)">
        <span class="mix-custom-unit">mg</span>
        <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
        <span class="mix-custom-label">총 용량</span>
        <input class="mix-custom-inp" type="number" id="mix-vol-norepi" value="500" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('norepi',cNorepi)">
        <span class="mix-custom-unit">mL</span>
        <input type="hidden" id="mix-unit-norepi" value="mcg">
      </div>
      <div class="mix-custom-result" id="mix-res-norepi">= 32.0 mcg/mL</div>
    </div>
    <div class="slider-wrap"><input type="range" id="norepi-sl" min="${NOREPI_DOSE.min}" max="${NOREPI_DOSE.max}" step="${NOREPI_DOSE.step}" style="accent-color:#dc2626;" oninput="syncInput('norepi-sl','norepi-d',cNorepi)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('norepi-d','norepi-sl',-${NOREPI_DOSE.step},cNorepi)">−</button>
      <div class="tit-val-wrap"><input type="number" id="norepi-d" value="${NOREPI_DOSE.default}" min="${NOREPI_DOSE.min}" max="${NOREPI_DOSE.max}" step="${NOREPI_DOSE.step}" inputmode="decimal" oninput="syncSlider('norepi-d','norepi-sl');cNorepi()"><span class="tit-unit">mcg/kg/min</span></div>
      <button class="tit-btn" type="button" onclick="titrate('norepi-d','norepi-sl',${NOREPI_DOSE.step},cNorepi)">＋</button>
      <span class="tit-step">± ${NOREPI_DOSE.step}</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('norepi-d','norepi-sl',0.05,cNorepi)">0.05</button><button class="qbtn" type="button" onclick="setDSlider('norepi-d','norepi-sl',0.1,cNorepi)">0.1</button><button class="qbtn" type="button" onclick="setDSlider('norepi-d','norepi-sl',0.2,cNorepi)">0.2</button><button class="qbtn" type="button" onclick="setDSlider('norepi-d','norepi-sl',0.5,cNorepi)">0.5</button><button class="qbtn" type="button" onclick="setDSlider('norepi-d','norepi-sl',1.0,cNorepi)">1.0</button></div>
    </div>
    <div id="norepi-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
    <div id="norepi-warn"></div>
  `
},
{
  id:'c-vaso', tab:'vp',
  color:'#7c3aed',
  name:'Vasopressin',
  nameKr:'바소프레신',
  sub:'20u/100mL · 고정용량 · 체중무관',
  badges:[['bd-purple','🟣 2nd Line'],['bd-orange','⚠️ Salvage ≥0.04']],
  body:`
    <div class="info-row" style="margin-bottom:8px;">
      <span class="ic vaso-info-row">💉<b>20u</b>(1A) + 💧100mL = <b>0.2</b> u/mL</span>
      <button class="mix-ftab-custom" type="button" id="mix-btn-vaso" onclick="toggleCustomMixVaso(this)">커스텀</button>
    </div>
    <div class="mix-custom-wrap" id="mix-custom-vaso">
      <div class="mix-custom-row">
        <span class="mix-custom-label">바소프레신</span>
        <input class="mix-custom-inp" type="number" id="mix-drug-vaso" value="20" min="1" step="1" inputmode="decimal" oninput="updateCustomConc('vaso',calcVasoCustom);calcVasoCustom()">
        <span class="mix-custom-unit">units</span>
        <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
        <span class="mix-custom-label">총 용량</span>
        <input class="mix-custom-inp" type="number" id="mix-vol-vaso" value="100" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('vaso',calcVasoCustom);calcVasoCustom()">
        <span class="mix-custom-unit">mL</span>
      </div>
      <div class="mix-custom-result" id="mix-res-vaso">= 0.2 u/mL</div>
    </div>
    <div style="overflow-x:auto;border-radius:8px;border:1px solid var(--border);margin-bottom:8px;">
      <table style="width:100%;border-collapse:collapse;font-size:13px;" id="vaso-tb-wrap">
        <thead>
          <tr style="background:var(--surface2);">
            <th style="padding:7px 12px;text-align:left;color:var(--muted);font-size:11px;font-weight:700;text-transform:uppercase;border-bottom:1.5px solid var(--border);">용량(U/MIN)</th>
            <th style="padding:7px 12px;text-align:center;color:var(--muted);font-size:11px;font-weight:700;text-transform:uppercase;border-bottom:1.5px solid var(--border);">속도(ML/HR)</th>
            <th style="padding:7px 12px;text-align:center;color:var(--muted);font-size:11px;font-weight:700;text-transform:uppercase;border-bottom:1.5px solid var(--border);">상태</th>
            <th style="padding:7px 12px;text-align:right;color:var(--muted);font-size:11px;font-weight:700;text-transform:uppercase;border-bottom:1.5px solid var(--border);">비고</th>
          </tr>
        </thead>
        <tbody id="vaso-tb"></tbody>
      </table>
    </div>
    <div class="ban ban-salvage"><span class="ban-icon">⚠️</span><span><b>SALVAGE ONLY (0.04 u/min)</b>: 통상 상한 0.03 u/min (SSC 2021 기준, 2026은 용량 미명시). 난치성 쇼크 한시적 사용만.</span></div>
    <div class="ban ban-info" style="margin-top:4px;"><span class="ban-icon">💡</span><span>NE add-on. Wean last.</span></div>
  `
},
{
  id:'c-epi', tab:'vp',
  mapId:'drug:epinephrine',
  color:'#ea580c',
  name:'Epinephrine',
  nameKr:'에피네프린',
  sub:'4mg/250mL (16 mcg/mL) · 0.01–0.5 mcg/kg/min',
  badges:[['bd-orange','🟠 Refractory']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:0.05, unit:'mcg/kg/min', min:0.01, max:0.5, conc:16, concUnit:'mcg', mode:'wt_min',
    thresholds:[
      { at:0.5, level:'caution', msg:'고용량 — 빈맥성부정맥·젖산상승·말초허혈 위험↑. 2차 승압제(norepi 후) 위치 재확인', src:'fda_epi,sccm' },
      { at:2.0, level:'danger',  msg:'FDA 패키지 상한(0.05–2 mcg/kg/min) 도달. 원인 재평가·다약제 고려', src:'fda_epi' }
    ] },
  body:`
    <div class="info-row"><span class="ic">💉 4mg + D5W 246mL</span><span class="sep">=</span><span class="ic">농도 <b>16 mcg/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-epi" onclick="toggleCustomMix('epi',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-epi">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-epi" value="4" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('epi',cEpi)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-epi" value="250" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('epi',cEpi)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-epi" value="mcg">
        </div>
        <div class="mix-custom-result" id="mix-res-epi">= 16.0 mcg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="epi-sl" min="0.01" max="0.5" step="0.01" style="accent-color:#ea580c;" oninput="syncInput('epi-sl','epi-d',cEpi)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('epi-d','epi-sl',-0.01,cEpi)">−</button>
      <div class="tit-val-wrap"><input type="number" id="epi-d" value="0.05" min="0.01" max="0.5" step="0.01" inputmode="decimal" oninput="syncSlider('epi-d','epi-sl');cEpi()"><span class="tit-unit">mcg/kg/min</span></div>
      <button class="tit-btn" type="button" onclick="titrate('epi-d','epi-sl',0.01,cEpi)">＋</button>
      <span class="tit-step">± 0.01</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('epi-d','epi-sl',0.05,cEpi)">0.05</button><button class="qbtn" type="button" onclick="setDSlider('epi-d','epi-sl',0.1,cEpi)">0.1</button><button class="qbtn" type="button" onclick="setDSlider('epi-d','epi-sl',0.2,cEpi)">0.2</button><button class="qbtn" type="button" onclick="setDSlider('epi-d','epi-sl',0.3,cEpi)">0.3</button></div>
    </div>
    <div id="epi-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
    <div id="epi-warn"></div>
  `
},
{
  id:'c-phe', tab:'vp',
  color:'#b45309',
  name:'Phenylephrine',
  nameKr:'페닐에프린 · 순수 α₁',
  sub:'100 mcg/mL · 50–200 mcg IV push',
  badges:[['bd-orange','🟡 α₁ Vasopressor']],
  body:`
    <div id="phe-grid" class="calc-grid"></div>
    <div class="ban ban-info"><span class="ban-icon">💡</span><span>순수 α₁. 심박출량 감소 주의. NE 불내성 시 보조.</span></div>
  `
},
{
  id:'c-dobu', tab:'vp',
  mapId:'drug:dobutamine',
  color:'#16a34a',
  name:'Dobutamine',
  nameKr:'도부타민',
  sub:'1000mg/500mL · 2–20 mcg/kg/min',
  badges:[['bd-green','💚 강심제 β₁']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:5, unit:'mcg/kg/min', min:2, max:20, conc:2000, concUnit:'mcg', mode:'wt_min',
    thresholds:[
      { at:10,  level:'info',    msg:'>10 mcg/kg/min은 드물게 필요. 빈맥·부정맥·심근산소요구↑ 주의', src:'nhs_ccf,sciencedirect' },
      { at:20,  level:'caution', msg:'권장 상한(20). 수용체 포화로 수축력 이득 한계·부작용 급증', src:'litfl,pmc_dobu' },
      { at:40,  level:'danger',  msg:'최대 용량(40). VT/VF·심근허혈 위험. 추가 증량 무이득 가능', src:'litfl,drugs_com' }
    ] },
  body:`
    <div class="info-row"><span class="ic">💉 1000mg/500mL</span><span class="sep">=</span><span class="ic">농도 <b>2000 mcg/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-dobu" onclick="toggleCustomMix('dobu',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-dobu">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-dobu" value="1000" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('dobu',cDobu)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-dobu" value="500" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('dobu',cDobu)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-dobu" value="mcg">
        </div>
        <div class="mix-custom-result" id="mix-res-dobu">= 2000.0 mcg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="dobu-sl" min="2" max="20" step="1" style="accent-color:#16a34a;" oninput="syncInput('dobu-sl','dobu-d',cDobu)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('dobu-d','dobu-sl',-1,cDobu)">−</button>
      <div class="tit-val-wrap"><input type="number" id="dobu-d" value="5" min="2" max="20" step="1" inputmode="decimal" oninput="syncSlider('dobu-d','dobu-sl');cDobu()"><span class="tit-unit">mcg/kg/min</span></div>
      <button class="tit-btn" type="button" onclick="titrate('dobu-d','dobu-sl',1,cDobu)">＋</button>
      <span class="tit-step">± 1</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('dobu-d','dobu-sl',2,cDobu)">2</button><button class="qbtn" type="button" onclick="setDSlider('dobu-d','dobu-sl',5,cDobu)">5</button><button class="qbtn" type="button" onclick="setDSlider('dobu-d','dobu-sl',10,cDobu)">10</button><button class="qbtn" type="button" onclick="setDSlider('dobu-d','dobu-sl',20,cDobu)">20</button></div>
    </div>
    <div id="dobu-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
    <div id="dobu-warn"></div>
  `
},
{
  id:'c-milri', tab:'cardio', section:'inotrope',
  mapId:'drug:milrinone',
  color:'#0891b2',
  name:'Milrinone',
  nameKr:'밀리논 · 프리마코',
  sub:'20mg/100mL · 0.125–0.75 mcg/kg/min',
  badges:[['bd-green','💚 Inodilator (PDE-3i)']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:0.375, unit:'mcg/kg/min', min:0.125, max:0.75, conc:200, concUnit:'mcg', mode:'wt_min' },
  body:`
    <div class="info-row"><span class="ic">💉 20mg/100mL</span><span class="sep">=</span><span class="ic">농도 <b>200 mcg/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-milri" onclick="toggleCustomMix('milri',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-milri">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-milri" value="20" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('milri',cMilri)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-milri" value="100" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('milri',cMilri)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-milri" value="mcg">
        </div>
        <div class="mix-custom-result" id="mix-res-milri">= 200.0 mcg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="milri-sl" min="0.125" max="0.75" step="0.025" style="accent-color:#0891b2;" oninput="syncInput('milri-sl','milri-d',cMilri)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('milri-d','milri-sl',-0.025,cMilri)">−</button>
      <div class="tit-val-wrap"><input type="number" id="milri-d" value="0.375" min="0.125" max="0.75" step="0.025" inputmode="decimal" oninput="syncSlider('milri-d','milri-sl');cMilri()"><span class="tit-unit">mcg/kg/min</span></div>
      <button class="tit-btn" type="button" onclick="titrate('milri-d','milri-sl',0.025,cMilri)">＋</button>
      <span class="tit-step">± 0.025</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('milri-d','milri-sl',0.125,cMilri)">0.125</button><button class="qbtn" type="button" onclick="setDSlider('milri-d','milri-sl',0.25,cMilri)">0.25</button><button class="qbtn" type="button" onclick="setDSlider('milri-d','milri-sl',0.375,cMilri)">0.375</button><button class="qbtn" type="button" onclick="setDSlider('milri-d','milri-sl',0.5,cMilri)">0.5</button></div>
    </div>
    <div id="milri-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
    <div class="ban-info"><span class="ban-icon">💡</span><span>신기능 저하 시 용량 감량. 저혈압·심실부정맥 주의. 로딩(50mcg/kg)은 저혈압 위험으로 ICU에서 생략 흔함.</span></div>
  `
},
{
  id:'c-dilti', tab:'cardio', section:'inotrope',
  mapId:'drug:diltiazem',
  color:'#7c3aed',
  name:'Diltiazem',
  nameKr:'딜티아젬 · 헤르벤',
  sub:'100mg/100mL · 5–15 mg/hr (AF rate control)',
  badges:[['bd-purple','💜 항부정맥 (Ca채널)']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:10, unit:'mg/hr', min:5, max:15, conc:1, concUnit:'mg', mode:'hr' },
  body:`
    <div class="info-row"><span class="ic">💉 100mg/100mL</span><span class="sep">=</span><span class="ic">농도 <b>1000 mcg/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-dilti" onclick="toggleCustomMix('dilti',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-dilti">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-dilti" value="100" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('dilti',cDilti)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-dilti" value="100" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('dilti',cDilti)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-dilti" value="mg">
        </div>
        <div class="mix-custom-result" id="mix-res-dilti">= 1.0 mg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="dilti-sl" min="5" max="15" step="1" style="accent-color:#7c3aed;" oninput="syncInput('dilti-sl','dilti-d',cDilti)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('dilti-d','dilti-sl',-1,cDilti)">−</button>
      <div class="tit-val-wrap"><input type="number" id="dilti-d" value="10" min="5" max="15" step="1" inputmode="decimal" oninput="syncSlider('dilti-d','dilti-sl');cDilti()"><span class="tit-unit">mg/hr</span></div>
      <button class="tit-btn" type="button" onclick="titrate('dilti-d','dilti-sl',1,cDilti)">＋</button>
      <span class="tit-step">± 1</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('dilti-d','dilti-sl',5,cDilti)">5</button><button class="qbtn" type="button" onclick="setDSlider('dilti-d','dilti-sl',10,cDilti)">10</button><button class="qbtn" type="button" onclick="setDSlider('dilti-d','dilti-sl',15,cDilti)">15</button></div>
    </div>
    <div id="dilti-res" class="res-big empty"><span class="res-big-num empty">계산 대기</span></div>
    <div class="ban-info"><span class="ban-icon">💡</span><span>체중 무관 (mg/hr). 로딩 0.25mg/kg IV 후 유지주입. 저혈압·서맥·심부전 악화 주의.</span></div>
  `
},
{
  id:'c-dopa', tab:'vp',
  mapId:'drug:dopamine',
  color:'#2563eb',
  name:'Dopamine',
  nameKr:'도파민 · 이노판',
  sub:'0–20 mcg/kg/min · 3가지 세팅',
  badges:[['bd-blue','🫀 Vasopressor'],['bd-green','강심제']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:5, unit:'mcg/kg/min', min:2, max:20, conc:null, concUnit:null, mode:'wt_min_preset',
    thresholds:[
      { at:10,  level:'info',    msg:'10–20: α1 우세 혈관수축역(저용량 β1 강심 → 고용량 혈관수축 전환). 신혈류 감소', src:'fda_dopa,critcon' },
      { at:20,  level:'caution', msg:'>20: 빈맥성부정맥 위험 급증·사지순환 저하. norepi 전환 고려(부정맥 적음)', src:'fda_dopa,droracle' },
      { at:50,  level:'danger',  msg:'최대 용량(50). 신배설 저하. 다약제·원인교정 우선', src:'drugs_com' }
    ] },
  body:`
    <div class="info-row">
      <button class="ftab active" type="button" id="dopa-f-a" onclick="selF('dopa','a')">프리믹스</button>
      <button class="ftab" type="button" id="dopa-f-b" onclick="selF('dopa','b')">일반</button>
      <button class="ftab" type="button" id="dopa-f-c" onclick="selF('dopa','c')">농축</button>
    </div>
    <div id="dopa-info" class="info-row" style="margin-top:-4px;"></div>
    <div class="slider-wrap"><input type="range" id="dopa-sl" min="1" max="20" step="1" style="accent-color:#2563eb;" oninput="syncInput('dopa-sl','dopa-d',cDopa)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('dopa-d','dopa-sl',-1,cDopa)">−</button>
      <div class="tit-val-wrap"><input type="number" id="dopa-d" value="5" min="1" max="20" step="1" inputmode="decimal" oninput="syncSlider('dopa-d','dopa-sl');cDopa()"><span class="tit-unit">mcg/kg/min</span></div>
      <button class="tit-btn" type="button" onclick="titrate('dopa-d','dopa-sl',1,cDopa)">＋</button>
      <span class="tit-step">± 1</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('dopa-d','dopa-sl',2,cDopa)">2</button><button class="qbtn" type="button" onclick="setDSlider('dopa-d','dopa-sl',5,cDopa)">5</button><button class="qbtn" type="button" onclick="setDSlider('dopa-d','dopa-sl',10,cDopa)">10</button><button class="qbtn" type="button" onclick="setDSlider('dopa-d','dopa-sl',15,cDopa)">15</button></div>
    </div>
    <div id="dopa-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
    <div id="dopa-warn"></div>
    <div id="dopa-zone" class="ban ban-info" style="display:none;"></div>
  `
},

// ─────────────────────────────────────
// TAB: 진정·진통·이뇨 (tab-sd)
// ─────────────────────────────────────
{
  id:'c-dex', tab:'sd',
  mapId:'drug:dexmedetomidine',
  color:'#4338ca',
  name:'Dexmedetomidine (Precedex)',
  nameKr:'',
  sub:'200mcg/50mL (4 mcg/mL) · 0.2–0.7 mcg/kg/hr',
  badges:[['bd-indigo','🧠 α₂-Agonist'],['bd-gray','발관유지가능']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:0.4, unit:'mcg/kg/hr', min:0.2, max:0.7, conc:4, concUnit:'mcg', mode:'wt_hr' },
  body:`
    <div class="info-row"><span class="ic">💉 200mcg/50mL</span><span class="sep">=</span><span class="ic">농도 <b>4 mcg/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-dex" onclick="toggleCustomMix('dex',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-dex">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-dex" value="0.2" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('dex',cDex)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-dex" value="50" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('dex',cDex)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-dex" value="mcg">
        </div>
        <div class="mix-custom-result" id="mix-res-dex">= 4.0 mcg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="dex-sl" min="0.2" max="1.4" step="0.1" style="accent-color:#4338ca;" oninput="syncInput('dex-sl','dex-d',cDex)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('dex-d','dex-sl',-0.1,cDex)">−</button>
      <div class="tit-val-wrap"><input type="number" id="dex-d" value="0.4" min="0.2" max="1.4" step="0.1" inputmode="decimal" oninput="syncSlider('dex-d','dex-sl');cDex()"><span class="tit-unit">mcg/kg/hr</span></div>
      <button class="tit-btn" type="button" onclick="titrate('dex-d','dex-sl',0.1,cDex)">＋</button>
      <span class="tit-step">± 0.1</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('dex-d','dex-sl',0.2,cDex)">0.2</button><button class="qbtn" type="button" onclick="setDSlider('dex-d','dex-sl',0.4,cDex)">0.4</button><button class="qbtn" type="button" onclick="setDSlider('dex-d','dex-sl',0.7,cDex)">0.7</button><button class="qbtn" type="button" onclick="setDSlider('dex-d','dex-sl',1.4,cDex)">1.4</button></div>
    </div>
    <div id="dex-load" class="ban ban-info" style="margin-bottom:8px;"></div>
    <div id="dex-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
  `
},
{
  id:'c-midaz', tab:'sd',
  mapId:'drug:midazolam',
  color:'#7c3aed',
  name:'Midazolam',
  nameKr:'미다졸람',
  sub:'50mg/50mL (1 mg/mL) · 0.04–0.2 mg/kg/hr',
  badges:[['bd-purple','😴 ICU Sedation'],['bd-gray','BZD']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:0.06, unit:'mg/kg/hr', min:0.02, max:0.2, conc:1, concUnit:'mg', mode:'wt_hr' },
  body:`
    <div class="info-row"><span class="ic">💉 50mg/50mL</span><span class="sep">=</span><span class="ic">농도 <b>1 mg/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-midaz" onclick="toggleCustomMix('midaz',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-midaz">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-midaz" value="50" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('midaz',cMidaz)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-midaz" value="50" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('midaz',cMidaz)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-midaz" value="mg">
        </div>
        <div class="mix-custom-result" id="mix-res-midaz">= 1.0 mg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="midaz-sl" min="0.04" max="0.2" step="0.02" style="accent-color:#7c3aed;" oninput="syncInput('midaz-sl','midaz-d',cMidaz)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('midaz-d','midaz-sl',-0.02,cMidaz)">−</button>
      <div class="tit-val-wrap"><input type="number" id="midaz-d" value="0.06" min="0.04" max="0.2" step="0.02" inputmode="decimal" oninput="syncSlider('midaz-d','midaz-sl');cMidaz()"><span class="tit-unit">mg/kg/hr</span></div>
      <button class="tit-btn" type="button" onclick="titrate('midaz-d','midaz-sl',0.02,cMidaz)">＋</button>
      <span class="tit-step">± 0.02</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('midaz-d','midaz-sl',0.04,cMidaz)">0.04</button><button class="qbtn" type="button" onclick="setDSlider('midaz-d','midaz-sl',0.08,cMidaz)">0.08</button><button class="qbtn" type="button" onclick="setDSlider('midaz-d','midaz-sl',0.12,cMidaz)">0.12</button><button class="qbtn" type="button" onclick="setDSlider('midaz-d','midaz-sl',0.2,cMidaz)">0.2</button></div>
    </div>
    <div id="midaz-load" class="ban ban-info" style="margin-bottom:8px;"></div>
    <div id="midaz-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
  `
},
{
  id:'c-ultiva', tab:'sd',
  mapId:'drug:remifentanil',
  color:'#059669',
  name:'Remifentanil (Ultiva)',
  nameKr:'레미펜타닐',
  sub:'2mg/50mL (40 mcg/mL) · IBW 기준',
  badges:[['bd-emerald','💉 Analgosedation']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:0.05, unit:'mcg/kg/min', min:0.025, max:0.4, conc:40, concUnit:'mcg', mode:'wt_min' },
  body:`
    <div class="info-row"><span class="ic">💉 2mg + NS 48mL</span><span class="sep">=</span><span class="ic">농도 <b>40 mcg/mL</b> · IBW 기준</span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-ultiva" onclick="toggleCustomMix('ultiva',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-ultiva">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-ultiva" value="2" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('ultiva',cUltiva)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-ultiva" value="50" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('ultiva',cUltiva)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-ultiva" value="mcg">
        </div>
        <div class="mix-custom-result" id="mix-res-ultiva">= 40.0 mcg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="ultiva-sl" min="0.025" max="0.3" step="0.025" style="accent-color:#059669;" oninput="syncInput('ultiva-sl','ultiva-d',cUltiva)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('ultiva-d','ultiva-sl',-0.025,cUltiva)">−</button>
      <div class="tit-val-wrap"><input type="number" id="ultiva-d" value="0.05" min="0.025" max="0.3" step="0.025" inputmode="decimal" oninput="syncSlider('ultiva-d','ultiva-sl');cUltiva()"><span class="tit-unit">mcg/kg/min</span></div>
      <button class="tit-btn" type="button" onclick="titrate('ultiva-d','ultiva-sl',0.025,cUltiva)">＋</button>
      <span class="tit-step">± 0.025</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('ultiva-d','ultiva-sl',0.05,cUltiva)">0.05</button><button class="qbtn" type="button" onclick="setDSlider('ultiva-d','ultiva-sl',0.1,cUltiva)">0.1</button><button class="qbtn" type="button" onclick="setDSlider('ultiva-d','ultiva-sl',0.2,cUltiva)">0.2</button></div>
    </div>
    <div id="ultiva-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
  `
},
{
  id:'c-prop', tab:'sd',
  mapId:'drug:propofol',
  color:'#1d4ed8',
  name:'Propofol',
  nameKr:'프로포폴 · ICU 진정',
  sub:'500mg/50mL (10 mg/mL) · 1–4 mg/kg/hr 유지',
  badges:[['bd-blue','😴 GABA-A'],['bd-indigo','IBW 권장']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  /* v3.18 P1-c: PRIS 다단계 경고 — 근거: 제품 PI(ICU 진정 >4 mg/kg/hr 비권장), Kam & Cardone Anaesthesia 2007, Hemphill 2019 */
  dose:{ default:2, unit:'mg/kg/hr', min:1, max:4, conc:10, concUnit:'mg', mode:'wt_hr',
    thresholds:[
      { at:4, level:'caution', msg:'권고 상한 도달 — >48h 지속 시 PRIS 위험. TG·CK·젖산·K·ECG(우각차단·Brugada양) 추적 확인', src:'pi,kam2007' },
      { at:5, level:'danger',  msg:'권고 상한(4 mg/kg/hr) 초과 — PRIS 고위험 영역. 처방 재확인', src:'pi,kam2007,hemphill2019' }
    ]
  },
  body:`
    <div class="info-row">
      <button class="ftab active" type="button" id="prop-f-ibw" onclick="selF('prop','ibw')">IBW 기준</button>
      <button class="ftab" type="button" id="prop-f-tbw" onclick="selF('prop','tbw')">실제체중 기준</button>
    </div>
    <div class="info-row"><span class="ic">💉 500mg/50mL</span><span class="sep">=</span><span class="ic">농도 <b>10 mg/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-prop" onclick="toggleCustomMix('prop',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-prop">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-prop" value="500" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('prop',cProp)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-prop" value="50" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('prop',cProp)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-prop" value="mg">
        </div>
        <div class="mix-custom-result" id="mix-res-prop">= 10.0 mg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="prop-sl" min="1" max="4" step="0.5" style="accent-color:#1d4ed8;" oninput="syncInput('prop-sl','prop-d',cProp)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('prop-d','prop-sl',-0.5,cProp)">−</button>
      <div class="tit-val-wrap"><input type="number" id="prop-d" value="2" min="1" max="4" step="0.5" inputmode="decimal" oninput="syncSlider('prop-d','prop-sl');cProp()"><span class="tit-unit">mg/kg/hr</span></div>
      <button class="tit-btn" type="button" onclick="titrate('prop-d','prop-sl',0.5,cProp)">＋</button>
      <span class="tit-step">± 0.5</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('prop-d','prop-sl',1,cProp)">1</button><button class="qbtn" type="button" onclick="setDSlider('prop-d','prop-sl',2,cProp)">2</button><button class="qbtn" type="button" onclick="setDSlider('prop-d','prop-sl',3,cProp)">3</button><button class="qbtn" type="button" onclick="setDSlider('prop-d','prop-sl',4,cProp)">4 Max</button></div>
    </div>
    <div id="prop-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
    <div id="prop-warn"></div>
    <div class="ban ban-warn"><span class="ban-icon">⚠️</span><span>장기투여(>48hr) 시 Propofol Infusion Syndrome 주의. Max 4 mg/kg/hr.</span></div>
  `
},
{
  id:'c-pento', tab:'sd',
  mapId:'drug:pentobarbital',
  color:'#7e22ce',
  name:'Pentobarbital',
  nameKr:'펜토바르비탈 · 바르비투르 혼수',
  sub:'50mg/mL vial · 유지 0.5–5 mg/kg/hr · RSE·ICP',
  badges:[['bd-purple','😴 Barbiturate'],['bd-gray','RSE·ICP coma']],
  /* v3.17: 난치성 뇌전증지속상태(RSE)·난치성 두개내압 바르비투르 혼수. 로딩·유지·돌발 용량 DATA화. 근거: NCS 2012·surgicalcriticalcare 2025·medicine.com(FDA) */
  dose:{ default:1, unit:'mg/kg/hr', min:0.5, max:5, conc:8, concUnit:'mg', mode:'wt_hr',
         load:{ mgkg:[5,10,15], usual:10, maxRateMgMin:50, vialConc:50, breakthrough:5 } },
  body:`
    <div id="pento-load-grid" class="calc-grid"></div>
    <div class="inf-divider" style="margin:10px 0 6px;font-size:12px;color:var(--muted);border-top:1px dashed var(--border);padding-top:8px;">💉 지속주입 (Maintenance Infusion)</div>
    <div class="info-row"><span class="ic">💉 400mg/50mL</span><span class="sep">=</span><span class="ic">농도 <b>8 mg/mL</b> (희석)</span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-pento" onclick="toggleCustomMix('pento',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-pento">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-pento" value="400" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('pento',cPento)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-pento" value="50" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('pento',cPento)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-pento" value="mg">
        </div>
        <div class="mix-custom-result" id="mix-res-pento">= 8.0 mg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="pento-sl" min="0.5" max="5" step="0.5" style="accent-color:#7e22ce;" oninput="syncInput('pento-sl','pento-d',cPento)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('pento-d','pento-sl',-0.5,cPento)">−</button>
      <div class="tit-val-wrap"><input type="number" id="pento-d" value="1" min="0.5" max="5" step="0.5" inputmode="decimal" oninput="syncSlider('pento-d','pento-sl');cPento()"><span class="tit-unit">mg/kg/hr</span></div>
      <button class="tit-btn" type="button" onclick="titrate('pento-d','pento-sl',0.5,cPento)">＋</button>
      <span class="tit-step">± 0.5</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('pento-d','pento-sl',0.5,cPento)">0.5</button><button class="qbtn" type="button" onclick="setDSlider('pento-d','pento-sl',1,cPento)">1</button><button class="qbtn" type="button" onclick="setDSlider('pento-d','pento-sl',3,cPento)">3</button><button class="qbtn" type="button" onclick="setDSlider('pento-d','pento-sl',5,cPento)">5 Max</button></div>
    </div>
    <div id="pento-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
    <div class="ban ban-info"><span class="ban-icon">📋</span><span><b>기본 프로토콜(RSE)</b>: 로딩 5–15 mg/kg(통상 10) ≤50 mg/min → 유지 0.5 mg/kg/hr 시작, q1h 0.5씩 증량하여 <b>burst suppression(15초당 2–3 bursts)</b> 도달(최대 5, 일부 프로토콜 4). 돌발발작 시 5 mg/kg 재볼루스. burst suppression 후 ≥48h 유지·cEEG q6h.</span></div>
    <div class="ban ban-warn"><span class="ban-icon">⚠️</span><span>바이알 50 mg/mL — 인퓨전은 D5W/NS로 4–8 mg/mL 희석(>8 mg/mL 침전 위험). 저혈압·심억제·장마비 흔함(승압제 필요 가능). 반드시 EEG 감시 하 적정.</span></div>
  `
},
{
  id:'c-fent', tab:'sd',
  mapId:'drug:fentanyl',
  color:'#059669',
  name:'Fentanyl',
  nameKr:'펜타닐 · ICU 진통',
  sub:'500mcg/50mL (10 mcg/mL) · 25–200 mcg/hr',
  badges:[['bd-emerald','💉 Opioid']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:50, unit:'mcg/hr', min:50, max:200, conc:10, concUnit:'mcg', mode:'hr' },
  body:`
    <div class="info-row"><span class="ic">💉 500mcg/50mL</span><span class="sep">=</span><span class="ic">농도 <b>10 mcg/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-fent" onclick="toggleCustomMix('fent',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-fent">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-fent" value="0.5" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('fent',cFent)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-fent" value="50" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('fent',cFent)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-fent" value="mcg">
        </div>
        <div class="mix-custom-result" id="mix-res-fent">= 10.0 mcg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="fent-sl" min="25" max="200" step="25" style="accent-color:#059669;" oninput="syncInput('fent-sl','fent-d',cFent)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('fent-d','fent-sl',-25,cFent)">−</button>
      <div class="tit-val-wrap"><input type="number" id="fent-d" value="50" min="25" max="200" step="25" inputmode="decimal" oninput="syncSlider('fent-d','fent-sl');cFent()"><span class="tit-unit">mcg/hr</span></div>
      <button class="tit-btn" type="button" onclick="titrate('fent-d','fent-sl',25,cFent)">＋</button>
      <span class="tit-step">± 25</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('fent-d','fent-sl',25,cFent)">25</button><button class="qbtn" type="button" onclick="setDSlider('fent-d','fent-sl',50,cFent)">50</button><button class="qbtn" type="button" onclick="setDSlider('fent-d','fent-sl',100,cFent)">100</button><button class="qbtn" type="button" onclick="setDSlider('fent-d','fent-sl',200,cFent)">200</button></div>
    </div>
    <div id="fent-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
    <div id="fent-bolus-grid" class="calc-grid" style="margin-top:10px;"></div>
  `
},

{
  id:'c-etom', tab:'sd',
  color:'#8b5cf6',
  name:'Etomidate',
  nameKr:'에토미데이트 · RSI',
  sub:'20mg/10mL (2 mg/mL) · 0.2–0.3 mg/kg',
  badges:[['bd-purple','💜 RSI']],
  body:`
    <div class="info-row"><span class="ic">💉 에토미데이트 <b>20mg/10mL</b></span><span class="sep">=</span><span class="ic">농도 <b>2 mg/mL</b></span></div>
    <div id="etom-grid" class="calc-grid"></div>
    <div class="ban ban-caution"><span class="ban-icon">⚠️</span><span>부산약제 (일시적). 패혈증 쇼크에서 코티솔 생성 억제 주의.</span></div>
    <div class="ban ban-info"><span class="ban-icon">💡</span><span>혈역학 안정 — 저혈압 환자 RSI 1st choice.</span></div>
  `
},
{
  id:'c-halo', tab:'sd',
  color:'#f59e0b',
  name:'Haloperidol',
  nameKr:'할로페리돌 · ICU Delirium',
  sub:'3mg/1mL · bolus + infusion',
  badges:[['bd-yellow','🟡 Delirium']],
  body:`
    <div class="ban ban-caution" style="margin-bottom:10px;"><span class="ban-icon">⚠️</span><span><b>체중 기반 IV BOLUS</b> &nbsp; BWT <span id="halo-bwt-lbl">—</span> kg · 3 mg/mL</span></div>
    <div id="halo-grid" class="calc-grid"></div>
    <div class="info-row" style="margin-top:10px;">
      <span class="ic">📋 <b>INFUSION 세팅</b></span>
      <span class="sep">—</span>
      <span class="ic">SA(15mg)+D/W 145mL→150mL (0.1 mg/mL)</span>
    </div>
    <div style="font-size:12px;color:var(--text2);padding:4px 0;">
      시작 <b>5 mL/hr</b> → 유지 5–20 mL/hr (0.5–2 mg/hr)
    </div>
    <div class="ban ban-warn"><span class="ban-icon">⚠️</span><span>QTc 연장 모니터링. QTc &gt; 500ms 시 중단, 파킨슨 금기.</span></div>
  `
},
{
  id:'c-bec', tab:'sd',
  mapId:'drug:vecuronium',
  color:'#6d28d9',
  name:'Vecuronium',
  nameKr:'베쿠로늄 · 베카론 (NMBA)',
  sub:'50mg/100mL (500 mcg/mL) · 0.8–1.7 mcg/kg/min',
  badges:[['bd-purple','💜 NMBA']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:1.0, unit:'mcg/kg/min', min:0.8, max:1.7, conc:500, concUnit:'mcg', mode:'wt_min' },
  body:`
    <div class="info-row"><span class="ic">💉 50mg/100mL</span><span class="sep">=</span><span class="ic">농도 <b>500 mcg/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-bec" onclick="toggleCustomMix('bec',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-bec">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-bec" value="50" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('bec',cBec)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-bec" value="100" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('bec',cBec)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-bec" value="mcg">
        </div>
        <div class="mix-custom-result" id="mix-res-bec">= 500.0 mcg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="bec-sl" min="0.8" max="1.7" step="0.1" style="accent-color:#6d28d9;" oninput="syncInput('bec-sl','bec-d',cBec)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('bec-d','bec-sl',-0.1,cBec)">−</button>
      <div class="tit-val-wrap"><input type="number" id="bec-d" value="1.0" min="0.8" max="1.7" step="0.1" inputmode="decimal" oninput="syncSlider('bec-d','bec-sl');cBec()"><span class="tit-unit">mcg/kg/min</span></div>
      <button class="tit-btn" type="button" onclick="titrate('bec-d','bec-sl',0.1,cBec)">＋</button>
      <span class="tit-step">± 0.1</span>
    </div>
    <div id="bec-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
  `
},
{
  id:'c-roc', tab:'sd',
  mapId:'drug:rocuronium',
  color:'#7c3aed',
  name:'Rocuronium',
  nameKr:'에스메론 · NMBA',
  sub:'10 mg/mL · RSI 1.2 mg/kg · 지속주입 4–16 mcg/kg/min',
  badges:[['bd-purple','💜 NMBA'],['bd-green','Sugammadex 역전']],
  /* v3.15: 지속주입 용량 메타 DATA화 (하드코딩 0.3/0.6 mg/kg/hr 리터럴 제거). 근거: FDA 라벨·EMCrit IBCC. 기본 믹스 250mg/50mL=5mg/mL(FDA 안정성 상한·50mL 시린지) */
  dose:{ default:10, unit:'mcg/kg/min', min:4, max:16, conc:5000, concUnit:'mcg', mode:'wt_min' },
  body:`
    <div id="roc-bolus-grid" class="calc-grid"></div>
    <div class="inf-divider" style="margin:10px 0 6px;font-size:12px;color:var(--muted);border-top:1px dashed var(--border);padding-top:8px;">💉 지속주입 (Continuous Infusion)</div>
    <div class="info-row"><span class="ic">💉 250mg/50mL</span><span class="sep">=</span><span class="ic">농도 <b>5 mg/mL</b> (희석)</span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-roc" onclick="toggleCustomMix('roc',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-roc">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-roc" value="250" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('roc',cRoc)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-roc" value="50" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('roc',cRoc)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-roc" value="mcg">
        </div>
        <div class="mix-custom-result" id="mix-res-roc">= 5000.0 mcg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="roc-sl" min="4" max="16" step="1" style="accent-color:#7c3aed;" oninput="syncInput('roc-sl','roc-d',cRoc)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('roc-d','roc-sl',-1,cRoc)">−</button>
      <div class="tit-val-wrap"><input type="number" id="roc-d" value="10" min="4" max="16" step="1" inputmode="decimal" oninput="syncSlider('roc-d','roc-sl');cRoc()"><span class="tit-unit">mcg/kg/min</span></div>
      <button class="tit-btn" type="button" onclick="titrate('roc-d','roc-sl',1,cRoc)">＋</button>
      <span class="tit-step">± 1</span>
    </div>
    <div id="roc-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
    <div class="ban ban-info" style="margin-top:8px;"><span class="ban-icon">💡</span><span>초기 10 mcg/kg/min(≈0.6 mg/kg/hr) 시작, 범위 4–16 mcg/kg/min. TOF(말초신경자극) 1–2 twitch 목표로 적정. 6–9시간 후 요구량 ~40%↓(재분포) 감량 고려. 근거: FDA 라벨·EMCrit IBCC.</span></div>
  `
},
{
  id:'c-sug', tab:'sd',
  color:'#0d9488',
  name:'Sugammadex',
  nameKr:'브리디온 · NMBA 역전',
  sub:'200mg/2mL (100 mg/mL) · 2–16 mg/kg bolus',
  badges:[['bd-teal','🔄 Reversal']],
  body:`
    <div id="sug-grid" class="calc-grid"></div>
    <div class="ban ban-info"><span class="ban-icon">💡</span><span>깊은 차단(PTC 1–2): 4 mg/kg · 일반 차단(T2): 2 mg/kg · 즉각역전: 16 mg/kg</span></div>
  `
},
{
  id:'c-lasix', tab:'ot', section:'other',
  mapId:'drug:furosemide',
  color:'#0891b2',
  name:'Furosemide (Lasix)',
  nameKr:'라식스 Infusion',
  sub:'400mg/250mL (1.6 mg/mL) · 5–40 mg/hr',
  badges:[['bd-cyan','💧 Loop Diuretic']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:10, unit:'mg/hr', min:1, max:20, conc:1.6, concUnit:'mg', mode:'hr' },
  body:`
    <div class="info-row"><span class="ic">💉 400mg/250mL</span><span class="sep">=</span><span class="ic">농도 <b>1.6 mg/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-lasix" onclick="toggleCustomMix('lasix',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-lasix">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-lasix" value="400" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('lasix',cLasix)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-lasix" value="250" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('lasix',cLasix)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-lasix" value="mg">
        </div>
        <div class="mix-custom-result" id="mix-res-lasix">= 1.6 mg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="lasix-sl" min="5" max="40" step="5" style="accent-color:#0891b2;" oninput="syncInput('lasix-sl','lasix-d',cLasix)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('lasix-d','lasix-sl',-5,cLasix)">−</button>
      <div class="tit-val-wrap"><input type="number" id="lasix-d" value="10" min="5" max="40" step="5" inputmode="decimal" oninput="syncSlider('lasix-d','lasix-sl');cLasix()"><span class="tit-unit">mg/hr</span></div>
      <button class="tit-btn" type="button" onclick="titrate('lasix-d','lasix-sl',5,cLasix)">＋</button>
      <span class="tit-step">± 5</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('lasix-d','lasix-sl',5,cLasix)">5</button><button class="qbtn" type="button" onclick="setDSlider('lasix-d','lasix-sl',10,cLasix)">10</button><button class="qbtn" type="button" onclick="setDSlider('lasix-d','lasix-sl',20,cLasix)">20</button><button class="qbtn" type="button" onclick="setDSlider('lasix-d','lasix-sl',40,cLasix)">40</button></div>
    </div>
    <div id="lasix-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
    <div id="lasix-load" class="ban ban-info" style="margin-top:8px;"></div>
    <div id="lasix-sub" style="margin-top:6px;font-size:12px;color:var(--muted);"></div>
    <div class="ref-note" style="margin-top:6px;">💧 희석은 <b>0.9% NS만</b> (저pH·포도당액서 침전) · 호환농도 0.02–3 mg/mL, 원액 10 mg/mL 직접주입도 가능 · 최대주입 <b>4 mg/min</b>(중증신부전 SCr&gt;5 시 2.5) — 이독성 방지. 기본 400mg/250mL(1.6 mg/mL)은 예시 희석, <b>커스텀으로 원내 믹스에 맞추세요.</b> <span style="opacity:.7;">출처: Furosemide SmPC(emc), Medinfo Galway, DOSE trial NEJM 2011</span></div>
  `
},

// ─────────────────────────────────────
// TAB: 이외 약물 (tab-ot)
// ─────────────────────────────────────
{
  id:'c-esmo', tab:'cardio', section:'beta',
  mapId:'drug:esmolol',
  color:'#0d9488',
  name:'Esmolol',
  nameKr:'브레비블록',
  sub:'5000mg/500mL · 50–200 mcg/kg/min',
  badges:[['bd-teal','🫀 β₁-Blocker'],['bd-red','Max 200']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:100, unit:'mcg/kg/min', min:20, max:200, conc:10, concUnit:'mg', mode:'wt_min_x1000' },
  body:`
    <div class="info-row"><span class="ic">💉 브레비블록 5000mg premix</span><span class="sep">=</span><span class="ic">농도 <b>10 mg/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-esmo" onclick="toggleCustomMix('esmo',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-esmo">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-esmo" value="5000" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('esmo',cEsmo)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-esmo" value="500" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('esmo',cEsmo)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-esmo" value="mg">
        </div>
        <div class="mix-custom-result" id="mix-res-esmo">= 10.0 mg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="esmo-sl" min="50" max="200" step="25" style="accent-color:#0d9488;" oninput="syncInput('esmo-sl','esmo-d',cEsmo)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('esmo-d','esmo-sl',-25,cEsmo)">−</button>
      <div class="tit-val-wrap"><input type="number" id="esmo-d" value="100" min="50" max="200" step="25" inputmode="decimal" oninput="syncSlider('esmo-d','esmo-sl');cEsmo()"><span class="tit-unit">mcg/kg/min</span></div>
      <button class="tit-btn" type="button" onclick="titrate('esmo-d','esmo-sl',25,cEsmo)">＋</button>
      <span class="tit-step">± 25</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('esmo-d','esmo-sl',50,cEsmo)">50</button><button class="qbtn" type="button" onclick="setDSlider('esmo-d','esmo-sl',100,cEsmo)">100</button><button class="qbtn" type="button" onclick="setDSlider('esmo-d','esmo-sl',150,cEsmo)">150</button><button class="qbtn" type="button" onclick="setDSlider('esmo-d','esmo-sl',200,cEsmo)">200 Max</button></div>
    </div>
    <div id="esmo-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
    <div class="ban ban-limit"><span class="ban-icon">🚫</span><span><b>FDA Max 200 mcg/kg/min.</b> 로딩: 500 mcg/kg×1분 → 50 mcg/kg/min 시작.</span></div>
  `
},
{
  id:'c-labet', tab:'cardio', section:'beta',
  mapId:'drug:labetalol',
  color:'#0d9488',
  name:'Labetalol',
  nameKr:'라베탈롤 · 트란데이트',
  sub:'200mg/200mL · 0.5–2 mg/min (α/β-Blocker)',
  badges:[['bd-teal','🫀 α/β-Blocker'],['bd-red','Max 300mg 누적']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:2, unit:'mg/min', min:0.5, max:2, conc:1, concUnit:'mg', mode:'min' },
  body:`
    <div class="info-row"><span class="ic">💉 200mg/200mL</span><span class="sep">=</span><span class="ic">농도 <b>1 mg/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-labet" onclick="toggleCustomMix('labet',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-labet">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-labet" value="200" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('labet',cLabet)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-labet" value="200" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('labet',cLabet)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-labet" value="mg">
        </div>
        <div class="mix-custom-result" id="mix-res-labet">= 1.0 mg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="labet-sl" min="0.5" max="2" step="0.5" style="accent-color:#0d9488;" oninput="syncInput('labet-sl','labet-d',cLabet)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('labet-d','labet-sl',-0.5,cLabet)">−</button>
      <div class="tit-val-wrap"><input type="number" id="labet-d" value="2" min="0.5" max="4" step="0.5" inputmode="decimal" oninput="syncSlider('labet-d','labet-sl');cLabet()"><span class="tit-unit">mg/min</span></div>
      <button class="tit-btn" type="button" onclick="titrate('labet-d','labet-sl',0.5,cLabet)">＋</button>
      <span class="tit-step">± 0.5</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('labet-d','labet-sl',0.5,cLabet)">0.5</button><button class="qbtn" type="button" onclick="setDSlider('labet-d','labet-sl',1,cLabet)">1</button><button class="qbtn" type="button" onclick="setDSlider('labet-d','labet-sl',2,cLabet)">2</button></div>
    </div>
    <div id="labet-res" class="res-big empty"><span class="res-big-num empty">계산 대기</span></div>
    <div class="ban-info"><span class="ban-icon">💡</span><span>체중 무관 (mg/min). 볼루스: 20mg(2분)→40·80mg 10분 간격(누적 max 300mg). 지속주입 2mg/min 시작. 천식·심한 서맥·2·3도 AVB·심부전 금기. 4mg/min 초과 시 상의.</span></div>
  `

},
{
  id:'c-ins', tab:'ot', section:'glucose',
  color:'#ca8a04',
  name:'Insulin Infusion',
  nameKr:'인슐린 인퓨전 (RI)',
  sub:'100U/100mL (1 U/mL) · ICU 혈당 조절',
  badges:[['bd-yellow','🩸 혈당조절']],
  body:`
    <div class="info-row"><span class="ic">💉 100U/100mL</span><span class="sep">=</span><span class="ic">농도 <b>1 U/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-ins" onclick="toggleCustomMix('ins',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-ins">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-ins" value="100" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('ins',cIns)">
          <span class="mix-custom-unit">U</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-ins" value="100" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('ins',cIns)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-ins" value="U">
        </div>
        <div class="mix-custom-result" id="mix-res-ins">= 1.0 U/mL</div>
      </div>
    </div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('ins-d','ins-sl',-1,cIns)">−</button>
      <div class="tit-val-wrap"><input type="number" id="ins-d" value="2" min="0.5" max="20" step="0.5" inputmode="decimal" oninput="cIns()"><span class="tit-unit">U/hr</span></div>
      <button class="tit-btn" type="button" onclick="titrate('ins-d','ins-sl',1,cIns)">＋</button>
    </div>
    <div id="ins-res" class="res-big empty"><span class="res-big-num empty">속도 입력</span></div>
    <div class="ban ban-warn"><span class="ban-icon">⚠️</span><span>혈당 ≥ 180 mg/dL에서 인슐린 시작 (SSC 2026 강한 권고) · 목표 약 140–180 mg/dL. 저혈당(≤70) 시 즉시 중단 후 D50W 50mL IV.</span></div>
  `
},

// oc 카드들 (정보형)
{
  id:'oc-lido', tab:'cardio', section:'antiarr', type:'oc',
  color:'#2563eb', iconBg:'#eff6ff', icon:'⚡',
  tag:'항부정맥제',
  name:'Lidocaine (리도카인 2%)', conc:'2000mg/500mL (4 mg/mL)',
  body:`
<div class="mix-panel" style="margin-bottom:8px;"><button class="mix-ftab-custom" type="button" id="mix-btn-oc-lido" onclick="toggleCustomMix('oc-lido',this)">커스텀</button><div class="mix-custom-wrap" id="mix-custom-oc-lido"><div class="mix-custom-row"><span class="mix-custom-label">약물량</span><input class="mix-custom-inp" type="number" id="mix-drug-oc-lido" value="2000" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('oc-lido',function(){calcOcTable('oc-lido')})"><span class="mix-custom-unit">mg</span><span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span><span class="mix-custom-label">총 용량</span><input class="mix-custom-inp" type="number" id="mix-vol-oc-lido" value="500" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('oc-lido',function(){calcOcTable('oc-lido')})"><span class="mix-custom-unit">mL</span><input type="hidden" id="mix-unit-oc-lido" value="mg"></div><div class="mix-custom-result" id="mix-res-oc-lido">= 4.0 mg/mL</div></div></div>
<div class="oc-body">
    <div class="dose-control">
      <div class="dose-slider-wrap"><input type="range" class="dose-slider" id="oc-lido-osl" min="1" max="4" step="0.5" value="2" oninput="updOcSlider('oc-lido')"></div>
      <div class="dose-readout"><div class="dose-left"><span class="dose-cur" id="oc-lido-ocur">2</span><span class="dose-cur-unit">mg/min</span><span class="dose-arrow">→</span></div>
      <div class="dose-rate"><span class="dose-rate-num" id="oc-lido-orate">30</span><span class="dose-rate-unit">mL/hr</span></div></div>
    </div>
    <div id="lido-bolus" style="background:var(--accent-lt);border-radius:6px;padding:5px 9px;margin-bottom:3px;font-family:var(--mono);font-size:11px;color:var(--accent);"></div>
    <div id="lido-max" style="background:#fefce8;border-radius:6px;padding:5px 9px;font-size:11px;color:#854d0e;"></div>
    <div class="oc-ref" style="margin-top:6px;">Loading <b>1–1.5 mg/kg</b> (추가 0.5mg/kg, 누적 Max 3mg/kg) · 증량 <b>+15 mL/hr</b> · 간기능·고령 감량</div>
  </div>`
},
{
  id:'oc-amio', tab:'cardio', section:'antiarr', type:'oc',
  color:'#ea580c', iconBg:'#fff7ed', icon:'⚡',
  tag:'항부정맥제',
  name:'Amiodarone (코다론)', conc:'150mg/3mL',
  body:`
<div class="mix-panel" style="margin-bottom:8px;"><button class="mix-ftab-custom" type="button" id="mix-btn-oc-amio" onclick="toggleCustomMix('oc-amio',this)">커스텀</button><div class="mix-custom-wrap" id="mix-custom-oc-amio"><div class="mix-custom-row"><span class="mix-custom-label">약물량</span><input class="mix-custom-inp" type="number" id="mix-drug-oc-amio" value="900" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('oc-amio',function(){calcOcTable('oc-amio')})"><span class="mix-custom-unit">mg</span><span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span><span class="mix-custom-label">총 용량</span><input class="mix-custom-inp" type="number" id="mix-vol-oc-amio" value="500" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('oc-amio',function(){calcOcTable('oc-amio')})"><span class="mix-custom-unit">mL</span><input type="hidden" id="mix-unit-oc-amio" value="mg"></div><div class="mix-custom-result" id="mix-res-oc-amio">= 1.8 mg/mL</div></div></div>
<div class="oc-body">
    <span class="bd bd-orange" style="font-size:11px;display:inline-flex;margin-bottom:5px;">CPR V.fib</span><br>
    <span class="mono">300mg/6mL</span> bolus → 재발 시 1A 추가<br>
    <span class="bd bd-orange" style="font-size:11px;display:inline-flex;margin:5px 0;">Infusion</span><br>
    6A(900mg)+D/W 482mL→500mL<br>
    초기 6시간 <span class="rp rp-or">34 mL/hr</span> → 이후 <span class="rp rp-or">17 mL/hr</span>
  </div>`
},
{
  id:'oc-adeno', tab:'cardio', section:'antiarr', type:'oc',
  color:'#16a34a', iconBg:'#f0fdf4', icon:'💚',
  tag:'항부정맥제(SVT)',
  name:'Adenosine (아데노신)', conc:'6mg/2mL',
  body:`<div class="oc-body">
    <span class="mono">6mg</span> → <span class="mono">12mg</span>, Max <span class="mono">30mg</span><br>
    <span style="color:var(--orange);font-size:11px;">⚡ 급속 push + NS flush</span>
  </div>`
},
{
  id:'oc-vera', tab:'cardio', section:'antiarr', type:'oc',
  color:'#7c3aed', iconBg:'#f5f3ff', icon:'💜',
  tag:'항부정맥제(Ca채널)',
  name:'Verapamil (이솝틴)', conc:'Infusion: 10mg/100mL (0.1 mg/mL)',
  body:`
<div class="mix-panel" style="margin-bottom:8px;"><button class="mix-ftab-custom" type="button" id="mix-btn-oc-vera" onclick="toggleCustomMix('oc-vera',this)">커스텀</button><div class="mix-custom-wrap" id="mix-custom-oc-vera"><div class="mix-custom-row"><span class="mix-custom-label">약물량</span><input class="mix-custom-inp" type="number" id="mix-drug-oc-vera" value="10" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('oc-vera',function(){calcOcTable('oc-vera')})"><span class="mix-custom-unit">mg</span><span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span><span class="mix-custom-label">총 용량</span><input class="mix-custom-inp" type="number" id="mix-vol-oc-vera" value="100" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('oc-vera',function(){calcOcTable('oc-vera')})"><span class="mix-custom-unit">mL</span><input type="hidden" id="mix-unit-oc-vera" value="mg"></div><div class="mix-custom-result" id="mix-res-oc-vera">= 0.1 mg/mL</div></div></div>
<div class="oc-body">
    <div class="dose-control">
      <div class="dose-slider-wrap"><input type="range" class="dose-slider" id="oc-vera-osl" min="1" max="5" step="0.5" value="2" oninput="updOcSlider('oc-vera')"></div>
      <div class="dose-readout"><div class="dose-left"><span class="dose-cur" id="oc-vera-ocur">2</span><span class="dose-cur-unit">mg/hr</span><span class="dose-arrow">→</span></div>
      <div class="dose-rate"><span class="dose-rate-num" id="oc-vera-orate">20</span><span class="dose-rate-unit">mL/hr</span></div></div>
    </div>
    <div class="oc-ref">Bolus <b>2.5–5mg</b> over 2분 · 증량 <b>+10 mL/hr</b></div>
  </div>`
},
{
  id:'oc-digo', tab:'cardio', section:'antiarr', type:'oc',
  color:'#ca8a04', iconBg:'#fefce8', icon:'💛',
  tag:'강심·rate control',
  name:'Digoxin (디곡신)', conc:'0.25mg/1mL',
  body:`<div class="oc-body">
    Loading: <span class="mono">0.5→0.25→0.25mg</span> (6h 간격, 총 1.0mg)<br>
    유지 <span class="mono">0.125–0.25mg</span>/day<br>
    <span style="color:var(--orange);font-size:11px;">⚠️ 신기능 이상 시 감량</span>
  </div>`
},
{
  id:'oc-ntg', tab:'cardio', section:'bp', type:'oc',
  color:'#dc2626', iconBg:'#fef2f2', icon:'🔴',
  tag:'혈관확장제',
  name:'Nitroglycerin (니트로링구알)', conc:'50mg/500mL · 100 mcg/mL',
  body:`
<div class="mix-panel" style="margin-bottom:8px;"><button class="mix-ftab-custom" type="button" id="mix-btn-oc-ntg" onclick="toggleCustomMix('oc-ntg',this)">커스텀</button><div class="mix-custom-wrap" id="mix-custom-oc-ntg"><div class="mix-custom-row"><span class="mix-custom-label">약물량</span><input class="mix-custom-inp" type="number" id="mix-drug-oc-ntg" value="50" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('oc-ntg',function(){calcOcTable('oc-ntg')})"><span class="mix-custom-unit">mg</span><span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span><span class="mix-custom-label">총 용량</span><input class="mix-custom-inp" type="number" id="mix-vol-oc-ntg" value="500" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('oc-ntg',function(){calcOcTable('oc-ntg')})"><span class="mix-custom-unit">mL</span><input type="hidden" id="mix-unit-oc-ntg" value="mcg"></div><div class="mix-custom-result" id="mix-res-oc-ntg">= 100.0 mcg/mL</div></div></div>
<div class="oc-body">
    <div class="dose-control">
      <div class="dose-slider-wrap"><input type="range" class="dose-slider" id="oc-ntg-osl" min="5" max="200" step="5" value="10" oninput="updOcSlider('oc-ntg')"></div>
      <div class="dose-readout"><div class="dose-left"><span class="dose-cur" id="oc-ntg-ocur">10</span><span class="dose-cur-unit">mcg/min</span><span class="dose-arrow">→</span></div>
      <div class="dose-rate"><span class="dose-rate-num" id="oc-ntg-orate">6</span><span class="dose-rate-unit">mL/hr</span></div></div>
    </div>
    <div class="oc-ref">초기 증량 <b>+3 mL/hr</b> · 20 mcg/min 이상 +6–12 mL/hr</div>
  </div>`
},
{
  id:'oc-nic', tab:'cardio', section:'bp', type:'oc',
  color:'#dc2626', iconBg:'#fef2f2', icon:'🔴',
  tag:'Ca채널 차단·강압',
  name:'Nicardipine (페르디핀)', conc:'50mg/500mL · 0.1 mg/mL',
  body:`
<div class="mix-panel" style="margin-bottom:8px;"><button class="mix-ftab-custom" type="button" id="mix-btn-oc-nic" onclick="toggleCustomMix('oc-nic',this)">커스텀</button><div class="mix-custom-wrap" id="mix-custom-oc-nic"><div class="mix-custom-row"><span class="mix-custom-label">약물량</span><input class="mix-custom-inp" type="number" id="mix-drug-oc-nic" value="50" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('oc-nic',function(){calcOcTable('oc-nic')})"><span class="mix-custom-unit">mg</span><span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span><span class="mix-custom-label">총 용량</span><input class="mix-custom-inp" type="number" id="mix-vol-oc-nic" value="500" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('oc-nic',function(){calcOcTable('oc-nic')})"><span class="mix-custom-unit">mL</span><input type="hidden" id="mix-unit-oc-nic" value="mg"></div><div class="mix-custom-result" id="mix-res-oc-nic">= 0.1 mg/mL</div></div></div>
<div class="oc-body">
    <div class="dose-control">
      <div class="dose-slider-wrap"><input type="range" class="dose-slider" id="oc-nic-osl" min="2.5" max="15" step="2.5" value="5" oninput="updOcSlider('oc-nic')"></div>
      <div class="dose-readout"><div class="dose-left"><span class="dose-cur" id="oc-nic-ocur">5</span><span class="dose-cur-unit">mg/hr</span><span class="dose-arrow">→</span></div>
      <div class="dose-rate"><span class="dose-rate-num" id="oc-nic-orate">50</span><span class="dose-rate-unit">mL/hr</span></div></div>
    </div>
    <div class="oc-ref">증량 <b>+25 mL/hr</b> · 5–15분 간격</div>
  </div>`
},
{
  id:'oc-flum', tab:'ot', section:'antag', type:'oc',
  color:'#16a34a', iconBg:'#f0fdf4', icon:'💚',
  tag:'벤조디아제핀 역전제',
  name:'Flumazenil (플루닐)', conc:'0.5mg/5mL · Infusion: 2mg/100mL',
  body:`
<div class="mix-panel" style="margin-bottom:8px;"><button class="mix-ftab-custom" type="button" id="mix-btn-oc-flum" onclick="toggleCustomMix('oc-flum',this)">커스텀</button><div class="mix-custom-wrap" id="mix-custom-oc-flum"><div class="mix-custom-row"><span class="mix-custom-label">약물량</span><input class="mix-custom-inp" type="number" id="mix-drug-oc-flum" value="2" min="0.1" step="any" inputmode="decimal" oninput="updateCustomConc('oc-flum',function(){calcOcTable('oc-flum')})"><span class="mix-custom-unit">mg</span><span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span><span class="mix-custom-label">총 용량</span><input class="mix-custom-inp" type="number" id="mix-vol-oc-flum" value="100" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('oc-flum',function(){calcOcTable('oc-flum')})"><span class="mix-custom-unit">mL</span><input type="hidden" id="mix-unit-oc-flum" value="mg"></div><div class="mix-custom-result" id="mix-res-oc-flum">= 0.0 mg/mL</div></div></div>
<div class="oc-body">
    <span class="mono">0.2mg/1mL</span> over 15초 → <span class="mono">0.1mg</span>씩, Max <span class="mono">1.0mg</span><br>
    Infusion: 시작 <span class="rp rp-gr">25 mL/hr</span> → 증량 <span class="rp rp-gr">+10 mL/hr</span><br>
    <span style="color:var(--orange);font-size:11px;">⚠️ 반감기 40–60분 — 재진정 주의</span>
  </div>`
},
{
  id:'oc-nalox', tab:'ot', section:'antag', type:'oc',
  color:'#ea580c', iconBg:'#fff7ed', icon:'🟠',
  tag:'오피오이드 역전제',
  name:'Naloxone (날록손)', conc:'0.4mg/1mL 원액',
  body:`<div class="oc-body">
    <span class="bd bd-orange" style="font-size:11px;display:inline-flex;margin-bottom:5px;">고정용량</span><br>
    <div id="nalox-grid" class="calc-grid"></div>
    Max <span class="mono">10mg</span> · 2–3분마다 반복<br>
    <span style="color:var(--red);font-size:11px;">▲ 단, 오피오이드 0.04mg부터 소량 시작</span>
  </div>`
},
{
  id:'oc-vitk', tab:'ot', section:'other', type:'oc',
  color:'#0d9488', iconBg:'#f0fdfa', icon:'🩵',
  tag:'항응고(와파린) 역전',
  name:'Vitamin K', conc:'10mg/1mL',
  body:`<div class="oc-body">
    <span class="mono">5–10mg</span> 30분 이상 IV<br>
    <span style="color:var(--red);font-size:11px;">⚠️ 급속 IV → 아나필락시스</span>
  </div>`
},
{
  id:'c-octreo', tab:'ot', section:'other',
  mapId:'drug:octreotide',
  color:'#0d9488',
  name:'Octreotide',
  nameKr:'옥트레오타이드 · 산도스타틴',
  sub:'0.5mg/50mL · 25–50 mcg/hr (정맥류 출혈)',
  badges:[['bd-green','💚 정맥류 출혈']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:50, unit:'mcg/hr', min:25, max:50, conc:10, concUnit:'mcg', mode:'hr' },
  body:`
    <div class="info-row"><span class="ic">💉 0.5mg/50mL</span><span class="sep">=</span><span class="ic">농도 <b>10 mcg/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-octreo" onclick="toggleCustomMix('octreo',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-octreo">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-octreo" value="0.5" min="0.01" step="any" inputmode="decimal" oninput="updateCustomConc('octreo',cOctreo)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-octreo" value="50" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('octreo',cOctreo)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-octreo" value="mcg">
        </div>
        <div class="mix-custom-result" id="mix-res-octreo">= 10.0 mcg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="octreo-sl" min="25" max="50" step="5" style="accent-color:#0d9488;" oninput="syncInput('octreo-sl','octreo-d',cOctreo)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('octreo-d','octreo-sl',-5,cOctreo)">−</button>
      <div class="tit-val-wrap"><input type="number" id="octreo-d" value="50" min="25" max="50" step="5" inputmode="decimal" oninput="syncSlider('octreo-d','octreo-sl');cOctreo()"><span class="tit-unit">mcg/hr</span></div>
      <button class="tit-btn" type="button" onclick="titrate('octreo-d','octreo-sl',5,cOctreo)">＋</button>
      <span class="tit-step">± 5</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('octreo-d','octreo-sl',25,cOctreo)">25</button><button class="qbtn" type="button" onclick="setDSlider('octreo-d','octreo-sl',50,cOctreo)">50</button></div>
    </div>
    <div id="octreo-res" class="res-big empty"><span class="res-big-num empty">계산 대기</span></div>
    <div class="ban-info"><span class="ban-icon">💡</span><span>체중 무관 (mcg/hr). 정맥류 출혈: 50mcg bolus 후 50mcg/hr. 통상 3–5일 유지.</span></div>
  `
},
{
  id:PPI_CFG.cardId, tab:'ot', section:'other',
  mapId:'drug:ppi_infusion',
  color:'#be123c',
  name:'PPI infusion',
  nameKr:'PPI 지속주입 · 에소메프라졸/판토프라졸',
  sub:PPI_CFG.load.mg+'mg bolus → '+PPI_CFG.dose.default+' mg/hr × '+PPI_CFG.durationHr+'h (비정맥류 출혈)',
  badges:[['bd-red','🩸 궤양 출혈 · 지혈 후']],
  dose:{ default:PPI_CFG.dose.default, unit:PPI_CFG.dose.unit, min:PPI_CFG.dose.min, max:PPI_CFG.dose.max,
         conc:ppiConcOf(ppiPresetById(PPI_CFG.defaultPreset)), concUnit:PPI_CFG.dose.concUnit, mode:PPI_CFG.dose.mode },
  body:`
    <div class="info-row" style="gap:8px;">${PPI_CFG.presets.map(function(p){
      return '<button class="ftab'+(p.id===PPI_CFG.defaultPreset?' active':'')+'" type="button" id="ppi-f-'+p.id+'" onclick="ppiSel(\''+p.id+'\')">'+p.name+'</button>';
    }).join('')}</div>
    <div id="ppi-info" class="info-row"></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-ppi" onclick="toggleCustomMix('ppi',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-ppi">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-ppi" value="${ppiPresetById(PPI_CFG.defaultPreset).mixMg}" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('ppi',cPpi)">
          <span class="mix-custom-unit">mg</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-ppi" value="${ppiPresetById(PPI_CFG.defaultPreset).mixMl}" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('ppi',cPpi)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-ppi" value="mg">
        </div>
        <div class="mix-custom-result" id="mix-res-ppi">= ${ppiConcOf(ppiPresetById(PPI_CFG.defaultPreset)).toFixed(1)} mg/mL</div>
      </div>
    </div>
    <div class="slider-wrap"><input type="range" id="ppi-sl" min="${PPI_CFG.dose.min}" max="${PPI_CFG.dose.max}" step="${PPI_CFG.dose.step}" style="accent-color:#be123c;" oninput="syncInput('ppi-sl','ppi-d',cPpi)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('ppi-d','ppi-sl',-${PPI_CFG.dose.step},cPpi)">−</button>
      <div class="tit-val-wrap"><input type="number" id="ppi-d" value="${PPI_CFG.dose.default}" min="${PPI_CFG.dose.min}" max="${PPI_CFG.dose.max}" step="${PPI_CFG.dose.step}" inputmode="decimal" oninput="syncSlider('ppi-d','ppi-sl');cPpi()"><span class="tit-unit">${PPI_CFG.dose.unit}</span></div>
      <button class="tit-btn" type="button" onclick="titrate('ppi-d','ppi-sl',${PPI_CFG.dose.step},cPpi)">＋</button>
      <span class="tit-step">± ${PPI_CFG.dose.step}</span>
      <div class="qbtns">${PPI_CFG.dose.quick.map(function(v){ return '<button class="qbtn" type="button" onclick="setDSlider(\'ppi-d\',\'ppi-sl\','+v+',cPpi)">'+v+'</button>'; }).join('')}</div>
    </div>
    <div id="ppi-res" class="res-big empty"><span class="res-big-num empty">계산 대기</span></div>
    <div id="ppi-bag"></div>
    <div id="ppi-notes"></div>
  `
},
{
  id:'c-hep', tab:'ot', section:'other',
  mapId:'drug:heparin',
  color:'#b91c1c',
  name:'Heparin',
  nameKr:'헤파린 (UFH) · 체중기반 프로토콜',
  sub:'25000U/250mL · VTE 18 / ACS 12 U/kg/hr',
  badges:[['bd-red','🔴 항응고']],
  /* P0-1 A: 용량 메타 (현재값 DATA화·무회귀) */
  dose:{ default:18, unit:'U/kg/hr', min:8, max:18, conc:100, concUnit:'U', mode:'wt_hr' },
  body:`
    <div class="info-row"><span class="ic">💉 25000U/250mL</span><span class="sep">=</span><span class="ic">농도 <b>100 U/mL</b></span></div>
    <div class="mix-panel">
      <button class="mix-ftab-custom" type="button" id="mix-btn-hep" onclick="toggleCustomMix('hep',this)">커스텀</button>
      <div class="mix-custom-wrap" id="mix-custom-hep">
        <div class="mix-custom-row">
          <span class="mix-custom-label">약물량</span>
          <input class="mix-custom-inp" type="number" id="mix-drug-hep" value="25000" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('hep',cHep)">
          <span class="mix-custom-unit">U</span>
          <span class="mix-custom-unit" style="padding:0 4px;color:var(--muted2);">+</span>
          <span class="mix-custom-label">총 용량</span>
          <input class="mix-custom-inp" type="number" id="mix-vol-hep" value="250" min="1" step="any" inputmode="decimal" oninput="updateCustomConc('hep',cHep)">
          <span class="mix-custom-unit">mL</span>
          <input type="hidden" id="mix-unit-hep" value="U">
        </div>
        <div class="mix-custom-result" id="mix-res-hep">= 100.0 U/mL</div>
      </div>
    </div>

    <!-- 프로토콜 선택 -->
    <div class="hep-proto-row">
      ${HEP_PROTO.order.map(function(k){ return '<button class="hep-proto-btn'+(k===HEP_PROTO.def?' active':'')+'" type="button" id="hep-proto-'+k+'" onclick="setHepProto(\''+k+'\')">'+HEP_PROTO[k].label+'</button>'; }).join('')}
    </div>

    <!-- Loading dose 자동계산 -->
    <div class="hep-load" id="hep-load">로딩 용량 — 체중 입력 시 계산</div>

    <div class="slider-wrap"><input type="range" id="hep-sl" min="3" max="20" step="1" style="accent-color:#b91c1c;" oninput="syncInput('hep-sl','hep-d',cHep)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('hep-d','hep-sl',-1,cHep)">−</button>
      <div class="tit-val-wrap"><input type="number" id="hep-d" value="18" min="1" max="30" step="1" inputmode="decimal" oninput="syncSlider('hep-d','hep-sl');cHep()"><span class="tit-unit">U/kg/hr</span></div>
      <button class="tit-btn" type="button" onclick="titrate('hep-d','hep-sl',1,cHep)">＋</button>
      <span class="tit-step">± 1</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('hep-d','hep-sl',12,cHep)">12</button><button class="qbtn" type="button" onclick="setDSlider('hep-d','hep-sl',18,cHep)">18</button></div>
    </div>
    <div id="hep-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>

    <!-- aPTT nomogram -->
    <div class="hep-nomo-wrap">
      <div class="hep-nomo-title">📋 aPTT 기반 용량 조절 (체중기반 nomogram)</div>
      <table class="hep-nomo">
        <thead><tr><th>aPTT (초)</th><th>Bolus</th><th>중단</th><th>주입속도 조절</th></tr></thead>
        <tbody>
          <tr class="nomo-low"><td>&lt; 40</td><td>80 U/kg</td><td>—</td><td>+3 U/kg/hr 증량</td></tr>
          <tr class="nomo-low"><td>40–49</td><td>40 U/kg</td><td>—</td><td>+2 U/kg/hr 증량</td></tr>
          <tr class="nomo-low"><td>50–59</td><td>—</td><td>—</td><td>+1 U/kg/hr 증량</td></tr>
          <tr class="nomo-ok"><td>60–94</td><td>—</td><td>—</td><td><b>변경 없음 (목표)</b></td></tr>
          <tr class="nomo-high"><td>95–104</td><td>—</td><td>—</td><td>−1 U/kg/hr 감량</td></tr>
          <tr class="nomo-high"><td>105–114</td><td>—</td><td>30분 중단</td><td>−2 U/kg/hr 감량</td></tr>
          <tr class="nomo-high"><td>≥ 115</td><td>—</td><td>1시간 중단</td><td>−3 U/kg/hr 감량</td></tr>
        </tbody>
      </table>
      <div class="hep-nomo-note">목표 치료 범위: <b>aPTT 60–94초</b> · 주입 6시간 후 및 용량 변경 후 6시간마다 aPTT 측정</div>
    </div>

    <div class="ban-info"><span class="ban-icon">💡</span><span>${HEP_PROTO.order.map(function(k){ var p=HEP_PROTO[k]; return '<b>'+p.label+'</b>: 로딩 '+p.bolusPerKg+' U/kg(최대 '+p.bolusMax.toLocaleString()+') → 유지 '+p.rate+' U/kg/hr'+(p.rateMaxUh?'(최대 '+p.rateMaxUh.toLocaleString()+' U/hr)':''); }).join(' · ')}. ${HEP_PROTO.note} <span style="color:var(--muted);">출처: ${HEP_PROTO.src}</span></span></div>
  `
},
{
  id:'c-keppra', tab:'ot', section:'other',
  mapId:'drug:levetiracetam',
  color:'#7c3aed',
  name:'Levetiracetam (Keppra)',
  nameKr:'케프라 · 항경련',
  sub:'로딩 60 mg/kg (max 4.5g) · 유지 500–1000mg q12h',
  badges:[['bd-purple','⚡ 상태간질']],
  dose:{ default:60, unit:'mg/kg', min:20, max:60, conc:null, concUnit:null, mode:'load' },
  body:`
    <div class="ban-info" style="margin-bottom:8px;"><span class="ban-icon">⚡</span><span><b>지속주입 약물 아님</b> — 로딩 1회 후 q12h 간헐 투여. 아래는 로딩 용량 계산.</span></div>
    <!-- 로딩 용량 mg/kg 선택 -->
    <div class="slider-wrap"><input type="range" id="keppra-sl" min="20" max="60" step="5" style="accent-color:#7c3aed;" oninput="syncInput('keppra-sl','keppra-d',cKeppra)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('keppra-d','keppra-sl',-5,cKeppra)">−</button>
      <div class="tit-val-wrap"><input type="number" id="keppra-d" value="60" min="20" max="60" step="5" inputmode="decimal" oninput="syncSlider('keppra-d','keppra-sl');cKeppra()"><span class="tit-unit">mg/kg</span></div>
      <button class="tit-btn" type="button" onclick="titrate('keppra-d','keppra-sl',5,cKeppra)">＋</button>
      <span class="tit-step">± 5</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('keppra-d','keppra-sl',40,cKeppra)">40</button><button class="qbtn" type="button" onclick="setDSlider('keppra-d','keppra-sl',60,cKeppra)">60</button></div>
    </div>
    <div id="keppra-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>
    <!-- 유지 요법 안내 -->
    <div class="hep-nomo-wrap">
      <div class="hep-nomo-title">📋 유지 요법 (로딩 12시간 후 시작)</div>
      <table class="hep-nomo">
        <thead><tr><th>상황</th><th>유지 용량</th></tr></thead>
        <tbody>
          <tr><td>일반 ICU</td><td>500–1000 mg IV q12h</td></tr>
          <tr><td>중환자(빠른 제거)</td><td>750–1000 mg q12h (≈25 mg/kg/일)</td></tr>
          <tr class="nomo-low"><td>CrCl 30–50</td><td>250–750 mg q12h</td></tr>
          <tr class="nomo-low"><td>CrCl &lt;30</td><td>250–500 mg q12h</td></tr>
        </tbody>
      </table>
      <div class="hep-nomo-note">정맥 주입(유지 용량): <b>15분에 걸쳐</b> (허가사항). 상태간질 로딩은 위 계산대로 10분(ESETT). 로딩 ≥40mg/kg는 삽관 위험↑ 보고. 신기능 따라 감량.</div>
    </div>
    <div class="ban-info"><span class="ban-icon">💡</span><span>상태간질 2차 약제(ESETT). 로딩 <b>60 mg/kg, max 4.5g</b>, 10분 주입(≥75 kg는 4.5g 고정). 심장 모니터 불필요·약물상호작용 적음. 적응증·기관 프로토콜 확인.</span></div>
  `
},
{
  id:'c-bicarb', tab:'ot', section:'other',
  mapId:'drug:bicarbonate',
  color:'#0891b2',
  name:'Sodium Bicarbonate (비본)',
  nameKr:'중탄산나트륨 · 산증 교정',
  sub:'Bolus 1–2 mEq/kg · Base deficit 계산 · pH별 infusion',
  badges:[['bd-cyan','🧪 대사성 산증']],
  dose:{ default:1, unit:'mEq/kg', min:0.5, max:2, conc:null, concUnit:null, mode:'load' },
  body:`
    <div class="ban-caution" style="margin-bottom:8px;"><span class="ban-icon">⚠️</span><span><b>환기 확보 필수</b> — HCO₃가 CO₂를 생성하므로 환기 안 되면 역설적 세포내 산증. 환기 불가 시 금기. DKA는 pH≥7.0이면 이득 없음. 8.4%는 고삼투압 → 중심정맥 권장, Ca·Mg 같은 라인 금지.</span></div>

    <!-- ① Bolus (체중 기반) -->
    <div class="bic-sec-title">① Bolus (중증: pH&lt;7.1, BE&lt;−10)</div>
    <div class="slider-wrap"><input type="range" id="bicarb-sl" min="0.5" max="2" step="0.5" style="accent-color:#0891b2;" oninput="syncInput('bicarb-sl','bicarb-d',cBicarb)"></div>
    <div class="titration-row">
      <button class="tit-btn" type="button" onclick="titrate('bicarb-d','bicarb-sl',-0.5,cBicarb)">−</button>
      <div class="tit-val-wrap"><input type="number" id="bicarb-d" value="1" min="0.5" max="2" step="0.5" inputmode="decimal" oninput="syncSlider('bicarb-d','bicarb-sl');cBicarb()"><span class="tit-unit">mEq/kg</span></div>
      <button class="tit-btn" type="button" onclick="titrate('bicarb-d','bicarb-sl',0.5,cBicarb)">＋</button>
      <span class="tit-step">± 0.5</span>
      <div class="qbtns"><button class="qbtn" type="button" onclick="setDSlider('bicarb-d','bicarb-sl',1,cBicarb)">1</button><button class="qbtn" type="button" onclick="setDSlider('bicarb-d','bicarb-sl',2,cBicarb)">2</button></div>
    </div>
    <div id="bicarb-res" class="res-big empty"><span class="res-big-num empty">체중 입력 후 계산</span></div>

    <!-- ② Base deficit 계산 -->
    <div class="bic-sec-title" style="margin-top:12px;">② Base Deficit 기반 계산</div>
    <div class="bic-calc-row">
      <label class="bic-calc-label">Base deficit</label>
      <input type="number" id="bicarb-bd" value="" min="0" max="40" step="1" inputmode="decimal" placeholder="예:10" oninput="cBicarb()" class="bic-calc-inp">
      <span class="bic-calc-unit">mEq/L</span>
      <span class="bic-calc-or">또는</span>
      <label class="bic-calc-label">혈청 HCO₃</label>
      <input type="number" id="bicarb-hco3" value="" min="1" max="30" step="1" inputmode="decimal" placeholder="예:12" oninput="cBicarb()" class="bic-calc-inp">
      <span class="bic-calc-unit">mEq/L</span>
    </div>
    <div id="bicarb-bd-res" class="bic-bd-result">Base deficit 또는 HCO₃ 입력 시 계산</div>

    <!-- ②-b Mix/희석 가이드 (한국 앰플 50mEq/50mL) -->
    <div class="bic-sec-title" style="margin-top:10px;">②-b Mix · 희석 (한국 앰플 50 mEq/50 mL)</div>
    <div class="bic-mix-modes">
      <button type="button" class="bic-mix-btn active" id="bicarb-mix-central" onclick="setBicMix('central')">중심정맥 1:5</button>
      <button type="button" class="bic-mix-btn" id="bicarb-mix-periph" onclick="setBicMix('periph')">말초 1:10</button>
      <button type="button" class="bic-mix-btn" id="bicarb-mix-conc" onclick="setBicMix('conc')">Volume제한(neat)</button>
    </div>
    <div id="bicarb-mix-res" class="bic-bd-result">위 ②에서 필요량 계산 시 앰플·희석 부피 표시</div>

    <!-- ③ pH별 infusion 프로토콜 -->
    <div class="hep-nomo-wrap" style="margin-top:12px;">
      <div class="hep-nomo-title">③ pH별 Infusion 프로토콜</div>
      <table class="hep-nomo">
        <thead><tr><th>pH</th><th>조성</th><th>속도</th></tr></thead>
        <tbody>
          <tr class="nomo-low"><td>&lt; 6.9</td><td>100 mmol + SW 400mL</td><td>200 mL/hr</td></tr>
          <tr><td>6.9–7.0</td><td>50 mmol + SW 200mL</td><td>200 mL/hr</td></tr>
          <tr><td>Bolus 후 유지</td><td>150 mEq/L 용액</td><td>1–3 mL/kg/hr</td></tr>
        </tbody>
      </table>
      <div class="hep-nomo-note">8.4% = 1 mEq/mL (50mL = 50mEq). 계산값의 <b>절반만 먼저</b> 투여 후 ABGA 재확인(2–4시간마다). Na &lt;150–155 유지. 출처: Drugs.com·LHSC·EMCrit.</div>
    </div>
    <div class="ban-info"><span class="ban-icon">💡</span><span>계산식: <b>0.2 × 체중 × base deficit</b> 또는 <b>0.5 × 체중 × (24 − HCO₃)</b>. ICU 관찰연구: 승압제 의존 산증에서 이득 가능성(aOR 0.52). 근본 원인(쇼크) 교정이 우선.</span></div>
  `
}
];

function bwt(){return parseFloat(document.getElementById('bwt').value)||60;}
function setBwt(v){document.getElementById('bwt').value=v;updateAll();}
function toggleTheme(){
  var cur=document.documentElement.getAttribute('data-theme')==='dark'?'dark':'light';
  var next=cur==='dark'?'light':'dark';
  applyTheme(next);
  try{ localStorage.setItem('icucalc-theme', next); }catch(e){}
}
function applyTheme(theme){
  if(theme==='dark'){ document.documentElement.setAttribute('data-theme','dark'); }
  else { document.documentElement.removeAttribute('data-theme'); }
  var btn=document.getElementById('theme-toggle');
  if(btn) btn.textContent = (theme==='dark') ? '☀️' : '🌙';
}
(function initTheme(){
  var saved='light';
  try{ saved=localStorage.getItem('icucalc-theme')||'light'; }catch(e){}
  if(saved==='dark') document.documentElement.setAttribute('data-theme','dark');
  if(document.readyState==='loading'){
    document.addEventListener('DOMContentLoaded',function(){ applyTheme(saved); });
  } else { applyTheme(saved); }
})();

function stepBwt(delta){
  var el=document.getElementById('bwt');
  var v=(parseFloat(el.value)||60)+delta;
  if(v<20)v=20; if(v>200)v=200;
  el.value=v; updateAll();
}
function togPtPanel(){
  var w=document.getElementById('pt-quick-wrap');
  var btn=document.getElementById('pt-edit-btn');
  if(!w)return;
  var open=w.style.display!=='none';
  w.style.display=open?'none':'flex';
  if(btn)btn.classList.toggle('on', !open);
}
function setD(id,v,fn){document.getElementById(id).value=v;fn();}
function fmt(n){if(!isFinite(n))return'—';return n<10?(Math.round(n*100)/100).toFixed(2):(Math.round(n*10)/10).toFixed(1);}
function syncSlider(inputId, sliderId){
  var sl=document.getElementById(sliderId);
  if(sl) sl.value=document.getElementById(inputId).value;
}
function syncInput(sliderId, inputId, fn){
  document.getElementById(inputId).value=document.getElementById(sliderId).value;
  fn();
}
function setDSlider(inputId, sliderId, v, fn){
  document.getElementById(inputId).value=v;
  var sl=document.getElementById(sliderId);
  if(sl) sl.value=v;
  fn();
}
function titrate(inputId, sliderId, step, fn){
  var el=document.getElementById(inputId);
  var cur=parseFloat(el.value)||0;
  var mn=parseFloat(el.min)||0;
  var mx=parseFloat(el.max)||9999;
  var nv=Math.round((cur+step)*100000)/100000;
  if(nv<mn) nv=mn;
  if(nv>mx) nv=mx;
  el.value=nv;
  var sl=document.getElementById(sliderId);
  if(sl) sl.value=nv;
  fn();
}
/* 용량 상태 판정(순수 함수). highAt = 상한보다 낮은 고용량(danger) 임계가 있는 약물만 — 상한 안이어도 '정상 범위'로 표시하지 않기 위함 */
var DOSE_NEAR = 0.85;
function doseHighAt(m){
  if(!m||!m.thresholds) return null;
  var hit=m.thresholds.filter(function(t){ return t.level==='danger' && t.at<m.max; });
  return hit.length?hit[0].at:null;
}
function doseLevel(dose, maxD, highAt){
  if(dose>maxD) return { lvl:'danger', label:'범위 초과' };
  if(highAt!=null){
    if(dose>=highAt) return { lvl:'danger', label:'고용량' };
    if(dose>=highAt*DOSE_NEAR) return { lvl:'warn', label:'고용량 근접' };
    return { lvl:'ok', label:'정상 범위' };
  }
  return dose>=maxD*DOSE_NEAR ? { lvl:'warn', label:'상한 근접' } : { lvl:'ok', label:'정상 범위' };
}
function renderBig(elId, rate, dose, minD, maxD, unit, note, highAt){
  var el=document.getElementById(elId);
  if(!el) return;
  var st=doseLevel(dose,maxD,highAt), lvl=st.lvl;
  var tags={ok:'tag-ok',warn:'tag-warn',danger:'tag-danger'};
  el.className='res-big '+lvl;
  el.innerHTML='<div class="res-big-l">'
    +'<div class="res-big-numline"><div class="res-big-num '+lvl+'">'+(rate>999?'>999':fmt(rate))+'</div>'
    +'<div class="res-big-unit">'+(unit||'mL / hr')+'</div></div>'
    +'<div class="res-big-dose">'+(note||dose+' — BWT '+bwt()+' kg')+'</div>'
    +'</div><div class="res-big-r">'
    +'<span class="res-big-tag '+tags[lvl]+'">'+st.label+'</span>'
    +'</div>';
}
function setDopaInfo(){
  var f=DOPA_F[dopaFi];
  document.getElementById('dopa-info').innerHTML=
    '<span class="ic">💉<b>'+f.drug+'mg</b></span><span class="sep">+</span>'
    +'<span class="ic">💧'+f.vol+'mL</span><span class="sep">=</span>'
    +'<span class="ic"><b>'+(f.conc_mgml*1000).toFixed(0)+'</b> mcg/mL</span>';
}
function setNorepiInfo(){
  var f=NOREPI_F[norepiFi];
  document.getElementById('norepi-info').innerHTML=
    '<span class="ic">💉<b>'+f.drug+'mg</b>('+f.amp+')</span><span class="sep">+</span>'
    +'<span class="ic">💧'+f.vol+'mL</span><span class="sep">=</span>'
    +'<span class="ic"><b>'+f.conc_ugml+'</b> mcg/mL</span>';
}
function selF(drug,fi){
  if(drug==='dopa'){
    var keys=['a','b','c'];
    dopaFi=keys.indexOf(fi);if(dopaFi<0)dopaFi=0;
    for(var i=0;i<keys.length;i++){
      var t=document.getElementById('dopa-f-'+keys[i]);
      if(!t) continue;
      if(i===dopaFi){t.classList.add('active');t.style.color='var(--accent)';t.style.borderColor='var(--accent)';}
      else{t.classList.remove('active');t.style.color='';t.style.borderColor='';}
    }
    setDopaInfo();cDopa();
  } else {
    var keys=['a','b','c'];
    norepiFi=keys.indexOf(fi);if(norepiFi<0)norepiFi=0;
    for(var i=0;i<keys.length;i++){
      var t=document.getElementById('norepi-f-'+keys[i]);
      if(!t) continue;
      if(i===norepiFi){t.classList.add('active');t.style.color='var(--red)';t.style.borderColor='var(--red)';}
      else{t.classList.remove('active');t.style.color='';t.style.borderColor='';}
    }
    setNorepiInfo();cNorepi();
  }
}
function buildVasoTable(){
  var tb=document.getElementById('vaso-tb');tb.innerHTML='';
  for(var i=0;i<VASO_D.length;i++){
    var d=VASO_D[i];
    var bg=d.salvage?'#fef2f2':d.warn?'#fff7ed':'';
    var rc=d.salvage?'var(--red)':d.warn?'var(--orange)':'var(--accent)';
    var badge=d.salvage?'<span class="bd bd-red">🚨 SALVAGE ONLY</span>':d.warn?'<span class="bd bd-orange">⚠️ 권장 상한</span>':'<span class="bd bd-green">✓ 표준</span>';
    tb.innerHTML+='<tr style="background:'+bg+';border-bottom:0.5px solid var(--border);cursor:pointer;" onclick="selectVasoRate('+d.dose+','+d.rate+',this)">'
      +'<td style="font-family:var(--mono);font-weight:700;padding:8px 12px;">'+d.dose+' <span style="font-size:11px;color:var(--muted);font-weight:400;">u/min</span></td>'
      +'<td style="text-align:center;font-family:var(--mono);font-weight:800;font-size:16px;color:'+rc+';padding:8px 12px;">'+d.rate+' <span style="font-size:11px;font-weight:400;color:var(--muted);">mL/hr</span></td>'
      +'<td style="text-align:center;padding:8px 12px;">'+badge+'</td>'
      +'<td style="text-align:right;font-size:11px;color:var(--muted);padding:8px 12px;">'+(d.salvage?'허혈위험':d.warn?'통상 상한':'통상 범위')+'</td></tr>';
  }
}
function cNorepi(){
  var m=doseMeta('c-norepi');
  var d=parseFloat(document.getElementById('norepi-d').value)||m.default;
  var norepiWrap=document.getElementById('mix-custom-norepi');
  /* 농도 폴백: 리터럴 32 제거 → NOREPI_F[0].conc_ugml (DATA 참조) */
  var norepiConc=norepiWrap&&norepiWrap.classList.contains('open')?getConc('norepi',NOREPI_F[0].conc_ugml,'mcg'):NOREPI_F[norepiFi].conc_ugml;
  /* 임상 상한 m.max는 농도세팅(norepiFi)과 무관 — 세팅연동 상한 버그 수정됨 */
  renderBig('norepi-res',d*bwt()*60/norepiConc,d,m.min,m.max,'mL / hr',d+' '+m.unit+' · BWT '+bwt()+' kg',doseHighAt(m));
  renderDoseWarn('norepi-warn','c-norepi',d);
}
function cEpi(){
  var m=doseMeta('c-epi');
  var d=parseFloat(document.getElementById('epi-d').value)||m.default;
  renderBig('epi-res',d*bwt()*60/getConc('epi',m.conc,m.concUnit),d,m.min,m.max);
  renderDoseWarn('epi-warn','c-epi',d);
}
function cDobu(){
  var m=doseMeta('c-dobu');
  var d=parseFloat(document.getElementById('dobu-d').value)||m.default;
  renderBig('dobu-res',d*bwt()*60/getConc('dobu',m.conc,m.concUnit),d,m.min,m.max);
  renderDoseWarn('dobu-warn','c-dobu',d);
}
function cMilri(){
  var m=doseMeta('c-milri');
  var d=parseFloat(document.getElementById('milri-d').value)||m.default;
  renderBig('milri-res',d*bwt()*60/getConc('milri',m.conc,m.concUnit),d,m.min,m.max);
}
function cDilti(){
  var m=doseMeta('c-dilti');
  var d=parseFloat(document.getElementById('dilti-d').value)||m.default;
  renderBig('dilti-res',d/getConc('dilti',m.conc,m.concUnit),d,m.min,m.max);
}
function cOctreo(){
  var m=doseMeta('c-octreo');
  var d=parseFloat(document.getElementById('octreo-d').value)||m.default;
  renderBig('octreo-res',d/getConc('octreo',m.conc,m.concUnit),d,m.min,m.max);
}
/* v3.20 PPI 지속주입 — 제제 프리셋 선택 */
function ppiSel(id){
  PPI_STATE.preset=ppiPresetById(id).id;
  for(var i=0;i<PPI_CFG.presets.length;i++){
    var t=document.getElementById('ppi-f-'+PPI_CFG.presets[i].id);
    if(t) t.classList.toggle('active', PPI_CFG.presets[i].id===PPI_STATE.preset);
  }
  var pr=ppiPresetById(PPI_STATE.preset);
  var wrap=document.getElementById('mix-custom-ppi');
  if(!(wrap && wrap.classList.contains('open'))){   // 커스텀 미사용 시 조제 기본값을 제제에 맞춤
    var di=document.getElementById('mix-drug-ppi'), vi=document.getElementById('mix-vol-ppi'), ri=document.getElementById('mix-res-ppi');
    if(di) di.value=pr.mixMg; if(vi) vi.value=pr.mixMl; if(ri) ri.textContent='= '+ppiConcOf(pr).toFixed(1)+' mg/mL';
  }
  cPpi();
}
/* v3.20 PPI 지속주입 — mL/hr + 백 소요시간 vs 희석 안정성 + 로딩·간기능·단계감량 */
function cPpi(){
  var m=doseMeta(PPI_CFG.cardId); if(!m) return;
  var pr=ppiPresetById(PPI_STATE.preset);
  var conc=getConc(PPI_CFG.key, ppiConcOf(pr), m.concUnit);
  var d=parseFloat((document.getElementById('ppi-d')||{}).value)||m.default;
  var rate=conc>0 ? d/conc : 0;
  renderBig('ppi-res',rate,d,m.min,m.max,'mL / hr',d+' '+m.unit+' · 체중 무관 · '+conc.toFixed(2)+' mg/mL');

  var info=document.getElementById('ppi-info');
  if(info) info.innerHTML='<span class="ic">💉 '+pr.mixMg+'mg ('+pr.vialMg+'mg × '+(pr.mixMg/pr.vialMg)+'V) / '+pr.mixMl+'mL</span><span class="sep">=</span><span class="ic">농도 <b>'+ppiConcOf(pr).toFixed(1)+' mg/mL</b></span><span class="ic" style="color:var(--muted);">'+pr.kr+'</span>';

  /* 백 1개 소요시간 vs 희석 후 안정성(제제별 최단 시간 기준) */
  var wrap=document.getElementById('mix-custom-'+PPI_CFG.key);
  var custom=!!(wrap && wrap.classList.contains('open'));
  var vol=custom ? (parseFloat((document.getElementById('mix-vol-ppi')||{}).value)||pr.mixMl) : pr.mixMl;
  var hrs=rate>0 ? vol/rate : 0;
  var stabTxt=pr.stable.map(function(x){ return x.fluid+' '+x.hr+'h'; }).join(' · ');
  var stabP=pr.stable.filter(function(x){ return x.primary; })[0]||pr.stable[0];   // 기본 희석액 기준 판정
  var stabMin=stabP.hr;
  var bag=document.getElementById('ppi-bag');
  if(bag){
    var over=hrs>stabMin;
    bag.innerHTML='<div class="ban '+(over?'ban-caution':'ban-info')+'"><span class="ban-icon">'+(over?'⚠️':'🕒')+'</span><span>'
      +'백 1개('+vol+' mL) 소요 ≈ <b>'+hrs.toFixed(1)+'시간</b> · 희석 후 안정성 '+stabTxt
      +(over?' — <b>'+stabP.fluid+' 기준 안정성보다 김: '+stabMin+'시간마다 새로 조제</b>':'')
      +'</span></div>';
  }

  var notes=document.getElementById('ppi-notes');
  if(notes){
    var h='<div class="ban ban-info"><span class="ban-icon">💡</span><span><b>로딩</b> '+PPI_CFG.load.mg+' mg IV '+PPI_CFG.load.minutes+'분 ('+pr.vialMg+'mg 바이알 '+(PPI_CFG.load.mg/pr.vialMg)+'V) → 지속 '+PPI_CFG.dose.default+' '+m.unit+' × '+PPI_CFG.durationHr+'h. '+PPI_CFG.intermittent+'. '+PPI_CFG.stepDown+'.</span></div>';
    if(pr.hepatic && pr.hepatic.length){   // Child-Pugh 등급은 앱이 모름 → 판정 없이 중립 안내
      h+='<div class="ban ban-info"><span class="ban-icon">🫀</span><span><b>간기능 저하 시 지속주입 상한</b> ('+pr.name+' 라벨): '
        +pr.hepatic.map(function(x){ return x.cls+' ≤'+x.max+' '+m.unit; }).join(' · ')
        +' — 해당 시 빠른 버튼 '+pr.hepatic.map(function(x){ return x.max; }).join('/')+' 사용. 로딩 용량은 조정 불필요.</span></div>';
    }
    notes.innerHTML=h;
  }
}
function cHep(){
  var m=doseMeta('c-hep'), P=hepP();
  var d=parseFloat(document.getElementById('hep-d').value)||P.rate;
  var hc=hepCalc(P,bwt(),d), uh=hc.uh, cap=hc.rateCapped, useUh=hc.uhUsed;
  renderBig('hep-res',useUh/getConc('hep',m.conc,m.concUnit),d,P.range[0],P.range[1],null,
    cap? d+' U/kg/hr × '+bwt()+'kg = '+Math.round(uh).toLocaleString()+' U/hr → <b>상한 '+P.rateMaxUh.toLocaleString()+' U/hr 적용</b>' : null);
  updHepLoad();
}
window.bicMixMode='central';
function setBicMix(mode){
  window.bicMixMode=mode;
  ['central','periph','conc'].forEach(function(m){
    var b=document.getElementById('bicarb-mix-'+m);
    if(b)b.classList.toggle('active',m===mode);
  });
  cBicarb();
}
function cBicarb(){
  var wt=bwt();
  // ① Bolus
  var el=document.getElementById('bicarb-res');
  if(el){
    var mEqkg=parseFloat(document.getElementById('bicarb-d').value)||1;
    var bolus=mEqkg*wt;
    el.className='res-big';
    el.innerHTML='<span class="res-big-num" style="color:#0891b2;">'+Math.round(bolus)+'</span>'
      +'<span class="res-big-unit">mEq</span>'
      +'<div class="res-big-sub">'+mEqkg+' mEq/kg × '+wt+'kg = 8.4% <b>'+Math.round(bolus)+' mL</b> · 수 분에 걸쳐 천천히</div>';
  }
  // ② Base deficit 또는 HCO3 기반
  var bdEl=document.getElementById('bicarb-bd-res');
  if(bdEl){
    var bd=parseFloat((document.getElementById('bicarb-bd')||{}).value);
    var hco3=parseFloat((document.getElementById('bicarb-hco3')||{}).value);
    var need=null, formula='';
    if(!isNaN(bd) && bd>0){
      need=0.2*wt*bd; formula='0.2 × '+wt+' × BD '+bd;
    } else if(!isNaN(hco3) && hco3>0){
      need=0.5*wt*(24-hco3); formula='0.5 × '+wt+' × (24 − '+hco3+')';
    }
    if(need!=null && need>0){
      var half=Math.round(need/2);
      bdEl.className='bic-bd-result has';
      bdEl.innerHTML='필요량 <b style="color:#0891b2;font-size:16px;">'+Math.round(need)+' mEq</b> '
        +'<span style="color:var(--muted);">('+formula+')</span><br>'
        +'<span style="color:var(--orange);font-weight:700;">→ 절반 먼저: '+half+' mEq</span> 투여 후 ABGA 재확인 권장';
    } else {
      bdEl.className='bic-bd-result';
      bdEl.textContent='Base deficit 또는 HCO₃ 입력 시 계산';
    }
    // ②-b Mix/희석
    var mixEl=document.getElementById('bicarb-mix-res');
    if(mixEl){
      // 우선순위: base deficit 계산값(절반) > bolus 용량
      var mixMEq=null, srcLabel='';
      if(need!=null && need>0){ mixMEq=Math.round(need/2); srcLabel='②절반'; }
      else { var bMEq=(parseFloat(document.getElementById('bicarb-d').value)||1)*wt; if(bMEq>0){ mixMEq=Math.round(bMEq); srcLabel='①bolus'; } }
      if(mixMEq!=null && mixMEq>0){
        var vials=mixMEq/50;                // 앰플 수 (50 mEq/vial)
        var bicVol=mixMEq;                  // 8.4% mL = mEq (1:1)
        var mode=window.bicMixMode||'central';
        var ratio, route, note;
        if(mode==='central'){ ratio=5; route='중심정맥'; note='고삼투압 — 중심정맥 권장'; }
        else if(mode==='periph'){ ratio=10; route='말초'; note='말초 가능 (1.26% 이하 안전)'; }
        else { ratio=1; route='중심정맥 필수'; note='희석 안 함 — volume 최소, 누출 시 조직괴사 위험'; }
        var diluent=bicVol*(ratio-1);       // 추가 희석액 mL
        var totalVol=bicVol*ratio;          // 최종 부피
        var finalConc=(mixMEq/totalVol).toFixed(2);  // mEq/mL
        mixEl.className='bic-bd-result has';
        mixEl.innerHTML='<span style="color:var(--muted);font-size:11px;">['+srcLabel+'] </span><b>'+mixMEq+' mEq</b> = 8.4% <b>'+bicVol+' mL</b> ('
          +(vials>=1?vials.toFixed(vials%1?1:0)+' vial':(vials*50).toFixed(0)+' mEq')+')<br>'
          +'<b style="color:#0891b2;">'+route+' '+(ratio>1?'1:'+ratio:'neat')+'</b> → '
          +(diluent>0?'+ D5W '+Math.round(diluent)+' mL = ':'')
          +'총 <b>'+Math.round(totalVol)+' mL</b> (<b>'+finalConc+' mEq/mL</b>)<br>'
          +'<span style="color:var(--muted);font-size:11px;">'+note+' · D5W 희석(NS는 신부전 시 고Na 주의)</span>';
      } else {
        mixEl.className='bic-bd-result';
        mixEl.textContent='① bolus 또는 ② 필요량 계산 시 앰플·희석 부피 표시';
      }
    }
  }
}
function cKeppra(){
  var el=document.getElementById('keppra-res'); if(!el) return;
  var mgkg=parseFloat(document.getElementById('keppra-d').value)||60;
  var wt=bwt();
  var raw=mgkg*wt;
  var capped=Math.min(raw, 4500);          // max 4.5g
  var isCap=raw>4500;
  // 주입시간: ESETT — 10분에 걸쳐, 최대 6 mg/kg/min
  var infMin=wt>0 ? Math.max(10, Math.ceil(capped/(6*wt))) : 10;
  el.className='res-big';
  el.innerHTML='<span class="res-big-num" style="color:#7c3aed;">'+Math.round(capped)+'</span>'
    +'<span class="res-big-unit">mg 로딩</span>'
    +'<div class="res-big-sub">'+mgkg+' mg/kg × '+wt+'kg'
    +(isCap?' → <b>4.5g 상한 적용</b>':'')
    +' · '+infMin+'분에 걸쳐 주입 (최대 6 mg/kg/min, ESETT)</div>';
}
function cLabet(){
  var m=doseMeta('c-labet');
  var d=parseFloat(document.getElementById('labet-d').value)||m.default;
  // mg/min × 60 ÷ (mg/mL) = mL/hr (체중무관)
  renderBig('labet-res',d*60/getConc('labet',m.conc,m.concUnit),d,m.min,m.max);
}

// ══════════════════════════════
//  범용 인퓨전 계산기
// ══════════════════════════════
var ucDir='fwd';
function ucSetDir(dir){
  ucDir=dir;
  document.getElementById('uc-dir-fwd').classList.toggle('active',dir==='fwd');
  document.getElementById('uc-dir-rev').classList.toggle('active',dir==='rev');
  document.getElementById('uc-fwd-panel').style.display=dir==='fwd'?'block':'none';
  document.getElementById('uc-rev-panel').style.display=dir==='rev'?'block':'none';
  ucCalc();
}
function ucDrugToBase(val,unit){
  if(unit==='mcg') return {v:val/1000, base:'mg'};
  if(unit==='g')   return {v:val*1000, base:'mg'};
  if(unit==='mg')  return {v:val,      base:'mg'};
  if(unit==='unit')return {v:val,      base:'unit'};
  if(unit==='meq') return {v:val,      base:'meq'};
  return {v:val, base:'mg'};
}
function ucParseDose(unit){
  var perKg = unit.indexOf('kg')>=0;
  var perMin = unit.indexOf('min')>=0;
  var fam = unit.indexOf('unit')===0 ? 'unit' : 'mass';
  var massUnit = fam==='unit' ? 'unit' : (unit.indexOf('mcg')===0?'mcg':'mg');
  return {perKg:perKg, perMin:perMin, massUnit:massUnit, fam:fam};
}
function ucCalc(){
  var drugVal=parseFloat(document.getElementById('uc-drug').value)||0;
  var drugUnit=document.getElementById('uc-drug-unit').value;
  var vol=parseFloat(document.getElementById('uc-vol').value)||0;
  var w=bwt();
  var db=ucDrugToBase(drugVal,drugUnit);
  var concBase = vol>0 ? db.v/vol : 0;
  var concEl=document.getElementById('uc-conc-out');
  if(concEl){
    var unitLbl=db.base==='mg'?'mg/mL':(db.base==='unit'?'U/mL':'mEq/mL');
    concEl.innerHTML='농도: <b>'+ (concBase? ucFmt(concBase):'—') +'</b> '+unitLbl
      + (concBase && db.base==='mg'?' <span class="calc-conc-sub">('+ucFmt(concBase*1000)+' mcg/mL)</span>':'');
  }
  if(ucDir==='fwd'){
    var dose=parseFloat(document.getElementById('uc-dose').value)||0;
    var du=document.getElementById('uc-dose-unit').value;
    var pd=ucParseDose(du);
    var doseBasePerMin = dose;
    if(pd.fam==='mass' && pd.massUnit==='mcg') doseBasePerMin = dose/1000;
    if(!pd.perMin) doseBasePerMin = doseBasePerMin/60;
    if(pd.perKg) doseBasePerMin = doseBasePerMin*w;
    var rate = concBase>0 ? (doseBasePerMin*60)/concBase : 0;
    var el=document.getElementById('uc-rate-out');
    if(rate>0 && isFinite(rate)){
      el.innerHTML='<div class="calc-res-main"><span class="calc-res-num">'+ucFmt(rate)+'</span><span class="calc-res-unit">mL/hr</span></div>'
        +'<div class="calc-res-gtt">매크로 '+ucFmt(rate*20/60)+' · 마이크로 '+ucFmt(rate)+' gtt/min</div>';
    } else el.innerHTML='<span class="calc-res-empty">입력 확인</span>';
  } else {
    var rateIn=parseFloat(document.getElementById('uc-rate-in').value)||0;
    var ou=document.getElementById('uc-out-unit').value;
    var pd2=ucParseDose(ou);
    var basePerMin = rateIn*concBase/60;
    var out=basePerMin;
    if(!pd2.perMin) out=out*60;
    if(pd2.perKg) out = w>0? out/w : 0;
    if(pd2.fam==='mass' && pd2.massUnit==='mcg') out=out*1000;
    var el2=document.getElementById('uc-dose-out');
    var lbl=ucUnitLabel(ou);
    if(out>0 && isFinite(out)) el2.innerHTML='<span class="calc-res-num">'+ucFmt(out)+'</span><span class="calc-res-unit">'+lbl+'</span>';
    else el2.innerHTML='<span class="calc-res-empty">입력 확인</span>';
    ucGtt(rateIn);
  }
}
// ── Na 교정 계산기 (Adrogué-Madias) ──
function calcNaCorrection(){
  var naCur=parseFloat((document.getElementById('na-cur')||{}).value)||120;
  var naTgt=parseFloat((document.getElementById('na-target')||{}).value)||naCur;
  var sexCoef=parseFloat((document.getElementById('na-sex')||{}).value)||NA_SAFETY.defaultSexCoef;
  var fluidNa=parseFloat((document.getElementById('na-fluid')||{}).value);
  if(isNaN(fluidNa))fluidNa=NA_SAFETY.fluidNa.hts3;
  var wt=bwt();
  var tbw=wt*sexCoef;
  // 표시
  var wd=document.getElementById('na-wt-disp'); if(wd)wd.textContent=wt;
  var td=document.getElementById('na-tbw-disp'); if(td)td.textContent=tbw.toFixed(1);

  // 고위험군 분기 (체크 시 한계 6, 미체크 시 8)
  var highRisk=!!(document.getElementById('na-highrisk')||{}).checked;
  var limit24h=highRisk?NA_SAFETY.hypo.highRisk24h:NA_SAFETY.hypo.std24h;

  // 방향 판정
  var isHypo=naCur<NA_SAFETY.normalLow;
  var isHyper=naCur>NA_SAFETY.normalHigh;
  var dir=naTgt-naCur; // +면 올림, -면 내림
  var dirEl=document.getElementById('na-direction');
  var dirHtml='', dirCls='';
  if(isHypo){
    dirHtml='🔵 <b>저나트륨혈증</b> (현재 '+naCur+' mmol/L) — 교정 방향: <b>상승</b>';
    dirCls='dir-hypo';
  } else if(isHyper){
    dirHtml='🔴 <b>고나트륨혈증</b> (현재 '+naCur+' mmol/L) — 교정 방향: <b>하강</b>';
    dirCls='dir-hyper';
  } else {
    dirHtml='🟢 정상 범위 ('+NA_SAFETY.normalLow+'–'+NA_SAFETY.normalHigh+') — 현재 '+naCur+' mmol/L';
    dirCls='dir-normal';
  }
  if(dirEl){ dirEl.className='elyte-direction '+dirCls; dirEl.innerHTML=dirHtml; }

  // Adrogué-Madias: 1L 주입 시 ΔNa
  var deltaPerL=(fluidNa - naCur)/(tbw + 1);
  var amEl=document.getElementById('na-am');
  if(amEl){
    var sign=deltaPerL>=0?'+':'';
    amEl.innerHTML='💧 선택 수액 1L 주입 시 예상 Na 변화: <b>'+sign+deltaPerL.toFixed(2)+' mmol/L</b> (= '+sign+deltaPerL.toFixed(2)+' mEq/L)';
  }

  // 교정 속도별 주입 속도
  // 주입속도(mL/hr) = 목표ΔNa/hr ÷ (방향보정 ΔNa/L) × 1000
  // v3.16: 방향성 + 적합성 가드. 수액이 교정 방향으로 Na를 못 움직이면(effPerL≤0) "부적합",
  //        A-M 예측속도가 실무상한 초과면(비효율 수액) 플래그.
  var guard=NA_SAFETY.fluidGuard;
  var needDir = isHypo?1 : isHyper?-1 : (dir>=0?1:-1);   // +상승 / −하강
  var effPerL = deltaPerL * needDir;                     // >0 이면 올바른 방향
  var wrongDir = (effPerL<=0), anyImpractical=false;
  var rates=[['na-row-05',NA_SAFETY.hypo.rates[0]],['na-row-075',NA_SAFETY.hypo.rates[1]],['na-row-10',NA_SAFETY.hypo.rates[2]]];
  rates.forEach(function(r){
    var row=document.getElementById(r[0]); if(!row)return;
    var rateHr=r[1]; // mmol/L/hr
    var d24=Math.round(rateHr*24*10)/10;
    var deltaCell=row.querySelector('.ert-delta');
    var rateCell=row.querySelector('.ert-rate');
    if(deltaCell)deltaCell.textContent=d24+' mmol/L';
    var mlhr='—';
    if(effPerL>0){
      var v=rateHr/effPerL*1000;
      if(isFinite(v)&&v>0){
        mlhr=Math.round(v)+' mL/hr';
        if(v>guard.maxRateMlH){ mlhr='≈'+Math.round(v)+' mL/hr ⚠'; anyImpractical=true; }
      }
    } else {
      mlhr='부적합';   // 수액 Na가 교정 방향과 반대 → 목표 방향 이동 불가
    }
    if(rateCell)rateCell.textContent=mlhr;
    // 24h 한계 초과 행 경고색 (고위험이면 6, 표준 8)
    row.classList.toggle('ert-danger', d24>limit24h);
  });

  // 안전 가드
  var safEl=document.getElementById('na-safety');
  var msgs=[];
  // v3.16: 수액 적합성 경고 (방향 반대 / 비효율 수액) — 저·고Na 모두 적용, 최상단 노출
  var fluidGuardMsgs=[];
  if(isHypo||isHyper){
    var isNS=(fluidNa===NA_SAFETY.fluidNa.ns);
    if(wrongDir){
      fluidGuardMsgs.push('🚫 <b>수액 부적합</b> (선택 Na '+fluidNa+' mmol/L): '+guard.wrongDir
        +(isNS?' '+guard.nsInappropriate:''));
    } else if(anyImpractical){
      fluidGuardMsgs.push('⚠️ <b>비효율 수액</b> (선택 Na '+fluidNa+' mmol/L): 예측 주입속도 과대(&gt;'+guard.maxRateMlH+' mL/hr). '
        +(isNS?guard.nsInappropriate+' ':'')+guard.amClosedSystem);
    }
  }
  if(isHypo){
    var planned=Math.abs(dir);
    var sv=NA_SAFETY.hypo.severe;
    if(planned>limit24h){
      msgs.push('🚨 <b>위험</b>: 24h 목표 상승 '+planned+' mmol/L → 한계 '+limit24h+' 초과'
        +(highRisk?' <b>(고위험군)</b>':'')+'. <b>삼투성 탈수초증후군(ODS)</b> 위험. 24h ≤'
        +NA_SAFETY.hypo.std24h+' (고위험 ≤'+NA_SAFETY.hypo.highRisk24h+', 엄격 '+NA_SAFETY.hypo.highRiskLow+'–'+NA_SAFETY.hypo.highRisk24h+') 권장.');
    } else if(planned>NA_SAFETY.hypo.highRisk24h){
      msgs.push('⚠️ 24h 목표 상승 '+planned+' mmol/L — 표준 한계('+NA_SAFETY.hypo.std24h+') 이내이나 고위험군('
        +NA_SAFETY.hypo.highRiskFactors+')은 ≤'+NA_SAFETY.hypo.highRisk24h+' 권장.');
    } else {
      msgs.push('✅ 24h 목표 상승 '+planned+' mmol/L — 안전 범위(≤'+NA_SAFETY.hypo.highRisk24h+'–'+NA_SAFETY.hypo.std24h+').');
    }
    msgs.push('📏 <b>48h 한계 ≤'+NA_SAFETY.hypo.h48+' mmol/L</b> 병행 준수(과교정 정의: >'+NA_SAFETY.hypo.std24h+'/24h 또는 >'+NA_SAFETY.hypo.h48+'/48h).');
    msgs.push('중증 증상(경련·혼수): 3% saline '+sv.htsVol[0]+'–'+sv.htsVol[1]+'mL '+sv.htsMin[0]+'–'+sv.htsMin[1]
      +'분 볼루스(최소 '+sv.riseMin+' mmol/L 상승으로 뇌부종 역전), 첫 6h '+sv.target6h[0]+'–'+sv.target6h[1]
      +' mmol/L 목표 후 감속. '+sv.remeasureHr+'h마다 Na 재측정.');
    msgs.push('🕒 '+NA_SAFETY.hypo.odsOnset);
  } else if(isHyper){
    var plannedH=Math.abs(dir);
    var maxH=NA_SAFETY.hyper.max24h;
    if(plannedH>maxH){
      msgs.push('🚨 <b>위험</b>: 24h 목표 하강 '+plannedH+' mmol/L → 한계 '+maxH+' 초과. 뇌부종 위험. ≤'
        +NA_SAFETY.hyper.hourlyMax+' mmol/L/hr (≤'+maxH+'/24h) 권장.');
    } else {
      msgs.push('✅ 24h 목표 하강 '+plannedH+' mmol/L — 안전 범위(≤'+maxH+'/24h). 시간당 ≤'+NA_SAFETY.hyper.hourlyMax+' mmol/L.');
    }
    msgs.push(NA_SAFETY.hyper.note);
  }
  msgs=fluidGuardMsgs.concat(msgs);   // v3.16: 수액 적합성 경고 최상단
  if(safEl) safEl.innerHTML=msgs.map(function(m){return '<div class="elyte-safety-line">'+m+'</div>';}).join('');
}

// ── ABGA 분석기 ──
var HCO3_UNIT='mEq/L';
function toggleHco3Unit(){
  HCO3_UNIT = (HCO3_UNIT==='mEq/L') ? 'mmol/L' : 'mEq/L';
  applyHco3Unit();
  try{ localStorage.setItem('icucalc-hco3unit', HCO3_UNIT); }catch(e){}
}
function applyHco3Unit(){
  var el=document.getElementById('hco3-unit-toggle');
  if(el) el.textContent=HCO3_UNIT;
}
function initHco3Unit(){
  try{ var s=localStorage.getItem('icucalc-hco3unit'); if(s==='mmol/L'||s==='mEq/L') HCO3_UNIT=s; }catch(e){}
  applyHco3Unit();
}

function calcABGA(){
  var ph=parseFloat((document.getElementById('abg-ph')||{}).value)||7.4;
  var co2=parseFloat((document.getElementById('abg-co2')||{}).value)||40;
  var hco3=parseFloat((document.getElementById('abg-hco3')||{}).value)||24;
  var chron=(document.getElementById('abg-chron')||{}).value||'acute';
  var na=parseFloat((document.getElementById('abg-na')||{}).value);
  var cl=parseFloat((document.getElementById('abg-cl')||{}).value);
  var alb=parseFloat((document.getElementById('abg-alb')||{}).value);

  // 1차 장애 판정
  var primEl=document.getElementById('abg-primary');
  var acidemia=ph<ABGA_C.phLow, alkalemia=ph>ABGA_C.phHigh;
  var primary='', primCls='', primType='';
  // pH 방향 + HCO3/CO2 방향
  if(acidemia){
    if(hco3<ABGA_C.hco3MetLow){ primary='대사성 산증'; primType='MA'; }
    else if(co2>ABGA_C.co2RespHigh){ primary='호흡성 산증'; primType='RA'; }
    else { primary='산증 (혼합 가능)'; primType='MA'; }
    primCls='abga-acid';
  } else if(alkalemia){
    if(hco3>ABGA_C.hco3MetHigh){ primary='대사성 알칼리증'; primType='MAlk'; }
    else if(co2<ABGA_C.co2RespLow){ primary='호흡성 알칼리증'; primType='RAlk'; }
    else { primary='알칼리증 (혼합 가능)'; primType='MAlk'; }
    primCls='abga-alk';
  } else {
    // pH 정상 - 혼합 가능
    if(co2>ABGA_C.co2RespHigh&&hco3>ABGA_C.hco3MetHigh){ primary='정상 pH · 호흡성산증+대사성알칼리증 가능'; primType='mix'; }
    else if(co2<ABGA_C.co2RespLow&&hco3<ABGA_C.hco3MetLow){ primary='정상 pH · 호흡성알칼리증+대사성산증 가능'; primType='mix'; }
    else { primary='정상 산-염기'; primType='normal'; }
    primCls='abga-normal';
  }
  if(primEl){ primEl.className='abga-primary '+primCls;
    primEl.innerHTML='1차 장애: <b>'+primary+'</b><div class="abga-vals">pH '+ph+' · PaCO₂ '+co2+' · HCO₃ '+hco3+'</div>'; }

  // 보상 평가
  var compEl=document.getElementById('abg-comp');
  var compHtml='';
  if(primType==='MA'){
    var expCo2=ABGA_C.winters.slope*hco3+ABGA_C.winters.intercept;
    var lo=Math.round((expCo2-ABGA_C.winters.range)*10)/10, hi=Math.round((expCo2+ABGA_C.winters.range)*10)/10;
    var cmp='적절';
    if(co2<lo) cmp='측정 PaCO₂가 예상보다 낮음 → 동반 <b>호흡성 알칼리증</b>';
    else if(co2>hi) cmp='측정 PaCO₂가 예상보다 높음 → 동반 <b>호흡성 산증</b>';
    else cmp='적절한 호흡성 보상 (단순 대사성 산증)';
    compHtml='보상 (Winter\'s): 예상 PaCO₂ <b>'+lo+'–'+hi+'</b> mmHg · 측정 '+co2+'<br>→ '+cmp;
  } else if(primType==='MAlk'){
    var expCo2b=ABGA_C.metAlk.base+ABGA_C.metAlk.slope*(hco3-ABGA_C.hco3Normal);
    var lob=Math.round(expCo2b-ABGA_C.winters.range), hib=Math.round(expCo2b+ABGA_C.winters.range);
    var cmpb=(co2>=lob&&co2<=hib)?'적절한 호흡성 보상':(co2<lob?'측정 PaCO₂ 낮음 → 동반 호흡성 알칼리증':'측정 PaCO₂ 높음 → 동반 호흡성 산증');
    compHtml='보상: 예상 PaCO₂ <b>'+lob+'–'+hib+'</b> mmHg (HCO₃ 10↑당 +5~7) · 측정 '+co2+'<br>→ '+cmpb;
  } else if(primType==='RA'){
    var dco2=(co2-40)/10;
    var expHco3=chron==='chronic'?ABGA_C.respChronic.base+ABGA_C.respChronic.slope*dco2:ABGA_C.respAcute.base+ABGA_C.respAcute.slope*dco2;
    compHtml='보상 ('+(chron==='chronic'?'만성':'급성')+' 호흡성산증): 예상 HCO₃ <b>'+Math.round(expHco3*10)/10+'</b> mEq/L · 측정 '+hco3+'<br>→ '+(Math.abs(hco3-expHco3)<=ABGA_C.compTol?'적절':'불일치 → 혼합 장애 가능');
  } else if(primType==='RAlk'){
    var dco2b=(40-co2)/10;
    var expHco3b=chron==='chronic'?ABGA_C.respAlkChronic.base-ABGA_C.respAlkChronic.slope*dco2b:ABGA_C.respAlkAcute.base-ABGA_C.respAlkAcute.slope*dco2b;
    compHtml='보상 ('+(chron==='chronic'?'만성':'급성')+' 호흡성알칼리증): 예상 HCO₃ <b>'+Math.round(expHco3b*10)/10+'</b> mEq/L · 측정 '+hco3+'<br>→ '+(Math.abs(hco3-expHco3b)<=ABGA_C.compTol?'적절':'불일치 → 혼합 장애 가능');
  } else {
    compHtml='보상 평가: 1차 장애 확정 후 적용';
  }
  if(compEl) compEl.innerHTML=compHtml;

  // Anion Gap (Na, Cl 입력 시)
  var agEl=document.getElementById('abg-ag');
  if(!isNaN(na)&&!isNaN(cl)){
    var ag=na-(cl+hco3);
    var normAG=ABGA_C.ag.normal;
    var agCorr=ag;
    var albNote='';
    if(!isNaN(alb)){
      agCorr=ag+ABGA_C.ag.albCoef*(ABGA_C.ag.albNormal-alb);
      albNote=' · 알부민보정 AG <b>'+Math.round(agCorr*10)/10+'</b>';
    }
    var agHigh=(agCorr>normAG+ABGA_C.ag.range);
    var agHtml='Anion Gap = '+na+' − ('+cl+' + '+hco3+') = <b>'+Math.round(ag*10)/10+'</b> (정상 '+ABGA_C.ag.normal+'±'+ABGA_C.ag.range+')'+albNote;
    if(agHigh){
      agHtml+='<br>→ <b>High AG 대사성 산증</b>';
      // Delta ratio
      var dAG=agCorr-ABGA_C.ag.normal, dHCO3=ABGA_C.hco3Normal-hco3;
      if(dHCO3>0){
        var dr=dAG/dHCO3;
        var drInt=dr<ABGA_C.delta.low?'<1 → 동반 <b>non-AG 대사성 산증</b>':(dr>ABGA_C.delta.high?'>2 → 동반 <b>대사성 알칼리증</b> 또는 만성 호흡성산증':'1–2 → 단순 AG 대사성 산증');
        agHtml+=' · Delta ratio '+Math.round(dr*100)/100+' ('+drInt+')';
      }
    } else {
      agHtml+='<br>→ 정상 AG (non-AG/hyperchloremic 산증 또는 AG 정상)';
    }
    agEl.innerHTML=agHtml;
    agEl.style.display='block';
  } else {
    agEl.innerHTML='Anion Gap: Na·Cl 입력 시 자동 계산';
    agEl.style.display='block';
  }

  // 종합
  var sumEl=document.getElementById('abg-summary');
  if(sumEl){
    sumEl.innerHTML='⚠️ 임상 맥락(병력·증상)과 함께 해석. 단일 ABGA로 확정 진단 불가.';
  }

  // ABGA 변경 시 vent 제안 동기화
  if(typeof calcVentSuggest==='function') calcVentSuggest();
}

function ucGtt(rate){
  var ma=document.getElementById('uc-gtt-macro'), mi=document.getElementById('uc-gtt-micro');
  if(!ma||!mi) return;
  if(rate>0 && isFinite(rate)){
    ma.textContent=ucFmt(rate*20/60)+' gtt/min';
    mi.textContent=ucFmt(rate)+' gtt/min';
  } else { ma.textContent='—'; mi.textContent='—'; }
}
function ucUnitLabel(u){
  var map={mcgkgmin:'mcg/kg/min',mcgkghr:'mcg/kg/hr',mgkghr:'mg/kg/hr',mgkgmin:'mg/kg/min',
    mcgmin:'mcg/min',mcghr:'mcg/hr',mgmin:'mg/min',mghr:'mg/hr',
    unitkghr:'U/kg/hr',unithr:'U/hr',unitmin:'U/min'};
  return map[u]||u;
}
function ucFmt(n){
  if(!isFinite(n)) return '—';
  if(n>=100) return n.toFixed(0);
  if(n>=10) return n.toFixed(1);
  if(n>=1) return n.toFixed(2);
  return n.toFixed(3);
}
var hepProto=HEP_PROTO.def;
function hepP(){ return HEP_PROTO[hepProto]||HEP_PROTO[HEP_PROTO.def]; }
/* 순수 계산(테스트 대상): 프로토콜·체중·유지속도(U/kg/hr) → 볼루스·시간당 단위 + 상한 적용 */
function hepCalc(P, wt, rateUkgH){
  var raw=P.bolusPerKg*wt, bolus=Math.round(Math.min(raw,P.bolusMax));
  var uh=(rateUkgH!=null?rateUkgH:P.rate)*wt, capped=!!(P.rateMaxUh && uh>P.rateMaxUh);
  return { bolus:bolus, bolusCapped:raw>P.bolusMax, uh:uh, uhUsed:capped?P.rateMaxUh:uh, rateCapped:capped };
}
function setHepProto(p){
  if(p==='std') p='vte'; if(p==='stemi') p='acs';   /* 구버전 세션 호환 */
  if(!HEP_PROTO[p]) return;
  hepProto=p;
  HEP_PROTO.order.forEach(function(k){ var b=document.getElementById('hep-proto-'+k); if(b) b.classList.toggle('active',k===p); });
  // 유지용량 기본값 자동 전환
  var di=document.getElementById('hep-d'), sl=document.getElementById('hep-sl');
  if(di){di.value=HEP_PROTO[p].rate; if(sl)sl.value=di.value;}
  cHep();
}
function updHepLoad(){
  var el=document.getElementById('hep-load'); if(!el)return;
  var w=bwt(), P=hepP();
  var conc=getConc('hep',100,'U');  // U/mL (커스텀 mix 반영)
  function mlStr(units){ var ml=units/conc; return ' → <b>'+(ml<10?ml.toFixed(1):Math.round(ml))+' mL</b> <span style="color:var(--muted);">(@'+Math.round(conc)+' U/mL)</span>'; }
  var hc=hepCalc(P,w), ld=hc.bolus, capped=hc.bolusCapped;
  el.innerHTML='<b>'+P.label+' 로딩:</b> '+P.bolusPerKg+' U/kg × '+w+'kg = <b>'+ld.toLocaleString()+' U</b>'+mlStr(ld)+' IV bolus'
    +(capped?' <span style="color:var(--orange);">(상한 '+P.bolusMax.toLocaleString()+' U)</span>':'')
    +'<div style="font-size:11px;color:var(--muted);margin-top:3px;">'+P.nomo+'</div>';
}
function cDopa(){
  var m=doseMeta('c-dopa');
  var d=parseFloat(document.getElementById('dopa-d').value)||m.default;
  var f=DOPA_F[dopaFi];
  renderBig('dopa-res',d*bwt()*60/(f.conc_mgml*1000),d,m.min,m.max);
  renderDoseWarn('dopa-warn','c-dopa',d);
}
function cEsmo(){
  var m=doseMeta('c-esmo');
  var d=parseFloat(document.getElementById('esmo-d').value)||m.default;
  var r=d*bwt()*60/(getConc('esmo',m.conc,m.concUnit)*1000);
  var over=d>m.max;
  var el=document.getElementById('esmo-res');
  el.className='res-big '+(over?'danger':'ok');
  el.innerHTML='<div class="res-big-l"><div class="res-big-num '+(over?'danger':'ok')+'">'+fmt(r)+'</div>'
    +'<div class="res-big-unit">mL / hr</div>'
    +'<div class="res-big-dose">'+d+' mcg/kg/min · BWT '+bwt()+' kg</div></div>'
    +'<div class="res-big-r"><span class="res-big-tag '+(over?'tag-danger':'tag-ok')+'">'+(over?'⚠️ FDA 초과':'정상 범위')+'</span></div>';
}
function cPhe(){
  var doses=[50,100,150,200];
  var items=[];
  for(var i=0;i<doses.length;i++) items.push({label:doses[i]+' mcg',val:(doses[i]/100).toFixed(1)+' mL',unit:'100 mcg/mL'});
  document.getElementById('phe-grid').innerHTML='<div style="grid-column:1/-1;font-size:12px;color:var(--muted);margin-bottom:4px;">농도 <b style="font-family:var(--mono);">100 mcg/mL</b></div>'+mkCells(items);
}
function cDex(){
  var m=doseMeta('c-dex');
  var d=parseFloat(document.getElementById('dex-d').value)||m.default;
  var w=bwt();
  var lv=(w/4).toFixed(1), lr=(w/4*6).toFixed(1);
  document.getElementById('dex-load').innerHTML='<b>1 mcg/kg</b> over 10분 → [<b>'+w+'kg</b>] <b style="font-family:var(--mono);color:var(--indigo);">'+lv+' mL</b> at <b style="font-family:var(--mono);color:var(--indigo);">'+lr+' mL/hr</b> × 10분';
  renderBig('dex-res',d*w/getConc('dex',m.conc,m.concUnit),d,m.min,m.max,'mL / hr',d+' '+m.unit+' · BWT '+w+' kg');
}
function cMidaz(){
  var m=doseMeta('c-midaz');
  var d=parseFloat(document.getElementById('midaz-d').value)||m.default;
  var w=bwt();
  document.getElementById('midaz-load').innerHTML='<b>0.03–0.3 mg/kg</b> over 2–3분 → [<b>'+w+'kg</b>] <b style="font-family:var(--mono);color:var(--purple);">'+(0.03*w).toFixed(1)+'–'+(0.3*w).toFixed(1)+'mg</b>';
  renderBig('midaz-res',d*w/getConc('midaz',m.conc,m.concUnit),d,m.min,m.max,'mL / hr',d+' '+m.unit+' · BWT '+w+' kg');
}
function cUltiva(){
  var m=doseMeta('c-ultiva');
  var d=parseFloat(document.getElementById('ultiva-d').value)||m.default;
  renderBig('ultiva-res',d*bwt()*60/getConc('ultiva',m.conc,m.concUnit),d,m.min,m.max,'mL / hr',d+' '+m.unit+' · BWT '+bwt()+' kg');
}
function cPento(){
  var m=doseMeta('c-pento');
  var w=bwt();
  var L=m.load;
  // 로딩 그리드 (바이알 vialConc mg/mL 원액 IV push ≤maxRate mg/min) — 로딩 용량은 DATA(load.mgkg)
  var items=L.mgkg.map(function(x){
    return {label:x+' mg/kg'+(x===L.usual?' (통상)':''), val:(x*w).toFixed(0)+' mg', unit:(x*w/L.vialConc).toFixed(1)+' mL'};
  });
  var g=document.getElementById('pento-load-grid');
  if(g) g.innerHTML='<div style="grid-column:1/-1;font-size:12px;color:var(--muted);margin-bottom:2px;">로딩 [BWT <b style="font-family:var(--mono);color:#7e22ce;">'+w+'kg</b>] · '+L.vialConc+' mg/mL 원액 · ≤'+L.maxRateMgMin+' mg/min · 돌발 '+L.breakthrough+' mg/kg</div>'+mkCells(items);
  // 유지 인퓨전 (mode wt_hr: d×bwt/conc = mL/hr)
  var d=parseFloat(document.getElementById('pento-d').value)||m.default;
  renderBig('pento-res',d*w/getConc('pento',m.conc,m.concUnit),d,m.min,m.max,'mL / hr',d+' '+m.unit+' · BWT '+w+' kg');
}
function cBec(){
  var m=doseMeta('c-bec');
  var d=parseFloat(document.getElementById('bec-d').value)||m.default;
  renderBig('bec-res',d*bwt()*60/getConc('bec',m.conc,m.concUnit),d,m.min,m.max,'mL / hr');
}
function cLasix(){
  var m=parseFloat(document.getElementById('lasix-d').value)||10;
  var w=bwt();
  document.getElementById('lasix-load').innerHTML=
    '이뇨제 미사용: <b style="font-family:var(--mono);color:var(--cyan);">20–40mg</b> IV push<br>'
    +'체중 기반 0.5–1 mg/kg: <b style="font-family:var(--mono);color:var(--cyan);">'+(0.5*w).toFixed(0)+'–'+(1.0*w).toFixed(0)+'mg</b>';
  var r=m/getConc('lasix',doseMeta('c-lasix').conc,doseMeta('c-lasix').concUnit);
  var over=m>40,near=m>=34;
  var lvl=over?'danger':near?'warn':'ok';
  var tags={ok:'tag-ok',warn:'tag-warn',danger:'tag-danger'};
  var lbls={ok:'정상 범위',warn:'상한 근접',danger:'범위 초과'};
  var el=document.getElementById('lasix-res');
  el.className='res-big '+lvl;
  el.innerHTML='<div class="res-big-l"><div class="res-big-num '+lvl+'">'+(Math.round(r*10)/10).toFixed(1)+'</div>'
    +'<div class="res-big-unit">mL / hr</div>'
    +'<div class="res-big-dose">'+m+' mg/hr</div></div>'
    +'<div class="res-big-r"><span class="res-big-tag '+tags[lvl]+'">'+lbls[lvl]+'</span></div>';
  document.getElementById('lasix-sub').innerHTML='투여속도 '+(m/60).toFixed(2)+' mg/min · 6h누적 '+(m*6).toFixed(0)+'mg · 24h누적 '+(m*24).toFixed(0)+'mg';
}
function mkCells(items){
  var h='';
  for(var i=0;i<items.length;i++){
    h+='<div class="bolus-cell"><div class="bc-label">'+items[i].label+'</div><div class="bc-val">'+items[i].val+'</div><div class="bc-unit">'+items[i].unit+'</div></div>';
  }
  return h;
}
function cEtom(){
  var w=bwt();
  var items=[
    {label:'0.2 mg/kg',val:(0.2*w).toFixed(1)+' mg',unit:(0.1*w).toFixed(1)+' mL'},
    {label:'0.25 mg/kg',val:(0.25*w).toFixed(1)+' mg',unit:(0.125*w).toFixed(1)+' mL'},
    {label:'0.3 mg/kg',val:(0.3*w).toFixed(1)+' mg',unit:(0.15*w).toFixed(1)+' mL'}
  ];
  var eg=document.getElementById('etom-grid'); if(!eg) return;
  eg.innerHTML='<div style="grid-column:1/-1;font-size:12px;color:var(--muted);margin-bottom:2px;">BWT <b style="font-family:var(--mono);color:var(--purple);">'+w+' kg</b> · 2 mg/mL</div>'+mkCells(items);
}
function cHalo(){
  var w=bwt();
  var lb=document.getElementById('halo-bwt-lbl');if(lb)lb.textContent=w;
  var items=[
    {label:'0.05 mg/kg',val:(0.05*w).toFixed(1)+' mg',unit:((0.05*w)/3).toFixed(1)+' mL'},
    {label:'0.1 mg/kg',val:(0.1*w).toFixed(1)+' mg',unit:((0.1*w)/3).toFixed(1)+' mL'},
    {label:'Max',val:'10 mg',unit:'3.3 mL'}
  ];
  var hg=document.getElementById('halo-grid');if(!hg)return;hg.innerHTML='<div style="grid-column:1/-1;font-size:12px;color:var(--muted);margin-bottom:2px;">BWT <b style="font-family:var(--mono);color:var(--yellow);">'+w+' kg</b> · 3 mg/mL</div>'+mkCells(items);
}
function cLido(){
  var w=bwt();
  document.getElementById('lido-bolus').textContent='['+w+'kg]  1 mg/kg → '+w.toFixed(0)+'mg/'+(w/20).toFixed(1)+'mL   |   1.5 mg/kg → '+(1.5*w).toFixed(0)+'mg/'+(1.5*w/20).toFixed(1)+'mL';
  var maxMg=(3*w).toFixed(0), maxMl=(3*w/20).toFixed(1), addMg=(0.5*w).toFixed(0), addMl=(0.5*w/20).toFixed(1);
  document.getElementById('lido-max').innerHTML='<b>⚖️ 최대 누적 3 mg/kg ['+w+'kg]</b><br>'
    +'총 최대: <b style="font-family:var(--mono);">'+maxMg+'mg / '+maxMl+'mL</b><br>'
    +'추가 1회: <b style="font-family:var(--mono);">'+addMg+'mg / '+addMl+'mL</b> (0.5 mg/kg)<br>'
    +'1 mg/kg 시작 → 추가 최대 4회 / 1.5 mg/kg 시작 → 추가 최대 3회';
}
function cNalox(){
  var doses=[
    {mg:0.04,label:'0.04 mg',note:'의존환자 시작'},
    {mg:0.1,label:'0.1 mg',note:'보존적'},
    {mg:0.4,label:'0.4 mg',note:'표준 1A'},
    {mg:0.8,label:'0.8 mg',note:'고용량'}
  ];
  var h='';
  for(var i=0;i<doses.length;i++){
    h+='<div class="bolus-cell"><div class="bc-label">'+doses[i].note+'</div><div class="bc-val">'+doses[i].label+'</div><div class="bc-unit">'+(doses[i].mg/0.4).toFixed(2)+' mL</div></div>';
  }
  var el=document.getElementById('nalox-grid');
  if(el) el.innerHTML=h;
}
function cProp(){
  var m=doseMeta('c-prop');
  var d=parseFloat(document.getElementById('prop-d').value)||m.default;
  var w=bwt();
  // rate = dose(mg/kg/hr) * weight / conc(mg/mL)
  var rate=d*w/getConc('prop',m.conc,m.concUnit);
  renderBig('prop-res',rate,d,m.min,m.max,'mL / hr',d+' '+m.unit+' · BWT '+w+' kg');
  renderDoseWarn('prop-warn','c-prop',d);
}
function cFent(){
  var m=doseMeta('c-fent');
  var d=parseFloat(document.getElementById('fent-d').value)||m.default;
  var w=bwt();
  // rate = dose(mcg/hr) / conc(mcg/mL)
  var rate=d/getConc('fent',m.conc,m.concUnit);
  // bolus grid: 1 mcg/kg, 1.5 mcg/kg (IV push)
  var items=[
    {label:'0.5 mcg/kg',val:(0.5*w).toFixed(0)+' mcg',unit:(0.5*w/50).toFixed(1)+' mL (원액)'},
    {label:'1 mcg/kg',  val:(1*w).toFixed(0)+' mcg',  unit:(1*w/50).toFixed(1)+' mL (원액)'},
    {label:'1.5 mcg/kg',val:(1.5*w).toFixed(0)+' mcg',unit:(1.5*w/50).toFixed(1)+' mL (원액)'},
    {label:'2 mcg/kg',  val:(2*w).toFixed(0)+' mcg',  unit:(2*w/50).toFixed(1)+' mL (원액)'}
  ];
  var el=document.getElementById('fent-bolus-grid');
  if(el) el.innerHTML='<div style="grid-column:1/-1;font-size:12px;color:var(--muted);margin-bottom:2px;">BWT <b style="font-family:var(--mono);color:var(--emerald);">'+w+'kg</b> · 원액 50 mcg/mL 기준</div>'+mkCells(items);

  var lvl=d>150?'warn':d>100?'ok':'ok';
  var el2=document.getElementById('fent-res');
  el2.className='res-big ok';
  el2.innerHTML='<div class="res-big-l"><div class="res-big-num ok">'+fmt(rate)+'</div>'
    +'<div class="res-big-unit">mL / hr</div>'
    +'<div class="res-big-dose">'+d+' mcg/hr · 농도 10 mcg/mL</div></div>'
    +'<div class="res-big-r"><span class="res-big-tag tag-ok">정상 범위</span></div>';
}
function cRoc(){
  var w=bwt();
  // bolus grid (기존 유지)
  var items=[
    {label:'0.6 mg/kg (일반)',val:(0.6*w).toFixed(0)+' mg',unit:(0.6*w/10).toFixed(1)+' mL'},
    {label:'1.0 mg/kg',       val:(1.0*w).toFixed(0)+' mg',unit:(1.0*w/10).toFixed(1)+' mL'},
    {label:'1.2 mg/kg (RSI)', val:(1.2*w).toFixed(0)+' mg',unit:(1.2*w/10).toFixed(1)+' mL'}
  ];
  var el=document.getElementById('roc-bolus-grid');
  if(el) el.innerHTML='<div style="grid-column:1/-1;font-size:12px;color:var(--muted);margin-bottom:2px;">BWT <b style="font-family:var(--mono);color:var(--purple);">'+w+'kg</b> · 에스메론 10 mg/mL</div>'+mkCells(items);
  // 지속주입 (v3.15 — DATA meta 기반, 하드코딩 0.3/0.6 mg/kg/hr 리터럴 제거)
  var m=doseMeta('c-roc');
  var dEl=document.getElementById('roc-d');
  if(dEl && m){
    var d=parseFloat(dEl.value)||m.default;
    var conc=getConc('roc',m.conc,m.concUnit);              // mcg/mL (기본 5000=5mg/mL · 커스텀 희석 반영)
    var rate=d*w*60/conc;                                    // mode wt_min: d×bwt×60/conc = mL/hr
    var note=d+' mcg/kg/min · '+(d*0.06).toFixed(2)+' mg/kg/hr · BWT '+w+'kg';
    renderBig('roc-res',rate,d,m.min,m.max,'mL / hr',note);
  }
}
function cSug(){
  var w=bwt();
  var doses=[
    {d:2, label:'2 mg/kg',  note:'중등도 역전', mg:(2*w).toFixed(0),  ml:((2*w)/100).toFixed(1)},
    {d:4, label:'4 mg/kg',  note:'심부 역전',   mg:(4*w).toFixed(0),  ml:((4*w)/100).toFixed(1)},
    {d:16,label:'16 mg/kg', note:'RSI 즉각',    mg:(16*w).toFixed(0), ml:((16*w)/100).toFixed(1)}
  ];
  var h='<div style="grid-column:1/-1;font-size:12px;color:var(--muted);margin-bottom:2px;">BWT <b style="font-family:var(--mono);color:var(--teal);">'+w+'kg</b> · 브리디온 100 mg/mL</div>';
  for(var i=0;i<doses.length;i++){
    var bg=i===2?'background:var(--red-lt);border-color:var(--red-bg);':'';
    var vc=i===2?'color:var(--red);':'color:var(--teal);';
    h+='<div class="bolus-cell" style="'+bg+'">'
      +'<div class="bc-label">'+doses[i].note+'</div>'
      +'<div class="bc-val" style="'+vc+'">'+doses[i].mg+' mg</div>'
      +'<div class="bc-unit">'+doses[i].ml+' mL</div>'
      +'</div>';
  }
  var el=document.getElementById('sug-grid');
  if(el) el.innerHTML=h;
}
function cIns(){
  var d=parseFloat(document.getElementById('ins-d').value)||2;
  // d U/hr ÷ 농도(U/mL) = mL/hr
  var conc=getConc('ins',1,'U');
  var rate=d/conc;
  var el=document.getElementById('ins-res');
  var lvl=d>5?'warn':'ok';
  var tags={ok:'tag-ok',warn:'tag-warn'};
  var lbls={ok:'정상 범위',warn:'고용량 확인'};
  el.className='res '+lvl;
  el.innerHTML='<div class="res-l"><div class="res-rate '+lvl+'">'+fmt(rate)+'</div><div class="res-unit">mL / hr</div></div>'
    +'<div class="res-r"><span class="res-tag '+tags[lvl]+'">'+lbls[lvl]+'</span>'
    +'<span class="res-note">'+d+' U/hr · '+fmt(conc)+' U/mL</span></div>';
}
function setSex(sex){
  ibwSex = sex;
  var mb=document.getElementById('ibw-male');
  var fb=document.getElementById('ibw-female');
  if(sex==='male'){
    mb.classList.add('active'); mb.style.color='var(--accent)'; mb.style.borderColor='var(--accent)';
    fb.classList.remove('active'); fb.style.color=''; fb.style.borderColor='';
  } else {
    fb.classList.add('active'); fb.style.color='var(--accent)'; fb.style.borderColor='var(--accent)';
    mb.classList.remove('active'); mb.style.color=''; mb.style.borderColor='';
  }
  cIBW();
}
function setTVBasis(basis){
  tvBasis = basis;
  var ib=document.getElementById('tv-ibw-btn');
  var tb=document.getElementById('tv-tbw-btn');
  if(basis==='ibw'){
    ib.classList.add('active'); ib.style.color='var(--accent)'; ib.style.borderColor='var(--accent)';
    tb.classList.remove('active'); tb.style.color=''; tb.style.borderColor='';
  } else {
    tb.classList.add('active'); tb.style.color='var(--accent)'; tb.style.borderColor='var(--accent)';
    ib.classList.remove('active'); ib.style.color=''; ib.style.borderColor='';
  }
  cIBW();
}
function calcIBW(heightCm, sex){
  if(heightCm < 100) return 0;
  var inches = Math.max(heightCm/2.54 - 60, 0);
  return sex==='male' ? 50 + 2.3*inches : 45.5 + 2.3*inches;
}
function cIBW(){
  var h = parseFloat(document.getElementById('ibw-height').value);
  if(!h){   /* 키 미입력: 170 cm 가정으로 조용히 계산하지 않음 */
    var r0=document.getElementById('ibw-result'); if(r0) r0.textContent='—';
    var f0=document.getElementById('ibw-formula'); if(f0) f0.innerHTML='<span style="color:var(--orange);font-weight:700;">키를 입력하면 IBW(PBW)와 목표 일회호흡량을 계산합니다</span>';
    ['ibw-compare','ibw-compare-badge','tv-tbody','tv-note'].forEach(function(id){ var e=document.getElementById(id); if(e) e.innerHTML=''; });
    return;
  }
  var sl = document.getElementById('ibw-height-sl');
  if(sl) sl.value = h;

  var ibw = calcIBW(h, ibwSex);
  var tbw = bwt();
  var ibwRound = Math.round(ibw*10)/10;

  // IBW 결과
  var resEl = document.getElementById('ibw-result');
  if(resEl) resEl.textContent = ibw>0 ? ibwRound : '—';

  // 공식 표시
  var fEl = document.getElementById('ibw-formula');
  if(fEl){
    var inches = Math.max(h/2.54-60, 0).toFixed(1);
    fEl.innerHTML = ibwSex==='male'
      ? '50 + 2.3 × ' + inches + ' inches = <b>' + ibwRound + ' kg</b>'
      : '45.5 + 2.3 × ' + inches + ' inches = <b>' + ibwRound + ' kg</b>';
  }

  // TBW vs IBW 비교
  var cmpEl = document.getElementById('ibw-compare');
  var cardEl = document.getElementById('ibw-compare-card');
  if(cmpEl && ibw > 0){
    var diff = tbw - ibwRound;
    var pct  = Math.round((diff/ibwRound)*100);
    var isObese = diff > ibwRound*0.2; // 20% 초과 = 비만

    if(cardEl){
      cardEl.style.background = isObese ? 'linear-gradient(135deg,#fef2f2,#fff7ed)' : 'linear-gradient(135deg,#eff6ff,#f0fdf4)';
      cardEl.style.borderColor = isObese ? 'var(--orange-bg)' : '#bfdbfe';
    }

    var diffSign = diff >= 0 ? '+' : '';
    var statusHtml = isObese
      ? '<span style="background:var(--orange-lt);color:var(--orange);border:1px solid var(--orange-bg);border-radius:6px;padding:2px 8px;font-size:10px;font-weight:700;white-space:nowrap;">⚠️ 비만</span>'
      : '<span style="background:var(--green-lt);color:var(--green);border:1px solid #bbf7d0;border-radius:6px;padding:2px 8px;font-size:10px;font-weight:700;white-space:nowrap;">✓ 정상</span>';

    cmpEl.innerHTML =
      '<div style="display:flex;align-items:baseline;justify-content:space-between;gap:6px;margin-bottom:6px;">'
      +'<span style="font-size:12px;color:var(--muted);">실제체중</span>'
      +'<span style="font-family:var(--mono);font-size:19px;font-weight:700;color:var(--text);white-space:nowrap;">'+tbw+' kg</span>'
      +'</div>'
      +'<div style="display:flex;align-items:baseline;justify-content:space-between;gap:6px;">'
      +'<span style="font-size:12px;color:var(--muted);">IBW</span>'
      +'<span style="font-family:var(--mono);font-size:19px;font-weight:700;color:var(--accent);white-space:nowrap;">'+ibwRound+' kg</span>'
      +'</div>'
      +'<div style="text-align:right;font-size:11px;color:var(--muted);margin-top:3px;white-space:nowrap;">('+diffSign+diff.toFixed(1)+' kg · '+diffSign+pct+'%)</div>';
    var badgeEl=document.getElementById('ibw-compare-badge');
    if(badgeEl) badgeEl.innerHTML = statusHtml;
  } else {
    var badgeEl2=document.getElementById('ibw-compare-badge');
    if(badgeEl2) badgeEl2.innerHTML = '';
  }

  // Tidal Volume 테이블
  var basis = tvBasis==='ibw' ? ibwRound : tbw;
  var basisLabel = tvBasis==='ibw' ? 'IBW' : 'TBW';
  var tvRows = [4,6,8];
  var tbody = document.getElementById('tv-tbody');
  if(tbody && ibw > 0){
    var html = '';
    for(var i=0;i<tvRows.length;i++){
      var mlkg = tvRows[i];
      var tv   = Math.round(mlkg * basis);
      var mv12 = Math.round(tv * 12 / 1000 * 10)/10;
      var mv14 = Math.round(tv * 14 / 1000 * 10)/10;

      var rowBg = mlkg===6 ? 'background:linear-gradient(135deg,#eff6ff,#f0fdf4);' : mlkg===4 ? 'background:var(--surface2);' : '';
      var tvColor = mlkg===6 ? 'var(--accent)' : mlkg===4 ? 'var(--orange)' : 'var(--muted)';
      var indication = mlkg===4 ? '중등도·중증 ARDS'
                     : mlkg===6 ? '경증 ARDS · 표준 폐보호'
                     : '일반 기계환기 (비ARDS)';
      var badge = mlkg===6
        ? '<span style="background:#dbeafe;color:#1d4ed8;border-radius:6px;padding:2px 8px;font-size:10px;font-weight:700;">✓ ARDSnet 권장</span>'
        : mlkg===4
          ? '<span style="background:var(--orange-bg);color:var(--orange);border-radius:6px;padding:2px 8px;font-size:10px;font-weight:700;">ARDS 중증</span>'
          : '<span style="background:#f3f4f6;color:#6b7280;border-radius:6px;padding:2px 8px;font-size:10px;font-weight:700;">일반</span>';

      html += '<tr style="'+rowBg+'">'
        +'<td style="padding:10px 14px;font-family:var(--mono);font-weight:700;font-size:15px;white-space:nowrap;color:'+tvColor+';">'+mlkg+'&nbsp;mL/kg</td>'
        +'<td style="padding:10px 14px;text-align:center;font-family:var(--mono);font-weight:800;font-size:26px;color:'+tvColor+';letter-spacing:-1px;">'+tv+'</td>'
        +'<td style="padding:10px 14px;text-align:center;font-family:var(--mono);font-weight:700;font-size:14px;white-space:nowrap;color:var(--text2);">'+mv12+'&nbsp;L/min</td>'
        +'<td style="padding:10px 14px;text-align:center;font-family:var(--mono);font-weight:700;font-size:14px;white-space:nowrap;color:var(--text2);">'+mv14+'&nbsp;L/min</td>'
        +'<td style="padding:10px 14px;text-align:right;white-space:nowrap;">'+badge+'</td>'
        +'</tr>';
    }
    tbody.innerHTML = html;
  }

  // 기준 안내 — 평상시 문구는 생략(이미 위 IBW 패널·TV평가에서 확인 가능), 비만 경고만 표시
  var noteEl = document.getElementById('tv-note');
  if(noteEl){
    noteEl.innerHTML = (tvBasis==='tbw' && isObese ? '<span style="color:var(--orange);font-weight:700;">⚠️ 비만 환자 — IBW 기준으로 전환 권장</span>' : '');
  }

  // 공용 바의 현재 TV가 IBW 기준 몇 mL/kg인지 — 폐보호 목표와 직접 연결
  var curTvEl = document.getElementById('tv-current-eval');
  if(curTvEl){
    var curTv = (typeof ventNum==='function') ? ventNum('vs-tv') : null;
    if(curTv!=null && ibw>0){
      var perKg = Math.round(curTv/ibwRound*10)/10;
      var tgt6 = Math.round(6*ibwRound);
      var col, msg;
      if(perKg>8){ col='var(--red)'; msg='폐보호 상한(8) 초과 — 감량 고려'; }
      else if(perKg<5.5){ col='var(--orange)'; msg='6 미만 — 환기 부족 여부 확인'; }
      else { col='var(--green)'; msg='폐보호 범위(6–8)'; }
      curTvEl.innerHTML='<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:9px 12px;background:var(--surface2);border-radius:8px;font-size:13px;">'
        + '<span style="color:var(--muted);">상단 설정 TV</span>'
        + '<b style="font-family:var(--mono);font-size:16px;color:'+col+';">'+curTv+' mL</b>'
        + '<span style="color:var(--muted);">=</span>'
        + '<b style="font-family:var(--mono);font-size:16px;color:'+col+';">'+perKg+' mL/kg</b>'
        + '<span style="color:'+col+';font-weight:700;font-size:12px;">· '+msg+'</span>'
        + '<span style="color:var(--muted2);font-size:11px;margin-left:auto;">6 mL/kg ≈ '+tgt6+' mL</span></div>';
    } else { curTvEl.innerHTML=''; }
  }

  // IBW(신장·성별) 변경 → vent 제안의 TV/kg도 동기화
  if(typeof calcVentSuggest==='function'){ try{ calcVentSuggest(); }catch(e){} }
  // 신장은 영양 요구량 계산과도 공유 — 동기화
  if(typeof calcNutrition==='function'){ try{ calcNutrition(); }catch(e){} }
}
/* v4β: 탭 목록·진입 훅은 NAV_CONFIG(nav.config.js) 단일 소스 — 하드코딩 제거 */
function syncIbwHeightSlider(){
  var hsl=document.getElementById('ibw-height-sl'); var hi=document.getElementById('ibw-height');
  if(hsl&&hi) hsl.value=hi.value;
}
function switchTab(name,btn){
  if(!NavRegistry.isTab(name)) return;
  // 환자 바의 현재약물 버튼 active 표시
  var actBtn=document.getElementById('pt-active-btn');
  if(actBtn) actBtn.classList.toggle('on',name==='active');
  // 즐겨찾기 별표 버튼 active 표시 (☆ ↔ ★)
  var favBtn=document.getElementById('pt-fav-btn');
  if(favBtn){ favBtn.classList.toggle('on',name==='fav'); favBtn.textContent=(name==='fav')?'★':'☆'; }
  if(name!=='fav' && typeof favReturnCards==='function') favReturnCards();
  if(name!==ACTIVE_DOCK.tab) CardDock.release(ACTIVE_DOCK.owner);  // v3.19: 현재약물 카드는 탭에 있을 때만 대여
  var names=NavRegistry.tabIds();
  for(var i=0;i<names.length;i++){ var el=document.getElementById('tab-'+names[i]); if(el) el.style.display=names[i]===name?'block':'none'; }
  NavRegistry.runEnter(name);
  if(window.NavUI && typeof NavUI.onTabChange==='function') NavUI.onTabChange(name);
  // Vercel Web Analytics — 탭별 조회 추적 (배포 도메인에서만 전송, 로컬은 무시)
  try{ if(typeof window!=='undefined' && typeof window.va==='function') window.va('event',{name:'tab_view',data:{tab:name}}); }catch(e){}
}
// ══════════════════════════════
//  RENDER ENGINE
// ══════════════════════════════
function renderDrugs(){
  var tabs={vp:[],sd:[]};
  var sections={
    ot:{beta:[],antag:[],glucose:[],other:[]},
    cardio:{inotrope:[],antiarr:[],bp:[],beta:[]}
  };

  for(var i=0;i<DRUGS.length;i++){
    var d=DRUGS[i];
    if(d.tab==='ot'){
      var sec=d.section||'other';
      if(!sections.ot[sec]) sections.ot[sec]=[];
      sections.ot[sec].push(d);
    } else if(d.tab==='cardio'){
      var sec2=d.section||'antiarr';
      if(!sections.cardio[sec2]) sections.cardio[sec2]=[];
      sections.cardio[sec2].push(d);
    } else {
      if(!tabs[d.tab]) tabs[d.tab]=[];
      tabs[d.tab].push(d);
    }
  }

  // vp, sd 탭
  ['vp','sd'].forEach(function(tab){
    var el=document.getElementById('tab-'+tab);
    if(!el) return;
    el.innerHTML='';
    tabs[tab].forEach(function(d){ el.appendChild(makeDcCard(d)); });
  });

  // 섹션 렌더 헬퍼 (ot, cardio 공용)
  function renderSections(containerId, secList, secMap){
    var cont=document.getElementById(containerId);
    if(!cont) return;
    cont.innerHTML='';
    secList.forEach(function(s){
      var items=secMap[s.key];
      if(!items||!items.length) return;
      var hdr=document.createElement('div');
      hdr.className='sec-hdr';
      hdr.innerHTML='<div class="sec-bar" style="background:'+s.color+';"></div><span class="sec-lbl">'+s.label+'</span>';
      cont.appendChild(hdr);
      if(s.grid){
        var grid=document.createElement('div');
        grid.className='o-grid';
        grid.id=s.gridId||('grid-'+s.key);
        items.forEach(function(d){ grid.appendChild(d.type==='oc'?makeOcCard(d):makeDcCard(d)); });
        cont.appendChild(grid);
      } else {
        var wrap=document.createElement('div');
        wrap.id='wrap-'+s.key;
        wrap.style.marginBottom='16px';
        items.forEach(function(d){ wrap.appendChild(d.type==='oc'?makeOcCard(d):makeDcCard(d)); });
        cont.appendChild(wrap);
      }
    });
  }

  // ot 탭 섹션
  var otDefs=[
    {key:'beta',    label:'β-차단제', color:'var(--teal)',   grid:false},
    {key:'antag',   label:'길항제',   color:'var(--green)',  grid:true,  gridId:'grid-antag'},
    {key:'glucose', label:'혈당 조절',color:'var(--yellow)', grid:false},
    {key:'other',   label:'기타',     color:'var(--teal)',   grid:true,  gridId:'grid-other'},
  ];
  renderSections('tab-ot', otDefs, sections.ot);

  // 심혈관 탭 섹션
  var cardioDefs=[
    {key:'inotrope', label:'강심 · Rate control', color:'#0891b2', grid:false},
    {key:'antiarr',  label:'항부정맥제',          color:'var(--accent)', grid:true, gridId:'grid-c-antiarr'},
    {key:'beta',     label:'β-차단제',            color:'var(--teal)',   grid:false},
    {key:'bp',       label:'혈압 조절',           color:'var(--red)',    grid:true, gridId:'grid-c-bp'},
  ];
  renderSections('tab-cardio', cardioDefs, sections.cardio);
}


function makeDcCard(d){
  var badges=d.badges||[];
  var bh=badges.map(function(b){return '<span class="bd '+b[0]+'">'+b[1]+'</span>';}).join('');
  var nameKr=d.nameKr?('<div class="dc-namekr">'+d.nameKr+'</div>'):'';
  var div=document.createElement('div');
  div.className='dc';
  div.id=d.id;
  div.innerHTML=
    '<div class="dc-hdr">'
    +'<button class="dc-btn" type="button" onclick="tog(\''+d.id+'\')">'
    +'<div class="dc-l"><div class="dc-bar" style="background:'+d.color+';"></div>'
    +'<div class="dc-txt"><div class="dc-name">'+d.name+'</div>'+nameKr
    +'</div></div>'
    +'<div class="dc-r">'+bh+'<span class="chev">▾</span></div>'
    +'</button>'
    +favStarHtml(d.id)
    +'<button class="use-tog off" type="button" id="tog-'+d.id+'" onclick="togDrug(\''+d.id+'\',event)">'
    +'<div class="use-tog-wrap off" id="togw-'+d.id+'"><div class="use-tog-knob"></div></div>'
    +'</button>'
    +'</div>'
    +'<div class="dc-body">'+d.body+'</div>';
  return div;
}

function makeOcCard(d){
  var div=document.createElement('div');
  div.className='oc';
  div.id=d.id;
  // 이름: 영문만 헤더에, 한글명은 작게
  var nm=d.name||'';
  var mEng=nm.match(/^([A-Za-z0-9\s\-]+)\s*\(([^)]+)\)/);
  var engName=mEng?mEng[1].trim():nm;
  var krName=mEng?mEng[2].trim():'';
  var tag=d.tag||'';
  div.innerHTML=
    '<div class="oc-hdr">'
    +'<button class="oc-hdr-btn" type="button" onclick="tog(\''+d.id+'\')">'
    +'<div class="oc-icon" style="background:'+d.iconBg+';">'+d.icon+'</div>'
    +'<div class="oc-txt"><div class="oc-name">'+engName+(krName?' <span class="oc-namekr">'+krName+'</span>':'')+'</div>'
    +(tag?'<div class="oc-tag">'+tag+'</div>':'')+'</div>'
    +'<span class="chev oc-chev">▾</span>'
    +'</button>'
    +favStarHtml(d.id)
    +'<button class="use-tog off" type="button" id="tog-'+d.id+'" onclick="togDrug(\''+d.id+'\',event)" style="margin-left:auto;flex-shrink:0;">'
    +'<div class="use-tog-wrap off" id="togw-'+d.id+'"><div class="use-tog-knob"></div></div>'
    +'</button>'
    +'</div>'
    +'<div class="oc-collapse"><div class="oc-conc-detail">💉 '+d.conc+'</div>'+d.body+'</div>';
  return div;
}

// ══════════════════════════════
//  TOGGLE CARD OPEN/CLOSE
// ══════════════════════════════
function tog(id){
  document.getElementById(id).classList.toggle('open');
}

// ══════════════════════════════
//  TAB SWITCH
// ══════════════════════════════
// ══════════════════════════════
//  DRUG USE TOGGLE
// ══════════════════════════════
function setTogUI(cid,on){
  var t=document.getElementById('tog-'+cid); if(!t)return;
  t.classList.toggle('on',on); t.classList.toggle('off',!on);
  var w=document.getElementById('togw-'+cid);
  if(w){w.classList.toggle('on',on);w.classList.toggle('off',!on);}
}

function togDrug(cid,e){
  if(e){e.stopPropagation();e.preventDefault();}
  var t=document.getElementById('tog-'+cid); if(!t)return;
  var on=!t.classList.contains('on');
  setTogUI(cid,on);
  var s=activeSess(); if(!s)return;
  s.active=s.active||[];
  if(on){if(s.active.indexOf(cid)<0)s.active.push(cid);}
  else{s.active=s.active.filter(function(x){return x!==cid;});}
  saveSess();
  renderActiveDrugs();
  updActBtn();
}

// ══════════════════════════════
//  ACTIVE DRUGS TAB
// ══════════════════════════════
/* ── v3.19 CardDock: 약물 카드를 다른 영역에 '대여'했다가 원위치로 반납하는 공용 모듈 ──
   원래 자리에 숨김 자리표시자(.card-dock-ph)를 남겨 정확히 같은 위치로 복귀.
   owner별로 관리 → 현재약물(active) 외 다른 화면도 같은 방식으로 확장 가능. */
var CardDock=(function(){
  var docked={};   // owner → [{card, ph, homeId, prevMb}]
  function mount(owner, card, container, gap){
    if(!card || !container || !card.parentNode || card.parentNode===container) return;
    var home=card.parentNode;
    var ph=document.createElement('div');
    ph.className='card-dock-ph'; ph.hidden=true; ph.setAttribute('data-dock-for', card.id);
    home.insertBefore(ph, card);
    var rec={ card:card, ph:ph, homeId:home.id||'', prevMb:card.style.marginBottom };
    if(gap!=null) card.style.marginBottom=gap;
    container.appendChild(card);
    (docked[owner]=docked[owner]||[]).push(rec);
  }
  function release(owner){
    var list=docked[owner]||[];
    for(var i=list.length-1;i>=0;i--){
      var r=list[i];
      if(r.ph.parentNode){ r.ph.parentNode.replaceChild(r.card, r.ph); }
      else { var h=r.homeId&&document.getElementById(r.homeId); if(h) h.appendChild(r.card); }
      r.card.style.marginBottom=r.prevMb;
    }
    docked[owner]=[];
  }
  function ids(owner){ return (docked[owner]||[]).map(function(r){ return r.card.id; }); }
  return { mount:mount, release:release, ids:ids };
})();

/* 현재약물 화면 설정 (id 단일 관리) */
var ACTIVE_DOCK={
  owner:'active', tab:'active',
  containerId:'active-drugs-list', summaryId:'active-summary', labelId:'active-list-label',
  cardGap:'10px',
  emptyHtml:'사용 중인 약물이 없습니다.<br><span style="font-size:12px;">각 약물 카드 우측의 토글을 켜면 여기에 표시됩니다.</span>'
};
function isTabShown(name){ var el=document.getElementById('tab-'+name); return !!el && el.style.display!=='none'; }

/* 현재약물 렌더 — 요약·라벨·빈 안내는 항상 상태와 동기화(v3.19 버그수정),
   카드는 현재약물 탭이 보일 때만 대여 → 기본 목록에선 제자리 유지 + 토글 ON 표시 */
function renderActiveDrugs(){
  var container=document.getElementById(ACTIVE_DOCK.containerId);
  if(!container) return;
  var s=activeSess();
  var act=s?(s.active||[]):[];

  CardDock.release(ACTIVE_DOCK.owner);
  while(container.firstChild) container.removeChild(container.firstChild);

  renderActiveSummary(act);          // 0개면 요약 비움 (기존: 조기 return으로 '1개 주입 중' 잔존)
  renderCustomActiveCards();
  var lbl=document.getElementById(ACTIVE_DOCK.labelId);
  if(lbl) lbl.style.display=act.length?'block':'none';

  var hasCustomActive=(typeof CUSTOM_DRUGS!=='undefined') && CUSTOM_DRUGS.some(function(d){return d.active;});
  if(!act.length && !hasCustomActive){
    var msg=document.createElement('div');
    msg.className='active-empty-msg';
    msg.innerHTML=ACTIVE_DOCK.emptyHtml;
    container.appendChild(msg);
  }

  if(act.length && isTabShown(ACTIVE_DOCK.tab)){
    for(var i=0;i<DRUGS.length;i++){
      if(act.indexOf(DRUGS[i].id)<0) continue;
      CardDock.mount(ACTIVE_DOCK.owner, document.getElementById(DRUGS[i].id), container, ACTIVE_DOCK.cardGap);
    }
  }
  updActBtn();
}

function renderActiveSummary(act){
  var sum=document.getElementById('active-summary');
  if(!sum) return;
  if(!act||!act.length){ sum.innerHTML=''; return; }
  var s=activeSess();
  var pName=(s&&s.name)?s.name:'환자';
  var pWt=(s&&s.weight)?s.weight:bwt();
  var html='<div class="dash-hdr"><div class="dash-pt"><span class="dash-pt-name">'+escH(pName)+'</span><span class="dash-pt-wt">'+pWt+'kg</span></div>'
    +'<div class="dash-count">'+act.length+'개 주입 중</div></div>';
  html+='<div class="dash-grid">';
  for(var i=0;i<DRUGS.length;i++){
    var d=DRUGS[i];
    if(act.indexOf(d.id)<0) continue;
    // 속도 읽기: id에서 prefix 제거 후 -res
    var key=d.id.replace(/^c-/,'').replace(/^oc-/,'');
    var resEl=document.getElementById(key+'-res');
    var rate='—', dose='', doseUnit='';
    if(resEl){
      var numEl=resEl.querySelector('.res-big-num')||resEl.querySelector('.res-rate');
      if(numEl && numEl.textContent && numEl.textContent.indexOf('체중')<0 && numEl.textContent.indexOf('계산')<0 && numEl.textContent.indexOf('대기')<0 && numEl.textContent.indexOf('입력')<0){
        rate=numEl.textContent.trim();
      }
      var di=document.getElementById(key+'-d');
      if(di){
        dose=di.value;
        // 단위: 입력 옆 .tit-unit 텍스트
        var unitEl=di.parentNode?di.parentNode.querySelector('.tit-unit'):null;
        if(unitEl) doseUnit=unitEl.textContent.trim();
      }
    }
    // 고정용량 oc 약물: 속도표에서 선택된 행
    if(rate==='—' && ocSelectedRate[d.id]){
      var sel=ocSelectedRate[d.id];
      rate=(sel.rate||'').replace(/mL\/hr/i,'').trim()||'—';
      dose=sel.dose||'';
      doseUnit='';
    }
    var fixedNoRate=(rate==='—');
    var nm=d.name||d.nameKr||d.id;
    // 영문명만 추출 (괄호 앞)
    var mEng=nm.match(/^([A-Za-z0-9\s\-]+?)\s*\(/);
    if(mEng) nm=mEng[1].trim();
    html+='<div class="dash-card" onclick="scrollToCard(\''+d.id+'\')">'
      +'<div class="dash-bar" style="background:'+(d.color||'#3a5fc8')+';"></div>'
      +'<div class="dash-card-body">'
      +'<div class="dash-dname">'+nm+'</div>'
      +(fixedNoRate
        ? '<div class="dash-rate"><span class="dash-rate-injecting">주입 중</span></div><div class="dash-dose">속도 미설정 · 탭하여 선택</div>'
        : '<div class="dash-rate"><span class="dash-rate-num">'+rate+'</span><span class="dash-rate-unit">mL/hr</span></div>'
          +(dose?'<div class="dash-dose">'+dose+(doseUnit?' '+doseUnit:'')+'</div>':''))
      +'</div></div>';
  }
  html+='</div>';
  sum.innerHTML=html;
}
function toggleRefAcc(btn){
  var body=btn.nextElementSibling;
  var arrow=btn.querySelector('.facc-arrow');
  var open=body.style.maxHeight && body.style.maxHeight!=='0px';
  if(open){ body.style.maxHeight='0px'; if(arrow)arrow.textContent='▾'; }
  else { body.style.maxHeight=body.scrollHeight+'px'; if(arrow)arrow.textContent='▴'; }
}
function scrollToCard(id){
  var c=document.getElementById(id);
  if(c){ c.scrollIntoView({behavior:'smooth',block:'center'}); if(!c.classList.contains('open'))tog(id); }
}

// 고정용량 약물 슬라이더식 (속도 선택)
var ocSelectedRate={};
// 약물별 슬라이더 설정: conc(농도 기준단위/mL), doseUnit, 환산식
var SLIDER_OC={
  'oc-lido':  {min:1, max:4, step:0.5, val:2, unit:'mg/min', conc:4, mode:'massmin'},   // 4mg/mL
  'oc-vera':  {min:0.5, max:5, step:0.5, val:2, unit:'mg/hr', conc:0.1, mode:'masshr'}, // 0.1mg/mL
  'oc-ntg':   {min:5, max:200, step:5, val:10, unit:'mcg/min', conc:100, mode:'mcgmin_on_mcgml'}, // 100mcg/mL
  'oc-nic':   {min:2.5, max:15, step:2.5, val:5, unit:'mg/hr', conc:0.1, mode:'masshr'}, // 0.1mg/mL
  'oc-vaso':  {min:0.01, max:0.04, step:0.01, val:0.02, unit:'u/min', conc:0.2, mode:'umin'} // 0.2u/mL
};
// 슬라이더 값(dose) → mL/hr
function ocSliderRate(drugId, dose){
  var cfg=SLIDER_OC[drugId]; if(!cfg) return 0;
  var conc=ocCustomConc(drugId)||cfg.conc;
  var rate=0;
  if(cfg.mode==='massmin') rate=dose*60/conc;              // mg/min ÷ mg/mL ×60
  else if(cfg.mode==='masshr') rate=dose/conc;             // mg/hr ÷ mg/mL
  else if(cfg.mode==='mcgmin_on_mcgml') rate=dose*60/conc; // mcg/min ÷ mcg/mL ×60
  else if(cfg.mode==='umin') rate=dose*60/conc;            // u/min ÷ u/mL ×60
  return rate;
}
function ocCustomConc(drugId){
  // 커스텀 믹스가 있으면 그 농도 사용 (기준단위/mL)
  var di=document.getElementById('mix-drug-'+drugId);
  var vi=document.getElementById('mix-vol-'+drugId);
  if(di&&vi){
    var d=parseFloat(di.value), v=parseFloat(vi.value);
    if(d>0&&v>0){
      var conc=d/v;
      var cfg=SLIDER_OC[drugId];
      // NTG: mix는 mg, dose는 mcg → mcg/mL로 변환
      if(cfg && cfg.mode==='mcgmin_on_mcgml') conc=conc*1000;
      return conc;
    }
  }
  return 0;
}
function ocFmt(n){ if(n>=100)return Math.round(n); if(n>=10)return Math.round(n*10)/10; return Math.round(n*100)/100; }
function updOcSlider(drugId){
  var cfg=SLIDER_OC[drugId]; if(!cfg) return;
  var sl=document.getElementById(drugId+'-osl');
  if(!sl) return;
  var dose=parseFloat(sl.value);
  var rate=ocSliderRate(drugId, dose);
  var curEl=document.getElementById(drugId+'-ocur');
  var rateEl=document.getElementById(drugId+'-orate');
  if(curEl) curEl.textContent=ocFmt(dose);
  if(rateEl) rateEl.textContent=ocFmt(rate);
  // 슬라이더 채움
  var pct=(dose-cfg.min)/(cfg.max-cfg.min)*100;
  sl.style.background='linear-gradient(90deg,var(--accent) 0%,var(--accent) '+pct+'%,var(--border) '+pct+'%)';
  // 선택 상태 저장 (대시보드용)
  ocSelectedRate[drugId]={dose:ocFmt(dose)+' '+cfg.unit, rate:ocFmt(rate)+' mL/hr'};
  // 대시보드 갱신
  var s=activeSess();
  if(s&&s.active&&s.active.indexOf(drugId)>=0) renderActiveSummary(s.active);
}
// 슬라이더식 본문 HTML 생성
function ocSliderBody(drugId, concLabel, refHtml){
  var cfg=SLIDER_OC[drugId];
  return '<div class="oc-conc-detail">💉 '+concLabel+'</div>'
    +'<div class="dose-control">'
    +'<div class="dose-slider-wrap"><input type="range" class="dose-slider" id="'+drugId+'-osl" min="'+cfg.min+'" max="'+cfg.max+'" step="'+cfg.step+'" value="'+cfg.val+'" oninput="updOcSlider(\''+drugId+'\')"></div>'
    +'<div class="dose-readout"><div class="dose-left"><span class="dose-cur" id="'+drugId+'-ocur">'+cfg.val+'</span><span class="dose-cur-unit">'+cfg.unit+'</span><span class="dose-arrow">→</span></div>'
    +'<div class="dose-rate"><span class="dose-rate-num" id="'+drugId+'-orate">0</span><span class="dose-rate-unit">mL/hr</span></div></div>'
    +'</div>'
    +(refHtml?'<div class="oc-ref">'+refHtml+'</div>':'');
}
function selectVasoRate(dose,rate,rowEl){
  var tb=document.getElementById('vaso-tb');
  var rows=tb.querySelectorAll('tr');
  for(var i=0;i<rows.length;i++) rows[i].classList.remove('oc-row-sel');
  rowEl.classList.add('oc-row-sel');
  ocSelectedRate['c-vaso']={dose:dose+' u/min', rate:rate+' mL/hr'};
  var s=activeSess();
  if(s&&s.active&&s.active.indexOf('c-vaso')>=0) renderActiveSummary(s.active);
}
function selectOcRate(drugId,rowEl){
  var tbody=rowEl.parentNode;
  var rows=tbody.querySelectorAll('tr');
  for(var i=0;i<rows.length;i++) rows[i].classList.remove('oc-row-sel');
  rowEl.classList.add('oc-row-sel');
  var doseCell=rowEl.cells[0]?rowEl.cells[0].textContent.trim():'';
  var rateCell=rowEl.querySelector('.rate-cell');
  var rateTxt=rateCell?rateCell.textContent.trim():'';
  ocSelectedRate[drugId]={dose:doseCell, rate:rateTxt};
  if(typeof renderActiveDrugs==='function'){
    var s=activeSess();
    if(s&&s.active&&s.active.indexOf(drugId)>=0) renderActiveSummary(s.active);
  }
}
function bindOcRateRows(){
  // 슬라이더 초기화
  for(var did in SLIDER_OC){ if(SLIDER_OC.hasOwnProperty(did)) updOcSlider(did); }
  // 남은 속도표(있으면) 행 바인딩
  var tbls=document.querySelectorAll('[id$="-rate-tbl"]');
  for(var t=0;t<tbls.length;t++){
    var tbl=tbls[t];
    var drugId=tbl.id.replace('-rate-tbl','');
    var rows=tbl.querySelectorAll('tr[data-dose]');
    for(var r=0;r<rows.length;r++){
      (function(row,did){ row.style.cursor='pointer'; row.onclick=function(){selectOcRate(did,row);}; })(rows[r],drugId);
    }
  }
}


function updActBtn(){
  var s=activeSess(); var cnt=s&&s.active?s.active.length:0;
  var cntEl=document.getElementById('pt-active-cnt');
  if(cntEl) cntEl.textContent=cnt>0?cnt:'';
  var btn=document.getElementById('pt-active-btn');
  if(btn) btn.classList.toggle('has-drugs',cnt>0);
}

// ══════════════════════════════
//  SESSIONS
// ══════════════════════════════
var SESSIONS=[],ACTIVE_SID=null;
var PT_COL=['#2563eb','#16a34a','#ea580c','#7c3aed','#0891b2','#ca8a04'];
function genId(){return Math.random().toString(36).substr(2,8);}
function findSess(id){for(var i=0;i<SESSIONS.length;i++)if(SESSIONS[i].id===id)return SESSIONS[i];return null;}
function activeSess(){return findSess(ACTIVE_SID)||SESSIONS[0]||null;}
function escH(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}

function saveSess(){
  try{localStorage.setItem('icu_sess',JSON.stringify(SESSIONS));}catch(e){}
  try{localStorage.setItem('icu_asid',ACTIVE_SID||'');}catch(e){}
}
function loadSess(){
  try{var s=localStorage.getItem('icu_sess');if(s)SESSIONS=JSON.parse(s);}catch(e){}
  try{var a=localStorage.getItem('icu_asid');if(a)ACTIVE_SID=a;}catch(e){}
}

/* ── 환자별 상태 정의 (단일 소스) ──
   inputs : 환자마다 따로 저장·복원되는 숫자 입력 전체
   extra  : 숫자 입력이 아닌 환자값 (hidden·select) — setter가 있으면 복원 후 호출해 버튼 표시까지 맞춤
   vars   : 전역 변수에 든 환자값 — get/set 함수 이름, 기본값
   전환 규칙: ① 모든 환자값을 기본값으로 비움 → ② 그 환자에 저장된 값만 덮어씀 → ③ 바뀐 입력만 다시 계산 */
var PATIENT_STATE = {
  inputs:'input[type="number"][id],input[type="range"][id]',
  extra:[ {id:'crcl-sex', setter:'setCrclSex', def:'M'}, {id:'na-sex'}, {id:'na-fluid'}, {id:'abg-chron'}, {id:'fluid-humid'} ],   /* hidden은 value가 기본값까지 바꾸므로 def 명시 */
  vars:[ {key:'$ibwSex', get:function(){ return typeof ibwSex!=='undefined'?ibwSex:null; }, setter:'setSex', def:'male'} ],
  /* 환자 측정값(검사·활력·환기·키) — 저장값 없으면 '예시값'이 아니라 빈칸 (예시값으로 계산된 결과가 새 환자 것처럼 보이지 않게).
     약물 희석·처방 설정값(mix-*, *-d, CRRT 처방 등)은 기존 기본값 유지 */
  blankOnNew:[ 'na-cur','na-target','cca-','crcl-age','crcl-scr','osm-','k-cur','mg-cur','phos-cur',
               'abg-','vs-','vent-','v2-','ibw-height','crrt-hct','crrt-k','crrt-p','crrt-postica','crrt-sysica','crrt-totalca',
               'fluid-temp','fluid-tv','fluid-rr' ]
};
function blankOnNew(id){ return PATIENT_STATE.blankOnNew.some(function(p){ return p.slice(-1)==='-' ? id.indexOf(p)===0 : id===p; }); }
/* 순수 함수(테스트 대상): 저장값 있으면 저장값, 없으면 기본값 */
var SESS_READY=false;   /* 부팅 완료 후 true — 그 뒤의 환자 전환에서만 입력 재계산 신호를 보냄 */
function restoreValue(saved, key, def){ return (saved && Object.prototype.hasOwnProperty.call(saved,key) && saved[key]!=null) ? String(saved[key]) : String(def==null?'':def); }
function defaultOfEl(el){
  var ex=PATIENT_STATE.extra.filter(function(x){ return x.id===el.id && 'def' in x; })[0]; if(ex) return ex.def;
  if(el.tagName==='INPUT' && el.type==='number' && blankOnNew(el.id)) return '';
  if(el.tagName==='SELECT'){ for(var i=0;i<el.options.length;i++) if(el.options[i].defaultSelected) return el.options[i].value; return el.options.length?el.options[0].value:''; }
  return el.defaultValue;
}
function patientEls(){
  var list=Array.prototype.slice.call(document.querySelectorAll(PATIENT_STATE.inputs));
  PATIENT_STATE.extra.forEach(function(x){ var el=document.getElementById(x.id); if(el) list.push(el); });
  return list.filter(function(el){ return el.id && el.id!=='bwt'; });
}
function snapSession(){
  var s=activeSess();if(!s)return;
  var ne=document.getElementById('ptName');
  var be=document.getElementById('bwt');
  if(ne)s.name=ne.value.trim()||s.name;
  if(be)s.weight=parseFloat(be.value)||s.weight;
  s.doses=s.doses||{};
  patientEls().forEach(function(el){ s.doses[el.id]=el.value; });
  PATIENT_STATE.vars.forEach(function(v){ var x=v.get(); if(x!=null) s.doses[v.key]=x; });
  s.active=s.active||[];
  var togs=document.querySelectorAll('[id^="tog-"]');
  s.active=[];
  for(var i=0;i<togs.length;i++)if(togs[i].classList.contains('on'))s.active.push(togs[i].id.replace('tog-',''));
}

function restoreCards(){
  CardDock.release(ACTIVE_DOCK.owner);
  var c=document.getElementById(ACTIVE_DOCK.containerId);
  if(c) while(c.firstChild) c.removeChild(c.firstChild);
}


function applySession(sid){
  var s=findSess(sid);if(!s)return;
  ACTIVE_SID=sid;
  restoreCards();
  var ne=document.getElementById('ptName');var be=document.getElementById('bwt');
  if(ne)ne.value=s.name;
  if(be)be.value=s.weight;
  /* ①+② 비우고 → 이 환자 저장값만 복원 (예전: 저장값만 덮어써서 새 환자에 이전 환자 값이 남음) */
  var changedEls=[];
  patientEls().forEach(function(el){
    var v=restoreValue(s.doses, el.id, defaultOfEl(el));
    if(el.value!==v){ el.value=v; changedEls.push(el); }
  });
  PATIENT_STATE.vars.forEach(function(v){ var x=restoreValue(s.doses, v.key, v.def); if(typeof window[v.setter]==='function') try{ window[v.setter](x); }catch(e){} });
  var slPairs=[['norepi-d','norepi-sl'],['epi-d','epi-sl'],['dobu-d','dobu-sl'],['dopa-d','dopa-sl'],
    ['esmo-d','esmo-sl'],['dex-d','dex-sl'],['midaz-d','midaz-sl'],['ultiva-d','ultiva-sl'],
    ['bec-d','bec-sl'],['lasix-d','lasix-sl'],['prop-d','prop-sl'],['pento-d','pento-sl'],['fent-d','fent-sl']];
  var pairs=(typeof sliders!=='undefined' && sliders.length)?sliders:slPairs;  // v3.20: 부트 sliders 단일 목록 우선
  for(var i=0;i<pairs.length;i++)syncSlider(pairs[i][0],pairs[i][1]);
  var allTogs=document.querySelectorAll('[id^="tog-"]');
  for(var i=0;i<allTogs.length;i++){
    var cid=allTogs[i].id.replace('tog-','');
    setTogUI(cid,s.active&&s.active.indexOf(cid)>=0);
  }
  /* ③ 값이 바뀐 입력만 다시 계산 (비워진 입력은 각 계산기가 결과를 지움) */
  PATIENT_STATE.extra.forEach(function(x){ var el=document.getElementById(x.id); if(el && x.setter && typeof window[x.setter]==='function') try{ window[x.setter](el.value); }catch(e){} });
  /* 슬라이더(range)는 숫자 입력의 거울 → 재계산 신호에서 제외 (빈 숫자칸을 슬라이더 기본값으로 덮어쓰지 않게) */
  if(!SESS_READY) return;   /* 부팅 중: 뒤쪽 모듈(CRRT 등)이 아직 정의 전 → 부팅 루틴의 updateAll·init이 계산 */
  changedEls.forEach(function(el){ if(el.type==='range') return; try{ el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true})); }catch(e){} });
}

function renderSessBar(){
  var bar=document.getElementById('session-bar');if(!bar)return;
  var h='';
  for(var i=0;i<SESSIONS.length;i++){
    var s=SESSIONS[i],isA=s.id===ACTIVE_SID,col=PT_COL[i%PT_COL.length];
    h+='<button class="pt-chip'+(isA?' active':'')+'" type="button" onclick="switchSess(\''+s.id+'\')">'
      +'<span style="width:7px;height:7px;border-radius:50%;background:'+col+';display:inline-block;"></span>'
      +'<span style="font-weight:700;color:'+(isA?col:'var(--text)')+';">'+escH(s.name)+'</span>'
      +'<span style="font-family:var(--mono);font-size:11px;color:var(--muted);">'+s.weight+'kg</span>';
    if(SESSIONS.length>1)h+='<span onclick="delSess(event,\''+s.id+'\')" style="font-size:16px;line-height:1;color:var(--muted2);margin-left:2px;">×</span>';
    h+='</button>';
  }
  h+='<button class="pt-add-btn" type="button" onclick="openAddModal()">＋ 환자 추가</button>';
  bar.innerHTML=h;
}

function switchSess(sid){
  snapSession();applySession(sid);renderSessBar();saveSess();updateAll();renderActiveDrugs();
}
function delSess(e,sid){
  e.stopPropagation();if(SESSIONS.length<=1)return;
  snapSession();
  SESSIONS=SESSIONS.filter(function(s){return s.id!==sid;});
  if(ACTIVE_SID===sid)ACTIVE_SID=SESSIONS[0].id;
  applySession(ACTIVE_SID);renderSessBar();saveSess();updateAll();renderActiveDrugs();
}

function openAddModal(){
  snapSession();
  var ov=document.createElement('div');
  ov.id='pt-modal';
  ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;display:flex;align-items:center;justify-content:center;';
  ov.innerHTML='<div style="background:var(--surface);border-radius:14px;padding:24px;width:280px;box-shadow:0 8px 32px rgba(0,0,0,.2);">'
    +'<div style="font-size:16px;font-weight:700;margin-bottom:16px;color:var(--text);">새 환자 추가</div>'
    +'<div style="margin-bottom:10px;"><div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px;">환자명</div>'
    +'<input id="m-name" type="text" inputmode="text" placeholder="홍길동" style="width:100%;padding:9px 12px;border:1.5px solid var(--border);border-radius:8px;font-size:15px;background:var(--surface2);color:var(--text);box-sizing:border-box;outline:none;"></div>'
    +'<div style="margin-bottom:16px;"><div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px;">체중 (kg)</div>'
    +'<input id="m-wt" type="number" inputmode="decimal" placeholder="60" style="width:100%;padding:9px 12px;border:1.5px solid var(--border);border-radius:8px;font-size:15px;font-family:var(--mono);background:var(--surface2);color:var(--text);box-sizing:border-box;outline:none;"></div>'
    +'<div style="display:flex;gap:8px;">'
    +'<button type="button" onclick="closeModal()" style="flex:1;padding:9px;border-radius:8px;background:var(--surface2);border:1px solid var(--border);font-size:13px;font-weight:700;color:var(--muted);cursor:pointer;">취소</button>'
    +'<button type="button" onclick="confirmAdd()" style="flex:1;padding:9px;border-radius:8px;background:var(--accent);border:none;font-size:13px;font-weight:700;color:#fff;cursor:pointer;">추가</button>'
    +'</div></div>';
  document.body.appendChild(ov);
  setTimeout(function(){var el=document.getElementById('m-name');if(el)el.focus();},80);
}
function closeModal(){var m=document.getElementById('pt-modal');if(m)document.body.removeChild(m);}
function confirmAdd(){
  var n=((document.getElementById('m-name')||{}).value||'').trim()||('환자'+(SESSIONS.length+1));
  var w=parseFloat(((document.getElementById('m-wt')||{}).value)||60)||60;
  closeModal();
  var sid=genId();
  SESSIONS.push({id:sid,name:n,weight:w,active:[],doses:{}});
  applySession(sid);renderSessBar();saveSess();updateAll();renderActiveDrugs();
}

/* ============================================================
   v3.8 커스텀 약물 — 즐겨찾기(fav) + 현재약물 토글(active)
   v3.7(단위 전체조합) 기반 가산. 검증약물 DOM이동 로직 무손상.
   커스텀 active 카드는 active 탭에 독립 렌더(innerHTML 충돌 회피).
   ============================================================ */
var CUSTOM_DRUGS = [];
var CUSTOM_KEY = 'icu_custom_drugs';

function saveCustomDrugs(){ try{localStorage.setItem(CUSTOM_KEY,JSON.stringify(CUSTOM_DRUGS));}catch(e){} }
function loadCustomDrugs(){ try{var s=localStorage.getItem(CUSTOM_KEY);if(s)CUSTOM_DRUGS=JSON.parse(s);}catch(e){} }

function cdDoseUnits(amountUnit){
  if(amountUnit==='unit'){
    return [['unitkghr','U/kg/hr'],['unithr','U/hr'],['unitmin','U/min'],['mlhr','mL/hr']];
  }
  if(amountUnit==='meq'||amountUnit==='mEq'){
    return [['mlhr','mL/hr']];
  }
  return [['mcgkgmin','mcg/kg/min'],['mcgkghr','mcg/kg/hr'],['mgkgmin','mg/kg/min'],['mgkghr','mg/kg/hr'],
          ['mcgmin','mcg/min'],['mcghr','mcg/hr'],['mgmin','mg/min'],['mghr','mg/hr'],['mlhr','mL/hr']];
}

function toggleCustomForm(){
  var f=document.getElementById('custom-form'); if(!f)return;
  f.style.display=(f.style.display==='block')?'none':'block';
}

function addCustomDrug(){
  var name=((document.getElementById('cd-name')||{}).value||'').trim();
  var amount=parseFloat((document.getElementById('cd-amount')||{}).value)||0;
  var unit=(document.getElementById('cd-unit')||{}).value||'mg';
  var volume=parseFloat((document.getElementById('cd-volume')||{}).value)||0;
  if(!name){ alert('약물명을 입력하세요.'); return; }
  if(amount<=0){ alert('약물량을 입력하세요.'); return; }
  if(volume<=0){ alert('총 용량(mL)을 입력하세요.'); return; }
  var defUnit = cdDoseUnits(unit)[0][0];
  var d={ id:'custom-'+genId(), name:escH(name), amount:amount, amountUnit:unit,
          volume:volume, doseUnit:defUnit, dose:5, fav:false, active:false, createdAt:Date.now() };
  CUSTOM_DRUGS.push(d);
  saveCustomDrugs(); renderCustomDrugs();
  document.getElementById('cd-name').value='';
  document.getElementById('cd-amount').value='';
  document.getElementById('cd-volume').value='';
  document.getElementById('custom-form').style.display='none';
}

function delCustomDrug(id){
  if(!confirm('이 커스텀 약물을 삭제할까요?')) return;
  CUSTOM_DRUGS=CUSTOM_DRUGS.filter(function(d){return d.id!==id;});
  saveCustomDrugs(); renderCustomDrugs(); renderActiveDrugs();
}

function changeCustomUnit(id){
  var sel=document.getElementById('cunit-'+id); if(!sel)return;
  for(var i=0;i<CUSTOM_DRUGS.length;i++) if(CUSTOM_DRUGS[i].id===id){ CUSTOM_DRUGS[i].doseUnit=sel.value; break; }
  saveCustomDrugs(); calcCustomDrug(id);
  if(cdFind(id) && cdFind(id).active) renderActiveDrugs();
}

// 즐겨찾기 토글
function toggleCustomFav(id){
  var d=cdFind(id); if(!d)return;
  d.fav=!d.fav; saveCustomDrugs(); renderCustomDrugs();
}

// 현재약물 토글
function toggleCustomActive(id){
  var d=cdFind(id); if(!d)return;
  d.active=!d.active; saveCustomDrugs();
  renderCustomDrugs(); renderActiveDrugs();
  if(typeof updActBtn==='function') updActBtn();
}

function cdFind(id){
  for(var i=0;i<CUSTOM_DRUGS.length;i++) if(CUSTOM_DRUGS[i].id===id) return CUSTOM_DRUGS[i];
  return null;
}

// 농도(base/mL) — ucDrugToBase 공유
function cdConcBase(d){
  var db=ucDrugToBase(d.amount, (d.amountUnit==='mEq')?'meq':d.amountUnit);
  return d.volume>0 ? db.v/d.volume : 0;
}
function cdBaseLabel(d){
  var db=ucDrugToBase(d.amount,(d.amountUnit==='mEq')?'meq':d.amountUnit);
  return db.base;
}

// mL/hr 산출 (계산기/active 공용)
function cdRateMlhr(d){
  var concBase=cdConcBase(d);
  if(d.doseUnit==='mlhr') return d.dose; // mL/hr 직접
  var pd=ucParseDose(d.doseUnit);
  var w=bwt();
  var dpm=d.dose;
  if(pd.fam==='mass' && pd.massUnit==='mcg') dpm=dpm/1000;
  if(!pd.perMin) dpm=dpm/60;
  if(pd.perKg) dpm=dpm*w;
  return concBase>0 ? (dpm*60)/concBase : 0;
}

function calcCustomDrug(id){
  var d=cdFind(id); if(!d) return;
  var inp=document.getElementById('cdose-'+id);
  if(inp){ d.dose=parseFloat(inp.value)||0; saveCustomDrugs(); }
  var out=document.getElementById('cres-'+id);
  var concBase=cdConcBase(d);
  var base=cdBaseLabel(d);
  if(out){
    var html='';
    if(d.doseUnit==='mlhr'){
      var perHr = d.dose*concBase;
      var lbl = base==='mg'?'mg/hr':(base==='unit'?'U/hr':'mEq/hr');
      var sub = base==='mg'? ' ('+ucFmt(perHr*1000)+' mcg/hr)':'';
      html='<span class="cres-num">'+ucFmt(perHr)+'</span> <span class="cres-unit">'+lbl+'</span>'
         +'<div class="cres-sub">'+d.dose+' mL/hr'+sub+'</div>';
    } else {
      var rate=cdRateMlhr(d);
      var pd=ucParseDose(d.doseUnit);
      var kgNote = pd.perKg ? ' × '+bwt()+'kg' : '';
      html='<span class="cres-num">'+ucFmt(rate)+'</span> <span class="cres-unit">mL/hr</span>'
         +'<div class="cres-sub">'+d.dose+' '+ucUnitLabel(d.doseUnit)+kgNote+'</div>'
         +'<div class="cres-gtt">매크로 '+ucFmt(rate*20/60)+' · 마이크로 '+ucFmt(rate)+' gtt/min</div>';
    }
    out.innerHTML=html;
  }
  // active 표시 중이면 대시보드도 갱신
  if(d.active && typeof renderActiveDrugs==='function') renderActiveDrugs();
}

function renderCustomDrugs(){
  var c=document.getElementById('custom-drug-list'); if(!c)return;
  if(CUSTOM_DRUGS.length===0){
    c.innerHTML='<div class="custom-empty">저장된 커스텀 약물이 없습니다. 위 버튼으로 추가하세요.</div>';
    return;
  }
  // 즐겨찾기 우선 정렬 (원본 순서 유지하며 fav만 위로)
  var sorted=CUSTOM_DRUGS.slice().sort(function(a,b){
    if(a.fav===b.fav) return a.createdAt-b.createdAt;
    return a.fav?-1:1;
  });
  var h='';
  for(var i=0;i<sorted.length;i++){
    var d=sorted[i];
    var concBase=cdConcBase(d);
    var base=cdBaseLabel(d);
    var concUnit = base==='mg'?'mg/mL':(base==='unit'?'U/mL':'mEq/mL');
    var concSub = base==='mg'? ' <span class="custom-conc-sub">('+ucFmt(concBase*1000)+' mcg/mL)</span>':'';
    var units=cdDoseUnits(d.amountUnit);
    var opts='';
    for(var u=0;u<units.length;u++){
      opts+='<option value="'+units[u][0]+'"'+(d.doseUnit===units[u][0]?' selected':'')+'>'+units[u][1]+'</option>';
    }
    h+='<div class="custom-card'+(d.active?' custom-card-active':'')+'">'
      +'<div class="custom-head">'
      +'<span class="custom-badge">커스텀</span>'
      +'<span class="custom-name">🧪 '+d.name+'</span>'
      +'<button class="custom-fav'+(d.fav?' on':'')+'" type="button" onclick="toggleCustomFav(\''+d.id+'\')" title="즐겨찾기">'+(d.fav?'★':'☆')+'</button>'
      +'<button class="custom-del" type="button" onclick="delCustomDrug(\''+d.id+'\')" title="삭제">🗑</button></div>'
      +'<div class="custom-conc">'+d.amount+' '+d.amountUnit+' / '+d.volume+' mL = <b>'+ucFmt(concBase)+'</b> '+concUnit+concSub+'</div>'
      +'<div class="custom-dose-row">'
      +'<input type="number" id="cdose-'+d.id+'" value="'+d.dose+'" min="0" step="any" inputmode="decimal" oninput="calcCustomDrug(\''+d.id+'\')">'
      +'<select id="cunit-'+d.id+'" class="custom-unit-sel" onchange="changeCustomUnit(\''+d.id+'\')">'+opts+'</select>'
      +'</div>'
      +'<div class="custom-result" id="cres-'+d.id+'"></div>'
      +'<button class="custom-active-btn'+(d.active?' on':'')+'" type="button" onclick="toggleCustomActive(\''+d.id+'\')">'
      +(d.active?'✓ 현재 약물에 표시 중 (탭하여 해제)':'＋ 현재 약물로 추가')+'</button>'
      +'<div class="custom-warn">⚠️ 사용자 입력값 · 농도·용량 미검증. 투여 전 처방·라벨 재확인.</div>'
      +'</div>';
  }
  c.innerHTML=h;
  for(var j=0;j<sorted.length;j++) calcCustomDrug(sorted[j].id);
}

// active 탭에 커스텀 약물 대시보드 카드 추가 (renderActiveDrugs에서 호출)
function renderCustomActiveCards(){
  var sum=document.getElementById('active-summary');
  if(!sum) return;
  // 기존 커스텀 active 영역 제거
  var old=document.getElementById('custom-active-dash');
  if(old) old.parentNode.removeChild(old);
  var actCustom=CUSTOM_DRUGS.filter(function(d){return d.active;});
  if(!actCustom.length) return;
  var wrap=document.createElement('div');
  wrap.id='custom-active-dash';
  var html='<div class="dash-custom-hdr">커스텀 약물 <span class="dash-custom-cnt">'+actCustom.length+'</span></div>';
  html+='<div class="dash-grid">';
  for(var i=0;i<actCustom.length;i++){
    var d=actCustom[i];
    var rate=cdRateMlhr(d);
    var doseTxt = d.doseUnit==='mlhr' ? (d.dose+' mL/hr 입력') : (d.dose+' '+ucUnitLabel(d.doseUnit));
    html+='<div class="dash-card dash-card-custom" onclick="switchTab(\'calc\',null)">'
      +'<div class="dash-bar" style="background:#9ca3af;"></div>'
      +'<div class="dash-card-body">'
      +'<div class="dash-dname">🧪 '+d.name+' <span class="dash-custom-tag">커스텀</span></div>'
      +'<div class="dash-rate"><span class="dash-rate-num">'+ucFmt(rate)+'</span><span class="dash-rate-unit">mL/hr</span></div>'
      +'<div class="dash-dose">'+doseTxt+' · 미검증</div>'
      +'</div></div>';
  }
  html+='</div>';
  wrap.innerHTML=html;
  sum.appendChild(wrap);
}

/* ============================================================
   v3.9 통합 즐겨찾기 (검증약물 + 커스텀)
   검증약물=바로가기(복제 안함, ID충돌 회피), 전역 저장. 무손상 가산.
   ============================================================ */
var FAV_DRUGS = [];
var FAV_KEY = 'icu_favorites';

function saveFav(){ try{localStorage.setItem(FAV_KEY,JSON.stringify(FAV_DRUGS));}catch(e){} }
function loadFav(){ try{var s=localStorage.getItem(FAV_KEY);if(s)FAV_DRUGS=JSON.parse(s);}catch(e){} }
function isFav(id){ return FAV_DRUGS.indexOf(id)>=0; }

// 검증약물 즐겨찾기 토글 (카드 헤더 별표)
function toggleFav(id,e){
  if(e){ e.stopPropagation(); e.preventDefault(); }
  var i=FAV_DRUGS.indexOf(id);
  if(i>=0) FAV_DRUGS.splice(i,1);
  else FAV_DRUGS.push(id);
  saveFav();
  // 별표 UI 갱신 (해당 카드들)
  var stars=document.querySelectorAll('[data-fav-id="'+id+'"]');
  for(var k=0;k<stars.length;k++){
    if(isFav(id)){ stars[k].classList.add('on'); stars[k].textContent='★'; }
    else{ stars[k].classList.remove('on'); stars[k].textContent='☆'; }
  }
}

// 검증약물 현재 속도 읽기 (renderActiveSummary 로직 재사용)
function getDrugRate(id){
  var key=id.replace(/^c-/,'').replace(/^oc-/,'');
  var resEl=document.getElementById(key+'-res');
  if(resEl){
    var numEl=resEl.querySelector('.res-big-num')||resEl.querySelector('.res-rate');
    if(numEl && numEl.textContent && numEl.textContent.indexOf('체중')<0 && numEl.textContent.indexOf('계산')<0 && numEl.textContent.indexOf('대기')<0 && numEl.textContent.indexOf('입력')<0){
      return numEl.textContent.trim();
    }
  }
  if(typeof ocSelectedRate!=='undefined' && ocSelectedRate[id]){
    var sel=ocSelectedRate[id];
    return (sel.rate||'').replace(/mL\/hr/i,'').trim()||'—';
  }
  return '—';
}

// 검증약물 객체 찾기
function favFindDrug(id){
  for(var i=0;i<DRUGS.length;i++) if(DRUGS[i].id===id) return DRUGS[i];
  return null;
}

// 즐겨찾기 탭 렌더
function favReturnCards(){
  var c=document.getElementById('fav-list'); if(!c) return;
  var moved=Array.prototype.slice.call(c.querySelectorAll('[data-fav-orig-parent]'));
  for(var i=0;i<moved.length;i++){
    var card=moved[i];
    var pid=card.getAttribute('data-fav-orig-parent');
    var oidx=parseInt(card.getAttribute('data-fav-orig-index')||'0',10);
    var par=document.getElementById(pid);
    if(par){
      var children=Array.prototype.slice.call(par.children);
      var ref=null;
      for(var j=0;j<children.length;j++){
        var ci=parseInt(children[j].getAttribute('data-orig-index')||'-1',10);
        if(ci>=0 && ci>oidx){ref=children[j];break;}
      }
      if(ref) par.insertBefore(card,ref);
      else par.appendChild(card);
    }
    card.removeAttribute('data-fav-orig-parent');
    card.removeAttribute('data-fav-orig-index');
    card.style.marginBottom='';
    card.style.width='';
  }
}

function renderFavTab(){
  var c=document.getElementById('fav-list'); if(!c) return;
  // 1) 기존 이동 카드 복귀
  favReturnCards();
  // 커스텀 재생성 영역/안내문구 제거
  var extras=c.querySelectorAll('.fav-extra');
  for(var i=0;i<extras.length;i++) extras[i].parentNode.removeChild(extras[i]);

  var favCustom=(typeof CUSTOM_DRUGS!=='undefined')?CUSTOM_DRUGS.filter(function(d){return d.fav;}):[];
  var validFav=FAV_DRUGS.filter(function(id){return favFindDrug(id);});

  if(!validFav.length && !favCustom.length){
    var empty=document.createElement('div');
    empty.className='fav-empty fav-extra';
    empty.innerHTML='⭐ 즐겨찾기한 약물이 없습니다.<br><span>각 약물 카드의 별표(☆)를 누르면 여기에 모입니다.</span>';
    c.appendChild(empty);
    return;
  }

  // 2) 검증약물 실제 카드 이동 (DRUGS 순서)
  for(var i=0;i<DRUGS.length;i++){
    var d=DRUGS[i];
    if(FAV_DRUGS.indexOf(d.id)<0) continue;
    var card=document.getElementById(d.id);
    if(!card) continue;
    // 이미 fav-list에 있으면(다른 이유로) 건너뜀
    var par=card.parentNode;
    var parId='';
    var cur=par;
    for(var dd=0;dd<4;dd++){
      if(!cur) break;
      if(cur.id&&cur.id!=='tab-fav'){parId=cur.id;break;}
      cur=cur.parentNode;
    }
    // 부모 내 인덱스 저장 + 형제 마킹
    var origIdx=0;
    var siblings=par?Array.prototype.slice.call(par.children):[];
    for(var j=0;j<siblings.length;j++){ if(siblings[j]===card){origIdx=j;break;} }
    for(var j=0;j<siblings.length;j++){
      if(!siblings[j].getAttribute('data-orig-index')){
        siblings[j].setAttribute('data-orig-index', String(j));
      }
    }
    card.setAttribute('data-fav-orig-parent', parId||'tab-vp');
    card.setAttribute('data-fav-orig-index', String(origIdx));
    card.style.marginBottom='10px';
    c.appendChild(card);
  }

  // 3) 커스텀 약물 카드 — 즐겨찾기 탭 전용 컨테이너에 재생성
  if(favCustom.length){
    var cwrap=document.createElement('div');
    cwrap.className='fav-extra';
    cwrap.id='fav-custom-list';
    c.appendChild(cwrap);
    renderFavCustomCards();
  }
}

// 즐겨찾기 탭 내 커스텀 카드 (계산기탭 카드와 동일 형식, id 충돌 회피용 prefix)
function renderFavCustomCards(){
  var w=document.getElementById('fav-custom-list'); if(!w) return;
  var favCustom=CUSTOM_DRUGS.filter(function(d){return d.fav;});
  var h='';
  for(var i=0;i<favCustom.length;i++){
    var d=favCustom[i];
    var concBase=cdConcBase(d);
    var base=cdBaseLabel(d);
    var concUnit = base==='mg'?'mg/mL':(base==='unit'?'U/mL':'mEq/mL');
    var concSub = base==='mg'? ' <span class="custom-conc-sub">('+ucFmt(concBase*1000)+' mcg/mL)</span>':'';
    var units=cdDoseUnits(d.amountUnit);
    var opts='';
    for(var u=0;u<units.length;u++){
      opts+='<option value="'+units[u][0]+'"'+(d.doseUnit===units[u][0]?' selected':'')+'>'+units[u][1]+'</option>';
    }
    h+='<div class="custom-card">'
      +'<div class="custom-head">'
      +'<span class="custom-badge">커스텀</span>'
      +'<span class="custom-name">🧪 '+d.name+'</span>'
      +'<button class="custom-fav on" type="button" onclick="toggleCustomFav(\''+d.id+'\')" title="즐겨찾기">★</button>'
      +'</div>'
      +'<div class="custom-conc">'+d.amount+' '+d.amountUnit+' / '+d.volume+' mL = <b>'+ucFmt(concBase)+'</b> '+concUnit+concSub+'</div>'
      +'<div class="custom-dose-row">'
      +'<input type="number" id="fcdose-'+d.id+'" value="'+d.dose+'" min="0" step="any" inputmode="decimal" oninput="calcFavCustom(\''+d.id+'\')">'
      +'<select id="fcunit-'+d.id+'" class="custom-unit-sel" onchange="changeFavCustomUnit(\''+d.id+'\')">'+opts+'</select>'
      +'</div>'
      +'<div class="custom-result" id="fcres-'+d.id+'"></div>'
      +'<div class="custom-warn">⚠️ 사용자 입력값 · 농도·용량 미검증. 투여 전 처방·라벨 재확인.</div>'
      +'</div>';
  }
  w.innerHTML=h;
  for(var j=0;j<favCustom.length;j++) calcFavCustom(favCustom[j].id);
}

// 즐겨찾기 탭 커스텀 계산 (계산기탭과 값 동기화)
function calcFavCustom(id){
  var d=cdFind(id); if(!d) return;
  var inp=document.getElementById('fcdose-'+id);
  if(inp){ d.dose=parseFloat(inp.value)||0; saveCustomDrugs(); }
  var out=document.getElementById('fcres-'+id);
  if(out){
    var concBase=cdConcBase(d), base=cdBaseLabel(d);
    var html='';
    if(d.doseUnit==='mlhr'){
      var perHr=d.dose*concBase;
      var lbl=base==='mg'?'mg/hr':(base==='unit'?'U/hr':'mEq/hr');
      var sub=base==='mg'?' ('+ucFmt(perHr*1000)+' mcg/hr)':'';
      html='<span class="cres-num">'+ucFmt(perHr)+'</span> <span class="cres-unit">'+lbl+'</span><div class="cres-sub">'+d.dose+' mL/hr'+sub+'</div>';
    } else {
      var rate=cdRateMlhr(d);
      var pd=ucParseDose(d.doseUnit);
      var kg=pd.perKg?' × '+bwt()+'kg':'';
      html='<span class="cres-num">'+ucFmt(rate)+'</span> <span class="cres-unit">mL/hr</span><div class="cres-sub">'+d.dose+' '+ucUnitLabel(d.doseUnit)+kg+'</div><div class="cres-gtt">매크로 '+ucFmt(rate*20/60)+' · 마이크로 '+ucFmt(rate)+' gtt/min</div>';
    }
    out.innerHTML=html;
  }
  // 계산기탭 동일 약물 입력도 동기화
  var mainInp=document.getElementById('cdose-'+id);
  if(mainInp && mainInp.value!=String(d.dose)) mainInp.value=d.dose;
}
function changeFavCustomUnit(id){
  var sel=document.getElementById('fcunit-'+id); if(!sel)return;
  var d=cdFind(id); if(d){ d.doseUnit=sel.value; saveCustomDrugs(); }
  calcFavCustom(id);
}

// 검증약물 카드 헤더용 별표 HTML
function favStarHtml(id){
  return '<button class="dc-fav'+(isFav(id)?' on':'')+'" type="button" data-fav-id="'+id+'" onclick="toggleFav(\''+id+'\',event)" title="즐겨찾기">'+(isFav(id)?'★':'☆')+'</button>';
}


/* ============================================================
   v3.11 영양 요구량 (열량·단백) — 수액탭
   ASPEN 2022 / ESPEN 2023. 예측식 부정확성 경고 포함.
   calcIBW(기존) 재사용. additive 무손상.
   ============================================================ */
var NUTRITION = {
  // 열량 kcal/kg/일
  kcalLow:12, kcalHigh:25, kcalTypical:25,
  earlyPhasePct:70,        // 급성기 첫주 ≤70% 권고
  // 단백 g/kg/일 (BMI별)
  proteinStd:[1.2,2.0],    // BMI<30
  proteinObese30_40:2.0,   // BMI 30-40 (g/kg IBW)
  proteinObese40:2.5,      // BMI>40
  espenProtein:1.3,
  bmiObese:30, bmiSevere:40
};

function calcNutrition(){
  var wt=bwt();
  // 신장·성별은 Vent 탭(IBW)의 값을 단일 출처로 사용 — 이중입력 제거
  var ht=parseFloat((document.getElementById('ibw-height')||{}).value)||0;
  var sex=(typeof ibwSex!=='undefined'?ibwSex:((document.getElementById('ibwSex')||{}).value||'male'));
  var out=document.getElementById('nut-out');
  if(!out) return;
  // 영양 카드의 신장 표시 갱신
  var htDisp=document.getElementById('nut-ht-disp'); if(htDisp) htDisp.textContent = ht? ht : '—';
  var sexDisp=document.getElementById('nut-sex-disp'); if(sexDisp) sexDisp.textContent = (sex==='female'?'여성':'남성');
  if(!ht || ht<100){ out.innerHTML='<div class="nut-hint">Vent 탭에서 신장을 입력하면 BMI·체중 보정과 함께 계산됩니다.</div>'; return; }

  var bmi=wt/Math.pow(ht/100,2);
  var ibw=calcIBW(ht,sex);
  // 계산용 체중: BMI<30 실제, ≥30 IBW
  var useWt = bmi<NUTRITION.bmiObese ? wt : ibw;
  var wtLabel = bmi<NUTRITION.bmiObese ? '실제체중' : '이상체중(IBW)';

  // 열량
  var kcalLow=Math.round(NUTRITION.kcalLow*useWt);
  var kcalHigh=Math.round(NUTRITION.kcalHigh*useWt);
  var kcalTyp=Math.round(NUTRITION.kcalTypical*useWt);
  var kcalEarly=Math.round(kcalTyp*NUTRITION.earlyPhasePct/100);

  // 단백
  var protTxt='';
  if(bmi<NUTRITION.bmiObese){
    protTxt=Math.round(NUTRITION.proteinStd[0]*useWt)+'–'+Math.round(NUTRITION.proteinStd[1]*useWt)+' g/일 (1.2–2.0 g/kg)';
  } else if(bmi<NUTRITION.bmiSevere){
    protTxt=Math.round(NUTRITION.proteinObese30_40*ibw)+' g/일 (2.0 g/kg IBW, BMI 30–40)';
  } else {
    protTxt=Math.round(NUTRITION.proteinObese40*ibw)+' g/일 (2.5 g/kg IBW, BMI >40)';
  }

  var bmiCls = bmi<18.5?'저체중':(bmi<25?'정상':(bmi<30?'과체중':(bmi<40?'비만':'고도비만')));

  var html='<div class="nut-bmi">BMI <b>'+bmi.toFixed(1)+'</b> ('+bmiCls+') · 계산 체중 <b>'+useWt.toFixed(1)+'</b> kg <span class="nut-wtlbl">'+wtLabel+'</span></div>';

  html+='<div class="nut-grid">';
  html+='<div class="nut-cell"><div class="nut-lbl">열량 목표</div><div class="nut-val">'+kcalTyp+' <span>kcal/일</span></div><div class="nut-range">범위 '+kcalLow+'–'+kcalHigh+' (12–25 kcal/kg)</div></div>';
  html+='<div class="nut-cell"><div class="nut-lbl">단백 목표</div><div class="nut-val nut-val-sm">'+protTxt.split(' (')[0]+'</div><div class="nut-range">'+(protTxt.indexOf('(')>=0?protTxt.substring(protTxt.indexOf('(')+1,protTxt.length-1):'')+'</div></div>';
  html+='</div>';

  html+='<div class="nut-early">⏱ 급성기(첫 주) 저열량 권고: 목표의 ≤70% = <b>'+kcalEarly+' kcal/일</b> 까지 (ESPEN)</div>';
  html+='<div class="nut-warn">⚠️ 예측식은 부정확합니다(개인 대사 편차 큼). 가능하면 간접열량계(IC)·VCO₂ 측정 우선. propofol 열량(1.1 kcal/mL) 별도 합산 필요.</div>';
  out.innerHTML=html;
}


function initSessions(){
  loadSess();
  if(SESSIONS.length===0){
    var ne=document.getElementById('ptName');var be=document.getElementById('bwt');
    var sid=genId();
    SESSIONS.push({id:sid,name:(ne&&ne.value.trim())||'환자1',weight:parseFloat((be&&be.value)||60)||60,active:[],doses:{}});
    ACTIVE_SID=sid;saveSess();
  } else {
    if(!findSess(ACTIVE_SID))ACTIVE_SID=SESSIONS[0].id;
    applySession(ACTIVE_SID);
    updateAll();   // v3.20 버그수정: 저장 용량 복원 후 재계산(기존엔 입력값≠표시 mL/hr)
  }
  renderSessBar();renderActiveDrugs();updActBtn();
  setTimeout(function(){ SESS_READY=true; },0);
  loadFav();
  loadCustomDrugs();renderCustomDrugs();
}

// ══════════════════════════════
//  updateAll
// ══════════════════════════════
/* ============================================================
   v3.5 전해질·대사 확장 (b: 보충 프로토콜 예시 + 아코디언)
   additive, v3.4 무손상
   ============================================================ */

/* ---------- DATA 레이어 ---------- */
/* ═══ P0-3: Na 교정 안전 — ODS/뇌부종 임계 (생명직결) ═══
   변경 시 근거 재확인 필수. 근거: NEJM Evidence 2023(EVIDoa2200215),
   CJASN "Stay the Course" 2024(PMC10843202), ScienceDirect 메타 2024,
   Brazilian J Nephrol 2024(과교정 8/24h·18/48h, PMC12854713), ECPG 2014 */
var NA_SAFETY = {
  normalLow:135, normalHigh:145,
  hypo:{
    std24h:8, highRisk24h:6, highRiskLow:4, h48:18, hourlyMax:1.0,
    highRiskFactors:'간질환·알코올·영양실조·저칼륨혈증·중증저Na(Na&lt;115–120)',
    rates:[0.5,0.75,1.0],
    severe:{ htsVol:[100,150], htsMin:[10,20], target6h:[4,6], riseMin:5, remeasureHr:2 },
    odsOnset:'ODS는 지연성(교정 2–6일 후 발현). 교정 한계 내여도 고위험군은 발생 가능.'
  },
  hyper:{ max24h:10, hourlyMax:0.5,
          note:'원인 교정 후 자유수(D5W/half saline)로 천천히. 급성(&lt;48h) 아니면 서서히.' },
  fluidNa:{ hts3:513, ns:154, half:77, d5w:0 },
  defaultSexCoef:0.6,
  /* v3.16: 수액 적합성 가드 — A-M 공식은 폐쇄계 가정이라 저효율 수액(수액Na≈혈청Na)에서 주입속도가 비현실적으로 발산.
     방향 반대 수액은 목표 방향으로 Na를 못 움직임. NS는 저장성 저나트륨혈증(SIADH) 교정에 부적절(desalination). */
  fluidGuard:{
    maxRateMlH:500,   // A-M 예측 주입속도 실무 상한(초과 시 비효율·비현실 플래그) — 3% saline은 통과, NS는 플래그
    wrongDir:'선택 수액의 Na가 교정 방향과 반대 — 목표 방향으로 Na를 이동시킬 수 없음.',
    nsInappropriate:'등장성 0.9% NS는 저장성 저나트륨혈증(특히 SIADH)에서 교정에 부적절 — 소변이 NS보다 고장성이면 자유수 저류로 오히려 Na 하강(desalination). 증상성·중증은 3% 고장성 식염수 사용.',
    amClosedSystem:'A-M 공식은 폐쇄계 가정(지속 손실·소변 배설 미반영). 저효율 수액일수록 예측 주입속도가 비현실적으로 커짐 — 실제 처방은 잦은 Na 재측정으로 적정.',
    src:'A-M 한계: Hanna 2023(PMC10278828) · NS/SIADH desalination: PharmacyJoe·AJKD'
  },
  src:'NEJM Evidence 2023, CJASN 2024, ECPG 2014, Brazilian J Nephrol 2024'
};

var CORR_CA = { albNormal:4.0, factor:0.8, severeAlbCut:3.0 };

/* ═══ P1: ABGA 해석 임계 (전부 가이드라인 정합·무회귀 동결) ═══
   근거: StatPearls NBK482146(Winter's·pH경계), LITFL(AG·delta ratio),
         Deranged Physiology(보상식), MDCalc(Winter's), calcbee(알부민보정 AG) */
var ABGA_C = {
  phLow:7.35, phHigh:7.45, hco3Normal:24,
  hco3MetLow:22, hco3MetHigh:26, co2RespHigh:45, co2RespLow:35,
  winters:{ slope:1.5, intercept:8, range:2 },     // 예상 PaCO₂ = 1.5×HCO₃ + 8 ± 2
  metAlk:{ base:40, slope:0.7 },                    // 40 + 0.7×(HCO₃−24)
  respChronic:{ base:24, slope:3.5 },               // 만성 호흡성산증: 24 + 3.5×ΔCO₂(/10)
  respAcute:{ base:24, slope:1.0 },                 // 급성: 24 + 1×ΔCO₂(/10)
  respAlkChronic:{ base:24, slope:5 },              // 만성 호흡성알칼리증: 24 − 5×ΔCO₂(/10)
  respAlkAcute:{ base:24, slope:2 },                // 급성: 24 − 2×ΔCO₂(/10)
  compTol:3,                                        // 호흡성 보상 적절 허용오차 ±3
  ag:{ normal:12, range:2, albCoef:2.5, albNormal:4.0 },  // AG 12±2, 알부민보정 +2.5×(4.0−alb)
  delta:{ low:1, high:2 },                          // <1 mixed / 1–2 순수 / >2 알칼리증동반
  src:'StatPearls NBK482146, LITFL, Deranged Physiology, MDCalc'
};

/* ABGA + 현재 vent setting → 다음 조정 제안.
   결정론적 룰만. 4개 축(산소화·환기·폐보호·과환기). 각 룰은 독립 함수로 평가하여
   확장 시 rules 배열에 push만 하면 됨. 모든 제안은 "단일수치 기반 제안" 한계 명시. */
var VENT_SUGGEST = {
  // 환기(PaCO₂·pH·RR·MV) 목표
  vent:{ phPermissiveMin:7.20, paco2NormalLow:35, paco2NormalHigh:45,
         alkPh:7.45, alkPaco2:35,
         rrLow:8, rrHigh:35, rrTachy:30,        // RR 정상 ~12–20, >35 빈호흡 위험, <8 저호흡
         mvLow:4, mvHigh:10 },                  // 분당환기량 L/min (대략 정상 4–8, >10 과환기)
  // 산소화: P/F 목표 및 ladder 연동
  oxy:{ pfGoal:150, spo2Low:88, spo2High:96,
        weanFio2:0.4, weanPeep:8 },           // 이 이하면 weaning 고려 영역
  // 폐보호
  protect:{ tvPerKgMax:8, tvPerKgTarget:6, plateauMax:30, drivingMax:15, drivingMin:5 },
  disclaimer:'한 시점의 ABGA·setting만 본 참고 고려사항입니다. 혈역학·진정 깊이·목표 pH·추세를 함께 보고, 기계가 실시간으로 보여주는 컴플라이언스·파형을 우선으로 판단합니다.',
  src:'ARDSnet, permissive hypercapnia(pH≥7.20), Amato 2015(ΔP), Surviving Sepsis/KSCCM 일반 원칙'
};

/* P1: 4-2-1 유지수액 (Holliday-Segar 1957, NICE CG174) */
var FLUID_421 = { t1Wt:10, t2Wt:20, t1:4, t2:2, t3:1 };  // ≤10kg×4, 11–20×2, >20×1 mL/kg/hr

/* 체중대비 누적 fluid balance 해석 — ICU에서 절대량보다 mL/kg를 중시.
   임계값은 가이드라인 합의가 아닌 임상 통념 기반(참고용) → 확장·조정 가능. */
var FLUID_BAL_KG = {
  bands:[
    { max:-20, key:'neg-strong', label:'강한 음성균형', color:'var(--red)',    note:'탈수·과이뇨 의심 — 관류·신기능 확인' },
    { max:-10, key:'neg',        label:'음성균형',      color:'var(--orange)', note:'목표가 dry weight면 의도적일 수 있음' },
    { max:10,  key:'neutral',    label:'균형 범위',      color:'var(--green)',  note:'±10 mL/kg 이내' },
    { max:50,  key:'pos',        label:'양성균형',      color:'var(--orange)', note:'fluid overload 감시 — 폐부종·체중·산소화' },
    { max:1e9, key:'pos-strong', label:'강한 양성균형',  color:'var(--red)',    note:'>50 mL/kg 누적 양성균형 = 사망률↑ 보고(FACTT 등). 제거 전략 고려' }
  ],
  classify:function(perKg){
    for(var i=0;i<this.bands.length;i++){ if(perKg<=this.bands[i].max) return this.bands[i]; }
    return this.bands[this.bands.length-1];
  },
  src:'개념적 임계 — FACTT(NEJM 2006), Boyd CCM 2011(누적 양성균형·사망률) 참고. 절대 cutoff 아님.'
};

var RENAL_EQ = {
  cg:{ sexFactor:{M:1.0,F:0.85} },
  ckdepi:{ F:{kappa:0.7,alpha:-0.241,sexCoef:1.012},
           M:{kappa:0.9,alpha:-0.302,sexCoef:1.000},
           base:142, expLow:-1.200, ageCoef:0.9938 },
  arc:{ threshold:130 }, dialysis:{ threshold:15 },
  ckdStage:[ {g:'G1',min:90},{g:'G2',min:60},{g:'G3a',min:45},
             {g:'G3b',min:30},{g:'G4',min:15},{g:'G5',min:0} ]
};

var OSM_C = { naCoef:2, gluDiv:18, bunDiv:2.8, normalLow:275, normalHigh:295, gapHigh:10 };

/* ===== K 보충: level별 구체 처방 (mEq/L 단위, 정상 3.5-5.0) =====
   출처: DMC/Surgical Critical Care/UMich ICU 전해질 프로토콜, KCl PI, Kruse 1990 */
var K_REPLACE = {
  normalLow:3.5, normalHigh:5.0,
  // 저K: level대별 KCl 총량(mEq)·분할. 희석·속도는 투여 경로(route)별 — 20 mEq/100 mL(200 mEq/L)은 중심정맥 농도
  low:[
    {min:3.0, max:3.4, total:'KCl 20 mEq × 2회', note:'총 40 mEq'},
    {min:2.5, max:2.9, total:'KCl 20 mEq × 3회', note:'총 60 mEq, 매시간 또는 종료 후 K 재측정'},
    {min:0,   max:2.4, total:'KCl 20 mEq × 4회', note:'총 80 mEq. 심전도 모니터, 종료 0.5-1h 후 K 측정, 주치의 연락'}
  ],
  route:[
    { id:'central', label:'중심정맥', concMeqL:200, maxRate:20, mix:'KCl 20 mEq + NS 100 mL (200 mEq/L)', time:'1회 1–2시간 · ≤20 mEq/hr · 10 mEq/hr 초과 시 ECG 모니터' },
    { id:'periph',  label:'말초정맥', concMeqL:40, concAltMeqL:80, maxRate:10, mix:'KCl 20 mEq + NS 500 mL (40 mEq/L) — 원내 허용 시 250 mL (80 mEq/L)', time:'1회 ≥2시간 · ≤10 mEq/hr · 수분 제한 환자는 중심정맥' }
  ],
  periphConcNote:'말초 최대 농도는 기관마다 다름(40–80 mEq/L) — 원내 고위험약 기준 우선',
  carrier:'희석액은 NS 권장(D5W는 인슐린 매개 K 세포내이동으로 일시적 악화 가능)',
  rateGuard:{ periphMax:10, centralMax:20, periphConc:40, periphConcAltMax:80, critMax:40 },
  pearl:'Mg 동반저하 시 K 교정 불응 → Mg 먼저 보충. 신부전·핍뇨 시 감속·재측정 강화.',
  critical:'K<2.0 + 심전도변화/마비: 중심정맥 최대 40 mEq/hr(24h ≤400), 지속 심전도 모니터 필수(전문의 판단).'
};

/* ===== Mg 보충: level별 (mg/dL, 정상 1.7-2.4) =====
   출처: UMich(1g MgSO4=8.1mEq), Wellington ICU, DMC 프로토콜 */
var MG_REPLACE = {
  low:1.7, high:2.4, conv:'MgSO₄ 1g = 8 mEq = 4 mmol',
  level:[
    {min:1.6, max:1.8, dose:'MgSO₄ 2 g', mix:'50-100mL NS/D5W', time:'1시간(≤150mg/min)', note:'경증. 경구 MgO 400mg q4h 대안'},
    {min:1.0, max:1.5, dose:'MgSO₄ 4 g', mix:'100-250mL NS/D5W', time:'2-4시간', note:'중등도. 4-8h 느린 주입이 신배설 줄여 보유율↑'},
    {min:0,   max:0.9, dose:'MgSO₄ 6 g', mix:'250-500mL NS/D5W', time:'4-8시간', note:'중증. 주치의 연락, 4h 후 재측정'}
  ],
  emergency:'Torsade/심정지: MgSO₄ 2g IV 1-2분 push(중심정맥 선호) 후 재평가.',
  guard:'IV 약 50%만 신체 보유(나머지 신배설)→느린 주입 유리. 신부전 감량·독성(저혈압·심부건반사 소실) 주의.'
};

/* ===== PO4 보충: level별 (mg/dL, 정상 2.5-4.5; SI: 0.81/0.61/0.32 mmol/L 경계) =====
   출처: NJM 2018(Na2K-PO4 1.5mmol/mL, 10mmol/h), 개별화식, 한국 Phosten(20mmol P/20mmol K per 20mL) */
var PHOS_REPLACE = {
  low:2.5, high:4.5,
  level:[
    {min:2.0, max:2.4, dose:'0.16 mmol/kg', mix:'Na/K-phosphate, 100-250mL NS', time:'6시간', note:'경증. 체중 60kg ≈ 9.6 mmol'},
    {min:1.0, max:1.9, dose:'0.32 mmol/kg', mix:'Na/K-phosphate, 250mL NS', time:'6시간', note:'중등도. 체중 60kg ≈ 19 mmol'},
    {min:0,   max:0.9, dose:'0.5 × 체중 × (1.25 − P[mmol/L])', mix:'중심정맥, 별도 채널', time:'≤10 mmol/h', note:'중증. 개별화식(NJM 2018). 인산 mmol = 0.5×kg×(1.25−P_mmol). P를 mmol/L로 환산(mg/dL÷3.1)'}
  ],
  product:'한국 Phosten(JW): 모노포타슘인산 1바이알 = P 20mmol + K 20mmol / 20mL',
  guard:'최대 ≤7 mmol/h(말초). K 동반(K-phos) → 고K 주의. Ca×P>55 침전·전이성석회화. 저Na/저K 여부로 Na-phos vs K-phos 선택.',
  conv:'P 환산: mg/dL ÷ 3.1 ≈ mmol/L (예 2.5 mg/dL ≈ 0.81 mmol/L)'
};

/* ---------- 공통 헬퍼 ---------- */
function nv(id){ var e=document.getElementById(id); return e?(parseFloat(e.value)||0):0; }
function sv(id){ var e=document.getElementById(id); return e?e.value:''; }
function setTxt(id,html){ var e=document.getElementById(id); if(e)e.innerHTML=html; }

/* ---------- elyte 섹션 아코디언 토글 ----------
   동적 콘텐츠(계산결과 innerHTML 변경) 수용 위해 펼침시 maxHeight 비제한 */
function toggleElyteAcc(btn){
  var body=btn.nextElementSibling;
  var arrow=btn.querySelector('.eacc-arrow');
  var open=btn.classList.contains('open');
  if(open){
    body.style.maxHeight='0px'; btn.classList.remove('open'); if(arrow)arrow.textContent='▾';
  } else {
    body.style.maxHeight='none'; btn.classList.add('open'); if(arrow)arrow.textContent='▴';
  }
}

/* ---------- §3 보정 칼슘 ---------- */
function calcCorrCa(){
  var ca=nv('cca-ca'), alb=nv('cca-alb');
  if(!ca||!alb){ setTxt('cca-out',''); return; }
  var corr=ca + CORR_CA.factor*(CORR_CA.albNormal-alb);
  var html='<div class="res-big"><span class="res-big-numline">'
    +'<b class="res-big-num">'+corr.toFixed(1)+'</b> <span>mg/dL</span></span></div>'
    +'<div class="elyte-sub">측정 Ca '+ca.toFixed(1)+' → 알부민 보정 '+corr.toFixed(1)+' mg/dL</div>';
  if(alb<CORR_CA.severeAlbCut) html+='<div class="elyte-flag-warn">⚠️ 중증 저알부민혈증: 보정식 부정확 가능 → <b>이온화칼슘(iCa) 직접측정 우선</b></div>';
  setTxt('cca-out',html);
}

/* ---------- §4 신기능 ---------- */
function setCrclSex(sex){
  var hid=document.getElementById('crcl-sex'); if(hid)hid.value=sex;
  var m=document.getElementById('crcl-sex-m'), f=document.getElementById('crcl-sex-f');
  if(m)m.classList.toggle('active',sex==='M');
  if(f)f.classList.toggle('active',sex==='F');
  calcCrCl();
}
function calcCrCl(){
  var age=nv('crcl-age'), scr=nv('crcl-scr'), sex=sv('crcl-sex')||'M', wt=bwt();
  if(!age||!scr){ setTxt('crcl-out',''); return; }
  var cg=(140-age)*wt/(72*scr)*RENAL_EQ.cg.sexFactor[sex];
  var p=RENAL_EQ.ckdepi[sex];
  var egfr=RENAL_EQ.ckdepi.base
    *Math.pow(Math.min(scr/p.kappa,1),p.alpha)
    *Math.pow(Math.max(scr/p.kappa,1),RENAL_EQ.ckdepi.expLow)
    *Math.pow(RENAL_EQ.ckdepi.ageCoef,age)*p.sexCoef;
  var stg='';
  for(var i=0;i<RENAL_EQ.ckdStage.length;i++){ if(egfr>=RENAL_EQ.ckdStage[i].min){ stg=RENAL_EQ.ckdStage[i].g; break; } }
  var html='<div class="crcl-grid">'
    +'<div class="crcl-cell"><div class="crcl-lbl">CrCl (Cockcroft-Gault)</div>'
    +'<div class="crcl-val">'+cg.toFixed(1)+' <span>mL/min</span></div>'
    +'<div class="crcl-use">💊 약물 용량조절용 (FDA 표준, 절대값)</div></div>'
    +'<div class="crcl-cell"><div class="crcl-lbl">eGFR (CKD-EPI 2021)</div>'
    +'<div class="crcl-val">'+egfr.toFixed(1)+' <span>mL/min/1.73㎡</span></div>'
    +'<div class="crcl-use">🩺 CKD 병기용 '+stg+' (KDIGO 2024, BSA 정규화)</div></div></div>';
  if(cg>RENAL_EQ.arc.threshold) html+='<div class="elyte-flag-warn">⚡ CrCl &gt;'+RENAL_EQ.arc.threshold+' → <b>ARC(증가신청소율)</b>: ICU 흔함, 신배설 약물(β-lactam·vanco 등) <b>증량 고려</b></div>';
  if(egfr<RENAL_EQ.dialysis.threshold) html+='<div class="elyte-flag-danger">🚨 eGFR &lt;'+RENAL_EQ.dialysis.threshold+' (G5): 투석 고려 단계</div>';
  html+='<div class="elyte-flag-warn">⚠️ AKI·Cr 변동 중이면 부정확 — CG는 Cr 정상상태 가정(악화기 과대·회복기 과소 추정). 불안정 신기능·극단 근육량(비만·악액질·절단)에서도 부정확. 비만시 AdjBW 고려.</div>';
  setTxt('crcl-out',html);
}

/* ---------- §5 삼투압 ---------- */
function calcOsm(){
  var na=nv('osm-na'), glu=nv('osm-glu'), bun=nv('osm-bun'), meas=nv('osm-meas');
  if(!na){ setTxt('osm-out',''); return; }
  var calc=OSM_C.naCoef*na + glu/OSM_C.gluDiv + bun/OSM_C.bunDiv;
  var html='<div class="res-big"><span class="res-big-numline">'
    +'<b class="res-big-num">'+calc.toFixed(0)+'</b> <span>mOsm/kg (계산)</span></span></div>';
  if(meas){
    var gap=meas-calc;
    html+='<div class="osm-gap">Osm gap = 측정 '+meas.toFixed(0)+' − 계산 '+calc.toFixed(0)+' = <b>'+gap.toFixed(0)+'</b> mOsm/kg</div>';
    if(gap>OSM_C.gapHigh) html+='<div class="elyte-flag-warn">⚠️ Osm gap &gt;'+OSM_C.gapHigh+' → <b>미측정 삼투질</b>: 메탄올·에틸렌글리콜·아세톤 등 <b>독성알코올 감별</b>. ABGA의 AG와 함께 해석.</div>';
    else html+='<div class="elyte-flag-ok">✓ Osm gap 정상 범위</div>';
  }
  html+='<div class="elyte-ref"><b>계산식:</b> 2×Na + 혈당/18 + BUN/2.8 (mg/dL) · 정상 측정 삼투압 '+OSM_C.normalLow+'-'+OSM_C.normalHigh+' · gap = 측정−계산</div>';
  setTxt('osm-out',html);
}

/* ---------- §6 K 교정 + 보충 처방 예시 ---------- */
function calcKCorr(){
  var k=nv('k-cur');
  if(!k){ setTxt('k-out',''); return; }
  var html='';
  if(k<K_REPLACE.normalLow){
    var band=null;
    for(var i=0;i<K_REPLACE.low.length;i++){ if(k>=K_REPLACE.low[i].min && k<=K_REPLACE.low[i].max){ band=K_REPLACE.low[i]; break; } }
    if(!band) band=K_REPLACE.low[K_REPLACE.low.length-1];
    html='<div class="k-band k-low">저칼륨혈증 (K '+k.toFixed(1)+' mEq/L)</div>'
      +'<div class="rx-box"><div class="rx-title">💉 보충 예시</div>'
      +'<div class="rx-line"><b>'+band.total+'</b></div>'
      +K_REPLACE.route.map(function(r){ return '<div class="rx-line">· <b>'+r.label+'</b>: '+r.mix+' — '+r.time+'</div>'; }).join('')
      +'<div class="rx-line rx-note">'+band.note+'</div>'
      +'<div class="rx-line rx-note">희석액: '+K_REPLACE.carrier+'</div></div>'
      +'<div class="k-rate-guard"><b>속도·농도 한계</b><br>'
      +'· 말초: ≤'+K_REPLACE.rateGuard.periphMax+' mEq/hr · '+K_REPLACE.periphConcNote+'<br>'
      +'· 중심(ECG 모니터): ≤'+K_REPLACE.rateGuard.centralMax+' mEq/hr</div>'
      +'<div class="elyte-flag-note">⚑ '+K_REPLACE.pearl+'</div>'
      +'<div class="elyte-flag-warn">🚨 '+K_REPLACE.critical+'</div>';
  } else if(k>K_REPLACE.normalHigh){
    html='<div class="k-band k-high">고칼륨혈증 (K '+k.toFixed(1)+' mEq/L)</div>'
      +'<div class="k-emerg-title">🚨 고K 응급 세트 (막안정화 → 세포내이동 → 제거)</div>'
      +rxRow('① 막 안정화','Calcium gluconate 10% 10mL (1g) IV','심근 보호(K 안 낮춤). ECG변화 지속 5분 후 반복. digoxin 의심시 100mL D5W 희석 15-30분.')
      +rxRow('② 세포내 이동','RI 10U + 50% DW 50mL (25g) IV','20-30분 발현·2-6h. 저혈당 흔함→혈당 0/15/30분 후 시간당 모니터.')
      +rxRow('② 세포내 이동','Salbutamol 10mg 분무','β2 shift, insulin과 가산.')
      +rxRow('② 세포내 이동','NaHCO₃ 8.4% 50mL (50mmol)','산증 동반시. Ca와 같은 라인 금지(침전).')
      +rxRow('③ 제거','투석 / loop 이뇨제 / K-결합제(SZC·patiromer)','체외 제거는 투석·결합제·이뇨제만 가능.')
      +'<div class="elyte-flag-note">※ 용량은 참고 표준(KDIGO 2018). 기관 프로토콜·환자상태 우선. ECG·혈당·K 추적 필수.</div>';
  } else {
    html='<div class="k-band k-ok">정상 범위 (K '+k.toFixed(1)+' mEq/L, 3.5-5.0)</div>';
  }
  setTxt('k-out',html);
}
function rxRow(step,drug,note){
  return '<div class="k-emerg-row"><div class="k-emerg-step">'+step+'</div>'
    +'<div class="k-emerg-drug">'+drug+'</div>'
    +'<div class="k-emerg-note">'+note+'</div></div>';
}

/* ---------- §7 Mg 보충 ---------- */
function calcMgRep(){
  var mg=nv('mg-cur');
  if(!mg){ setTxt('mg-out',''); return; }
  var html='';
  if(mg>=MG_REPLACE.low && mg<=MG_REPLACE.high){
    html='<div class="k-band k-ok">정상 (Mg '+mg.toFixed(1)+' mg/dL, 1.7-2.4)</div>';
  } else if(mg>MG_REPLACE.high){
    html='<div class="k-band k-high">고마그네슘혈증 (Mg '+mg.toFixed(1)+')</div>'
      +'<div class="elyte-flag-note">보충 중단·원인 검토. 증상시 Ca글루콘산 길항. 신부전 흔한 원인.</div>';
  } else {
    var band=null;
    for(var i=0;i<MG_REPLACE.level.length;i++){ if(mg>=MG_REPLACE.level[i].min && mg<=MG_REPLACE.level[i].max){ band=MG_REPLACE.level[i]; break; } }
    if(!band) band=MG_REPLACE.level[MG_REPLACE.level.length-1];
    html='<div class="k-band k-low">저마그네슘혈증 (Mg '+mg.toFixed(1)+' mg/dL)</div>'
      +'<div class="rx-box"><div class="rx-title">💉 보충 예시</div>'
      +'<div class="rx-line"><b>'+band.dose+'</b> + '+band.mix+'</div>'
      +'<div class="rx-line">· 주입시간: '+band.time+'</div>'
      +'<div class="rx-line rx-note">'+band.note+'</div>'
      +'<div class="rx-line rx-note">'+MG_REPLACE.conv+'</div></div>'
      +'<div class="elyte-flag-warn">⚡ 응급: '+MG_REPLACE.emergency+'</div>'
      +'<div class="elyte-flag-note">⚑ '+MG_REPLACE.guard+'</div>';
  }
  setTxt('mg-out',html);
}

/* ---------- §8 PO4 보충 ---------- */
function calcPhosRep(){
  var ph=nv('phos-cur'), wt=bwt();
  if(!ph){ setTxt('phos-out',''); return; }
  var html='';
  if(ph>=PHOS_REPLACE.low && ph<=PHOS_REPLACE.high){
    html='<div class="k-band k-ok">정상 (PO₄ '+ph.toFixed(1)+' mg/dL, 2.5-4.5)</div>';
  } else if(ph>PHOS_REPLACE.high){
    html='<div class="k-band k-high">고인산혈증 (PO₄ '+ph.toFixed(1)+')</div>'
      +'<div class="elyte-flag-note">인결합제·식이제한·원인(신부전·횡문근융해 등) 검토. Ca×P 침전 주의.</div>';
  } else {
    var band=null;
    for(var i=0;i<PHOS_REPLACE.level.length;i++){ if(ph>=PHOS_REPLACE.level[i].min && ph<=PHOS_REPLACE.level[i].max){ band=PHOS_REPLACE.level[i]; break; } }
    if(!band) band=PHOS_REPLACE.level[PHOS_REPLACE.level.length-1];
    // 체중 환산 표시 (가능한 경우)
    var doseCalc='';
    if(band.dose.indexOf('mmol/kg')>-1){
      var perKg=parseFloat(band.dose);
      doseCalc=' → '+(perKg*wt).toFixed(1)+' mmol ('+wt+'kg)';
    } else if(band.dose.indexOf('0.5')>-1){
      var pmmol=ph/3.1;
      var d=0.5*wt*(1.25-pmmol);
      doseCalc=' → 약 '+(d>0?d.toFixed(1):'재계산')+' mmol ('+wt+'kg, P '+pmmol.toFixed(2)+' mmol/L)';
    }
    html='<div class="k-band k-low">저인산혈증 (PO₄ '+ph.toFixed(1)+' mg/dL)</div>'
      +'<div class="rx-box"><div class="rx-title">💉 보충 예시</div>'
      +'<div class="rx-line"><b>'+band.dose+'</b>'+doseCalc+'</div>'
      +'<div class="rx-line">· '+band.mix+' · 주입 '+band.time+'</div>'
      +'<div class="rx-line rx-note">'+band.note+'</div>'
      +'<div class="rx-line rx-note">제품: '+PHOS_REPLACE.product+'</div></div>'
      +'<div class="elyte-flag-note">⚑ '+PHOS_REPLACE.guard+'</div>'
      +'<div class="elyte-flag-note">환산: '+PHOS_REPLACE.conv+'</div>';
  }
  setTxt('phos-out',html);
}


function updateAll(){
  try{var _nw=document.getElementById('nut-wt-disp');if(_nw)_nw.textContent=bwt();calcNutrition();}catch(e){}
  try{var _w=document.getElementById('crcl-wt-disp');if(_w)_w.textContent=bwt();var _p=document.getElementById('phos-wt-disp');if(_p)_p.textContent=bwt();calcCrCl();calcPhosRep();}catch(e){}
  cNorepi();cEpi();cDobu();cMilri();cDopa();cEsmo();cPhe();cDilti();
  cDex();cMidaz();cUltiva();cEtom();cHalo();cBec();cLasix();cLabet();
  cLido();cNalox();
  cProp();cPento();cFent();cRoc();cSug();cIns();cOctreo();cPpi();cHep();cKeppra();cBicarb();
  // 체중 의존 모듈도 갱신
  if(typeof updateFluidCalc==='function') updateFluidCalc();
  if(typeof calcNaCorrection==='function') calcNaCorrection();
  if(typeof bindOcRateRows==='function'){ for(var _d in SLIDER_OC){ if(SLIDER_OC.hasOwnProperty(_d)) updOcSlider(_d); } }
  // CRRT 체중 — 상단 환자 체중과 동기화 (dose mL/kg/h 일관성)
  try{ var _cw=document.getElementById('crrt-wt'); if(_cw){ _cw.value=bwt(); if(typeof calcCRRT==='function') calcCRRT(); } }catch(e){}
  // Vent — 상단 체중 변경 시 IBW vs 실제체중 비교 갱신
  try{ if(typeof cIBW==='function') cIBW(); }catch(e){}
}

// ══════════════════════════════
//  Sticky bar scroll
// ══════════════════════════════
(function(){
  var bar=document.getElementById('sticky-bar');
  if(!bar)return;
  function onScroll(){bar.classList.toggle('stuck',window.scrollY>10);}
  window.addEventListener('scroll',onScroll,{passive:true});
})();

// ══════════════════════════════
//  INIT
// ══════════════════════════════
renderDrugs();
document.getElementById('tab-emg').style.display='none';
setDopaInfo();
setNorepiInfo();
buildVasoTable();
updateAll();
var sliders=[
  ['norepi-d','norepi-sl'],['epi-d','epi-sl'],['dobu-d','dobu-sl'],
  ['dopa-d','dopa-sl'],['esmo-d','esmo-sl'],['dex-d','dex-sl'],
  ['midaz-d','midaz-sl'],['ultiva-d','ultiva-sl'],['bec-d','bec-sl'],['roc-d','roc-sl'],['pento-d','pento-sl'],
  ['lasix-d','lasix-sl'],['prop-d','prop-sl'],['fent-d','fent-sl'],
  ['milri-d','milri-sl'],['dilti-d','dilti-sl'],['octreo-d','octreo-sl'],['ppi-d','ppi-sl'],['hep-d','hep-sl'],['labet-d','labet-sl']
];
for(var i=0;i<sliders.length;i++) syncSlider(sliders[i][0],sliders[i][1]);
tog('c-norepi');
bindOcRateRows();
initSessions();
try{initCRRT();}catch(e){}
try{initVent();}catch(e){}
try{initHco3Unit();}catch(e){}






/* ===== 피드백 AJAX 모달 ===== */
function openFeedback(){
  var ov=document.getElementById('fb-overlay'); if(!ov)return;
  ov.style.display='flex';
  var s=document.getElementById('fb-status'); if(s){s.textContent='';s.className='fb-status';}
  var btn=document.getElementById('fb-submit'); if(btn){btn.disabled=false;btn.textContent='보내기';}
}
function closeFeedback(){
  var ov=document.getElementById('fb-overlay'); if(ov)ov.style.display='none';
}
function submitFeedback(){
  var msg=(document.getElementById('fb-msg')||{}).value||'';
  var type=(document.getElementById('fb-type')||{}).value||'';
  var email=(document.getElementById('fb-email')||{}).value||'';
  var st=document.getElementById('fb-status');
  var btn=document.getElementById('fb-submit');
  if(!msg.trim()){ if(st){st.textContent='내용을 입력해주세요.';st.className='fb-status fb-err';} return; }
  if(btn){btn.disabled=true;btn.textContent='전송 중...';}
  if(st){st.textContent='';st.className='fb-status';}
  var payload={ message:msg, _subject:'[ICU계산기] '+type, type:type };
  if(email.trim()) payload.email=email.trim();
  fetch('https://formspree.io/f/mkoadkje',{
    method:'POST',
    headers:{'Content-Type':'application/json','Accept':'application/json'},
    body:JSON.stringify(payload)
  }).then(function(r){
    if(r.ok){
      if(st){st.textContent='✅ 전송되었습니다. 감사합니다!';st.className='fb-status fb-ok';}
      var m=document.getElementById('fb-msg'); if(m)m.value='';
      var e=document.getElementById('fb-email'); if(e)e.value='';
      if(btn){btn.textContent='완료';}
      setTimeout(closeFeedback,1500);
    } else {
      if(st){st.textContent='⚠️ 전송 실패. 잠시 후 다시 시도해주세요.';st.className='fb-status fb-err';}
      if(btn){btn.disabled=false;btn.textContent='보내기';}
    }
  }).catch(function(){
    if(st){st.textContent='⚠️ 네트워크 오류. 연결을 확인해주세요.';st.className='fb-status fb-err';}
    if(btn){btn.disabled=false;btn.textContent='보내기';}
  });
}

/* ===== Vent v0.2 §5~7 모듈 주입 ===== */
/* ============================================================
   Vent v0.2 — §5~§7 DATA + ENGINE (KSCCM 2024 정밀화)
   Diaphragm US · Post-extubation 산소요법 · 발관실패 위험인자
   additive 가산, v0.1 VENT·기존 무손상. 임상수치 전부 VENT_V2 객체.
   ============================================================ */
var VENT_V2 = {
  ksccm2024: {
    src:'KSCCM Liberation from MV CPG 2024 (Acute Crit Care 39(1):1-23)',
    recs: [
      { kq:1, topic:'Weaning protocol', rec:'기관별 weaning protocol 사용 권고', grade:'B', strength:'조건부', evidence:'중등도',
        remark:'의사·간호사·호흡치료사 누가 적용해도 차이 없음. 기관 맞춤 protocol 개발 필요. MV기간 25h·weaning 39h·ICU재실 1.5d 단축.' },
      { kq:2, topic:'SBT 방법 (PSV vs T-piece)', rec:'PSV·T-piece 둘 다 가능(고위험군 포함)', grade:'B', strength:'조건부', evidence:'낮음',
        remark:'SBT 30분~2시간. PSV 시 흡기압 5–8 cmH₂O, PEEP ≤5. 환자별 임상판단으로 선택. ATS/ACCP는 압력보조(5–8) 권장.' },
      { kq:3, topic:'Cuff Leak Test', rec:'PES 고위험군에서 임상판단 하 발관 전 시행', grade:'B', strength:'조건부', evidence:'낮음',
        remark:'PES 위험인자: 여성·삽관>6일·큰 튜브/높은 cuff압·외상삽관·재삽관. 민감도 낮고 특이도 높음(통과해도 재삽관 배제 못함).' },
      { kq:4, topic:'CLT 실패 시 스테로이드', rec:'CLT 실패 시 발관 전 스테로이드 권고', grade:'B', strength:'조건부', evidence:'중등도',
        remark:'발관 ≥4시간 전. 24–48h 삽관 대상. MPD 40mg q6h×24h 또는 dexamethasone 5mg q6h×24h(연구별).', drugRef:['drug:methylprednisolone','drug:dexamethasone'] },
      { kq:5, topic:'RSBI', rec:'임상판단 하 계산 가능', grade:'B', strength:'조건부', evidence:'낮음',
        remark:'전통값 <105이나 최근 연구는 57–80 제안. 민감도>특이도. 측정법·시점·cutoff 표준화 안 됨.' },
      { kq:6, topic:'흡기근육훈련 IMT', rec:'weaning 성공률 위해 IMT 권고', grade:'B', strength:'조건부', evidence:'낮음',
        remark:'혈역학 안정·산소화 적절(PaO₂≥60,FiO₂<0.4,PEEP 5–8)·각성 시. MIP 유의 증가. 표준 기기·방법 미확립.' },
      { kq:7, topic:'조기재활', rec:'weaning 성공률 위해 조기재활 권고', grade:'B', strength:'조건부', evidence:'낮음',
        remark:'MV기간 2.29d·ICU재실 3.42d 단축. ECMO·CRRT 중에도 안전 시행 가능. 다학제 협력.' },
      { kq:8, topic:'Post-extubation 산소요법', rec:'HFNC>COT(계획), NIV>COT(고위험), HFNC=NIV', grade:'B/B/E', strength:'조건부/조건부/전문가합의', evidence:'중등도/중등도/매우낮음',
        remark:'HFNC 재삽관↓(RR 0.47). NIV는 고위험군만 유효. 고탄산혈증·COPD·심인성폐부종은 NIV 유리. HFNC 2015~국내 급여.' },
      { kq:9, topic:'조기 기관절개', rec:'장기 MV 예상에서 조기(≤7일) 기관절개 권고 안 함', grade:'I', strength:'보류(deferred)', evidence:'낮음',
        remark:'MV기간·ICU재실·사망률 유의차 없음. 대부분 1–3주 시행. 환자상태 기반 판단.' }
    ]
  },
  diaphragmUS: {
    src:'Marques 2024 / Llamas-Álvarez meta / KSCCM journal 2025',
    dtf:{ cutoffLow:30, cutoffHigh:36, repValue:34, ddCut:20, unit:'%', formula:'(Tdi흡기말 − Tdi호기말)/Tdi호기말 × 100',
          note:'Thickening Fraction. ≥30–36% 성공 예측(대표 ≥34%). AUC ~0.84, 민감도 0.89·특이도 0.80. DE보다 특이도 우수(특히 심질환). <20% 횡격막 기능장애(DD).' },
    de:{ cutoffLow:1.1, cutoffHigh:1.4, ddCut:1.0, unit:'cm', method:'M-mode, 우횡격막',
         note:'Excursion. tidal >1.1–1.4cm 성공 예측. AUC ~0.86, 민감도 0.79·특이도 0.71. 깊은호흡 >3.0cm. <1.0cm DD.' },
    limit:'연구 간 이질성 큼(I²>60%). 측정자 숙련 필요. 보조 지표로 함께 사용 — 이 값만으로 발관을 정하지 않음.'
  },
  postExtubation: {
    src:'KSCCM 2024 KQ8 / Roca ROX 2019 / Fuentes 2022',
    options:[
      { id:'vent:po2:hfnc', name:'HFNC (고유량비강캐뉼라)', detail:'최대 60 L/min', grade:'B',
        note:'계획발관에서 COT 대비 재삽관↓(RR 0.47). dead-space washout·PEEP·WOB↓. 국내 2015~급여. 가습 편안.' },
      { id:'vent:po2:niv', name:'NIV (비침습환기)', detail:'고위험군', grade:'B',
        note:'고위험군만 COT 대비 재삽관↓(RR 0.63). 고탄산혈증·COPD악화·심인성폐부종 유리. 안면피부손상·복부팽만 주의.' },
      { id:'vent:po2:cot', name:'COT (전통산소요법)', detail:'기준', grade:'기준',
        note:'비강캐뉼라·마스크. 고유량 필요 환자엔 부적절.' }
    ],
    rox:{ formula:'(SpO₂[%]/FiO₂[소수])/RR', cutoff:4.88, low:4.2, high:5.4,
          note:'HFNC 실패/재삽관 예측. >4.88 성공 가능성↑. 시작 후 2·6·12h 평가. cutoff 연구별 2.7–9.2 — 추세(ΔROX) 중요.', grade:'관찰연구' },
    highRisk:'만성호흡부전·SBT후 고탄산혈증(PaCO₂>45)·첫SBT실패·COPD/기관지확장증/결핵후유증·흉벽기형·제한성환기장애 → HFNC/NIV 예방 고려.'
  },
  extubationFailure: {
    src:'KSCCM 2024 remarks / 한국 CLT 연구(Lim 2006)',
    failureRate:'계획발관 후 재삽관 10–20%',
    riskFactors:[
      '첫 SBT 실패','고령(≥65세)','BMI >30 kg/m²','박출률(EF) <40%',
      '발관 실패 과거력','심부전으로 인한 MV','COPD 동반','APACHE II >12',
      '기도질환(후두부종 고위험)','객담배출 저하','동반질환 ≥2개','MV 기간 ≥7일'
    ],
    clt:{
      ksccm:{ volMedian:110, pctMedian:15.1, unit:'mL / %', note:'KSCCM 메타: leak vol 50–283mL(중앙값 110), % 10–57%(중앙값 15.1). PES 민감도 0.52·특이도 0.80, AUC 0.88.' },
      korea:{ clv:50, clp:14.7, unit:'mL / %', src:'Lim 2006(삼성서울 n=34)', note:'국내: CLV 50mL·CLP 14.7%에서 민감도 100%·특이도 93.5%(PES 예측). 삽관기간 길수록 CLV·CLP 감소.' },
      pesIncidence:'6–37%',
      action:'CLT 실패(leak 부족)+고위험 → 발관 ≥4h 전 스테로이드 고려(KSCCM KQ4, 권고B). PES 시 재삽관율↑.'
    }
  }
};

/* ── ENGINE ── */
function v2Round(x,n){ var p=Math.pow(10,n||1); return Math.round(x*p)/p; }
function v2Num(id){ var e=document.getElementById(id); if(!e)return null; var v=parseFloat(e.value); return isNaN(v)?null:v; }

function calcDTF(tdiInsp, tdiExp){
  if(!tdiExp||tdiExp<=0) return null;
  var dtf=v2Round((tdiInsp-tdiExp)/tdiExp*100,0);
  var d=VENT_V2.diaphragmUS.dtf;
  var status = dtf>=d.cutoffHigh?'strong':(dtf>=d.cutoffLow?'ok':(dtf<d.ddCut?'dd':'low'));
  return { dtf:dtf, status:status };
}
function checkDE(de){
  if(de==null) return null;
  var d=VENT_V2.diaphragmUS.de;
  return de>d.cutoffHigh?'success':(de<d.ddCut?'dd':'borderline');
}
function calcROX(spo2, fio2, rr){
  if(!fio2||fio2<=0||!rr||rr<=0) return null;
  var rox=v2Round((spo2/fio2)/rr,1);
  return { rox:rox, ok:(rox>VENT_V2.postExtubation.rox.cutoff) };
}
function calcCuffLeakDual(insp, exp){
  if(!insp||insp<=0) return null;
  var ml=insp-exp, pct=v2Round(ml/insp*100,0);
  var k=VENT_V2.extubationFailure.clt;
  return { ml:ml, pct:pct,
    ksccmRisk:(ml<k.ksccm.volMedian||pct<k.ksccm.pctMedian),
    koreaRisk:(ml<k.korea.clv||pct<k.korea.clp) };
}
function listExtubationRisk(flags){
  var n=0; for(var i=0;i<flags.length;i++){ if(flags[i]) n++; }
  return { count:n, total:VENT_V2.extubationFailure.riskFactors.length, highRisk:(n>=2) };
}
function ksccmRecBadge(kq){
  var recs=VENT_V2.ksccm2024.recs;
  for(var i=0;i<recs.length;i++){ if(recs[i].kq===kq) return recs[i]; }
  return null;
}

/* ============================================================
   Vent v0.2 §5~§7 — UI 렌더 (엔진 vent_v2_module 검증완료)
   ============================================================ */

// §5 Diaphragm US
function calcVentDUS(){
  var ti=v2Num('v2-tdi-insp'), te=v2Num('v2-tdi-exp'), de=v2Num('v2-de');
  var o1=document.getElementById('v2-dtf-out');
  if(o1){
    var r=calcDTF(ti,te);
    if(r){
      var c=r.status==='strong'?'var(--green)':(r.status==='ok'?'var(--teal)':(r.status==='dd'?'var(--red)':'var(--orange)'));
      var lbl=r.status==='strong'?'≥36% 강한 성공 예측':(r.status==='ok'?'≥30% 성공역':(r.status==='dd'?'<20% 횡격막 기능장애(DD)':'20–30% 경계'));
      o1.innerHTML='<div style="display:flex;align-items:center;gap:10px;padding:10px;background:var(--surface2);border-radius:8px;"><div style="font-size:24px;font-weight:800;color:'+c+';font-family:var(--mono);">'+r.dtf+'%</div><div style="font-size:12px;"><b style="color:'+c+';">'+lbl+'</b><br><span style="color:var(--muted);">AUC ~0.84 · 특이도 0.80 (DE보다 우수)</span></div></div>';
    } else o1.innerHTML='';
  }
  var o2=document.getElementById('v2-de-out');
  if(o2){
    var s=checkDE(de);
    if(s){
      var c2=s==='success'?'var(--green)':(s==='dd'?'var(--red)':'var(--orange)');
      var l2=s==='success'?'>1.4cm 성공역':(s==='dd'?'<1.0cm DD 의심':'1.0–1.4cm 경계');
      o2.innerHTML='<div style="display:flex;align-items:center;gap:10px;padding:10px;background:var(--surface2);border-radius:8px;"><div style="font-size:20px;font-weight:800;color:'+c2+';font-family:var(--mono);">'+de+'cm</div><div style="font-size:12px;"><b style="color:'+c2+';">'+l2+'</b><br><span style="color:var(--muted);">AUC ~0.86 · 깊은호흡 >3.0cm</span></div></div>';
    } else o2.innerHTML='';
  }
}

// §6 post-extubation 옵션 카드 + ROX
function renderVentPO2(){
  var box=document.getElementById('v2-po2-cards'); if(!box)return;
  var opts=VENT_V2.postExtubation.options, html='';
  for(var i=0;i<opts.length;i++){
    var o=opts[i];
    var bc=o.grade==='기준'?'var(--muted)':'var(--teal)';
    html+='<div style="border:1px solid var(--border);border-radius:9px;padding:10px;margin-bottom:8px;">';
    html+='<div style="display:flex;align-items:center;gap:8px;"><b style="font-size:14px;color:var(--cyan);">'+o.name+'</b><span style="font-size:10px;color:#fff;background:'+bc+';border-radius:5px;padding:2px 7px;">'+o.grade+'</span><span style="font-size:11px;color:var(--muted);margin-left:auto;">'+o.detail+'</span></div>';
    html+='<div style="font-size:12px;color:var(--ink,#1a2230);margin-top:5px;line-height:1.5;">'+o.note+'</div></div>';
  }
  box.innerHTML=html;
}
function calcVentROX(){
  var sp=v2Num('v2-spo2'), fi=v2Num('v2-fio2'), rr=v2Num('v2-rox-rr');
  var out=document.getElementById('v2-rox-out'); if(!out)return;
  var r=calcROX(sp,fi,rr);
  if(!r){ out.innerHTML=''; return; }
  var c=r.ok?'var(--green)':'var(--orange)';
  out.innerHTML='<div style="display:flex;align-items:center;gap:10px;padding:10px;background:var(--surface2);border-radius:8px;"><div style="font-size:24px;font-weight:800;color:'+c+';font-family:var(--mono);">'+r.rox+'</div><div style="font-size:12px;"><b style="color:'+c+';">'+(r.ok?'>4.88 — HFNC 성공 가능성↑':'≤4.88 — HFNC 실패/재삽관 위험')+'</b><br><span style="color:var(--muted);">시작 후 2·6·12h 평가 · 추세(ΔROX) 중요 · cutoff 2.7–9.2 편차</span></div></div>';
}

// §7 위험인자 체크리스트 + CLT 이중
function renderVentRisk(){
  var box=document.getElementById('v2-risk-list'); if(!box)return;
  var rf=VENT_V2.extubationFailure.riskFactors, html='<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:2px 10px;">';
  for(var i=0;i<rf.length;i++){
    html+='<label class="vent-chk" style="font-size:12px;"><span>'+rf[i]+'</span><input type="checkbox" id="v2risk-'+i+'" onchange="toggleChk(this);calcVentRisk()"></label>';
  }
  html+='</div>';
  box.innerHTML=html;
}
function calcVentRisk(){
  var rf=VENT_V2.extubationFailure.riskFactors, flags=[];
  for(var i=0;i<rf.length;i++){ var e=document.getElementById('v2risk-'+i); flags.push(e?e.checked:false); }
  var r=listExtubationRisk(flags);
  var out=document.getElementById('v2-risk-out'); if(!out)return;
  var c=r.highRisk?'var(--red)':(r.count>0?'var(--orange)':'var(--green)');
  var html='<div style="display:flex;align-items:center;gap:12px;padding:12px;background:var(--surface2);border-radius:10px;">';
  html+='<div style="font-size:28px;font-weight:800;color:'+c+';font-family:var(--mono);">'+r.count+'<span style="font-size:14px;color:var(--muted);">/'+r.total+'</span></div>';
  html+='<div style="font-size:13px;font-weight:700;color:'+c+';">'+(r.highRisk?'⚠️ 고위험(≥2) — CLT·스테로이드·HFNC/NIV 예방 고려':(r.count>0?r.count+'개 위험인자':'위험인자 없음'))+'</div></div>';
  out.innerHTML=html;
}
function calcVentCLT(){
  var insp=v2Num('v2-clt-insp'), exp=v2Num('v2-clt-exp');
  var out=document.getElementById('v2-clt-out'); if(!out)return;
  var cl=calcCuffLeakDual(insp,exp);
  if(!cl){ out.innerHTML=''; return; }
  var html='<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;">';
  // KSCCM
  var kc=cl.ksccmRisk?'var(--red)':'var(--green)';
  html+='<div style="background:var(--surface2);border-radius:8px;padding:10px;"><div style="font-size:10px;color:var(--cyan);font-weight:700;">[가이드] KSCCM 메타</div><div style="font-size:18px;font-weight:800;color:'+kc+';font-family:var(--mono);">'+cl.ml+'mL / '+cl.pct+'%</div><div style="font-size:10px;color:var(--muted);">중앙값 110mL/15.1%</div><div style="font-size:11px;font-weight:700;color:'+kc+';">'+(cl.ksccmRisk?'⚠️ PES 위험':'leak 충분')+'</div></div>';
  // 한국
  var qc=cl.koreaRisk?'var(--red)':'var(--green)';
  html+='<div style="background:var(--surface2);border-radius:8px;padding:10px;"><div style="font-size:10px;color:var(--orange);font-weight:700;">[국내] Lim 2006</div><div style="font-size:18px;font-weight:800;color:'+qc+';font-family:var(--mono);">'+cl.ml+'mL / '+cl.pct+'%</div><div style="font-size:10px;color:var(--muted);">CLV 50mL/CLP 14.7%</div><div style="font-size:11px;font-weight:700;color:'+qc+';">'+(cl.koreaRisk?'⚠️ PES 위험':'leak 충분')+'</div></div>';
  html+='</div>';
  out.innerHTML=html;
}

function initVentV2(){ renderVentPO2(); renderVentRisk(); calcVentDUS(); calcVentROX(); calcVentRisk(); calcVentCLT(); }


/* ===== Vent §2~4 모듈 주입 (v0.1) ===== */
/* ============================================================
   Vent 모듈 v0.1 — DATA + ENGINE
   인공호흡기/Weaning 보조 조언자. SBT는 단계판정·저장 안 함(무상태).
   발관 성공을 혼자 예측하는 지표는 없어 함께 표시.
   임상수치 전부 VENT 객체. additive, calcIBW 무손상 참조만.
   ============================================================ */
var VENT = {
  tvPerKg:{ low:6, high:8, ardsTarget:6 },
  plateauMax:30, drivingPressureMax:15,
  // ARDSnet FiO₂–PEEP ladder. PEEP은 "조합표"이지 단일값 아님 → 권장 구간 제시.
  // lower=전통적(ARMA), higher=ALVEOLI high-PEEP arm. 확장: 다른 프로토콜 추가 가능.
  peepLadder:{
    fio2Steps:[0.3,0.4,0.5,0.6,0.7,0.8,0.9,1.0],
    lower:    [5,  5,  8,  8,  10, 10, 12, 18],   // ARDSnet lower-PEEP/higher-FiO₂
    higher:   [12, 14, 16, 18, 20, 22, 22, 24],   // ARDSnet higher-PEEP/lower-FiO₂
    src:'ARDSnet ARMA(NEJM 2000) / ALVEOLI(NEJM 2004). 동일 FiO₂에 두 PEEP 전략 — 환자별 선택.'
  },
  sbtReadiness:[
    {id:'vent:sbt:cause', label:'호흡부전 원인 호전/해결'},
    {id:'vent:sbt:oxy',   label:'산소화 적절 (PaO₂/FiO₂ >150 또는 SpO₂≥90% @ FiO₂≤40%)'},
    {id:'vent:sbt:peep',  label:'PEEP ≤5–8 cmH₂O'},
    {id:'vent:sbt:ph',    label:'pH ≥7.35'},
    {id:'vent:sbt:hemo',  label:'혈역학 안정 (MAP ≥65, 승압제 최소)'},
    {id:'vent:sbt:rass',  label:'각성 적절 (RASS −1~0, 명령수행)'},
    {id:'vent:sbt:cough', label:'기침·기도분비물 관리 가능'},
    {id:'vent:sbt:vaso',  label:'승압제 없음/최소 (도파민·도부타민 ≤5 mcg/kg/min)'}
  ],
  predictors:{
    rsbi:{ cutoff:105, betterCut:65, unit:'breaths/min/L', formula:'RR / TV(L)',
           note:'≤105 전통 기준(~80% 성공 예측). 특이도가 낮아(~64%) 하나만으로는 부족. ≤65면 readiness가 더 강함. 한 지표로 단정하지 않음.', grade:'B' },
    nif:{ cutoff:-25, strongCut:-30, unit:'cmH₂O',
          note:'NIF/MIP. < −25~−30 권장. cuff leak 동반 시 < −30이면 성공률 높음.', grade:'B' },
    cuffleak:{ volMin:110, pctMin:15.5, unit:'mL / %',
               note:'발관 후 후두부종(stridor) 예측. leak <110mL 또는 <15.5%면 위험→스테로이드 고려. 고위험군(장기삽관·여성·외상삽관) 권고. 단독결정 금지.', grade:'B' },
    pf:{ cutoff:150, unit:'mmHg', note:'PaO₂/FiO₂ >150 산소화 기준.', grade:'C' }
  },
  sbtTrial:{
    duration:[30,120],
    failCriteria:[
      'RR >35/min (5분 이상)',
      'SpO₂ <88–90% (5분 이상)',
      'HR >140 또는 20%↑ 지속',
      'SBP >180 또는 <90',
      '호흡곤란·발한·불안·흉부역설호흡'
    ],
    note:'SBT 30분(최대 120분) 동안 위 실패기준 없으면 통과. 대부분 실패는 ~20분 내 발현.'
  },
  sat:{ note:'SAT(진정중단)+SBT 짝지어 시행(coordinated)이 인공호흡 기간 단축. ABCDEF 번들 일부.' }
};

/* ── ENGINE ── */
function ventRound(x,n){ var p=Math.pow(10,n||2); return Math.round(x*p)/p; }

// 폐보호 TV: IBW(kg) → 6·7·8 mL/kg + plateau/driving 판정
function calcVentTV(ibw, plateau, peep){
  if(!ibw||ibw<=0) return null;
  var r={ tv6:Math.round(ibw*6), tv7:Math.round(ibw*7), tv8:Math.round(ibw*8) };
  if(plateau!=null){ r.plateau=plateau; r.plateauOk=(plateau<=VENT.plateauMax); }
  if(plateau!=null&&peep!=null){ r.driving=plateau-peep; r.drivingOk=((plateau-peep)<=VENT.drivingPressureMax); }
  return r;
}
// SBT readiness: 충족 체크 배열 → N/8
function calcSbtReady(checks){
  var total=VENT.sbtReadiness.length;
  var met=0; for(var i=0;i<checks.length;i++){ if(checks[i]) met++; }
  return { met:met, total:total, allMet:(met===total) };
}
// RSBI = RR / TV(L)
function calcRsbi(rr, tvL){
  if(!tvL||tvL<=0) return null;
  var v=ventRound(rr/tvL,1);
  var status = v<=VENT.predictors.rsbi.betterCut?'strong':(v<=VENT.predictors.rsbi.cutoff?'ok':'high');
  return { rsbi:v, status:status };
}
// cuff leak: 흡기TV, 호기TV → leak mL·%
function calcCuffLeak(insp, exp){
  if(!insp||insp<=0) return null;
  var ml=insp-exp;
  var pct=ventRound((ml/insp)*100,1);
  var risk=(ml<VENT.predictors.cuffleak.volMin || pct<VENT.predictors.cuffleak.pctMin);
  return { leakMl:ml, leakPct:pct, risk:risk };
}
// extubation 종합: 지표별 충족 병렬 (단정·합산 금지)
function calcExtubation(rsbiVal, nifVal, cuffMl, pfVal){
  var items=[];
  if(rsbiVal!=null) items.push({k:'RSBI', met:rsbiVal<=VENT.predictors.rsbi.cutoff});
  if(nifVal!=null)  items.push({k:'NIF',  met:nifVal<=VENT.predictors.nif.cutoff}); // 음수: ≤ -25
  if(cuffMl!=null)  items.push({k:'cuff leak', met:cuffMl>=VENT.predictors.cuffleak.volMin});
  if(pfVal!=null)   items.push({k:'P/F', met:pfVal>VENT.predictors.pf.cutoff});
  var metCount=0; for(var i=0;i<items.length;i++){ if(items[i].met) metCount++; }
  return { items:items, metCount:metCount, total:items.length };
}

/* ============================================================
   Vent §2~§4 — UI 렌더 (엔진은 vent_module 검증완료분)
   ============================================================ */
function ventNum(id){ var e=document.getElementById(id); if(!e)return null; var v=parseFloat(e.value); return isNaN(v)?null:v; }

// §2 SBT readiness 체크리스트 렌더 + 카운트
function toggleChk(cb){
  var lbl=cb.closest ? (cb.closest('.vent-chk')||cb.closest('.crrt-chk')) : cb.parentNode;
  if(!lbl){ lbl=cb.parentNode; }
  if(lbl){ if(cb.checked){ lbl.className=lbl.className.indexOf('checked')<0?lbl.className+' checked':lbl.className; } else { lbl.className=lbl.className.replace(/\s*checked/g,''); } }
}
function renderVentSbtList(){
  var box=document.getElementById('vent-sbt-list'); if(!box)return;
  var html='';
  for(var i=0;i<VENT.sbtReadiness.length;i++){
    var it=VENT.sbtReadiness[i];
    html+='<label class="vent-chk"><span>'+it.label+'</span><input type="checkbox" id="vchk-'+i+'" onchange="toggleChk(this);calcVentSbt()"></label>';
  }
  box.innerHTML=html;
}
function calcVentSbt(){
  var checks=[];
  for(var i=0;i<VENT.sbtReadiness.length;i++){
    var e=document.getElementById('vchk-'+i);
    checks.push(e?e.checked:false);
  }
  var r=calcSbtReady(checks);
  var out=document.getElementById('vent-sbt-out'); if(!out)return;
  var color=r.allMet?'var(--green)':'var(--orange)';
  var html='<div style="display:flex;align-items:center;gap:12px;padding:12px;background:var(--surface2);border-radius:10px;">';
  html+='<div style="font-size:30px;font-weight:800;color:'+color+';font-family:var(--mono);">'+r.met+'<span style="font-size:16px;color:var(--muted);">/'+r.total+'</span></div>';
  html+='<div style="font-size:13px;font-weight:700;color:'+color+';">'+(r.allMet?'✅ 모두 충족 — SBT 고려 가능 (참고)':(r.met+'개 충족 — 미충족 항목 확인'))+'</div>';
  html+='</div>';
  out.innerHTML=html;
}

// §3 예측지표 (RSBI·cuff·extubation 종합)
function calcVentPredict(){
  var rr=ventNum('vent-rr'), tvl=ventNum('vent-tvl'),
      insp=ventNum('vent-insp'), exp=ventNum('vent-exp'),
      nif=ventNum('vent-nif'), pf=ventNum('vent-pf');

  // RSBI
  var ro=document.getElementById('vent-rsbi-out');
  var rsbiVal=null;
  if(ro){
    var r=calcRsbi(rr,tvl);
    if(r){
      rsbiVal=r.rsbi;
      var c=r.status==='strong'?'var(--green)':(r.status==='ok'?'var(--orange)':'var(--red)');
      var lbl=r.status==='strong'?'≤65 강한 readiness':(r.status==='ok'?'≤105 전통 기준 충족':'>105 위험');
      ro.innerHTML='<div style="display:flex;align-items:center;gap:10px;padding:10px;background:var(--surface2);border-radius:8px;"><div style="font-size:24px;font-weight:800;color:'+c+';font-family:var(--mono);">'+r.rsbi+'</div><div style="font-size:12px;"><b style="color:'+c+';">'+lbl+'</b><br><span style="color:var(--muted);">breaths/min/L · 특이도 ~64%로 단독 불충분</span></div></div>';
    } else ro.innerHTML='';
  }

  // cuff leak
  var co=document.getElementById('vent-cuff-out');
  var cuffMl=null;
  if(co){
    var cl=calcCuffLeak(insp,exp);
    if(cl){
      cuffMl=cl.leakMl;
      var cc=cl.risk?'var(--red)':'var(--green)';
      co.innerHTML='<div style="display:flex;align-items:center;gap:10px;padding:10px;background:var(--surface2);border-radius:8px;"><div style="font-size:20px;font-weight:800;color:'+cc+';font-family:var(--mono);">'+cl.leakMl+'mL / '+cl.leakPct+'%</div><div style="font-size:12px;">'+(cl.risk?'<b style="color:var(--red);">⚠️ 후두부종 위험</b> (leak &lt;110mL 또는 &lt;15.5%) — 스테로이드 고려':'<b style="color:var(--green);">leak 충분</b>')+'<br><span style="color:var(--muted);">고위험군(장기삽관·여성·외상)에서 권고 · 이 값만으로 결정하지 않음</span></div></div>';
    } else co.innerHTML='';
  }

  // extubation 종합 (병렬)
  var eo=document.getElementById('vent-extub-out');
  if(eo){
    var ex=calcExtubation(rsbiVal, nif, cuffMl, pf);
    var html='<div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px;">종합 — 충족 지표 '+ex.metCount+'/'+ex.total+' (병렬 표시, 합산 아님)</div>';
    html+='<div style="display:flex;flex-wrap:wrap;gap:6px;">';
    for(var i=0;i<ex.items.length;i++){
      var it=ex.items[i];
      var bg=it.met?'var(--green-lt,#dcfce7)':'var(--red-lt,#fee2e2)';
      var fg=it.met?'var(--green)':'var(--red)';
      html+='<span style="font-size:12px;font-weight:700;color:'+fg+';background:'+bg+';border-radius:6px;padding:4px 10px;">'+(it.met?'✓':'✗')+' '+it.k+'</span>';
    }
    html+='</div>';
    eo.innerHTML=html;
  }
}

// ABGA + setting → 조정 제안. 룰을 독립 평가해 배열로 모음(확장 시 push만).
function calcVentSuggest(){
  var out=document.getElementById('vs-out');
  if(!out) return;
  var S=VENT_SUGGEST;

  // ABGA 값은 상단 ABGA 입력에서 가져옴(독립 재입력 불필요)
  var ph=parseFloat((document.getElementById('abg-ph')||{}).value);
  var co2=parseFloat((document.getElementById('abg-co2')||{}).value);
  var hco3=parseFloat((document.getElementById('abg-hco3')||{}).value);

  var tv=ventNum('vs-tv'), rr=ventNum('vs-rr'),
      fio2=ventNum('vs-fio2'), peep=ventNum('vs-peep'),
      plat=ventNum('vs-plateau'),
      ht=ventNum('ibw-height'), sex=(typeof ibwSex!=='undefined'?ibwSex:'male');

  var ibw=ht!=null?calcIBW(ht,sex):0;
  var tvPerKg=(ibw>0&&tv!=null)?tv/ibw:null;

  var sug=[];  // {sev:'high'|'mid'|'ok', axis, text}

  // ── 룰 1: 환기 (PaCO₂·pH) ──
  if(!isNaN(ph)&&!isNaN(co2)){
    if(ph<S.vent.phPermissiveMin && co2>S.vent.paco2NormalHigh){
      sug.push({sev:'high',axis:'환기',
        text:'pH '+ph+' < '+S.vent.phPermissiveMin+' + PaCO₂ '+co2+'↑ → <b>분당환기량 증량</b>. 폐보호 위해 <b>RR 우선 증량</b>(TV는 6mL/kg 상한 유지). permissive hypercapnia 허용 범위를 벗어난 상태입니다.'});
    } else if(co2>S.vent.paco2NormalHigh && ph>=S.vent.phPermissiveMin){
      sug.push({sev:'mid',axis:'환기',
        text:'PaCO₂ '+co2+'↑ but pH '+ph+' 허용범위 → <b>permissive hypercapnia 수용 가능</b>. 폐보호가 우선이면 현 setting 유지 고려.'});
    } else if(co2<S.vent.alkPaco2 && ph>S.vent.alkPh){
      sug.push({sev:'mid',axis:'과환기',
        text:'PaCO₂ '+co2+'↓ + pH '+ph+'↑ (호흡성 알칼리증) → <b>RR 감량</b>(또는 TV). 과환기 교정. auto-PEEP·호흡일 확인.'});
    } else if(co2>=S.vent.paco2NormalLow && co2<=S.vent.paco2NormalHigh){
      sug.push({sev:'ok',axis:'환기',text:'PaCO₂ '+co2+' 정상범위 — 환기 적정.'});
    }
  }

  // ── 룰 1b: RR · 분당환기량(MV = TV×RR) ──
  if(rr!=null){
    var mv = (tv!=null) ? Math.round(tv*rr/100)/10 : null;  // L/min
    var mvTxt = mv!=null ? ' · MV ≈ '+mv+' L/min' : '';
    if(rr>S.vent.rrHigh){
      sug.push({sev:'high',axis:'호흡수',
        text:'RR '+rr+' > '+S.vent.rrHigh+'/min'+mvTxt+' → 빈호흡. 환기 부족(PaCO₂↑)이거나 자발호흡 과다일 수 있습니다. ABGA·진정 깊이·통증·대사성 산증 보상 여부를 함께 확인합니다.'});
    } else if(rr<S.vent.rrLow){
      sug.push({sev:'mid',axis:'호흡수',
        text:'RR '+rr+' < '+S.vent.rrLow+'/min'+mvTxt+' → 저호흡. 진정 과다·중추성 억제 가능. PaCO₂ 상승 여부 확인.'});
    } else if(mv!=null && mv>S.vent.mvHigh){
      sug.push({sev:'mid',axis:'호흡수',
        text:'MV '+mv+' L/min > '+S.vent.mvHigh+' (RR '+rr+'·TV '+tv+') → 분당환기량 과다. PaCO₂ 낮으면 RR 또는 TV 감량 고려.'});
    } else if(mv!=null && mv<S.vent.mvLow){
      sug.push({sev:'mid',axis:'호흡수',
        text:'MV '+mv+' L/min < '+S.vent.mvLow+' (RR '+rr+'·TV '+tv+') → 분당환기량 부족 가능. PaCO₂ 상승 여부 확인.'});
    } else {
      sug.push({sev:'ok',axis:'호흡수',
        text:'RR '+rr+'/min'+mvTxt+' — 호흡수·분당환기량 적정 범위.'});
    }
  }

  // ── 룰 2: 산소화 (P/F·FiO₂·PEEP, ladder 연동) ──
  if(fio2!=null && fio2>0){
    var L=VENT.peepLadder;
    // 현재 FiO₂ step의 권장 PEEP
    var idx=-1; for(var i=0;i<L.fio2Steps.length;i++){ if(fio2>=L.fio2Steps[i]-0.001) idx=i; }
    if(idx>=0 && peep!=null){
      var recLo=L.lower[idx], recHi=L.higher[idx];
      if(peep<recLo){
        sug.push({sev:'mid',axis:'산소화',
          text:'FiO₂ '+fio2.toFixed(2)+'에서 PEEP '+peep+'은 ladder 하한('+recLo+') 미만 → <b>PEEP 상향 고려</b>(권장 '+recLo+'–'+recHi+'). 산소화 부족 시 FiO₂보다 PEEP 우선.'});
      } else {
        sug.push({sev:'ok',axis:'산소화',
          text:'FiO₂ '+fio2.toFixed(2)+' · PEEP '+peep+' → ladder 권장(Lower '+recLo+' / Higher '+recHi+') 범위 내.'});
      }
    }
    // weaning 영역
    if(fio2<=S.oxy.weanFio2 && peep!=null && peep<=S.oxy.weanPeep){
      sug.push({sev:'ok',axis:'weaning',
        text:'FiO₂ ≤'+S.oxy.weanFio2+' · PEEP ≤'+S.oxy.weanPeep+' → 산소화 측면 <b>SBT readiness 영역</b>. Weaning 탭 지표 확인.'});
    }
  }

  // ── 룰 3: 폐보호 (TV/kg) ──
  if(tvPerKg!=null){
    var tk=Math.round(tvPerKg*10)/10;
    if(tvPerKg>S.protect.tvPerKgMax){
      sug.push({sev:'high',axis:'폐보호',
        text:'현재 TV '+tv+'mL = <b>'+tk+' mL/kg</b>(IBW '+Math.round(ibw*10)/10+'kg) > '+S.protect.tvPerKgMax+' → <b>TV 감량</b>(목표 '+S.protect.tvPerKgTarget+'mL/kg ≈ '+Math.round(ibw*S.protect.tvPerKgTarget)+'mL). 과용량은 VILI로 이어질 수 있습니다.'});
    } else if(tvPerKg<S.protect.tvPerKgTarget-0.5){
      sug.push({sev:'mid',axis:'폐보호',
        text:'TV '+tv+'mL = '+tk+' mL/kg — 6 미만. 의도적 초저용량이 아니면 환기 부족 여부 확인.'});
    } else {
      sug.push({sev:'ok',axis:'폐보호',
        text:'TV '+tv+'mL = '+tk+' mL/kg — 폐보호 범위(6–8).'});
    }
  }

  // ── 룰 4: 압력 (Plateau · Driving pressure) ──
  if(plat!=null){
    if(plat>S.protect.plateauMax){
      sug.push({sev:'high',axis:'압력',
        text:'Plateau '+plat+' > '+S.protect.plateauMax+' cmH₂O → <b>TV 감량 또는 PEEP 재조정</b>을 고려합니다. 폐포 과신전이 우려됩니다.'});
    }
    if(peep!=null){
      var dp=plat-peep;
      if(dp<=0){
        sug.push({sev:'high',axis:'압력',
          text:'Driving P(ΔP) = '+plat+'−'+peep+' = <b>'+dp+'</b> ≤ 0 → PEEP이 Plateau 이상입니다. 물리적으로 성립하지 않는 조합이라 <b>입력값(Plateau·PEEP)을 확인</b>하세요.'});
      } else if(dp<S.protect.drivingMin){
        sug.push({sev:'high',axis:'압력',
          text:'Driving P(ΔP) = '+plat+'−'+peep+' = <b>'+dp+'</b> < '+S.protect.drivingMin+' → 비정상적으로 낮습니다. 이 ΔP로는 정상 TV가 나오기 어려워 <b>측정 오류·자발호흡 간섭·입력 오류</b>가 의심됩니다. plateau는 흡기말 정지(inspiratory hold) 상태에서 측정합니다.'});
      } else if(dp>S.protect.drivingMax){
        sug.push({sev:'high',axis:'압력',
          text:'Driving P(ΔP) = '+plat+'−'+peep+' = <b>'+dp+'</b> > '+S.protect.drivingMax+' → <b>TV↓ 또는 PEEP 적정화</b>로 ΔP 감소. ΔP가 plateau 단독보다 예후와 강하게 연관(Amato 2015).'});
      } else {
        sug.push({sev:'ok',axis:'압력',
          text:'Driving P = '+dp+' cmH₂O ('+S.protect.drivingMin+'–'+S.protect.drivingMax+') · Plateau '+plat+' ≤ '+S.protect.plateauMax+' — 압력 적정.'});
      }
    }
  }

  // 렌더
  if(sug.length===0){ out.innerHTML='<div style="font-size:12px;color:var(--muted);">ABGA·setting 입력 시 고려사항 표시</div>'; return; }
  // 심각도 정렬: high → mid → ok
  var order={high:0,mid:1,ok:2};
  sug.sort(function(a,b){ return order[a.sev]-order[b.sev]; });

  var html='';
  for(var k=0;k<sug.length;k++){
    var s=sug[k];
    var col=s.sev==='high'?'var(--red)':(s.sev==='mid'?'var(--orange)':'var(--green)');
    var bg=s.sev==='high'?'var(--red-lt,#fee2e2)':(s.sev==='mid'?'#fff7ed':'var(--green-lt,#dcfce7)');
    var icon=s.sev==='high'?'🔴':(s.sev==='mid'?'🟡':'🟢');
    html+='<div style="display:flex;gap:8px;padding:9px 11px;background:'+bg+';border-radius:8px;margin-bottom:6px;font-size:12.5px;line-height:1.5;">'
      + '<span>'+icon+'</span>'
      + '<div><b style="color:'+col+';">['+s.axis+']</b> '+s.text+'</div></div>';
  }
  html+='<div class="ban ban-caution" style="margin-top:8px;"><span class="ban-icon">⚠️</span><span>'+S.disclaimer+'</span></div>';
  out.innerHTML=html;
}

// Plateau / Driving pressure 평가 — 죽어있던 calcVentTV 로직 활용
function calcVentDP(){
  var out=document.getElementById('vent-dp-out');
  if(!out) return;
  var plat=ventNum('vs-plateau'), peep=ventNum('vs-peep');
  if(plat==null && peep==null){ out.innerHTML=''; return; }

  var html='<div style="display:flex;flex-wrap:wrap;gap:8px;">';

  // Plateau 판정
  if(plat!=null){
    var pOk=plat<=VENT.plateauMax;
    var pc=pOk?'var(--green)':'var(--red)';
    var pbg=pOk?'var(--green-lt,#dcfce7)':'var(--red-lt,#fee2e2)';
    html+='<div style="flex:1;min-width:140px;padding:10px;background:'+pbg+';border-radius:8px;">'
      + '<div style="font-size:10.5px;color:var(--muted);text-transform:uppercase;">Plateau</div>'
      + '<div style="font-size:22px;font-weight:800;font-family:var(--mono);color:'+pc+';">'+plat+'</div>'
      + '<div style="font-size:11px;color:'+pc+';font-weight:700;">'+(pOk?'≤30 적정':'>30 폐손상 우려')+'</div></div>';
  }

  // Driving pressure = Plateau − PEEP
  if(plat!=null && peep!=null){
    var dp=plat-peep;
    var dpMin=(VENT_SUGGEST&&VENT_SUGGEST.protect)?VENT_SUGGEST.protect.drivingMin:5;
    var dState, dLabel;
    if(dp<=0){ dState='bad'; dLabel='≤0 입력 확인'; }
    else if(dp<dpMin){ dState='bad'; dLabel='<'+dpMin+' 비정상·측정 확인'; }
    else if(dp<=VENT.drivingPressureMax){ dState='ok'; dLabel='적정 ('+dpMin+'–'+VENT.drivingPressureMax+')'; }
    else { dState='bad'; dLabel='>'+VENT.drivingPressureMax+' 예후 불리'; }
    var dc=dState==='ok'?'var(--green)':'var(--red)';
    var dbg=dState==='ok'?'var(--green-lt,#dcfce7)':'var(--red-lt,#fee2e2)';
    html+='<div style="flex:1;min-width:140px;padding:10px;background:'+dbg+';border-radius:8px;">'
      + '<div style="font-size:10.5px;color:var(--muted);text-transform:uppercase;">Driving P (ΔP)</div>'
      + '<div style="font-size:22px;font-weight:800;font-family:var(--mono);color:'+dc+';">'+dp+'</div>'
      + '<div style="font-size:11px;color:'+dc+';font-weight:700;">'+dLabel+'</div>'
      + '<div style="font-size:10px;color:var(--muted);">'+plat+' − '+peep+'</div></div>';
  }
  html+='</div>';

  if(plat!=null && peep!=null){
    var dp2=plat-peep;
    if(dp2<=0){
      html+='<div class="ban ban-caution" style="margin-top:8px;"><span class="ban-icon">⚠️</span><span><b>ΔP ≤0:</b> PEEP이 Plateau 이상입니다. 성립할 수 없는 조합이라 입력값을 확인하세요.</span></div>';
    } else if(dp2<((VENT_SUGGEST&&VENT_SUGGEST.protect)?VENT_SUGGEST.protect.drivingMin:5)){
      html+='<div class="ban ban-caution" style="margin-top:8px;"><span class="ban-icon">⚠️</span><span><b>ΔP가 비정상적으로 낮음:</b> 이 ΔP로는 정상 TV가 나오기 어렵습니다. plateau는 흡기말 정지 상태에서 측정하며, 자발호흡 간섭·측정 오류를 확인하세요.</span></div>';
    } else if(dp2>VENT.drivingPressureMax){
      html+='<div class="ban ban-caution" style="margin-top:8px;"><span class="ban-icon">⚠️</span><span><b>ΔP >15:</b> TV 무작정 증량 말고 <b>TV↓ 또는 PEEP 적정화</b>로 ΔP를 낮추세요. ΔP는 plateau 단독보다 예후와 강하게 연관(Amato NEJM 2015).</span></div>';
    }
  }
  out.innerHTML=html;
}

// FiO₂–PEEP ladder 렌더 + 현재 FiO₂ 구간 강조
function renderPeepLadder(){
  var L=VENT.peepLadder;
  var tb=document.getElementById('peep-ladder-tbody');
  if(!tb) return;
  var fi=ventNum('vs-fio2');
  // 현재 FiO₂가 속하는 step 인덱스(가장 가까운 하한 step)
  var activeIdx=-1;
  for(var i=0;i<L.fio2Steps.length;i++){
    if(fi!=null && fi>=L.fio2Steps[i]-0.001) activeIdx=i;
  }
  var rows='';
  for(var j=0;j<L.fio2Steps.length;j++){
    var on=(j===activeIdx);
    var bg=on?'background:var(--accent-lt,#e0f2fe);':'';
    var bd=on?'border-left:3px solid var(--accent);':'border-left:3px solid transparent;';
    rows+='<tr style="'+bg+bd+'">'
      + '<td style="padding:7px 12px;font-family:var(--mono);font-weight:'+(on?'800':'400')+';'+(on?'color:var(--accent);':'')+'">'+L.fio2Steps[j].toFixed(1)+(on?' ◀':'')+'</td>'
      + '<td style="padding:7px 12px;text-align:center;font-family:var(--mono);'+(on?'font-weight:800;color:var(--accent);':'')+'">'+L.lower[j]+'</td>'
      + '<td style="padding:7px 12px;text-align:center;font-family:var(--mono);'+(on?'font-weight:800;color:var(--accent);':'')+'">'+L.higher[j]+'</td>'
      + '</tr>';
  }
  tb.innerHTML=rows;

  var rec=document.getElementById('peep-ladder-rec');
  if(rec){
    if(activeIdx>=0){
      rec.innerHTML='<div style="display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--surface2);border-radius:8px;font-size:13px;">'
        + '<span style="color:var(--muted);">FiO₂ '+L.fio2Steps[activeIdx].toFixed(1)+' 권장 PEEP:</span>'
        + '<b style="color:var(--accent);font-family:var(--mono);">Lower '+L.lower[activeIdx]+'</b>'
        + '<span style="color:var(--muted2);">/</span>'
        + '<b style="color:var(--cyan);font-family:var(--mono);">Higher '+L.higher[activeIdx]+'</b>'
        + ' <span style="color:var(--muted);">cmH₂O</span></div>';
    } else rec.innerHTML='';
  }
}

// 공용 Ventilator Setting 변경 시 의존 모듈 전부 재계산 (Single Source of Truth)
function renderVentSummary(){
  var out=document.getElementById('vent-summary'); if(!out) return;
  var tv=ventNum('vs-tv'), peep=ventNum('vs-peep'), plat=ventNum('vs-plateau');
  var ht=ventNum('ibw-height'), sex=(typeof ibwSex!=='undefined'?ibwSex:'male');
  var ibw=ht!=null?calcIBW(ht,sex):0;
  var S=(typeof VENT_SUGGEST!=='undefined')?VENT_SUGGEST:null;
  var cards='';

  // TV mL/kg
  if(tv!=null && ibw>0){
    var perKg=Math.round(tv/ibw*10)/10;
    var c=(perKg>8)?'var(--red)':(perKg<5.5?'var(--orange)':'var(--green)');
    var lbl=(perKg>8)?'상한 초과':(perKg<5.5?'낮음':'적정');
    cards+='<div style="flex:1;min-width:84px;background:var(--surface2);border-radius:9px;padding:9px 8px;text-align:center;">'
         +'<div style="font-size:9.5px;color:var(--muted);font-weight:700;text-transform:uppercase;">TV/kg</div>'
         +'<div style="font-size:20px;font-weight:800;color:'+c+';font-family:var(--mono);line-height:1.1;">'+perKg+'</div>'
         +'<div style="font-size:9px;color:'+c+';font-weight:700;">'+lbl+'</div></div>';
  }
  // Driving pressure
  if(plat!=null && peep!=null){
    var dp=plat-peep;
    var dpMin=(S&&S.protect)?S.protect.drivingMin:5, dpMax=(S&&S.protect)?S.protect.drivingMax:15;
    var dc=(dp<=0||dp<dpMin||dp>dpMax)?'var(--red)':'var(--green)';
    var dl=(dp<=0)?'입력확인':(dp<dpMin?'비정상':(dp>dpMax?'높음':'적정'));
    cards+='<div style="flex:1;min-width:84px;background:var(--surface2);border-radius:9px;padding:9px 8px;text-align:center;">'
         +'<div style="font-size:9.5px;color:var(--muted);font-weight:700;text-transform:uppercase;">ΔP</div>'
         +'<div style="font-size:20px;font-weight:800;color:'+dc+';font-family:var(--mono);line-height:1.1;">'+dp+'</div>'
         +'<div style="font-size:9px;color:'+dc+';font-weight:700;">'+dl+'</div></div>';
  }
  // 제안 경고 수 (🔴 high 개수)
  var vsOut=document.getElementById('vs-out');
  if(vsOut){
    var highCount=(vsOut.innerHTML.match(/🔴/g)||[]).length;
    var wc=highCount>0?'var(--red)':'var(--green)';
    cards+='<div style="flex:1;min-width:84px;background:var(--surface2);border-radius:9px;padding:9px 8px;text-align:center;">'
         +'<div style="font-size:9.5px;color:var(--muted);font-weight:700;text-transform:uppercase;">주의 항목</div>'
         +'<div style="font-size:20px;font-weight:800;color:'+wc+';font-family:var(--mono);line-height:1.1;">'+highCount+'</div>'
         +'<div style="font-size:9px;color:'+wc+';font-weight:700;">'+(highCount>0?'확인 필요':'양호')+'</div></div>';
  }

  out.innerHTML = cards ? '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">'+cards+'</div>' : '';
}

function recalcVentAll(){
  try{ renderPeepLadder(); }catch(e){}   // FiO₂ → ladder
  try{ calcVentDP(); }catch(e){}         // Plateau·PEEP → driving pressure
  try{ if(typeof cIBW==='function') cIBW(); }catch(e){}  // TV → 현재 mL/kg 평가 (+ 내부에서 제안 갱신)
  try{ calcVentSuggest(); }catch(e){}    // ABGA + setting → 제안 (cIBW가 이미 불러도 멱등)
  try{ if(typeof renderVentSummary==='function') renderVentSummary(); }catch(e){}  // 요약 카드 (제안 결과 읽음)
  // RSBI(calcVentPredict)는 weaning 전용 독립 입력이라 의도적으로 제외
}
function initVent(){ renderVentSbtList(); calcVentSbt(); calcVentPredict(); recalcVentAll(); }


/* ===== CRRT 모듈 주입 (v0.4) ===== */
/* ============================================================
   CRRT 모듈 v0.4 — DATA + ENGINE
   지속신대체요법 용량·FF·전해질·항응고·산염기 조언자
   additive 가산, 기존 무손상. 임상수치 전부 CRRT 객체.
   출처: KSN CKRT 2025, KDIGO 2012, UAB/Tolwani FF, PLoS One 2020 등
   ============================================================ */
var CRRT = {
  dose: {
    standard:[20,25], highDoseNotRecommended:40, deliveredTarget:0.8,
    highDoseException:'중증 대사이상·고암모니아혈증(>100 µmol/L)·중증 고K에서 50 mL/kg/h 고려',
    cvvhdfNote:'CVVHDF: 전치환(pre-PBP)+후치환(post)+투석액(dialysate)+net UF',
    src:'KSN CKRT 2025 KQ2 · Springer Crit Care 2021'
  },
  ff: {
    targetMax:25, warnAt:20, dangerAt:25,
    note:'필터 응고·수명 직결. BFR↑·전치환↑로 FF↓. 빈혈(저Hct)은 plasma flow↑로 FF 유리. dialysate는 FF 무관(확산). FF>25% → 응고·막파열 위험.',
    hctNote:'post-filter Hct 0.40(FF~30%)이 실용 상한. CRRT는 더 보수적 권장.',
    src:'UAB CRRT Academy 2018 · Tolwani 2018 · Deranged Physiology'
  },
  electrolyteBags: {
    products: [
      { id:'bag:hemosol_b0',  name:'Hemosol B0 / Prismasol B0', label:'K-free 용액', brands:'Hemosol B0 / Prismasol B0 / MultiBic K-free', indication:'심한 고K. K를 적극적으로 빼야 할 때', K:0, P:0,   HCO3:32, Ca:1.75, note:'무K·무P. 고K 교정 기본액.' },
      { id:'bag:prismasol_2', name:'Prismasol 2',               label:'2K 용액',     brands:'Prismasol 2 / MultiBic 2K',                  indication:'경증 고K~정상 유지. K 완만히 하강', K:2, P:0,   HCO3:32, Ca:1.75, note:'경증 고K~정상 유지.' },
      { id:'bag:prismasol_3', name:'MultiBic 3K',               label:'3K 용액',     brands:'MultiBic 3K',                                indication:'가장 범용. K 정상 유지가 목표', K:3, P:0,   HCO3:35, Ca:1.5,  note:'가장 범용. P 별도(무인산).' },
      { id:'bag:prismasol_4', name:'Prismasol 4 / Multibic 4K', label:'4K 용액',     brands:'Prismasol 4 / MultiBic 4K',                  indication:'저K 위험군. K 하강 방지', K:4, P:0,   HCO3:32, Ca:1.5,  note:'저K 위험군. P 별도.' },
      { id:'bag:phoxilium',   name:'Phoxilium',                 label:'P 함유 용액', brands:'Phoxilium',                                  indication:'저K + 저P 동시. 인 보충 필요 시', K:4, P:1.2, HCO3:30, Ca:1.25, note:'저K+저P 동시. Hemosol 대비 상대적 대사산증·저Ca.' },
      { id:'bag:biphozyl',    name:'Biphozyl',                  label:'저HCO₃+P 용액', brands:'Biphozyl',                                indication:'RCA 중 대사알칼리증 교정 (특수)', K:4, P:1.0, HCO3:22, Ca:0,    note:'저HCO₃+P. RCA 대사알칼리증 교정용.' }
    ],
    hypoKincidence:'최대 24%', hypoPincidence:'27–78% (고용량일수록↑)',
    /* P0-2: K 기반 백 선택 매트릭스 (DATA화 — suggestPremixBag이 순회).
       순서대로 첫 매칭. kMin='초과(>)' 기준, pMax=null이면 P 무관.
       검증: 3111 격자케이스 if-else와 100% 일치 (무회귀 동결).
       근거: PLoS One 2020(PMC7485827) group3 백 선택, KSN CKRT 2025 */
    selectMatrix:[
      { kMin:6.0, pMax:null, bag:'bag:hemosol_b0',  reason:'고K 우선 교정(무K 고용량)' },
      { kMin:4.5, pMax:3.5,  bag:'bag:phoxilium',   reason:'P 보충 동반(K4 유의)' },
      { kMin:4.5, pMax:null, bag:'bag:prismasol_2', reason:'K2 완만 하강' },
      { kMin:3.5, pMax:3.5,  bag:'bag:phoxilium',   reason:'K+P 동시 보충' },
      { kMin:3.5, pMax:null, bag:'bag:prismasol_4', reason:'저K 예방' },
      { kMin:-1,  pMax:3.5,  bag:'bag:phoxilium',   reason:'K4+P + 별도 KCl 보충 고려' },
      { kMin:-1,  pMax:null, bag:'bag:prismasol_4', reason:'K4 + 별도 KCl 보충 고려' }
    ],
    selectMatrixSrc:'PLoS One 2020(PMC7485827) · KSN CKRT 2025',
    guideline:{ rec:'고인산혈증 없으면 인 함유 투석액으로 저인산 예방 고려', grade:'조건부 권고', evidence:'매우 낮음', src:'KSN CKRT 2025' },
    phosphateMix:[
      { cond:'P >4 mg/dL',  mix:'Prismasol 100%',                reason:'인 보충 불필요, 고인산 주의' },
      { cond:'P 2–4 mg/dL', mix:'Phoxilium 50% + Prismasol 50%', reason:'점진적 인 보충' },
      { cond:'P <2 mg/dL',  mix:'Phoxilium 100%',                reason:'적극적 인 보충' }
    ],
    phosphateMixSrc:'PLoS One 2020(PMC7485827) · Phoxilium 효과 연구(PMC8476306) · 국내 ICU 실무',
    legacyKclMix:{
      note:'무K액(Hemosol B0)에 KCl mix. 현재 premix 백 전환 추세이나 백 미보유 기관 사용.',
      caution:'Hemosol B0 첨가 시 총 K ≤4 mmol/L(라벨). 수동 mix는 농도오류·오염 위험.'
    },
    src:'PLoS One 2020 · EBP 2022 · Frontiers Med 2022'
  },
  magnesium:{ fluidConc:[1.0,1.5], note:'상용액 Mg 1–1.5 mEq/L. Phoxilium은 Mg보충 필요↓. RCA 시 citrate가 Mg chelate→소실↑.', src:'ScienceDirect 2016' },
  calcium:{ fluidConc:3.0, hyperCaStrategy:'systemic iCa ≥1.4 mmol/L 시 Ca-free 챔버 단독 — Mg 동시 소실 주의', note:'비-RCA: 투석액 Ca ~3 mEq/L 중립~경度 양균형.', src:'ScienceDirect 2016 · EBP 2022' },
  nafamostat:{
    standard:'국내 CRRT 항응고 사실상 표준(특히 출혈위험군). 단반감기(~8분) serine protease 억제제 → 체외순환 국한 효과.',
    dose:{ initial:[20,50], unit:'mg/h', titrate:'5–30 mg/h 적정(관찰연구).', start:20, bolusOption:'1 mg/kg → 1 mg/kg/h 유지' },
    mix:{ priming:'2 vial(100mg)+5%DW 2mL→NS 1000mL', infusion:'50mg/50mL=1mg/mL (또는 200mg/50mL=4mg/mL)', adjust:'응고 시 5mg/h↑, 출혈/aPTT과연장 시 ↓' },
    monitor:{ act:[150,250], aptt:[50,70], note:'post-filter ACT 150–250s 또는 aPTT 50–70s. aPTT가 ACT보다 용량 상관성 높음.' },
    caution:'고K혈증(aldosterone 억제·Na-K ATPase 저하, 수시간 내)·과민반응·무과립구증. K 추세 감시. 출혈위험 heparin보다 낮음.',
    legacyRef:{ recipe:'INAFA50 200mg(4V)+5%DW 50mL=4mg/mL. 초기1h 5ugtt→2.5ugtt. 12h내 응고 시 0.5ugtt 증량.', converted:'5ugtt≈20mg/h(초기), 2.5ugtt≈10mg/h(유지) [60gtt/mL 환산]', validation:'환산 20/10mg/h은 현행 표준(5–30, 초기20–50)과 정합. 출처 불명확 — 참조용.' },
    src:'BMC Nephrol 2024 · Renal Replacement Ther 2025 · ClinicalTrials NCT01761994 · PLoS One 2014'
  },
  heparin:{ // [drug:heparin] nafamostat·citrate 미사용 시
    priming:'5,000–10,000 IU + NS 1L',
    bolus:'1,000–5,000 IU (체중 15–30 IU/kg, max 5,000)',
    infusion:'25,000 IU + NS 50mL = 500 IU/mL (또는 2,000IU/1L=2IU/mL)',
    maintenance:'5–10 IU/kg/h (≈400–700 IU/h) pre-filter',
    target:'circuit aPTT 1.5–2.0배(45–60s) 또는 anti-Xa 0.3–0.6, 6h마다',
    reversal:'protamine (heparin 100IU당 1mg)',
    contraindication:'활동성 출혈·HIT·혈소판<50k·INR>1.8 → nafamostat/RCA. 반감기 90분(신부전 시 3h).',
    src:'Anticoagulation in RRT (PMC7347059) · CRRT heparin nomogram (PMC7430360) · KDIGO 2012'
  },
  rca:{
    indication:'KDIGO/KSN 우선(가용 시). 국내는 citrate 백 보급 제한으로 nafamostat 대체 흔함. 간부전·쇼크·젖산산증 축적 위험.',
    postFilterICa:{ target:[0.25,0.35], max:0.6, unit:'mmol/L', note:'필터 효율. 0.25–0.35 표준(혈중 citrate~4–6 mmol/L).' },
    systemicICa:{ target:[1.0,1.2], unit:'mmol/L', note:'환자 안전. CaCl₂ 정주 보충.' },
    accumulation:{ ratioCut:2.5, warnCut:2.4, unit:'total Ca / iCa', note:'total/iCa ≥2.5 = 축적(간대사 한계). lactate≥3.4·PT연장 예측.', action:'ratio>2.4: citrate 20분 중단 후 0.5 mmol/L 감량 재시작. 또는 투석액 증량.' },
    src:'Renal Fellow Network · Springer Crit Care 2017 · CKJ 2023 · KSN 2025'
  },
  acidBase:{
    bufferChoice:'bicarbonate',
    guideline:[
      { cond:'AKI + 순환쇼크',       rec:'bicarbonate(>lactate)', grade:'KDIGO 1B (강한 권고)' },
      { cond:'AKI + 간부전/젖산산증', rec:'bicarbonate(>lactate)', grade:'KDIGO 2B (조건부)' }
    ],
    fluidHCO3:'상용액 HCO₃ 최대 ~35 mmol/L. AKI+CRRT 대부분 산증 → 산증 교정이 흔한 주적응증.',
    phoxiliumNote:'Phoxilium(HCO₃30)은 Hemosol 대비 상대적 대사산증·저Ca — 산증 환자 주의.',
    biphozylNote:'RCA 난치성 대사알칼리증 시 Phoxilium→Biphozyl 전환(HCO₃ 부하↓; 연구: HCO₃27.7→25.8, BE4.0→1.8 within 24h).',
    citrateAlkalosis:'RCA에서 citrate→bicarbonate 대사로 알칼리증 가능. pH>7.5 → overload 의심.',
    src:'KDIGO 2012 · Frontiers Med 2022 · Biphozyl 2021'
  }
};

/* ── ENGINE (순수 함수) ── */
function crrtRound(x,n){ var p=Math.pow(10,n||2); return Math.round(x*p)/p; }

function calcEffluentDose(pre,post,dial,netUF,weight){
  if(!weight||weight<=0) return null;
  return crrtRound((pre+post+dial+netUF)/weight,2);
}
function calcFilFraction(bfr,hct,pre,post,netUF,pbp){
  pbp=pbp||0;
  if(!bfr||bfr<=0||hct<0||hct>=1) return null;
  var plasma=bfr*60*(1-hct);
  var totalUF=pre+post+netUF+pbp;
  var denom=plasma+pre+pbp;
  if(denom<=0) return null;
  return crrtRound((totalUF/denom)*100,1);
}
function calcDeliveredRatio(actual,prescribed){
  if(!prescribed||prescribed<=0) return null;
  return crrtRound(actual/prescribed,2);
}
function suggestPremixBag(K,P){
  // K mmol/L, P mg/dL → bag id + reason. 임계는 CRRT.electrolyteBags.selectMatrix(DATA)에서 읽음.
  if(K==null||P==null) return null;
  var mx=CRRT.electrolyteBags.selectMatrix;
  for(var i=0;i<mx.length;i++){
    var r=mx[i];
    if(K>r.kMin && (r.pMax==null || P<=r.pMax)) return { bag:r.bag, reason:r.reason };
  }
  return null;
}
function calcCaRatio(totalCa,systemicICa,unit){
  if(totalCa==null||!systemicICa) return null;
  var t = (unit==='mg/dL') ? totalCa*0.25 : totalCa; // mg/dL→mmol/L
  return crrtRound(t/systemicICa,2);
}
function checkRcaTargets(postICa,systemicICa){
  var pt=CRRT.rca.postFilterICa.target, st=CRRT.rca.systemicICa.target;
  return {
    post: postICa==null?null:(postICa>=pt[0]&&postICa<=pt[1]?'ok':(postICa<pt[0]?'low':'high')),
    systemic: systemicICa==null?null:(systemicICa>=st[0]&&systemicICa<=st[1]?'ok':(systemicICa<st[0]?'low':'high'))
  };
}
function nafamostatLegacyMgH(ugtt,concMgMl){ return crrtRound(ugtt*concMgMl,1); } // 60gtt/mL: ugtt≈mL/h
/* ============================================================
   CRRT 모듈 — UI 렌더 (엔진은 위 crrt_module 검증완료분 사용)
   ============================================================ */
function crrtBagById(id){
  for(var i=0;i<CRRT.electrolyteBags.products.length;i++){
    if(CRRT.electrolyteBags.products[i].id===id) return CRRT.electrolyteBags.products[i];
  }
  return null;
}
function crrtFFColor(ff){
  if(ff==null) return 'var(--muted)';
  if(ff<CRRT.ff.warnAt) return 'var(--green)';
  if(ff<CRRT.ff.dangerAt) return 'var(--orange)';
  return 'var(--red)';
}
function crrtNum(id){ var e=document.getElementById(id); if(!e)return null; var v=parseFloat(e.value); return isNaN(v)?null:v; }

function calcCRRT(){
  var pre=crrtNum('crrt-pre')||0, post=crrtNum('crrt-post')||0, dial=crrtNum('crrt-dial')||0,
      uf=crrtNum('crrt-uf')||0, bfr=crrtNum('crrt-bfr'), hct=crrtNum('crrt-hct'), wt=crrtNum('crrt-wt'),
      actual=crrtNum('crrt-actual');
  var out=document.getElementById('crrt-dose-out'); if(!out)return;

  var dose=calcEffluentDose(pre,post,dial,uf,wt);
  var ff=calcFilFraction(bfr,hct,pre,post,uf,0);
  var prescribed=pre+post+dial+uf;
  var delivered=(actual!=null)?calcDeliveredRatio(actual,prescribed):null;

  var html='';
  // dose 카드
  var doseColor='var(--teal)', doseNote='';
  if(dose!=null){
    if(dose>CRRT.dose.highDoseNotRecommended){ doseColor='var(--red)'; doseNote='⚠️ &gt;40 mL/kg/h — 통상 무이득(중증 대사이상·고암모니아 예외)'; }
    else if(dose>=CRRT.dose.standard[0]&&dose<=CRRT.dose.standard[1]){ doseColor='var(--green)'; doseNote='✅ 권고 범위 20–25'; }
    else if(dose<CRRT.dose.standard[0]){ doseColor='var(--orange)'; doseNote='권고 하한(20) 미만'; }
    else { doseColor='var(--orange)'; doseNote='권고 상한(25) 초과 ~40'; }
  }
  html+='<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;margin-bottom:10px;">';
  html+='<div style="background:var(--surface2);border-radius:10px;padding:12px;text-align:center;">'
      + '<div style="font-size:11px;color:var(--muted);font-weight:700;text-transform:uppercase;">Effluent Dose</div>'
      + '<div style="font-size:26px;font-weight:800;color:'+doseColor+';font-family:var(--mono);">'+(dose!=null?dose:'—')+'</div>'
      + '<div style="font-size:11px;color:var(--muted);">mL/kg/h</div>'
      + '<div style="font-size:11px;color:'+doseColor+';font-weight:700;margin-top:4px;">'+doseNote+'</div></div>';
  // FF 카드
  var ffColor=crrtFFColor(ff), ffNote='';
  if(ff!=null){
    if(ff>=CRRT.ff.dangerAt) ffNote='🔴 &gt;25% — 응고·막파열 위험. BFR↑ 또는 전치환↑ 고려';
    else if(ff>=CRRT.ff.warnAt) ffNote='🟠 20–25% 경계 — 모니터링';
    else ffNote='🟢 &lt;20% 양호';
  }
  html+='<div style="background:var(--surface2);border-radius:10px;padding:12px;text-align:center;">'
      + '<div style="font-size:11px;color:var(--muted);font-weight:700;text-transform:uppercase;">Filtration Fraction</div>'
      + '<div style="font-size:26px;font-weight:800;color:'+ffColor+';font-family:var(--mono);">'+(ff!=null?ff+'%':'—')+'</div>'
      + '<div style="font-size:11px;color:var(--muted);">목표 &lt;20–25%</div>'
      + '<div style="font-size:11px;color:'+ffColor+';font-weight:700;margin-top:4px;">'+ffNote+'</div></div>';
  html+='</div>';
  // delivered
  if(delivered!=null){
    var dColor=delivered>=CRRT.dose.deliveredTarget?'var(--green)':'var(--orange)';
    html+='<div class="ban '+(delivered>=CRRT.dose.deliveredTarget?'ban-info':'ban-caution')+'"><span class="ban-icon">📉</span><span><b>Delivered/Prescribed:</b> <span style="color:'+dColor+';font-weight:800;">'+delivered+'</span> (목표 &gt;0.8). down-time·필터응고로 실제 전달량은 처방의 80–85%로 감소 흔함.</span></div>';
  }
  html+='<div class="ban ban-info" style="margin-top:8px;"><span class="ban-icon">💡</span><span><b>FF 원리:</b> dialysate는 FF 무관(확산). 전치환↑·BFR↑로 FF↓. 빈혈(저Hct)은 plasma flow↑로 FF 유리. <b>[현장 팁]</b> BFR 130→150 전환이 FF를 응고 한계(25%) 아래로 끌어내리는 흔한 전략.</span></div>';
  out.innerHTML=html;
  if(typeof renderCRRTSummary==='function'){ try{ renderCRRTSummary(); }catch(e){} }
}

function calcCRRTbag(){
  var K=crrtNum('crrt-k'), P=crrtNum('crrt-p');
  var out=document.getElementById('crrt-bag-out'); if(!out)return;
  var sel=suggestPremixBag(K,P);
  if(!sel){ out.innerHTML=''; return; }
  var bag=crrtBagById(sel.bag);
  var html='<div style="background:var(--teal-lt,#ccfbf1);border:1.5px solid var(--teal);border-radius:10px;padding:12px;">';
  html+='<div style="font-size:11px;color:var(--teal);font-weight:700;text-transform:uppercase;">매칭 용액 (참고)</div>';
  html+='<div style="font-size:18px;font-weight:800;color:var(--teal);margin:2px 0;">'+(bag.label||bag.name)+'</div>';
  html+='<div style="font-size:11px;color:var(--muted);margin-bottom:2px;">'+(bag.brands||bag.name)+'</div>';
  html+='<div style="font-size:12px;color:var(--muted);">'+sel.reason+'</div>';
  html+='<div style="font-size:12px;color:var(--ink,#1a2230);margin-top:6px;font-family:var(--mono);">K '+bag.K+' · P '+bag.P+' · HCO₃ '+bag.HCO3+' · Ca '+bag.Ca+' (mmol/L)</div>';
  html+='<div style="font-size:11px;color:var(--muted);margin-top:4px;">'+bag.note+'</div>';
  html+='</div>';
  // P 혼합 전략 (국내 — Phoxilium/Prismasol 비율)
  if(P!=null){
    var mix='';
    if(P>4)      mix='<b>P &gt;4:</b> Prismasol 100% (인 보충 불필요, 고인산 주의)';
    else if(P>=2) mix='<b>P 2–4:</b> Phoxilium 50% + Prismasol 50% (점진적 인 보충)';
    else          mix='<b>P &lt;2:</b> Phoxilium 100% (적극적 인 보충)';
    html+='<div class="ban ban-info" style="margin-top:8px;"><span class="ban-icon">🧪</span><span><b>[국내 일반] 인(P) 기반 백 혼합:</b><br>'+mix+'<br><span style="color:var(--muted);font-size:11px;">Phoxilium(P 1.2)으로 hypophosphatemia·hypokalemia 동시 예방. 대형병원 흔한 비율 조절 방식.</span></span></div>';
  }
  // pH 기반 백 보정 (산염기 통합)
  var pH=crrtNum('crrt-ph');
  if(pH!=null){
    var phMsg='', phCls='ban-info', phIcon='🧴';
    if(pH<7.15){ phCls='ban-warn'; phIcon='🚨'; phMsg='<b>pH '+pH+' &lt;7.15 생명위협 산증:</b> HCO₃ 高함유액(Prismasol/Hemosol, HCO₃ 32) 위주 + CRRT 시작과 동시에 IV NaHCO₃ 일시 병용 고려. 안정 시 드립 중단.'; }
    else if(pH<7.25){ phMsg='<b>pH '+pH+' 산증:</b> Prismasol/Hemosol(HCO₃ 32) 위주로 교정. Phoxilium(HCO₃ 30)은 교정력 약해 단독 부적합.'; }
    else if(pH<=7.30){ phMsg='<b>pH '+pH+' 경증 산증:</b> Prismasol 위주. 저K·저P 동반 시 Phoxilium 일부 혼합 가능.'; }
    else if(pH>7.50){ phCls='ban-warn'; phIcon='🔴'; phMsg='<b>pH '+pH+' &gt;7.5 알칼리증:</b> RCA 시 citrate net overload 의심. citrate 감량 또는 Phoxilium→Biphozyl(HCO₃ 22) 전환 고려.'; }
    else { phMsg='<b>pH '+pH+' 정상~경계:</b> Phoxilium 사용 가능(저K·저P 동반 시 유리).'; }
    html+='<div class="ban '+phCls+'" style="margin-top:8px;"><span class="ban-icon">'+phIcon+'</span><span><b>[산염기] pH 기반 백 보정:</b><br>'+phMsg+'</span></div>';
  }
  out.innerHTML=html;
  if(typeof renderCRRTSummary==='function'){ try{ renderCRRTSummary(); }catch(e){} }
}

function calcCRRTrca(){
  var post=crrtNum('crrt-postica'), sys=crrtNum('crrt-sysica'), total=crrtNum('crrt-totalca');
  var out=document.getElementById('crrt-rca-out'); if(!out)return;
  var t=checkRcaTargets(post,sys);
  var ratio=calcCaRatio(total,sys,'mg/dL');
  function colr(s){ return s==='ok'?'var(--green)':(s==null?'var(--muted)':'var(--red)'); }
  function lbl(s){ return s==='ok'?'정상':(s==='low'?'낮음':(s==='high'?'높음':'—')); }
  var html='<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1fr);gap:8px;">';
  html+='<div style="background:var(--surface2);border-radius:8px;padding:10px;text-align:center;"><div style="font-size:10px;color:var(--muted);">post-filter</div><div style="font-size:13px;font-weight:800;color:'+colr(t.post)+';">'+lbl(t.post)+'</div><div style="font-size:10px;color:var(--muted);">0.25–0.35</div></div>';
  html+='<div style="background:var(--surface2);border-radius:8px;padding:10px;text-align:center;"><div style="font-size:10px;color:var(--muted);">systemic</div><div style="font-size:13px;font-weight:800;color:'+colr(t.systemic)+';">'+lbl(t.systemic)+'</div><div style="font-size:10px;color:var(--muted);">1.0–1.2</div></div>';
  var rColor=(ratio==null?'var(--muted)':(ratio>=CRRT.rca.accumulation.ratioCut?'var(--red)':(ratio>=CRRT.rca.accumulation.warnCut?'var(--orange)':'var(--green)')));
  html+='<div style="background:var(--surface2);border-radius:8px;padding:10px;text-align:center;"><div style="font-size:10px;color:var(--muted);">total/iCa</div><div style="font-size:13px;font-weight:800;color:'+rColor+';font-family:var(--mono);">'+(ratio!=null?ratio:'—')+'</div><div style="font-size:10px;color:var(--muted);">&lt;2.5</div></div>';
  html+='</div>';
  if(ratio!=null&&ratio>=CRRT.rca.accumulation.ratioCut){
    html+='<div class="ban ban-warn" style="margin-top:8px;"><span class="ban-icon">🔴</span><span><b>citrate 축적 의심</b>(total/iCa ≥2.5) — 간대사 한계. '+CRRT.rca.accumulation.action+'</span></div>';
  }
  out.innerHTML=html;
}

function renderCRRTBagGuide(){
  var out=document.getElementById('crrt-bag-guide'); if(!out) return;
  if(typeof CRRT==='undefined'||!CRRT.electrolyteBags) return;
  var bags=CRRT.electrolyteBags.products||[];
  var html='<div style="display:flex;flex-direction:column;gap:7px;">';
  for(var i=0;i<bags.length;i++){
    var b=bags[i];
    // P 함유 여부로 좌측 색 띠 구분 (P>0 = 청록, 무인산 = 회색, Biphozyl 특수 = 주황)
    var accent = b.id==='bag:biphozyl' ? 'var(--orange)' : (b.P>0 ? 'var(--teal)' : 'var(--muted2)');
    html+='<div style="border-left:3px solid '+accent+';background:var(--surface2);border-radius:7px;padding:8px 11px;">'
        + '<div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;">'
        +   '<span style="font-size:13px;font-weight:800;color:var(--text);">'+b.label+'</span>'
        +   '<span style="font-size:10.5px;color:var(--muted);">'+b.brands+'</span>'
        + '</div>'
        + '<div style="font-size:11.5px;color:var(--text2);margin:3px 0;">'+(b.indication||b.note)+'</div>'
        + '<div style="font-size:11px;color:var(--muted);font-family:var(--mono);">K '+b.K+' · P '+b.P+' · HCO₃ '+b.HCO3+' · Ca '+b.Ca+' <span style="color:var(--muted2);">(mmol/L)</span></div>'
        + '</div>';
  }
  html+='</div>';
  // 범례 + 핵심 주의
  html+='<div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:8px;font-size:10.5px;color:var(--muted);">'
      + '<span><span style="display:inline-block;width:9px;height:9px;background:var(--muted2);border-radius:2px;vertical-align:middle;"></span> 무인산</span>'
      + '<span><span style="display:inline-block;width:9px;height:9px;background:var(--teal);border-radius:2px;vertical-align:middle;"></span> 인(P) 함유</span>'
      + '<span><span style="display:inline-block;width:9px;height:9px;background:var(--orange);border-radius:2px;vertical-align:middle;"></span> RCA 특수</span>'
      + '</div>';
  html+='<div class="ban ban-caution" style="margin-top:8px;"><span class="ban-icon">⚠️</span><span><b>주의:</b> Phoxilium은 HCO₃·Ca가 낮아 <b>산증(pH&lt;7.25)엔 교정력 약함</b>·저Ca 악화 가능. Biphozyl은 일반 유지용 아님 — <b>RCA 대사알칼리증 교정 전용</b>(Ca 0).</span></div>';
  out.innerHTML=html;
}

function renderCRRTSummary(){
  var out=document.getElementById('crrt-summary'); if(!out) return;
  var pre=crrtNum('crrt-pre')||0, post=crrtNum('crrt-post')||0, dial=crrtNum('crrt-dial')||0,
      uf=crrtNum('crrt-uf')||0, bfr=crrtNum('crrt-bfr'), hct=crrtNum('crrt-hct'), wt=crrtNum('crrt-wt');
  var dose=calcEffluentDose(pre,post,dial,uf,wt);
  var ff=calcFilFraction(bfr,hct,pre,post,uf,0);
  var K=crrtNum('crrt-k'), P=crrtNum('crrt-p');

  // dose 색상
  var doseColor='var(--teal)';
  if(dose!=null){
    if(dose>CRRT.dose.highDoseNotRecommended) doseColor='var(--red)';
    else if(dose>=CRRT.dose.standard[0]&&dose<=CRRT.dose.standard[1]) doseColor='var(--green)';
    else doseColor='var(--orange)';
  }
  var ffColor=crrtFFColor(ff);

  // 추천 용액
  var sel=suggestPremixBag(K,P), bag=sel?crrtBagById(sel.bag):null;

  var cards='';
  cards+='<div style="flex:1;min-width:90px;background:var(--surface2);border-radius:9px;padding:9px 8px;text-align:center;">'
       +'<div style="font-size:9.5px;color:var(--muted);font-weight:700;text-transform:uppercase;">Effluent</div>'
       +'<div style="font-size:21px;font-weight:800;color:'+doseColor+';font-family:var(--mono);line-height:1.1;">'+(dose!=null?dose:'—')+'</div>'
       +'<div style="font-size:9px;color:var(--muted);">mL/kg/h</div></div>';
  cards+='<div style="flex:1;min-width:90px;background:var(--surface2);border-radius:9px;padding:9px 8px;text-align:center;">'
       +'<div style="font-size:9.5px;color:var(--muted);font-weight:700;text-transform:uppercase;">FF</div>'
       +'<div style="font-size:21px;font-weight:800;color:'+ffColor+';font-family:var(--mono);line-height:1.1;">'+(ff!=null?ff+'%':'—')+'</div>'
       +'<div style="font-size:9px;color:var(--muted);">목표&lt;25%</div></div>';
  if(bag){
    cards+='<div style="flex:1.4;min-width:120px;background:var(--teal-lt,#ccfbf1);border:1px solid var(--teal);border-radius:9px;padding:9px 10px;">'
         +'<div style="font-size:9.5px;color:var(--teal);font-weight:700;text-transform:uppercase;">조성 일치 용액 (참고)</div>'
         +'<div style="font-size:15px;font-weight:800;color:var(--teal);line-height:1.15;">'+(bag.label||bag.name)+'</div>'
         +'<div style="font-size:9.5px;color:var(--muted);">'+(bag.brands||'')+'</div></div>';
  }
  out.innerHTML='<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">'+cards+'</div>';
}

function initCRRT(){
  // 상단 환자 체중을 CRRT 체중 기본값으로 동기화 (dry weight 필요 시 개별 조정 가능)
  try{ var cw=document.getElementById('crrt-wt'); if(cw && typeof bwt==='function') cw.value=bwt(); }catch(e){}
  calcCRRT(); calcCRRTbag(); calcCRRTrca(); renderCRRTSummary(); renderCRRTBagGuide();
}
