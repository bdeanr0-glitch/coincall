'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = n => n == null ? '–' : Number(n).toLocaleString('en-US');
const usd = (n, d = 2) => n == null ? '–' : (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const usdc = n => n == null ? '–' : n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? '$' + (n / 1e3).toFixed(1) + 'k' : '$' + Number(n).toFixed(0);
const sg = n => n == null ? '' : n > 0 ? 'pos' : n < 0 ? 'neg' : '';
const rnd = (a, b) => a + Math.random() * (b - a);
const FACT = { momentum: 'Momentum', smart_wallets: 'Smart wallets', unique_buyers: 'Unique buyers (proxy)', buy_sell_ratio: 'Buy/sell ratio', holder_growth: 'Holder growth', liq_mcap: 'Liquidity / mcap' };
const STATE_TXT = { quick_kill: 'Binned at the quick checks', filter_kill: 'Binned at the Filter', hold: 'In the 5-minute security recheck hold', recheck_kill: 'Binned at the 5-min security recheck, box dumped', filtering: 'Waiting for the Filter', quick_pass: 'Passed the quick checks, waiting for the Filter', score_reject: 'Scored under 70, box dumped', passed: 'Scored 70+', traded: 'Scored 70+, paper trade opened' };
const CHIP = { quick_kill: 'Binned: quick', filter_kill: 'Binned: Filter', hold: 'On hold', recheck_kill: 'Box dumped: recheck', filtering: 'At Filter', quick_pass: 'At Filter', score_reject: 'Box dumped', passed: 'Passed 70+', traded: 'Traded' };

const STATIC = document.documentElement.dataset.static === '1';   // static (GitHub Pages) build: reads data/*.json, relative paths only
const imgUrl = m => (STATIC ? 'img/' : '/img/') + m + '.png';
const nowSec = () => Date.now() / 1000 + (STATIC || !ST ? 0 : ST.now - fetchedAt / 1000);
let ST = null, fetchedAt = 0, page = 'home', paused = false, epoch = 0, G = null;
const seen = new Set(); let fresh = [], qi = 0, ai = 0, step = 0;

/* ---------------------------------------------------------------- header */
function fmtAge(s) { s = Math.max(0, Math.round(s)); return s < 90 ? s + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1) + ' h'; }
function renderHeader() {
  if (!ST) return;
  const h = ST.header;
  let status = h.status;
  const dataAge = STATIC ? Math.max(0, nowSec() - ST.now) : 0;
  if (STATIC && dataAge > 1200 && status === 'running') status = 'stale';   // publisher stopped: don't claim the desk is running
  const k = $('#k-status'); k.className = 'st-' + status;
  $('em', k).textContent = status === 'running' ? 'Running' : status === 'stale' ? (STATIC && dataAge > 1200 ? 'Data is old' : 'Stalled?') : 'Not running';
  const age = h.heartbeat_age_s == null ? null : h.heartbeat_age_s + (Date.now() - fetchedAt) / 1000;
  $('#k-hb').textContent = STATIC && LIVE.state === 'live' ? 'live feed' : STATIC ? 'updated ' + fmtAge(dataAge) + ' ago' : age == null ? 'no heartbeat' : 'heartbeat ' + fmtAge(age) + ' ago';
  const paper = h.mode === 'paper';
  $('#k-mode').textContent = paper ? 'PAPER' : String(h.mode).toUpperCase();
  $('#k-since').textContent = paper ? 'no real money' : 'signals only, nothing executes';
  $('#k-bank').textContent = usd(h.bankroll_usd);
  $('#k-start').textContent = 'start ' + usd(h.start_bankroll_usd, 0);
  const p = $('#k-pnl'); p.textContent = usd(h.pnl_usd); p.className = sg(h.pnl_usd);
  $('#k-open').textContent = h.open_positions + ' open position' + (h.open_positions === 1 ? '' : 's');
  $('#k-scanned').textContent = nf(h.scanned_total);
  $('#k-24h').textContent = nf(h.scanned_24h) + ' in 24 h';
  document.documentElement.style.setProperty('--hdr', $('#top').offsetHeight + 'px');
}

/* ---------------------------------------------------------------- tooltip / modal */
function vals(c) {
  const v = c.v || {}; const o = [];
  if (v.mcap_usd != null) o.push('mcap ' + usdc(v.mcap_usd));
  if (v.liquidity_usd != null) o.push('liq ' + usdc(v.liquidity_usd)); else if ('liquidity_usd' in v) o.push('liq unknown');
  if (v.volume_1h_usd != null) o.push('1h vol ' + usdc(v.volume_1h_usd));
  if (v.price_change_1h_pct != null) o.push('1h ' + (v.price_change_1h_pct > 0 ? '+' : '') + v.price_change_1h_pct + '%');
  if (v.age_min != null) o.push('age ' + (v.age_min >= 120 ? (v.age_min / 60).toFixed(1) + ' h' : Math.round(v.age_min) + ' min'));
  return o.join(' · ');
}
function coinHtml(c, full) {
  let h = '<h4>' + esc(c.symbol) + ' <span class="chip ' + c.state + '">' + CHIP[c.state] + '</span></h4>';
  h += '<div>' + esc(STATE_TXT[c.state] || c.state) + '</div>';
  if (c.score != null) h += '<div><b>Score ' + c.score + '</b> / 100 (70 needed)</div>';
  if (c.state === 'hold') h += '<div class="k">' + (c.due ? 'Recheck + score in ' + cd(c.due) : 'Waiting for the recheck') + '</div>';
  if (c.why && c.why.length) h += '<ul>' + c.why.map(w => '<li>' + esc(w) + '</li>').join('') + '</ul>';
  const v = vals(c); if (v) h += '<div class="k">' + esc(v) + '</div>';
  if (full && c.factors) h += '<table style="margin-top:8px">' + c.factors.map(f => '<tr><td>' + esc(FACT[f.name] || f.name) + '</td><td class="r">' + f.pts + ' / ' + f.max + '</td></tr>').join('') + '</table>';
  h += '<div class="t">' + esc(c.since_et ? 'Passed the Filter ' + c.since_et : c.et) + '</div>';
  h += '<div class="t">' + esc(c.mint.slice(0, 6) + '…' + c.mint.slice(-4)) + '</div>';
  return h;
}
const tip = $('#tip');
function showTip(c, el) {
  tip.innerHTML = coinHtml(c, false); tip.hidden = false;
  const r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
  let x = Math.min(Math.max(8, r.left + r.width / 2 - tw / 2), innerWidth - tw - 8);
  let y = r.top - th - 8; if (y < 8) y = r.bottom + 8;
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
}
function hideTip() { tip.hidden = true; }
function openModal(html) { $('#mbody').innerHTML = html; $('#modal').hidden = false; }
$('#mclose').onclick = () => { $('#modal').hidden = true; };
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') $('#modal').hidden = true; });
function cd(due) {
  const s = Math.round(due - nowSec());
  if (s <= 0) return 'now';
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

/* ---------------------------------------------------------------- scene */
const stage = $('#stage');
const CAN = '<svg viewBox="0 0 62 70"><path d="M8 18h46l-4 50H12z" fill="#3a4654" stroke="#586677" stroke-width="2"/><path d="M19 24v38M31 24v38M43 24v38" stroke="#262f3a" stroke-width="3"/><rect x="3" y="10" width="56" height="8" rx="3" fill="#4a586a"/><rect x="22" y="3" width="18" height="8" rx="3" fill="#586677"/></svg>';
const CASE = '<svg viewBox="0 0 56 44"><rect x="2" y="10" width="52" height="32" rx="5" fill="#2a6f4b" stroke="#35d07f" stroke-width="2"/><path d="M19 10V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v4" fill="none" stroke="#35d07f" stroke-width="3"/><rect x="2" y="23" width="52" height="3" fill="#1b4d33"/><rect x="24" y="20" width="8" height="9" rx="2" fill="#ffd45e" stroke="#b37a00"/></svg>';
const CHEST = '<svg viewBox="0 0 88 72"><path d="M6 30a38 24 0 0 1 76 0z" fill="#8b5a2b" stroke="#5a3a1d" stroke-width="3"/><rect x="6" y="30" width="76" height="38" rx="4" fill="#6b4423" stroke="#5a3a1d" stroke-width="3"/><rect x="6" y="30" width="76" height="7" fill="#ffb300"/><rect x="0" y="22" width="9" height="46" rx="3" fill="#ffb300" opacity=".85"/><rect x="79" y="22" width="9" height="46" rx="3" fill="#ffb300" opacity=".85"/><rect x="38" y="30" width="12" height="16" rx="3" fill="#ffd45e" stroke="#b37a00" stroke-width="2"/><circle cx="44" cy="38" r="2.5" fill="#5a3a1d"/></svg>';

function geom() {
  const small = innerWidth < 820, minW = small ? 640 : 780;
  const cw = $('#scene').clientWidth || minW;
  const W = Math.max(cw, minW), S = small ? 36 : 42, C = S + 14;
  const f = { quick: .12, filter: .30, hold: .50, analyst: .67, case: .925, chest: .81 };
  const x = {}; for (const k in f) x[k] = Math.round(f[k] * W);
  return { W, S, C, x, small, minW, beltTop: 205, ride: 205 - C + 5, canTop: 270, speed: small ? 100 : 125 };
}
function A(cls, css, html, id, extra) { return '<div class="abs ' + cls + '" ' + (id ? 'id="' + id + '" ' : '') + (extra || '') + ' style="' + css + '">' + (html || '') + '</div>'; }
function buildScene() {
  epoch++; G = geom();
  const { W, x, beltTop } = G, PW = G.small ? 104 : 126;
  stage.style.width = W + 'px'; stage.innerHTML = '';
  let h = A('floor', '');
  h += A('belt', 'left:0;width:' + W + 'px;top:' + beltTop + 'px');
  const plates = [['quick', 'Quick checks', 'age · mcap · liq · volume · pump', 1], ['filter', 'Filter', '9 safety checks', 2], ['hold', '5-min security recheck', 'authorities · liquidity · holders · dump', 3], ['analyst', 'Analyst', 'needs a score of 70+', 4]];
  for (const [k, t, sub, n] of plates) {
    h += A('post', 'left:' + (x[k] - PW / 2 + 12) + 'px;top:70px;height:' + (beltTop - 70) + 'px');
    h += A('post', 'left:' + (x[k] + PW / 2 - 18) + 'px;top:70px;height:' + (beltTop - 70) + 'px');
    h += A('plate', 'left:' + (x[k] - PW / 2) + 'px;top:12px;width:' + PW + 'px', '<b><span class="n">' + n + '</span>' + t + '</b><small>' + sub + '</small><i class="led" id="led-' + k + '" style="right:5px;top:5px"></i>');
  }
  for (const k of ['quick', 'filter', 'hold', 'analyst']) {
    h += A('can', 'left:' + (x[k] - 31) + 'px;top:' + G.canTop + 'px', CAN, 'can-' + k, 'data-k="' + k + '" title="' + (k === 'hold' ? 'Tap for the recheck kill reasons' : 'Tap for the kill reasons') + '"');
    h += A('cnt red', 'left:' + (x[k] - 55) + 'px;width:110px;top:' + (G.canTop + 76) + 'px', '0<small></small>', k === 'hold' ? 'c-recheck' : 'c-' + k);
  }
  h += A('cnt amber', 'left:' + (x.hold - 60) + 'px;width:120px;top:' + (beltTop + 28) + 'px', '0<small>boxes in recheck now</small>', 'c-hold');
  h += A('chest', 'left:' + (x.chest - 44) + 'px;top:' + (beltTop - 66) + 'px;width:88px;height:72px', CHEST, 'chest', 'title="Trades: open positions and closed losing trades. Tap to see them"');
  h += A('cnt amber', 'left:' + (x.chest - 55) + 'px;width:110px;top:' + (beltTop + 28) + 'px', '0<small>trades</small>', 'c-chest');
  h += A('case', 'left:' + (x.case - 28) + 'px;top:' + (beltTop - 40) + 'px;width:56px;height:44px', CASE, 'case', 'title="Coin case: closed trades that made a gain. Tap to see them"');
  h += A('cnt green', 'left:' + (x.case - 55) + 'px;width:110px;top:' + (beltTop + 28) + 'px', '0<small>coin case · wins</small>', 'c-case');
  h += A('', 'inset:0;pointer-events:none', '', 'fly');
  h += A('', 'inset:0', '', 'live');
  stage.innerHTML = h;
  const sc = $('#scene'); sc.classList.toggle('paused', paused);
  updateCounters(); renderLive();
}
function setCnt(id, n, sub) {
  const e = $('#' + id); if (!e) return;
  e.firstChild.nodeValue = nf(n);
  if (sub != null) $('small', e).textContent = sub;
}
function updateCounters() {
  if (!ST || !G) return;
  const s = ST.stations;
  setCnt('c-quick', s.quick.killed, 'binned · ' + nf(s.quick.passed) + ' passed');
  setCnt('c-filter', s.filter.killed, 'binned · ' + nf(s.filter.passed) + ' passed');
  setCnt('c-analyst', s.analyst.rejected, 'boxes dumped');
  setCnt('c-hold', s.hold.on_hold);
  if (s.recheck) setCnt('c-recheck', s.recheck.killed, 'dumped · ' + nf(s.recheck.passed) + ' passed');
  setCnt('c-case', ST.chest ? ST.chest.wins : 0);
  setCnt('c-chest', s.chest.trades);
}
function bump(sel, cls) { const e = $(sel); if (!e) return; e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); }
function led(k) { const e = $('#led-' + k); if (!e) return; e.classList.add('on'); setTimeout(() => e.classList.remove('on'), 380); }

function mkCarrier(c, boxed) {
  const { S, C } = G;
  const el = document.createElement('div'); el.className = 'carrier' + (boxed ? ' boxed' : ''); el.style.width = el.style.height = C + 'px';
  el._c = c; el._ep = epoch;
  const coin = document.createElement('div'); coin.className = 'coin s-' + c.state;
  coin.style.cssText = 'left:' + (C - S) / 2 + 'px;top:' + (C - S) / 2 + 'px;width:' + S + 'px;height:' + S + 'px;font-size:' + Math.max(9, Math.round(S / 4.4)) + 'px';
  const sym = (c.symbol || '?').slice(0, 5);
  const isrc = coinImgSrc(c);
  if (isrc) {
    const im = new Image(); im.alt = ''; im.decoding = 'async'; im.src = isrc;
    im.onerror = () => { coin.textContent = sym; };
    coin.appendChild(im);
  } else coin.textContent = sym;
  el.innerHTML = '<div class="crate"></div>'; el.appendChild(coin);
  const fr = document.createElement('div'); fr.className = 'crate front'; el.appendChild(fr);
  return el;
}
const tf = p => 'translate(' + p.x + 'px,' + p.y + 'px) rotate(' + (p.r || 0) + 'deg) scale(' + (p.s == null ? 1 : p.s) + ')';
function place(el, p) { el._p = p; el.style.transform = tf(p); el.style.opacity = p.o == null ? 1 : p.o; }
const CANCEL = { cancel: 1 };
async function go(el, to, ms, ease) {
  const from = el._p; el._p = to;
  const a = el.animate([{ transform: tf(from), opacity: from.o == null ? 1 : from.o }, { transform: tf(to), opacity: to.o == null ? 1 : to.o }], { duration: Math.max(30, ms), easing: ease || 'linear', fill: 'forwards' });
  if (paused) a.pause();
  try { await a.finished; } catch (e) { }
  if (el._ep !== epoch) throw CANCEL;
}
async function wait(el, ms) {
  const a = el.animate([{ outlineWidth: '0px' }, { outlineWidth: '0px' }], { duration: ms }); if (paused) a.pause();
  try { await a.finished; } catch (e) { }
  if (el._ep !== epoch) throw CANCEL;
}
const dist2ms = d => d / G.speed * 1000;
async function toX(el, cx) { const p = el._p; const nx = cx - G.C / 2; await go(el, { x: nx, y: p.y, r: 0, s: 1, o: 1 }, dist2ms(Math.abs(nx - p.x))); }
async function dropInto(el, k) {
  const p = el._p, cx = G.x[k];
  await go(el, { x: cx - G.C / 2 + rnd(-8, 8), y: G.canTop + 2, r: rnd(160, 330), s: .45, o: .2 }, 700, 'cubic-bezier(.45,0,.9,.55)');
  bump('#can-' + k, 'bump'); el.remove();
}
async function run(c) {
  const fly = $('#fly'); if (!fly || !G) return;
  if (c.fromHold) liveRemoveHold(c.mint);
  const el = mkCarrier(c, !!c.fromHold); place(el, c.fromHold ? { x: G.x.hold - G.C / 2, y: G.ride, o: 1 } : { x: -G.C, y: G.ride, o: 1 }); fly.appendChild(el); el.style.pointerEvents = 'auto';
  if (c.live) el.classList.add('livefresh');
  try {
    if (!c.fromHold) {
      await toX(el, G.x.quick); led('quick');
      if (c.state === 'quick_kill') return await dropInto(el, 'quick');
      await toX(el, G.x.filter); led('filter'); await wait(el, 450);
      if (c.state === 'filter_kill') return await dropInto(el, 'filter');
      el.classList.add('boxed');
      await toX(el, G.x.hold);
      if (c.live && c.state === 'hold') { el.remove(); liveAddHold(c); return; }   // live coin settles into the hold rack
      await wait(el, 1400);
    } else await wait(el, 300);
    if (c.state === 'recheck_kill') return await dropInto(el, 'hold');   // the recheck failed: the box is dumped into the recheck trash can
    await toX(el, G.x.analyst); led('analyst'); await wait(el, 500);
    const p = el._p;
    const clone = mkCarrier(c, false); place(clone, p); $('#fly').appendChild(clone); clone.style.pointerEvents = 'auto';
    el.classList.add('empty'); el.style.pointerEvents = 'none';
    if (c.state === 'score_reject') {
      go(el, { x: p.x + 14, y: p.y + 10, r: 75, s: .9, o: 0 }, 800, 'ease-in').catch(() => { }).then(() => el.remove());
      return await dropInto(clone, 'analyst');
    }
    go(el, { x: p.x + 6, y: p.y + 40, r: 20, s: .9, o: 0 }, 600, 'ease-in').catch(() => { }).then(() => el.remove());
    if (c.state !== 'traded') {   // scored 70+ but no paper trade was opened: fades out after the Analyst
      await go(clone, { x: G.x.analyst, y: G.ride + 30, r: 0, s: .5, o: 0 }, 700, 'ease-in'); clone.remove(); return;
    }
    await toX(clone, G.x.chest);   // bought: goes into Trades
    await go(clone, { x: G.x.chest - G.C / 2, y: G.beltTop - 30, r: 0, s: .35, o: 0 }, 350, 'ease-in'); clone.remove();
    bump('#chest', 'pop');
  } catch (e) { if (e !== CANCEL) console.warn(e); el.remove(); }
}

/* ----- persistent items on the line: boxes on hold + coins waiting for the Filter */
function renderLive() {
  const L = $('#live'); if (!L || !ST || !G) return;
  L.innerHTML = '';
  const { C, x, ride } = G;
  const hold = ST.hold.slice(0, 9);
  hold.forEach((c, i) => {
    const el = mkCarrier(c, true), col = i % 3, row = Math.floor(i / 3);
    place(el, { x: x.hold - C * 1.5 - 4 + col * (C + 4), y: ride - row * (C - 6), o: 1 });
    el.style.pointerEvents = 'auto'; el.classList.add('live');
    const t = document.createElement('div'); t.className = 'tag'; t.dataset.due = c.due || ''; t.textContent = c.due ? cd(c.due) : 'soon'; el.appendChild(t);
    L.appendChild(el);
  });
  if (ST.hold.length > 9) L.insertAdjacentHTML('beforeend', '<div class="abs cap" style="left:' + (x.hold - 40) + 'px;top:' + (G.beltTop + 62) + 'px;width:80px">+' + (ST.hold.length - 9) + ' more</div>');
  ST.filtering.slice(0, 5).forEach((c, i) => {
    const el = mkCarrier(c, false);
    place(el, { x: x.filter - 100 - i * (C * .75) - C / 2, y: ride, o: 1 }); el.style.pointerEvents = 'auto'; el.classList.add('live');
    const t = document.createElement('div'); t.className = 'tag'; t.textContent = 'waiting'; el.appendChild(t);
    L.appendChild(el);
  });
}
setInterval(() => { document.querySelectorAll('.tag[data-due]').forEach(t => { if (t.dataset.due) t.textContent = cd(+t.dataset.due); }); if (ST) renderHeader(); renderListTimers(); }, 1000);

/* ----- spawn loop: replays the most recent real coins; new coins jump the queue */
function ingest() {
  if (!ST) return;
  if (STATIC) for (const c of ST.sample.concat(ST.advanced, ST.hold)) if (c.img) siteImgs.add(c.mint);
  const all = ST.sample.concat(ST.advanced);
  for (const c of all) { if (!seen.has(c.mint + c.state)) { seen.add(c.mint + c.state); if (initialDone && !STATIC) fresh.push(c); } }
  initialDone = true;
  if (fresh.length > 14) fresh = fresh.slice(-14);
}
let initialDone = false;
function nextCoin() {
  if (fresh.length) return fresh.shift();
  return null;   // no replay of older coins: the belt only shows coins arriving now
}
let spawnTimer = null;
function spawn() {
  if (paused || document.hidden || page !== 'home' || !ST || !G) return;
  if ($('#fly').children.length > 14 || LIVE.q.length) return;
  const c = nextCoin(); if (c) run(c);
}
function beltNote() {
  const n = $('#beltnote'); if (!n || !G) return;
  const busy = ($('#fly') && $('#fly').children.length) || LIVE.q.length;
  n.hidden = !!busy;
  n.textContent = !STATIC ? 'Waiting for new coins…' : LIVE.state === 'live' ? 'Waiting for new coins…' : LIVE.state === 'reconnecting' ? 'Connecting to the live feed…' : 'Live feed unavailable. Waiting for new coins…';
  n.style.left = Math.round(G.x.quick - 70) + 'px'; n.style.top = Math.round(G.ride - 12) + 'px';
}
setInterval(beltNote, 700);
function startSpawner() { clearInterval(spawnTimer); spawnTimer = setInterval(spawn, 1500); }

/* ----- interactions */
let pinned = null;
function unpin() { if (pinned) { pinned = null; hideTip(); resumeAll(); } }
function pauseEl(el) { el.getAnimations().forEach(a => a.pause()); }
function resumeAll() { if (!paused) document.getAnimations().forEach(a => a.play()); }
stage.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse' || pinned) return;
  const el = e.target.closest('.carrier'); if (!el || !el._c) return;
  pauseEl(el); showTip(el._c, el);
});
stage.addEventListener('pointerout', e => {
  if (e.pointerType !== 'mouse' || pinned) return;
  const el = e.target.closest('.carrier'); if (!el) return;
  hideTip(); if (!paused) el.getAnimations().forEach(a => a.play());
});
stage.addEventListener('click', e => {
  const can = e.target.closest('.can'); if (can) { unpin(); return trashModal(can.dataset.k); }
  if (e.target.closest('#chest')) { unpin(); return chestModal(); }
  if (e.target.closest('#case')) { unpin(); return caseModal(); }
  const el = e.target.closest('.carrier');
  if (el && el._c) { e.stopPropagation(); if (pinned === el) return unpin(); unpin(); pinned = el; pauseEl(el); showTip(el._c, el); return; }
  unpin();
});
document.addEventListener('click', e => { if (pinned && !e.target.closest('.carrier')) unpin(); });
$('#pause').onclick = () => {
  paused = !paused; $('#pause').textContent = paused ? 'Resume' : 'Pause'; $('#scene').classList.toggle('paused', paused);
  document.getAnimations().forEach(a => paused ? a.pause() : a.play());
};

function trashModal(k) {
  const s = ST.stations[k === 'hold' ? 'recheck' : k] || { killed: 0, passed: 0, reasons: [] }; const title = { quick: 'Quick checks trash', filter: 'Filter trash', hold: '5-min security recheck trash', analyst: 'Analyst trash' }[k];
  let h = '<h2>' + title + '</h2>';
  if (k === 'analyst') {
    h += '<p class="muted">Boxes dumped here: coins that passed the Filter, sat through the hold, then scored under ' + s.needed + '.</p><div class="stats"><div class="stat"><span>Dumped</span><b>' + nf(s.rejected) + '</b></div><div class="stat"><span>Scored 70+</span><b>' + nf(s.passed) + '</b></div></div>';
    const sc = ST.advanced.filter(c => c.score != null && c.state === 'score_reject').sort((a, b) => b.score - a.score);
    if (sc.length) h += '<div class="tw"><table><tr><th>Coin</th><th class="r">Score</th><th>When</th></tr>' + sc.map(c => '<tr><td>' + esc(c.symbol) + '</td><td class="r">' + c.score + '</td><td>' + esc(c.et) + '</td></tr>').join('') + '</table></div>';
    else h += '<div class="empty-state">No coin has been scored yet.</div>';
  } else if (k === 'hold') {
    h += '<p class="muted">After the Filter a coin waits ' + Math.round((s.hold_sec || 300) / 60) + ' minutes, then the safety checks are re-run on fresh data (mint and freeze authority, liquidity, top-10 holders, dev wallet and rug flags, 1h pump) plus a liquidity-drop and a price-dump rule. A coin that fails is dumped here and never reaches the Analyst. Unknown data = kill.</p><div class="stats"><div class="stat"><span>Boxes dumped</span><b>' + nf(s.killed) + '</b></div><div class="stat"><span>Passed the recheck</span><b>' + nf(s.passed) + '</b></div></div>';
    const mx = Math.max(1, ...s.reasons.map(r => r.n));
    h += (s.reasons.length ? s.reasons.map(r => '<div class="bar red"><div class="lb">' + esc(r.name) + '</div><div class="tr"><div class="fl" style="width:' + (100 * r.n / mx) + '%"></div></div><div class="nn">' + nf(r.n) + '</div></div>').join('') : '<div class="empty-state">No box has been dumped at the recheck yet.' + (s.passed ? '' : '<br>No coin has gone through it yet.') + '</div>');
    const dumped = ST.advanced.filter(c => c.state === 'recheck_kill');
    if (dumped.length) h += '<h3>Recent boxes dumped</h3><div class="tw"><table><tr><th>Coin</th><th>Why</th><th>When</th></tr>' + dumped.slice(0, 15).map(c => '<tr><td>' + esc(c.symbol) + '</td><td>' + esc((c.why || []).join('; ')) + '</td><td>' + esc(c.et) + '</td></tr>').join('') + '</table></div>';
  } else {
    h += '<p class="muted">' + nf(s.killed) + ' coins binned here, ' + nf(s.passed) + ' passed. Reasons below count every time a check fired since ' + esc(ST.header.since_et) + ' (one coin can trip several checks, and the desk re-checks coins).</p>';
    const mx = Math.max(1, ...s.reasons.map(r => r.n));
    h += s.reasons.map(r => '<div class="bar red"><div class="lb">' + esc(r.name) + '</div><div class="tr"><div class="fl" style="width:' + (100 * r.n / mx) + '%"></div></div><div class="nn">' + nf(r.n) + '</div></div>').join('') || '<div class="empty-state">Nothing binned yet.</div>';
  }
  openModal(h);
}
function closedSplit(c) {
  const list = c.closed_list || [];
  return { wins: c.wins_list || list.filter(p => p.pnl_usd > 0), losses: c.losses_list || list.filter(p => !(p.pnl_usd > 0)) };
}
function chestModal() {
  const c = ST.chest, L = closedSplit(c); let h = '<h2>Trades · paper trades</h2><p class="muted">Every paper trade lands here when it is bought. Open positions and closed losing trades stay here; closed trades that made a gain move on to the coin case. Paper money only.</p>';
  h += '<div class="stats"><div class="stat"><span>Trades</span><b>' + nf(c.trades) + '</b></div><div class="stat"><span>Open</span><b>' + nf(c.open) + '</b></div><div class="stat"><span>Closed losses</span><b>' + nf(c.losses) + '</b></div><div class="stat"><span>Closed wins (in coin case)</span><b>' + nf(c.wins) + '</b></div><div class="stat"><span>Closed P&amp;L</span><b class="' + sg(c.pnl_usd) + '">' + usd(c.pnl_usd) + '</b></div><div class="stat"><span>Win rate</span><b>' + (c.win_rate == null ? '–' : c.win_rate.toFixed(0) + '%') + '</b></div></div>';
  if (!c.trades) {
    const top = ST.advanced.filter(x => x.score != null).sort((a, b) => b.score - a.score)[0];
    h += '<div class="empty-state">No paper trades yet.<br>A coin has to pass the quick checks, all 9 Filter checks and score 70+ first.' + (top ? '<br>Best score so far: <b>' + top.score + '</b> (' + esc(top.symbol) + ').' : '') + '</div>';
  }
  if (c.open_positions.length) h += '<h3>Open</h3><div class="tw"><table><tr><th>Coin</th><th class="r">Size</th><th class="r">Entry</th><th class="r">Last</th><th class="r">Unrealized</th></tr>' + c.open_positions.map(p => '<tr><td>' + esc(p.symbol) + '</td><td class="r">' + usd(p.size_usd) + '</td><td class="r">' + p.entry + '</td><td class="r">' + (p.last ?? '–') + '</td><td class="r ' + sg(p.unrealized_usd) + '">' + usd(p.unrealized_usd) + '</td></tr>').join('') + '</table></div>';
  else if (c.trades) h += '<div class="empty-state">No open positions right now.</div>';
  if (L.losses.length) h += '<h3>Closed at a loss or flat</h3><div class="tw"><table><tr><th>Coin</th><th>Exit</th><th class="r">P&amp;L</th></tr>' + L.losses.map(p => '<tr><td>' + esc(p.symbol) + '</td><td>' + esc(p.reason) + '</td><td class="r ' + sg(p.pnl_usd) + '">' + usd(p.pnl_usd) + ' (' + (p.pnl_pct ?? 0).toFixed(1) + '%)</td></tr>').join('') + '</table></div>';
  else if (c.closed) h += '<div class="empty-state">No losing trades.</div>';
  openModal(h); bump('#chest', 'pop');
}
function caseModal() {
  const c = ST.chest, W = closedSplit(c).wins; let h = '<h2>Coin case · winning trades</h2><p class="muted">Only closed paper trades that made a gain end up here. Open trades and losses stay in Trades.</p>';
  const gain = W.reduce((a, p) => a + (p.pnl_usd || 0), 0);
  h += '<div class="stats"><div class="stat"><span>Winning trades</span><b>' + nf(c.wins) + '</b></div><div class="stat"><span>Total gain</span><b class="' + sg(gain) + '">' + usd(gain) + '</b></div><div class="stat"><span>Win rate</span><b>' + (c.win_rate == null ? '–' : c.win_rate.toFixed(0) + '%') + '</b></div><div class="stat"><span>Best trade</span><b>' + (c.best && c.best.pnl_usd > 0 ? esc(c.best.symbol) + ' ' + usd(c.best.pnl_usd) : '–') + '</b></div></div>';
  if (W.length) h += '<div class="tw"><table><tr><th>Coin</th><th>Exit</th><th>Closed</th><th class="r">P&amp;L</th></tr>' + W.map(p => '<tr><td>' + esc(p.symbol) + '</td><td>' + esc(p.reason) + '</td><td>' + esc(p.closed_et || '') + '</td><td class="r pos">' + usd(p.pnl_usd) + ' (' + (p.pnl_pct ?? 0).toFixed(1) + '%)</td></tr>').join('') + '</table></div>';
  else h += '<div class="empty-state">No winning trades yet.' + (c.trades ? '' : '<br>No paper trade has been opened so far.') + '</div>';
  openModal(h); bump('#case', 'flash');
}

/* ----- lists under the scene */
function rowHtml(c, extra) {
  const mini = coinImgSrc(c) ? '<img src="' + esc(coinImgSrc(c)) + '" alt="" onerror="this.remove()">' : esc((c.symbol || '').slice(0, 3));
  return '<div class="row" data-m="' + c.mint + '" data-s="' + c.state + '" style="cursor:pointer"><div class="mini">' + mini + '</div><div class="g"><b>' + esc(c.symbol) + '</b><span>' + esc(extra) + '</span></div><span class="chip ' + c.state + '">' + CHIP[c.state] + '</span></div>';
}
function lineInfo(c) {
  if (c.state === 'hold') return c.due ? 'recheck in <i class="cdn" data-due="' + c.due + '">' + cd(c.due) + '</i> · since ' + c.since_et : 'waiting for the recheck · since ' + c.since_et;
  if (c.state === 'score_reject') return 'score ' + c.score + ' / 70 · ' + c.et;
  if (c.state === 'passed' || c.state === 'traded') return 'score ' + c.score + ' · ' + c.et;
  if (c.state === 'recheck_kill') return (c.why[0] || 'failed the recheck') + (c.why.length > 1 ? ' +' + (c.why.length - 1) : '') + ' · ' + c.et;
  if (c.state === 'filter_kill') return (c.why[0] || 'failed a check') + (c.why.length > 1 ? ' +' + (c.why.length - 1) : '') + ' · ' + c.et;
  return c.et;
}
function renderLists() {
  const live = ST.hold.concat(ST.filtering);
  $('#live-list').innerHTML = live.length ? live.map(c => rowHtml(c, '').replace(/<span>[^<]*<\/span>/, '<span>' + lineInfo(c).replace(/<i[^>]*>|<\/i>/g, m => m) + '</span>')).join('') : '<div class="empty-state">Nothing is waiting right now. Coins show up here while they wait on the Filter or sit in the 5-minute security recheck hold.</div>';
  $('#adv-list').innerHTML = ST.advanced.length ? ST.advanced.map(c => rowHtml(c, '').replace(/<span>[^<]*<\/span>/, '<span>' + esc(lineInfo(c)) + '</span>')).join('') : '<div class="empty-state">No coin has passed the quick checks in the last 72 hours.</div>';
  $('#scene-note').textContent = 'Counters are real totals since ' + ST.header.since_et + '. The belt shows coins as they arrive live; older coins are not replayed. The boxes on the belt are coins on hold right now. Past results are in the Report tab and the trash-can, Trades and coin case popups.' + (G && G.small ? ' Swipe the line sideways to see all stations.' : '');
}
function renderListTimers() { document.querySelectorAll('.cdn').forEach(e => { e.textContent = cd(+e.dataset.due); }); }
document.addEventListener('click', e => {
  const r = e.target.closest('.row[data-m]'); if (!r) return;
  const c = ST.hold.concat(ST.filtering, ST.advanced, ST.sample).find(x => x.mint === r.dataset.m && x.state === r.dataset.s); if (c) openModal(coinHtml(c, true));
});

function updateHome() {
  ingest();
  if (!G || G.W !== Math.max($('#scene').clientWidth || G.minW, G.minW) || G.small !== (innerWidth < 820)) buildScene(); else { updateCounters(); renderLive(); }
  renderLists();
}

/* ---------------------------------------------------------------- report */
let repWin = '24h';
async function loadReport() {
  try {
    const r = await fetch(STATIC ? 'data/report-' + repWin + '.json?v=' + Date.now() : '/api/report?window=' + repWin, { cache: 'no-store' }); if (!r.ok) throw 0;
    renderReport(await r.json()); $('#offline').hidden = true;
  } catch (e) { $('#offline').hidden = false; }
}
function bars(items, cls, max, nameKey) {
  if (!items.length) return '<div class="muted small">None in this window.</div>';
  const mx = max || Math.max(1, ...items.map(i => i.n));
  return items.map(i => '<div class="bar ' + (cls || '') + '"><div class="lb" title="' + esc(i[nameKey || 'name']) + '">' + esc(i[nameKey || 'name']) + '</div><div class="tr"><div class="fl" style="width:' + Math.max(1.5, 100 * i.n / mx) + '%"></div></div><div class="nn">' + nf(i.n) + '</div></div>').join('');
}
function hourlySvg(hr) {
  if (!hr.length) return '';
  const Wd = 640, Ht = 170, l = 40, b = 24, t = 8, n = hr.length, mx = Math.max(1, ...hr.map(h => h.n));
  const bw = (Wd - l - 6) / n, ch = Ht - b - t;
  let s = '<svg class="chartsvg" viewBox="0 0 ' + Wd + ' ' + Ht + '" role="img" aria-label="Coins scanned per hour">';
  for (let i = 0; i <= 3; i++) { const y = t + ch - ch * i / 3; s += '<line x1="' + l + '" x2="' + Wd + '" y1="' + y + '" y2="' + y + '" stroke="#222c38"/><text x="' + (l - 5) + '" y="' + (y + 3) + '" text-anchor="end">' + nf(Math.round(mx * i / 3)) + '</text>'; }
  const every = Math.ceil(n / 10);
  hr.forEach((h, i) => {
    const hh = ch * h.n / mx, x = l + i * bw;
    s += '<rect x="' + (x + 1) + '" y="' + (t + ch - hh) + '" width="' + Math.max(1, bw - 2) + '" height="' + hh + '" rx="2" fill="#ffb300"><title>' + esc(h.label) + ': ' + nf(h.n) + ' coins scanned</title></rect>';
    if (i % every === 0) s += '<text x="' + (x + bw / 2) + '" y="' + (Ht - 8) + '" text-anchor="middle">' + esc(h.label) + '</text>';
  });
  return s + '</svg>';
}
function renderReport(R) {
  $('#rep-range').textContent = '· ' + (R.window === 'all' ? 'everything since ' + R.since_et : 'last ' + R.window + ' (now ' + R.now_et + ')');
  const f = R.funnel, mxf = Math.max(1, f[0].n), lg = n => n <= 0 ? 0 : Math.max(2.5, 100 * Math.log10(n + 1) / Math.log10(mxf + 1));
  let h = '<div class="card"><h3>Funnel</h3>' + f.map((s, i) => '<div class="bar ' + (i >= 7 ? 'green' : (i === 1 || i === 3 || i === 5) ? 'red' : 'blue') + '"><div class="lb">' + esc(s.label) + '</div><div class="tr"><div class="fl" style="width:' + lg(s.n) + '%"></div></div><div class="nn">' + nf(s.n) + '</div></div>').join('') + '<div class="muted small">Bars use a log scale so the small numbers stay visible. "Scanned" counts unique coins; kills and scores count events.' + (R.orders_skipped ? ' Orders skipped by the Executor: ' + R.orders_skipped + '.' : '') + '</div></div>';
  h += '<div class="card fx"><h3>Coins scanned per hour (Eastern)</h3>' + hourlySvg(R.hourly) + '</div>';
  h += '<div class="grid2"><div class="card"><h3>Kills by reason: quick checks</h3>' + bars(R.quick_reasons, 'red') + '</div><div class="card"><h3>Kills by reason: Filter (9 checks)</h3>' + bars(R.filter_reasons, 'red') + (R.unverified.length ? '<div class="muted small">Kn_UNVERIFIED means the data was not available, and unknown = kill.</div>' : '') + '<h3 style="margin-top:12px">5-min security recheck kills' + (R.recheck_passed != null ? ' <span class="muted small">(' + nf(R.recheck_passed) + ' passed)</span>' : '') + '</h3>' + bars(R.recheck_reasons || [], 'red') + '<h3 style="margin-top:12px">Analyst rejects</h3>' + bars(R.analyst_reasons, 'red') + '</div></div>';
  h += '<div class="grid2"><div class="card"><h3>Where coins were found</h3><div class="tw"><table><tr><th>Source</th><th class="r">Coins</th><th class="r">Only here</th></tr>' + (R.sources.map(s => '<tr><td>' + esc(s.name) + '</td><td class="r">' + nf(s.scanned) + '</td><td class="r">' + nf(s.only) + '</td></tr>').join('') || '<tr><td colspan="3" class="muted">none in this window</td></tr>') + '</table></div></div>';
  h += '<div class="card"><h3>Feed health' + (R.feed_et ? ' · ' + esc(R.feed_et) : '') + '</h3><div class="tw"><table><tr><th>Feed</th><th class="r">Polls</th><th class="r">Errors</th><th class="r">New</th></tr>' + (R.feed.map(s => '<tr><td>' + esc(s.name) + '</td><td class="r">' + nf(s.polls) + '</td><td class="r ' + (s.errors ? 'neg' : '') + '">' + nf(s.errors) + '</td><td class="r">' + nf(s.new) + '</td></tr>').join('') || '<tr><td colspan="4" class="muted">no stats in this window</td></tr>') + '</table></div>' + (R.source_errors.length ? '<div class="small neg">Source errors: ' + R.source_errors.map(e => esc(e.name) + ' ×' + e.n).join(', ') + '</div>' : '') + '</div></div>';
  h += '<div class="card fx"><h3>Top scores</h3>' + (R.top_scores.length ? R.top_scores.map(s => '<details><summary><b>' + esc(s.symbol) + '</b> ' + s.total + ' / 100 · ' + esc(s.verdict) + ' · ' + esc(s.et) + '</summary><table>' + s.factors.map(x => '<tr><td>' + esc(FACT[x.name] || x.name) + '</td><td class="r">' + x.pts + ' / ' + x.max + '</td><td class="muted small">' + esc(x.evidence) + '</td></tr>').join('') + '</table></details>').join('') : '<div class="muted">Nothing reached the Analyst in this window.</div>') + '</div>';
  const T = R.trades;
  h += '<div class="card fx"><h3>Trades (paper)</h3><div class="stats"><div class="stat"><span>Opened</span><b>' + T.opened + '</b></div><div class="stat"><span>Closed</span><b>' + T.closed + '</b></div><div class="stat"><span>Win / loss</span><b>' + T.wins + ' / ' + T.losses + '</b></div><div class="stat"><span>Win rate</span><b>' + (T.win_rate == null ? '–' : T.win_rate.toFixed(0) + '%') + '</b></div><div class="stat"><span>P&amp;L</span><b class="' + sg(T.pnl_usd) + '">' + usd(T.pnl_usd) + '</b></div></div>';
  h += T.list.length ? '<div class="tw"><table><tr><th>Coin</th><th>Exit</th><th class="r">P&amp;L</th></tr>' + T.list.map(p => '<tr><td>' + esc(p.symbol) + '</td><td>' + esc(p.reason) + '</td><td class="r ' + sg(p.pnl_usd) + '">' + usd(p.pnl_usd) + '</td></tr>').join('') + '</table></div>' : '<div class="empty-state">No paper trades in this window.</div>';
  h += '<div class="muted small">Paper bankroll: start ' + usd(R.bankroll.start) + ' → now ' + usd(R.bankroll.now) + ' (realized all-time ' + usd(R.bankroll.realized) + '). Open positions: ' + T.open.length + '.</div></div>';
  h += '<div class="grid2"><div class="card"><h3>Desk health</h3><div>Heartbeat ' + (R.health.heartbeat_age_s == null ? 'n/a' : fmtAge(R.health.heartbeat_age_s) + ' old') + ' · threads: ' + esc((R.health.threads || []).join(', ') || 'none') + ' · tracking ' + nf(R.health.tracked_tokens) + ' coins</div></div><div class="card"><h3>Anything broken?</h3>' + R.broken.map(b => '<div class="bar"><div class="lb">' + esc(b.name) + '</div><div class="nn ' + (b.n ? 'neg' : '') + '" style="flex:1">' + b.n + '</div></div>').join('') + '</div></div>';
  $('#rep').innerHTML = h;
}
$('#win').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; repWin = b.dataset.w;
  document.querySelectorAll('#win button').forEach(x => x.classList.toggle('on', x === b)); loadReport();
});

/* ---------------------------------------------------------------- routing + refresh */
function route() {
  page = location.hash.startsWith('#/report') ? 'report' : 'home';
  $('#home').hidden = page !== 'home'; $('#report').hidden = page !== 'report';
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.p === page));
  unpin(); hideTip();
  if (page === 'report') loadReport(); else if (ST) { buildScene(); updateHome(); }
}
async function pull() {
  if (STATIC && LIVE.state === 'live' && ST) return;   // the live feed is fresher than the 10-minute snapshot
  try {
    const r = await fetch(STATIC ? 'data/state.json?v=' + Date.now() : '/api/state', { cache: 'no-store' }); if (!r.ok) throw 0;
    ST = await r.json(); fetchedAt = Date.now(); $('#offline').hidden = true;
    renderHeader(); if (page === 'home') updateHome();
  } catch (e) { $('#offline').hidden = false; }
}
function tick() { if (document.hidden) return; pull(); if (page === 'report') loadReport(); }
setInterval(tick, STATIC ? 60000 : 20000);   // static site: a fresh snapshot is published every ~10 min; re-check every 60 s
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { renderHeader(); if (page === 'home' && ST) { buildScene(); renderLists(); } }, 250); });
addEventListener('hashchange', route);

/* ---------------------------------------------------------------- LIVE FEED (static site): free public Nostr relays over WSS :443
   The box publishes small signed JSON messages (paper data only); this page subscribes to the same relays. No accounts, no AI.
   Falls back to the 10-minute snapshot + 60 s polling whenever the feed is down. */
const LIVE = { cfg: null, socks: new Map(), seen: new Set(), lastMsg: 0, state: 'off', startedAt: 0, backoff: {}, cT: 0, q: [], lastSpawn: 0, logos: new Map(), lookups: [], lookTimer: null, geckoOff: 0 };
const KILLN = { AGE_LT_30M: 'Pair younger than 30 min', AGE_GT_72H: 'Pair older than 72 h', AGE_UNKNOWN: 'Pair age unknown', MCAP_LT_300K: 'Market cap under $300k', MCAP_GT_20M: 'Market cap over $20M', MCAP_UNKNOWN: 'Market cap unknown', K1: 'Mint authority not revoked', K2: 'Freeze authority not revoked', K3: 'LP under 90% burned/locked', K4: 'Liquidity under $40k', K4_LIQ: 'Liquidity under $40k', K5: '1h volume under $50k', K5_VOL1H: '1h volume under $50k', K6: 'Top 10 holders over 25%', K7: 'Dev wallet over 3% or rug flags', K8: 'Bundled launch over 10% (proxy check)', K9: 'Up 80%+ in 1h', K9_PUMP1H: 'Up 80%+ in 1h', SCORE_BELOW_70: 'Score under 70', RECHECK_K1: 'Recheck: mint authority switched back on', RECHECK_K2: 'Recheck: freeze authority switched back on', RECHECK_K4_LIQ: 'Recheck: liquidity under $40k', RECHECK_K6: 'Recheck: top 10 holders over 25%', RECHECK_K7: 'Recheck: dev wallet over 3% or rug flags', RECHECK_K9_PUMP1H: 'Recheck: up 80%+ in 1h', RECHECK_LIQ_DROP: 'Recheck: liquidity fell over 30% since the Filter', RECHECK_DUMP: 'Recheck: price fell over 25% since the Filter', RECHECK_NO_PAIR_DATA: 'Recheck: no live price data, unknown = kill' };
const FMAX = { momentum: 20, smart_wallets: 20, unique_buyers: 15, buy_sell_ratio: 15, holder_growth: 15, liq_mcap: 15 };
const killName = c => KILLN[c] || (/^RECHECK_.*_UNVERIFIED$/.test(c) ? (c === 'RECHECK_DUMP_UNVERIFIED' ? 'Recheck: current price unavailable, unknown = kill' : 'Recheck: ' + (KILLN[c.split('_')[1]] || c.split('_')[1]) + ' - data unavailable, unknown = kill') : /_UNVERIFIED$/.test(c) ? (KILLN[c.split('_')[0]] || c) + ' - data unavailable, unknown = kill' : c);
const fmtEt = t => new Date(t * 1000).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET';
const siteImgs = new Set();
function coinImgSrc(c) { return c.imgSrc || (c.img ? imgUrl(c.mint) : null); }

function setLive(s) {
  LIVE.state = s;
  const p = $('#livepill'); if (!p) return;
  p.hidden = false; p.className = 'livepill ' + s;
  $('span', p).textContent = s === 'live' ? 'LIVE' : s === 'reconnecting' ? 'Reconnecting…' : 'Snapshot only';
  p.title = s === 'live' ? 'Real-time feed connected' : s === 'reconnecting' ? 'Trying to reconnect to the live feed' : 'Live feed unavailable. Showing the snapshot, which refreshes about every 10 minutes.';
  renderHeader();
}
async function liveStart() {
  try { LIVE.cfg = await (await fetch('data/live.json?v=' + Date.now(), { cache: 'no-store' })).json(); } catch (e) { setLive('snapshot'); return; }
  if (!LIVE.cfg || !LIVE.cfg.pubkey) { setLive('snapshot'); return; }
  LIVE.startedAt = Date.now(); setLive('reconnecting');
  LIVE.cfg.relays.forEach(liveConnect);
  setInterval(liveWatch, 5000);
  setInterval(liveDrain, 400);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { LIVE.cfg.relays.forEach(u => { const s = LIVE.socks.get(u); if (!s || s.readyState > 1) liveConnect(u); }); } else LIVE.q.length = 0; });
}
function liveConnect(url) {
  const old = LIVE.socks.get(url); if (old && old.readyState <= 1) return;
  let ws; try { ws = new WebSocket(url); } catch (e) { return liveRetry(url); }
  LIVE.socks.set(url, ws);
  ws.onopen = () => {
    LIVE.backoff[url] = 2000;
    ws.send(JSON.stringify(['REQ', 'cc', { authors: [LIVE.cfg.pubkey], kinds: [LIVE.cfg.summary_kind], limit: 1 }, { authors: [LIVE.cfg.pubkey], kinds: [LIVE.cfg.kind], since: Math.floor(Date.now() / 1000) - 5 }]));
    liveWatch();
  };
  ws.onmessage = m => { try { const d = JSON.parse(m.data); if (d[0] === 'EVENT' && d[2]) liveEvent(d[2]); } catch (e) { } };
  ws.onclose = () => { if (LIVE.socks.get(url) === ws) liveRetry(url); liveWatch(); };
  ws.onerror = () => { try { ws.close(); } catch (e) { } };
}
function liveRetry(url) { const b = Math.min(30000, (LIVE.backoff[url] || 2000) * 1.7); LIVE.backoff[url] = b; setTimeout(() => { if (!document.hidden) liveConnect(url); }, b); }
function liveWatch() {
  if (!LIVE.cfg) return;
  const open = [...LIVE.socks.values()].some(s => s.readyState === 1);
  const fresh = Date.now() - LIVE.lastMsg < 75000;
  if (open && fresh) { if (LIVE.state !== 'live') setLive('live'); return; }
  if (open && !fresh && Date.now() - LIVE.startedAt > 20000) {      // connected but silent: the publisher or the relays are down
    if (LIVE.state === 'live') setLive('reconnecting');
    if (Date.now() - LIVE.lastMsg > 150000 && LIVE.state !== 'snapshot') setLive('snapshot');
    return;
  }
  if (!open) setLive(Date.now() - Math.max(LIVE.lastMsg, LIVE.startedAt) > 60000 ? 'snapshot' : 'reconnecting');
}
function liveEvent(ev) {
  if (!ev || LIVE.seen.has(ev.id) || ev.pubkey !== LIVE.cfg.pubkey) return;
  LIVE.seen.add(ev.id); if (LIVE.seen.size > 600) LIVE.seen.delete(LIVE.seen.values().next().value);
  let c; try { c = JSON.parse(ev.content); } catch (e) { return; }
  LIVE.lastMsg = Date.now(); if (!ST) return;
  liveWatch();
  if (c.c) liveCounters(c.c, c.t);
  if (ev.kind === LIVE.cfg.summary_kind) liveSummary(c); else liveMessage(c);
}
function liveCounters(k, t) {
  if (t && t < LIVE.cT) return; LIVE.cT = t || LIVE.cT;
  const h = ST.header, s = ST.stations;
  ST.now = Math.max(ST.now, t || 0);
  h.status = k.st; h.mode = k.mode; h.bankroll_usd = k.bank; h.start_bankroll_usd = k.start; h.pnl_usd = k.pnl; h.open_positions = k.open; h.scanned_total = k.scan; h.scanned_24h = k.s24;
  s.quick.killed = k.qk; s.quick.passed = k.qp; s.filter.killed = k.fk; s.filter.passed = k.fp; s.hold.on_hold = k.hold; if (k.rk != null && s.recheck) { s.recheck.killed = k.rk; s.recheck.passed = k.rp; } s.analyst.rejected = k.ar; s.analyst.passed = k.ap; s.chest.trades = k.tr;
  renderHeader(); updateCounters();
}
function liveSummary(c) {
  if (c.chest) ST.chest = c.chest;
  if (c.hold) {
    const old = new Map(ST.hold.map(x => [x.mint, x]));
    ST.hold = c.hold.map(h => Object.assign(old.get(h.m) || { mint: h.m, symbol: h.s || h.m.slice(0, 4) + '…', state: 'hold', v: {}, why: [] }, { due: h.due, since: h.since, since_et: fmtEt(h.since), et: fmtEt(h.since), t: h.since, state: 'hold' }));
    ST.hold.forEach(x => { if (siteImgs.has(x.mint)) x.img = true; });
    liveLogos(ST.hold).then(() => { renderLive(); renderLists(); });
    renderLive();
  }
  renderLists();
}
function liveCoin(m, state, t, extra) {
  const c = Object.assign({ mint: m.m || m[1], symbol: m.s || m[0] || '?', state, t, et: fmtEt(t), v: {}, why: [], live: true }, extra || {});
  if (siteImgs.has(c.mint)) c.img = true;
  return c;
}
function liveMessage(c) {
  const evs = c.e || [], traded = new Set(evs.filter(e => e.k === 'te').map(e => e.m));
  for (const e of evs) {
    if (e.k === 'qk') {
      for (const r of e.c) {
        const v = r[4] || [];
        liveQueue(liveCoin(r, 'quick_kill', r[3], { why: (r[2] || []).map(killName), v: { mcap_usd: v[0], liquidity_usd: v[1], volume_1h_usd: v[2], price_change_1h_pct: v[3], age_min: v[4] } }));
      }
    } else if (e.k === 'fp') {
      liveQueue(liveCoin(e, 'hold', e.t, { due: e.due, since: e.t, since_et: fmtEt(e.t) }));
    } else if (e.k === 'fk') {
      const k = liveCoin(e, 'filter_kill', e.t, { why: (e.r || []).map(killName) }); ST.advanced.unshift(k); ST.advanced = ST.advanced.slice(0, 60); liveQueue(k);
    } else if (e.k === 'rk') {
      const k = liveCoin(e, 'recheck_kill', e.t, { fromHold: true, why: (e.r || []).map(killName), v: {} });
      const inHold = ST.hold.find(x => x.mint === e.m); if (inHold) { if (inHold.imgSrc) k.imgSrc = inHold.imgSrc; if (inHold.img) k.img = true; k.v = inHold.v || {}; }
      ST.advanced.unshift(k); ST.advanced = ST.advanced.slice(0, 60); liveQueue(k);
    } else if (e.k === 'sc') {
      const inHold = ST.hold.find(x => x.mint === e.m);
      const wasTraded = traded.has(e.m) || ST.advanced.some(x => x.mint === e.m && x.state === 'traded');
      if (!e.ok && wasTraded) continue;   // a later re-score of a coin that was already traded must not relabel it as dumped
      const state = e.ok ? (wasTraded ? 'traded' : 'passed') : 'score_reject';
      const k = liveCoin(e, state, e.t, { score: e.sc, fromHold: true, why: e.ok ? [] : (e.r || []).map(killName), factors: Object.entries(e.f || {}).map(([n, p]) => ({ name: n, pts: p, max: FMAX[n] || 0 })), v: inHold ? inHold.v : {} });
      if (inHold && inHold.imgSrc) k.imgSrc = inHold.imgSrc; if (inHold && inHold.img) k.img = true;
      ST.advanced.unshift(k); ST.advanced = ST.advanced.slice(0, 60); liveQueue(k);
    } else if (e.k === 'te') { toast('Paper trade opened: ' + (e.s || '') + (e.size ? ' (' + usd(e.size) + ')' : '')); bump('#chest', 'pop'); }
    else if (e.k === 'tx' && e.pnl > 0) winToCase(e);
    else if (e.k === 'tx') { toast('Paper trade closed: ' + (e.s || '') + ' ' + (e.pnl != null ? (e.pnl >= 0 ? '+' : '') + usd(e.pnl) : '') + (e.why ? ' (' + e.why + ')' : '')); bump('#chest', 'pop'); }
  }
  renderLists();
}
function toast(t) { let e = $('#toast'); if (!e) { e = document.createElement('div'); e.id = 'toast'; document.body.appendChild(e); } e.textContent = t; e.className = 'show'; clearTimeout(e._t); e._t = setTimeout(() => { e.className = ''; }, 6000); }

/* logos for live coins: site img/ if present, else DexScreener imageUrl, else GeckoTerminal, else a plain symbol coin */
function liveLogos(coins) {
  return Promise.all(coins.map(c => {
    if (coinImgSrc(c)) return null;
    if (LIVE.logos.has(c.mint)) { const u = LIVE.logos.get(c.mint); if (u) c.imgSrc = u; return null; }
    return new Promise(res => { LIVE.lookups.push({ c, res }); if (LIVE.lookups.length >= 30) logoFlush(); else if (!LIVE.lookTimer) LIVE.lookTimer = setTimeout(logoFlush, 900); });
  }));
}
async function logoFlush() {
  clearTimeout(LIVE.lookTimer); LIVE.lookTimer = null;
  const batch = LIVE.lookups.splice(0, 30); if (!batch.length) return;
  const mints = [...new Set(batch.map(b => b.c.mint))], found = new Map();
  try {
    const r = await fetch('https://api.dexscreener.com/tokens/v1/solana/' + mints.join(','), { cache: 'no-store' });
    if (r.ok) for (const p of await r.json()) { const m = p.baseToken && p.baseToken.address, u = p.info && p.info.imageUrl; if (m && u && !found.has(m)) found.set(m, u); }
  } catch (e) { }
  const miss = mints.filter(m => !found.has(m));
  if (miss.length && Date.now() > LIVE.geckoOff) {
    try {
      const r = await fetch('https://api.geckoterminal.com/api/v2/networks/solana/tokens/multi/' + miss.join(','), { cache: 'no-store' });
      if (r.status === 429) LIVE.geckoOff = Date.now() + 60000;
      else if (r.ok) for (const t of (await r.json()).data || []) { const a = t.attributes || {}; if (a.address && a.image_url && !/missing/.test(a.image_url)) found.set(a.address, a.image_url); }
    } catch (e) { }
  }
  for (const m of mints) LIVE.logos.set(m, found.get(m) || null);
  if (LIVE.logos.size > 800) LIVE.logos.delete(LIVE.logos.keys().next().value);
  for (const b of batch) { const u = found.get(b.c.mint); if (u) b.c.imgSrc = u; b.res(); }
}

/* live coins wait briefly for their logo, then ride the belt */
function liveQueue(c) {
  const item = { c, ready: false };
  const done = () => { item.ready = true; };
  Promise.race([Promise.all(liveLogos([c])), new Promise(r => setTimeout(r, 3500))]).then(done, done);
  LIVE.q.push(item); if (LIVE.q.length > 40) LIVE.q.splice(0, LIVE.q.length - 40);
}
function liveDrain() {
  if (paused || document.hidden || page !== 'home' || !G || !ST) return;
  if (Date.now() - LIVE.lastSpawn < 420 || $('#fly').children.length > 22) return;
  const i = LIVE.q.findIndex(x => x.ready); if (i < 0) return;
  const [it] = LIVE.q.splice(i, 1); LIVE.lastSpawn = Date.now(); run(it.c);
}
async function winToCase(e) {   // a closed trade with a gain moves from Trades into the coin case
  if (!G || page !== 'home') return;
  const g = document.createElement('div'); g.className = 'carrier livefresh'; g.style.cssText = 'width:56px;height:44px'; g.innerHTML = CASE; g._ep = epoch;
  place(g, { x: G.x.chest - 28, y: G.beltTop - 50, o: 1 }); const fly = $('#fly'); if (!fly) return; fly.appendChild(g);
  try { await go(g, { x: G.x.case - 28, y: G.beltTop - 40, r: 0, s: .9, o: 1 }, 1100, 'ease-in-out'); } catch (x) { }
  g.remove(); bump('#case', 'flash'); $('#case') && $('#case').classList.add('flash'); setTimeout(() => $('#case') && $('#case').classList.remove('flash'), 900);
}
function liveAddHold(c) { if (!ST.hold.some(x => x.mint === c.mint)) ST.hold.push(c); ST.filtering = ST.filtering.filter(x => x.mint !== c.mint); renderLive(); renderLists(); }
function liveRemoveHold(m) { const n = ST.hold.length; ST.hold = ST.hold.filter(x => x.mint !== m); if (ST.hold.length !== n) renderLive(); }

route(); startSpawner(); pull().then(() => { if (STATIC) liveStart(); });

if (STATIC && 'serviceWorker' in navigator) { const had = !!navigator.serviceWorker.controller; let rl = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !rl) { rl = true; location.reload(); } }); addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { })); }

/* ----- refresh: header button + pull-down on touch (works in the installed iOS app, which has no reload button) */
let refreshing = false;
function refreshUI(state, text) {
  const b = $('#refresh'); if (b) { b.classList.toggle('busy', state === 'busy'); b.disabled = state === 'busy'; }
  const t = $('#refreshmsg'); if (t) { t.textContent = text || ''; t.className = 'refreshmsg' + (text ? ' show' : '') + (state === 'busy' ? ' busy' : ''); }
  const pi = $('#ptr'); if (pi) { pi.className = 'ptr' + (state === 'busy' ? ' busy show' : state === 'pull' ? ' show' : ''); if (text && state !== 'pull') pi.querySelector('span').textContent = text; else if (state !== 'busy') pi.querySelector('span').textContent = state === 'pull' ? 'Release to refresh' : 'Pull to refresh'; }
}
async function swCheck() {   // returns true if a new service worker took over (the page then reloads itself)
  if (!STATIC || !('serviceWorker' in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration(); if (!reg) return false;
    await reg.update();
    const w = reg.installing || reg.waiting; if (!w && !reg.waiting) return false;
    return await new Promise(res => {
      const to = setTimeout(() => res(false), 6000);
      const watch = ww => { if (!ww) return; ww.addEventListener('statechange', () => { if (ww.state === 'activated') { clearTimeout(to); res(true); } }); };
      watch(reg.installing); watch(reg.waiting);
      if (reg.waiting) reg.waiting.postMessage({ type: 'skipWaiting' });
    });
  } catch (e) { return false; }
}
function liveReconnect() {
  if (!STATIC) return;
  if (!LIVE.cfg) { liveStart(); return; }
  LIVE.socks.forEach(ws => { try { ws.onclose = null; ws.close(); } catch (e) { } });
  LIVE.socks.clear(); LIVE.startedAt = Date.now(); LIVE.lastMsg = 0; setLive('reconnecting');
  LIVE.cfg.relays.forEach(liveConnect);
}
async function doRefresh() {
  if (refreshing) return; refreshing = true; refreshUI('busy', 'Refreshing…');
  const t0 = Date.now();
  try {
    const swNew = swCheck();
    const r = await fetch(STATIC ? 'data/state.json?v=' + Date.now() : '/api/state', { cache: 'no-store' });
    if (!r.ok) throw 0;
    ST = await r.json(); fetchedAt = Date.now(); $('#offline').hidden = true;
    renderHeader(); if (page === 'home') updateHome();
    if (page === 'report') await loadReport();
    liveReconnect();
    if (await swNew) { refreshUI('busy', 'New version found, reloading…'); setTimeout(() => location.reload(), 400); return; }
    if (Date.now() - t0 < 500) await new Promise(r => setTimeout(r, 500 - (Date.now() - t0)));
    refreshUI('done', 'Updated just now');
  } catch (e) { refreshUI('done', 'Could not refresh'); }
  refreshing = false;
  setTimeout(() => { if (!refreshing) refreshUI('idle', ''); }, 2200);
}
(function setupRefresh() {
  const b = $('#refresh'); if (b) b.onclick = () => doRefresh();
  let y0 = null, pull = 0, active = false;
  const atTop = () => (window.scrollY || document.documentElement.scrollTop || 0) <= 0;
  document.addEventListener('touchstart', e => { active = !refreshing && atTop() && e.touches.length === 1 && !e.target.closest('.modal, #modal'); y0 = active ? e.touches[0].clientY : null; pull = 0; }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!active || y0 == null) return;
    const dy = e.touches[0].clientY - y0;
    if (dy <= 0 || !atTop()) { if (pull) { pull = 0; refreshUI('idle', ''); } if (dy <= 0) active = false; return; }
    pull = Math.min(110, dy * 0.5);
    const pi = $('#ptr'); if (pi) { pi.style.transform = 'translate(-50%,' + (pull - 50) + 'px)'; }
    refreshUI(pull >= 55 ? 'pull' : 'idle', ''); if (pi && pull < 55) pi.classList.add('show');
    if (e.cancelable) e.preventDefault();   // only while pulling down from the top, so normal scrolling is untouched
  }, { passive: false });
  const end = () => { if (!active) return; active = false; const go = pull >= 55; pull = 0; const pi = $('#ptr'); if (pi) pi.style.transform = ''; if (go) doRefresh(); else if (!refreshing) refreshUI('idle', ''); };
  document.addEventListener('touchend', end, { passive: true }); document.addEventListener('touchcancel', end, { passive: true });
})();
