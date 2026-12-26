// Browser side of the wheel. The server decides every spin; this file only shows it.
'use strict';
const $ = i => document.getElementById(i), all = q => document.querySelectorAll(q), root = document.documentElement;
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const load = (k, d) => { try { return localStorage.getItem('codm.' + k) ?? d; } catch { return d; } }, store = (k, v) => { try { localStorage.setItem('codm.' + k, v); } catch {} };
const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const GUNART={
 ar:'<path d="M4 28h40l8-6h92v8h70v5h-70v7h-38l-6 6h-8l6 24h-16l-8-24H62l-10-6-40 12H4Z"/><path d="M118 42h16c0 14 4 22 10 30l-14 5c-8-10-12-20-12-35ZM196 18h5v12h-5zM86 14h34v6H86z"/>',
 smg:'<path d="M44 24h100v8h34v6h-34v10h-34l4 28H98l-6-28H70l-8 22H46l8-24-10-4Z"/><path d="M8 26h36v5H14v20H8ZM128 46h13l4 30h-13zM84 16h26v6H84z"/>',
 sniper:'<path d="M2 34h44l12-6h76v5h98v4h-98v8H92l-8 4-8 18H62l6-20-20 2-40 10H2ZM228 31h10v8h-10z"/><path d="M72 12h12l4 3h26l5-4h16v13h-16l-5-3H88l-4 3H72ZM84 22h5v7h-5zM112 22h5v7h-5zM150 38h4l-10 30h-5z"/>',
 lmg:'<path d="M4 28h40l8-8h98v8h66v7h-66v11H98l5 24H88l-8-24H56l-44 8H4Z"/><path d="M104 46h44v26h-44zM178 34h5l-8 38h-5zM184 34h5l12 38h-6zM96 10h36v5h-30v6h-6z"/>',
 shotgun:'<path d="M2 36 52 24h78v5h96v7h-96v9H82l-10 4-8 16H50l4-18L8 58H2Z"/><path d="M140 37h52v10h-52zM130 37h80v4h-80z"/>',
 marksman:'<path d="M2 32h46l10-6h88v5h72v5h-72v9H92l-8 4-6 20H64l4-22-56 14H2Z"/><path d="M80 12h42v10H80ZM88 21h5v6h-5zM110 21h5v6h-5zM106 44h18l3 14h-18z"/>'};
const typeArt = n => { n = String(n).toLowerCase(); return /smg|sub/.test(n) ? 'smg' : /snip/.test(n) ? 'sniper' : /lmg|light/.test(n) ? 'lmg' : /shot/.test(n) ? 'shotgun' : /marks|dmr/.test(n) ? 'marksman' : 'ar'; };
const gunSvg = type => `<svg viewBox="0 0 240 84" fill="currentColor" aria-hidden="true">${GUNART[typeArt(type)]}</svg>`;
const ICON = { x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.500" stroke-linecap="round"><path d="M5 5l14 14M19 5 5 19"/></svg>', crown: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M2 7l5 4 5-7 5 7 5-4-2 12H4Z"/></svg>' };

let lang = load('lang', 'en'), sound = load('sound', '1') === '1', cfg = { modes: [], lan: [] }, S = null, token = null, watching = false, room = null, pick = null;
if (!TEXT[lang]) lang = 'en';
const t = (k, ...a) => { const v = TEXT[lang][k]; return typeof v === 'function' ? v(...a) : v; };
const typeOf = g => S?.types.find(x => x.guns.includes(g))?.name || '';

/* ---- talking to the server ---- */
async function call(url, opt) {
  let r, j; try { r = await fetch(url, opt); j = await r.json(); } catch { throw new Error('net'); }
  if (j.error) throw new Error(j.error); return j;
}
const post = (url, o) => call(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) });
const errText = e => TEXT[lang].e[e.message] || TEXT[lang].e.bad;
async function act(name, o = {}) { try { await post('/api/do', { room, token, act: name, ...o }); return true; } catch (e) { toast(errText(e)); if (S) render(); return false; } }
let toastT; function toast(m) { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 6000); }

let loopId = 0;
async function listen() {
  const me = ++loopId; let v = 0, fails = 0;
  while (me === loopId) {
    try {
      const s = await call(`/api/state?room=${room}&v=${v}&token=${encodeURIComponent(token || '')}`);
      if (me !== loopId) return; fails = 0; $('net').hidden = true; v = s.v; got(s);
    } catch (e) {
      if (me !== loopId) return;
      if (e.message === 'noRoom') { leave(t('ended')); return; }
      if (++fails > 1) $('net').hidden = false; await new Promise(r => setTimeout(r, Math.min(5000, 700 * fails)));
    }
  }
}
function got(s) {
  const was = S; S = s;
  if (token && was && was.me && !s.me && !s.isHost) toast(t('removed'));
  if (!s.spin) { const n = s.isHost || s.me ? 1 : 0; if (!n && !watching) { show(); return; } }
  if (s.spin && s.spin.id !== wheelFor(s.spin.kind).id) {
    const need = s.spin.kind === 'format' ? '#teams' : '#wheel';
    if (!s.isHost && (location.hash || '#wheel') !== need) location.hash = need;
    show(); wheelFor(s.spin.kind).play(s.spin);
  } else show();
}
function enter(code, tok) { room = code; token = tok; if (tok) store('room.' + code, tok); watching = !tok; S = null; history.replaceState(null, '', '/?room=' + code + (location.hash || '#wheel')); listen(); }
function leave(msg) { loopId++; S = null; room = token = null; history.replaceState(null, '', '/'); $('net').hidden = true; show(); $('homeErr').textContent = msg; }

/* ---- the wheel ---- */
const COL = [['#2b0f1f', '#ffeee6'], ['#ffd0a3', '#2b0f1f'], ['#c62f1c', '#fff'], ['#0b6b70', '#fff']];
const pt = (r, d) => { const a = (d - 90) * Math.PI / 180; return (r * Math.cos(a)).toFixed(2) + ' ' + (r * Math.sin(a)).toFixed(2); };
let ac; function beep(f, d, v = .05, type = 'square') { if (!sound) return; try { ac ??= new AudioContext(); if (ac.state !== 'running') { ac.resume(); return; } const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(v, ac.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + d); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + d); } catch {} }
addEventListener('pointerdown', () => { try { ac ??= new AudioContext(); ac.resume(); } catch {} });
class Wheel {
  constructor(el, onSpin, onTick, onEnd) {
    this.el = el; this.rot = 0; this.key = ''; this.items = []; this.busy = false; this.id = 0; this.hold = 0; Object.assign(this, { onTick, onEnd });
    const bulbs = Array.from({ length: 24 }, (_, i) => { const [x, y] = pt(206.5, i * 15 + 7.5).split(' '); return `<circle class="bulb" cx="${x}" cy="${y}" r="4.5"/>`; }).join('');
    el.innerHTML = `<svg viewBox="-230 -230 460 460" aria-hidden="true"><circle r="222" cy="8" fill="#2b0f1f" opacity=".45"/><circle r="222" fill="#2b0f1f"/><circle r="215" fill="#7d1a10"/><circle r="199" fill="#2b0f1f"/><g>${bulbs}</g></svg><svg class="disc" viewBox="-230 -230 460 460" aria-hidden="true"></svg><svg class="over" viewBox="-230 -230 460 460" aria-hidden="true"><circle r="52" fill="#2b0f1f"/><g class="pin"><path d="M-17-229h34v22L0-184-17-207Z" fill="#fff6ea" stroke="#2b0f1f" stroke-width="4" stroke-linejoin="round"/><circle cy="-212" r="6" fill="#c62f1c"/></g></svg><button class="hub" type="button"></button>`;
    this.disc = el.querySelector('.disc'); this.pin = el.querySelector('.pin'); this.hub = el.querySelector('.hub'); this.hub.onclick = onSpin;
    let drag = null; const d = this.disc, ang = e => { const b = el.getBoundingClientRect(); return Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2) * 180 / Math.PI; };
    d.onpointerdown = e => { if (this.busy || this.hub.disabled) return; drag = { a: ang(e), sum: 0 }; d.setPointerCapture(e.pointerId); };
    d.onpointermove = e => { if (!drag || this.busy) return; const a = ang(e); let x = a - drag.a; if (x > 180) x -= 360; if (x < -180) x += 360; drag.a = a; drag.sum += x; this.turn(this.rot + x); };
    d.onpointerup = () => { const g = drag; drag = null; if (g && Math.abs(g.sum) > 12 && !this.busy) onSpin(); }; d.onpointercancel = () => drag = null;
  }
  turn(r) { this.rot = r; this.disc.style.transform = `rotate(${r}deg)`; }
  draw(items) {
    const key = JSON.stringify(items); if (key === this.key) return; this.key = key; this.items = items;
    const n = items.length || 1, s = 360 / n, fs = Math.min(17, 1000 / n), size = x => Math.min(fs, 190 / Math.max(1, [...x].length)).toFixed(2);
    this.disc.innerHTML = (items.length ? items : ['']).map((g, i) => { const c = COL[i === n - 1 && n % 4 === 1 && n > 1 ? 1 : i % 4], a = i * s;
      return (n === 1 ? `<circle r="197" fill="${c[0]}"/>` : `<path d="M0 0L${pt(197, a - s / 2)}A197 197 0 0 1 ${pt(197, a + s / 2)}Z" fill="${c[0]}" stroke="#fff6ea" stroke-width="${n > 50 ? .5 : 1.5}"/>`) + `<text transform="rotate(${a - 90}) translate(180 0)" text-anchor="end" dominant-baseline="central" font-size="${size(g)}" fill="${c[1]}">${esc(g)}</text>`; }).join('');
  }
  idle(items) { if (!this.busy && performance.now() > this.hold) this.draw(items); }
  play(sp) {
    this.id = sp.id; this.busy = true; const items = sp.kind === 'format' ? sp.items.map(splitLabel) : sp.items; this.draw(items); this.el.classList.add('live');
    const s = 360 / items.length, end = -sp.index * s + (sp.tilt - .5) * s * .7, from = this.rot % 360, dist = ((end - from) % 360 + 360) % 360 + 360 * 6, t0 = performance.now() - sp.elapsed; let seg = null, lastTick = 0;
    const frame = now => {
      const k = still() ? 1 : Math.min(1, Math.max(0, (now - t0) / sp.ms)); this.turn(from + dist * (1 - (1 - k) ** 4)); const c = Math.round(this.rot / s);
      if (c !== seg) { if (seg !== null && now - lastTick > 28) { beep(900, .03); lastTick = now; } this.pin.setAttribute('transform', 'rotate(-3)'); seg = c; const n = items.length; this.onTick(sp, items[((-c) % n + n) % n]); } else this.pin.removeAttribute('transform');
      if (k < 1) return requestAnimationFrame(frame);
      const finish = () => { this.busy = false; this.hold = performance.now() + 2600; this.el.classList.remove('live'); this.pin.removeAttribute('transform'); [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, .25, .07, 'triangle'), i * 90)); confetti(this.el); this.onEnd(sp, items[sp.index]); setTimeout(() => S && render(), 2700); };
      still() ? setTimeout(finish, Math.max(0, sp.ms - (performance.now() - t0))) : finish();
    }; requestAnimationFrame(frame);
  }
}
function confetti(el) { if (still() || !el.offsetWidth) return; const b = el.getBoundingClientRect(); for (let i = 0; i < 44; i++) { const e = document.createElement('i'); e.style.cssText = `left:${b.left + b.width / 2}px;top:${b.top + b.height / 2}px;background:${['#c62f1c', '#ffd0a3', '#0b7a80', '#fff6ea'][i % 4]}`; $('fx').append(e); const a = Math.random() * 6.28, r = 140 + Math.random() * 260;
  e.animate([{ transform: 'none' }, { transform: `translate(${Math.cos(a) * r}px,${Math.sin(a) * r - 80}px) rotate(${r}deg)`, opacity: 1, offset: .5 }, { transform: `translate(${Math.cos(a) * r * 1.2}px,${Math.sin(a) * r + 320}px) rotate(${r * 3}deg)`, opacity: 0 }], { duration: 1500 + Math.random() * 700, easing: 'ease-out' }).onfinish = () => e.remove(); } }

const step = () => cfg.modes.find(m => m.id === S.mode)?.steps[S.step], mine = () => S.players.find(p => p.id === S.me), nextUp = () => S.players.find(p => !p.gun);
const splitLabel = a => a.every(x => x === a[0]) && a.length > 4 ? a.length + ' × ' + a[0] : a.join(' v ');
const canSpin = () => { if (!S || S.spin || S.over || !S.players.length) return false; if (step() === 'gun-each') return S.isHost || !!(mine() && !mine().gun); return S.isHost || !!S.me; };
const spinNow = () => { if (canSpin()) act('spin', step() === 'gun-each' ? { pid: (S.isHost ? nextUp() : mine()).id } : {}); };
const tick = (sp, v) => { $('res').innerHTML = gunSvg(sp.kind === 'type' ? v : typeOf(v)) + `<div>${esc(sp.name || (sp.kind === 'type' ? t('stType') : t('everyone')))}<strong>${esc(v)}</strong></div>`; };
const pop = el => { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); };
const W0 = new Wheel($('rig0'), () => {}, () => {}, () => {}); W0.hub.disabled = true; W0.hub.tabIndex = -1; W0.draw(['AK-47', 'Fennec', 'DL Q33', 'RPD', 'BY15', 'SKS', 'M13', 'QQ9', 'Locus', 'Holger 26', 'KRM-262', 'MK2']);
const W1 = new Wheel($('rig1'), spinNow, tick, () => { if (S) render(); pop($('res')); });
const W2 = new Wheel($('rig2'), () => act('spinTeams'), (sp, v) => $('split').textContent = v, () => { if (S) render(); });
const wheelFor = k => k === 'format' ? W2 : W1;

/* ---- drawing the pages ---- */
const PAGES = ['wheel', 'teams', 'weapons'], page = () => PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'wheel';
function show() {
  const inside = S && (S.me || S.isHost || watching); $('nav').hidden = !inside; $('head').classList.toggle('in', !!inside); $('home').hidden = !!inside; for (const p of PAGES) $(p).hidden = !inside || page() !== p;
  if (inside) return render();
  const has = !!S; $('joinF').hidden = !has; $('createF').hidden = $('codeF').hidden = has; $('other').hidden = !has;
  if (has) { $('joinT').textContent = t('joinRoom', S.code); $('joinN').textContent = t('inRoom', S.players.length); }
}
function render() {
  if (!S) return; const h = S.isHost, mode = cfg.modes.find(m => m.id === S.mode) || { name: {}, help: {}, steps: [] }, total = S.types.reduce((n, x) => n + x.guns.length, 0), me = mine(), busy = !!S.spin || W1.busy || W2.busy;
  $('modeBtn').firstChild.textContent = mode.name[lang] || mode.name.en;
  $('modeMenu').innerHTML = cfg.modes.map(m => `<button type="button" data-m="${esc(m.id)}" class="${m.id === S.mode ? 'cur' : ''}" ${m.id === S.mode ? 'aria-current="true"' : ''} ${h && !busy ? '' : 'disabled'}><b>${esc(m.name[lang] || m.name.en)}</b>${esc(m.help[lang] || m.help.en)}</button>`).join('') + (h ? '' : `<p>${t('onlyHostMode')}</p>`);
  for (const a of all('nav>a')) { const on = a.hash === '#' + page(); a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); }
  for (const e of all('.code')) e.textContent = S.code; for (const e of all('.rd')) e.textContent = t('round', S.round); for (const e of all('.lk')) e.textContent = t('locked', S.used.length, total);
  for (const e of all('.me')) e.innerHTML = !S.hostOnline && !h && me ? `${t('hostGone')} <button class="btn" type="button" data-take>${t('takeHost')}</button>` : !me && !h ? `${t('watching')} <button class="btn" type="button" data-join>${t('joinNow')}</button>` : '';
  /* wheel page */
  $('mTitle').textContent = mode.name[lang] || mode.name.en; $('mHelp').textContent = mode.help[lang] || mode.help.en;
  $('steps').hidden = mode.steps.length < 2; $('steps').innerHTML = mode.steps.map((s, i) => `<span class="${i === S.step ? 'now' : ''}">${i + 1}. ${t({ type: 'stType', 'gun-each': 'stEach', 'gun-all': 'stAll' }[s])}${i === 0 && S.type && !W1.busy ? ': ' + esc(S.type) : ''}</span>`).join('');
  const k = step(), up = nextUp(), can = canSpin() && !busy;
  if (!W1.busy) {
    W1.idle(S.items); const L = S.last;
    $('status').textContent = !S.players.length ? t('empty') : S.over ? t('done') : !S.items.length ? TEXT[lang].e[k === 'type' ? 'noType' : 'noGuns'] : k === 'type' ? t('idleType') + (S.items.length < S.types.length ? ' ' + t('leftOff', S.types.map(x => x.name).filter(x => !S.items.includes(x)).join(', ')) : '') : k === 'gun-all' ? t('idleAll') : me && !me.gun && !h ? t('your') : t(h ? 'next' : 'waitFor', up.name);
    $('res').innerHTML = L ? gunSvg(L.kind === 'type' ? L.value : typeOf(L.value)) + `<div>${esc(L.kind === 'type' ? t('gotType') : L.kind === 'gun-all' ? t('gotAll') : t('got', L.name))}<strong>${esc(L.value)}</strong>${L.kind === 'type' ? '' : esc(typeOf(L.value))}</div>` : gunSvg(me?.gun ? typeOf(me.gun) : S.type || '') + (me?.gun ? `<div>${t('myGun')}<strong>${esc(me.gun)}</strong>${esc(typeOf(me.gun))}</div>` : '<span></span>');
  } else $('status').textContent = S.spin?.by ? t('spinBy', S.spin.by) : t('spinning');
  $('spinB').textContent = k === 'type' ? t('spinType') : k === 'gun-all' ? t('spinAll') : h && up && up.id !== S.me ? t('spinFor', up.name) : t('spinMe');
  $('spinB').hidden = S.over && !busy; $('spinB').disabled = W1.hub.disabled = !can || !S.items.length; W1.hub.textContent = W2.hub.textContent = W0.hub.textContent = t('spin');
  $('deal').hidden = !h || k !== 'gun-each' || S.over; $('newR').hidden = !h || !S.players.some(p => p.gun) && !S.type; $('newR').classList.toggle('go', S.over); $('undo').hidden = !h || !S.canUndo; for (const i of ['deal', 'newR', 'undo', 'newS']) $(i).disabled = busy;
  $('snd').textContent = t(sound ? 'sOn' : 'sOff');
  /* players: hide a fresh result until the wheel stops, and never redraw a name while it is being typed */
  $('cntW').hidden = $('addF').hidden = !h; $('plHelp').textContent = t(h ? 'playersHelp' : 'playersHelpP'); if (document.activeElement !== $('cnt')) $('cnt').value = S.players.length;
  if (!W1.busy && !$('list').contains(document.activeElement?.matches('input') ? document.activeElement : null)) $('list').innerHTML = S.players.map(p => { const edit = h || p.id === S.me, tags = [p.id === S.me && t('you'), p.host && t('host'), !p.joined ? t('open') : !p.online && t('away')].filter(Boolean).join(', ');
    return `<li data-id="${p.id}" class="${!S.over && k === 'gun-each' && p === up ? 'now' : ''}"><span class="dot ${p.online ? 'up' : ''}"></span><div>${edit ? `<input id="n${p.id}" maxlength="20" value="${esc(p.name)}" aria-label="${esc(t('yourName'))}" autocomplete="off">` : `<span class="nm">${esc(p.name)}</span>`}<small>${esc(tags)}</small></div>${p.gun ? `<b>${esc(p.gun)}</b>` : `<span class="soft">${t('waiting')}</span>`}<span class="acts">${h && p.joined && !p.host ? `<button class="ic" type="button" data-a="makeHost" aria-label="${esc(t('makeHost') + ': ' + p.name)}" title="${esc(t('makeHost'))}">${ICON.crown}</button>` : ''}${h ? `<button class="ic" type="button" data-a="remove" aria-label="${esc(t('remove') + ': ' + p.name)}" title="${esc(t('remove'))}">${ICON.x}</button>` : ''}</span></li>`; }).join('');
  $('noR').hidden = S.history.length > 0; $('newS').hidden = !h;
  $('rounds').innerHTML = [...S.history].reverse().map(r => { const m = cfg.modes.find(x => x.id === r.mode); return `<li><strong>${esc(t('round', r.round))}</strong> <span class="soft">${esc(m?.name[lang] || '')}${r.type ? ', ' + esc(r.type) : ''}</span><dl>${(r.all ? [{ name: t('everyone'), gun: r.all }] : r.picks).map(p => `<div><dt>${esc(p.name)}</dt><dd>${esc(p.gun)}</dd></div>`).join('')}</dl></li>`; }).join('');
  /* teams page */
  const n = S.players.length, name = id => S.players.find(p => p.id === id), sizes = S.teams?.map(x => x.filter(name)).filter(x => x.length);
  if (!W2.busy) { W2.idle(S.formats.map(splitLabel)); $('teamStatus').textContent = n < 2 ? t('need2') : sizes ? t('result') : h ? t('noTeams') : t('waitHost'); $('split').textContent = sizes ? splitLabel(sizes.map(x => x.length)) : '';
    const TC = ['#b32a19', '#0b6b70', '#7a2a5a', '#9a4a00', '#3d3a8c', '#4a1634', '#1f6b3a', '#5c4632'];
    $('tms').innerHTML = (sizes || []).map((x, i) => `<div class="tm" style="background:${TC[i % 8]}"><h3>${t('team', i + 1)}</h3><ul>${x.map(id => { const p = name(id), b = esc(p.name) + (p.gun ? `<small>${esc(p.gun)}</small>` : ''); return `<li>${h ? `<button type="button" data-p="${id}" aria-pressed="${pick === id}" class="${pick === id ? 'pick' : ''}">${b}</button>` : `<span>${b}</span>`}</li>`; }).join('')}</ul></div>`).join('');
    const inT = new Set((S.teams || []).flat()), out = S.players.filter(p => !inT.has(p.id)); $('leftT').textContent = sizes && out.length ? t('left') + ' ' + out.map(p => p.name).join(', ') : ''; } else $('teamStatus').textContent = t('spinning');
  $('noT').hidden = !!sizes; $('noT').textContent = t(h ? 'noTeams' : 'waitHost'); $('swapH').hidden = !h || !sizes; $('teamCtl').hidden = !h; $('shuf').hidden = !sizes; $('spinT').disabled = $('shuf').disabled = busy || n < 2; W2.hub.disabled = !h || busy || n < 2;
  $('formats').innerHTML = S.formats.map((f, i) => `<button class="chip" type="button" data-f="${i}" ${busy ? 'disabled' : ''}>${f.every(x => x === f[0]) && f.length > 2 ? esc(t('teamsOf', f.length, f[0])) : splitLabel(f)}</button>`).join('');
  /* weapons page */
  if (!W1.busy) $('types').innerHTML = S.types.map((x, i) => { const used = g => S.used.find(u => u.gun === g), free = x.guns.filter(g => !used(g) && !S.off.includes(g)).length;
    return `<div class="type"><div class="row"><h3>${esc(x.name)}</h3><span class="soft">${esc(t('free', free, x.guns.length))}</span>${h ? `<button class="btn" type="button" data-t="${i}">${t('allOff')}</button>` : ''}</div><div class="chips">${x.guns.map(g => { const u = used(g), off = S.off.includes(g); return `<button type="button" class="chip gun ${u ? 'used' : off ? 'off' : 'free'}" data-g="${esc(g)}" ${h ? '' : 'disabled'}><s>${esc(g)}</s>${u ? `<small>${esc(t('lockedBy', u.by === '*' ? t('everyone') : u.by))}</small>` : off ? `<small>${t('offTag')}</small>` : ''}</button>`; }).join('')}</div></div>`; }).join('');
  $('wHost').hidden = $('sheetW').hidden = !h;
}
function translate() {
  root.lang = lang; for (const e of all('[data-i]')) { const v = t(e.dataset.i); if (typeof v === 'string') e.textContent = v; } for (const e of all('[data-ph]')) e.placeholder = t(e.dataset.ph); for (const e of all('[data-al]')) e.setAttribute('aria-label', t(e.dataset.al));
  document.title = t('h1'); W0.hub.textContent = t('spin'); for (const w of [W1, W2]) w.hub.setAttribute('aria-label', t('spin')); $('homeErr').textContent = ''; sure = 0; show();
}

/* ---- buttons ---- */
let sure = 0;
const copyText = async s => { try { await navigator.clipboard.writeText(s); return true; } catch { const a = document.createElement('textarea'); a.value = s; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {} a.remove(); return ok; } };
$('spinB').onclick = spinNow; $('deal').onclick = () => act('dealRest'); $('newR').onclick = () => act('newRound'); $('undo').onclick = () => { W1.hold = 0; act('undo'); };
$('snd').onclick = () => { sound = !sound; store('sound', sound ? '1' : '0'); $('snd').textContent = t(sound ? 'sOn' : 'sOff'); };
$('newS').onclick = async () => { if (!sure) { $('newS').textContent = t('sure'); sure = setTimeout(() => { sure = 0; $('newS').textContent = t('newSession'); }, 5000); return; } clearTimeout(sure); sure = 0; $('newS').textContent = t('newSession'); await act('newSession'); };
$('copy').onclick = async () => { const now = S.players.filter(p => p.gun), rs = [...S.history]; if (now.length) rs.push({ round: S.round, picks: now }); const ok = await copyText(rs.map(r => t('round', r.round) + '\n' + r.picks.map(p => `${p.name}: ${p.gun}`).join('\n')).join('\n\n')); toast(t(ok ? 'copied' : 'noCopy')); };
const stepper = (id, done) => { const i = $(id), set = n => { i.value = Math.min(40, Math.max(1, n || 1)); done?.(+i.value); }; i.onchange = () => set(parseInt(i.value)); for (const b of i.parentNode.querySelectorAll('[data-d]')) b.onclick = () => set((parseInt(i.value) || 0) + +b.dataset.d); };
stepper('ccount'); stepper('cnt', n => { $('cnt').blur(); act('count', { n }); }); $('cnt').onkeydown = e => { if (e.key === 'Enter') $('cnt').blur(); };
$('addF').onsubmit = async e => { e.preventDefault(); if (await act('add', { name: $('addN').value })) $('addN').value = ''; $('addN').focus(); };
$('list').onchange = e => act('rename', { pid: +e.target.closest('li').dataset.id, name: e.target.value }); $('list').onkeydown = e => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); }; $('list').addEventListener('focusout', () => setTimeout(() => S && render(), 150));
$('list').onclick = e => { const b = e.target.closest('[data-a]'); if (b) act(b.dataset.a, { pid: +b.closest('li').dataset.id }); };
$('spinT').onclick = () => act('spinTeams'); $('shuf').onclick = () => act('teams', { sizes: S.teams.map(x => x.filter(id => S.players.some(p => p.id === id)).length).filter(Boolean) });
$('formats').onclick = e => { const b = e.target.closest('[data-f]'); if (b) act('teams', { sizes: S.formats[b.dataset.f] }); }; $('custF').onsubmit = e => { e.preventDefault(); act('teams', { sizes: ($('cust').value.match(/\d+/g) || []).map(Number) }); };
$('tms').onclick = e => { const b = e.target.closest('[data-p]'); if (!b) return; const id = +b.dataset.p; if (pick && pick !== id && S.players.some(p => p.id === pick)) { act('swap', { a: pick, b: id }); pick = null; } else { pick = pick === id ? null : id; } render(); };
$('types').onclick = e => { const g = e.target.closest('[data-g]'), y = e.target.closest('[data-t]'); if (g) act('gun', { gun: g.dataset.g }); else if (y) act('typeOff', { type: S.types[y.dataset.t].name }); };
$('fileL').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } };
$('file').onchange = async () => { const f = $('file').files[0]; $('file').value = ''; if (!f) return; try { await call('/api/weapons?room=' + room, { method: 'POST', headers: { 'x-token': token || '' }, body: f }); toast(t('loaded')); } catch (e) { toast(errText(e)); } };
const menu = o => { $('modeMenu').hidden = !o; $('modeBtn').setAttribute('aria-expanded', o); };
$('modeBtn').onclick = e => { e.stopPropagation(); menu($('modeMenu').hidden); }; $('modeMenu').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; menu(false); location.hash = 'wheel'; W1.hold = 0; if (b.dataset.m !== S.mode) act('mode', { id: b.dataset.m }); };
document.addEventListener('click', e => { if (!e.target.closest('.mode')) menu(false);
  if (e.target.closest('.inv')) { const base = /^(localhost|127\.|\[::1\])/.test(location.hostname) && cfg.lan[0] || location.origin, link = base + '/?room=' + S.code; copyText(link).then(ok => toast(ok ? t('linkCopied') : t('linkShow', link))); }
  if (e.target.closest('[data-take]')) act('takeHost'); if (e.target.closest('[data-join]')) { watching = false; show(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('modeMenu').hidden) { menu(false); $('modeBtn').focus(); } });
addEventListener('hashchange', () => { show(); scrollTo(0, 0); });
const oops = e => $('homeErr').textContent = errText(e);
$('createF').onsubmit = async e => { e.preventDefault(); $('homeErr').textContent = ''; try { const n = $('cname').value; const r = await post('/api/create', { name: n, count: +$('ccount').value }); store('name', n); enter(r.room, r.token); } catch (x) { oops(x); } };
$('joinF').onsubmit = async e => { e.preventDefault(); $('homeErr').textContent = ''; try { const n = $('jname').value; const r = await post('/api/join', { room, name: n }); store('name', n); enter(r.room, r.token); } catch (x) { oops(x); } };
$('codeF').onsubmit = e => { e.preventDefault(); const c = $('ccode').value.trim().toUpperCase(); if (c) enter(c, load('room.' + c, null)), watching = false; }; $('watch').onclick = () => { watching = true; show(); };
const dark = () => root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
const icon = () => $('theme').innerHTML = dark() ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/></svg>';
$('theme').onclick = () => { root.dataset.theme = dark() ? 'light' : 'dark'; store('theme', root.dataset.theme); icon(); }; icon(); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', icon);
$('lang').innerHTML = Object.entries(LANGS).map(([k, v]) => `<option value="${k}">${v}</option>`).join(''); $('lang').value = lang; $('lang').onchange = e => { lang = e.target.value; store('lang', lang); translate(); };
$('cname').value = $('jname').value = load('name', '');
translate();
(async () => {
  for (;;) try { cfg = await call('/api/config'); break; } catch { $('net').hidden = false; await new Promise(r => setTimeout(r, 2000)); } $('net').hidden = true;
  const c = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z]/g, ''); if (c) { enter(c, load('room.' + c, null)); watching = false; }
})();
