/* Home page behaviour: the webs, the swing over the city, the bug hunt, the
   coverage web, the FIFO model, the memory, the videos. No dependencies. */
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = (t) => t * t * (3 - 2 * t);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  const TAU = Math.PI * 2;

  // Repeatable randomness, so every visit gets the same drawing.
  function rng(seed) {
    let s = seed;
    return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  }

  /* ---------------------------------------------------------------- scenes -- */
  const scenes = {};
  $$('.scene').forEach((el) => { scenes[el.dataset.scene] = { el, top: 0, h: 1 }; });
  let vw = 1, vh = 1, tall = false;
  function measure() {
    vw = root.clientWidth; vh = innerHeight; tall = vw < 800 || vw <= vh;
    for (const s of Object.values(scenes)) { const r = s.el.getBoundingClientRect(); s.top = r.top + scrollY; s.h = r.height; }
  }
  const local = (name) => { const s = scenes[name]; return clamp((scrollY - s.top) / Math.max(1, s.h - vh)); };
  const seen = (name) => { const s = scenes[name]; return scrollY + vh > s.top - 40 && scrollY < s.top + s.h + 40; };

  /* ------------------------------------------------------------------- web --
     Spokes and rings of points on springs. Pluck it and it shivers.          */
  class Web {
    constructor(canvas, { spokes, rings, line, colour, seed }) {
      Object.assign(this, { canvas, spokes, rings, line, colour, hub: [0, 0], size: 1, broken: null });
      this.g = canvas.getContext('2d');
      const rand = rng(seed);
      this.angles = Array.from({ length: spokes }, (_, i) => (i + (rand() - 0.5) * 0.45) / spokes * TAU);
      this.radii = Array.from({ length: rings }, (_, i) => ((i + 1) / rings) ** 1.35);
      this.jit = Array.from({ length: spokes * rings }, () => 1 + (rand() - 0.5) * 0.07);
      this.off = new Float32Array(spokes * rings * 2); this.vel = new Float32Array(spokes * rings * 2);
    }
    fit() {
      const w = this.canvas.clientWidth, h = this.canvas.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
      if (this.w !== w || this.h !== h || this.d !== d) { this.w = w; this.h = h; this.d = d; this.canvas.width = w * d; this.canvas.height = h * d; }
    }
    // Point on the web: spoke and ring may be fractions.
    rest(s, r) {
      const n = this.spokes, i = ((s % n) + n) % n, a0 = this.angles[Math.floor(i)], a1 = this.angles[(Math.floor(i) + 1) % n] + (Math.floor(i) + 1 === n ? TAU : 0);
      const a = mix(a0, a1, i % 1), k = clamp(r, 0, this.rings - 1), R = mix(this.radii[Math.floor(k)], this.radii[Math.min(this.rings - 1, Math.floor(k) + 1)], k % 1) * this.size;
      return [this.hub[0] + Math.cos(a) * R, this.hub[1] + Math.sin(a) * R];
    }
    node(s, r) {
      const n = this.spokes, i = (s + n) % n, k = i * this.rings + r, R = this.radii[r] * this.size * this.jit[k];
      return [this.hub[0] + Math.cos(this.angles[i]) * R + this.off[k * 2], this.hub[1] + Math.sin(this.angles[i]) * R + this.off[k * 2 + 1]];
    }
    pluck(x, y, dx, dy, reach) {
      for (let s = 0; s < this.spokes; s++) for (let r = 0; r < this.rings; r++) {
        const p = this.node(s, r), f = Math.exp(-((p[0] - x) ** 2 + (p[1] - y) ** 2) / (reach * reach)), k = (s * this.rings + r) * 2;
        this.vel[k] += dx * f; this.vel[k + 1] += dy * f;
      }
    }
    step(dt) {
      const { off, vel, rings: R, spokes: S } = this, k1 = 150, k2 = 260, damp = Math.exp(-3.4 * dt);
      for (let s = 0; s < S; s++) for (let r = 0; r < R; r++) {
        const i = (s * R + r) * 2, l = (((s + S - 1) % S) * R + r) * 2, q = (((s + 1) % S) * R + r) * 2;
        for (let a = 0; a < 2; a++) {
          const inn = r ? off[i - 2 + a] : 0, out = r < R - 1 ? off[i + 2 + a] : 0;
          const f = -k1 * off[i + a] + k2 * ((inn + out + off[l + a] + off[q + a]) / 4 - off[i + a]);
          vel[i + a] = (vel[i + a] + f * dt) * damp;
        }
      }
      for (let i = 0; i < off.length; i++) off[i] = clamp(off[i] + vel[i] * dt, -90, 90);
    }
    draw() {
      const { g, d, w, h, hub } = this;
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
      g.lineWidth = this.line; g.strokeStyle = this.colour; g.lineCap = g.lineJoin = 'round';
      const torn = [];
      g.beginPath();
      for (let s = 0; s < this.spokes; s++) {
        g.moveTo(hub[0], hub[1]);
        for (let r = 0; r < this.rings; r++) { const p = this.node(s, r); g.lineTo(p[0], p[1]); }
        for (let r = 0; r < this.rings; r++) {
          const a = this.node(s, r), b = this.node(s + 1, r), c = [mix((a[0] + b[0]) / 2, hub[0], 0.16), mix((a[1] + b[1]) / 2, hub[1], 0.16)];
          if (this.broken && Math.hypot(c[0] - this.broken[0], c[1] - this.broken[1]) < this.broken[2]) { torn.push([a, b]); continue; }
          g.moveTo(a[0], a[1]); g.quadraticCurveTo(c[0], c[1], b[0], b[1]);
        }
      }
      g.stroke();
      if (torn.length) {                                    // strands the third bug has chewed through
        g.strokeStyle = '#ff5a63'; g.beginPath();
        torn.forEach(([a, b]) => { g.moveTo(...a); g.lineTo(mix(a[0], b[0], 0.3), mix(a[1], b[1], 0.3) + 12); g.moveTo(...b); g.lineTo(mix(b[0], a[0], 0.3), mix(b[1], a[1], 0.3) + 16); });
        g.stroke();
      }
    }
  }

  /* ----------------------------------------------------------------- cover -- */
  const pointer = { x: 0, y: 0, dx: 0, dy: 0, fresh: false };
  addEventListener('pointermove', (e) => {
    pointer.dx += e.clientX - pointer.x; pointer.dy += e.clientY - pointer.y;
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.fresh = true;
  }, { passive: true });

  const cover = new Web($('#cover-web'), { spokes: 19, rings: 9, line: 3, colour: '#0b0d1a', seed: 7 });
  const me = $('.cover__me');
  function drawCover(dt) {
    const p = local('cover'), k = ease(p);
    root.style.setProperty('--mast-y', `${(-k * 34).toFixed(2)}svh`);
    root.style.setProperty('--me-s', (1 + k * 0.42).toFixed(4));
    root.style.setProperty('--me-y', `${(k * 7).toFixed(2)}svh`);
    root.style.setProperty('--copy-o', clamp(1 - (p - 0.25) / 0.3).toFixed(3));
    cover.fit();
    cover.hub = [me.offsetLeft + me.offsetWidth * (tall ? -0.03 : -0.01), me.offsetTop + me.offsetWidth * 0.22];
    cover.size = Math.hypot(vw, vh) * 0.92 * (1 + k * 1.6); cover.line = mix(tall ? 2 : 3, 7, k);
    cover.step(dt); cover.draw();
  }

  /* ----------------------------------------------------------------- swing -- */
  function drawCity(svg, seed, colour, low, high, step, lights) {
    const rand = rng(seed); let x = -10, body = '', win = '';
    while (x < 1610) {
      const w = step * (0.6 + rand() * 0.9), h = low + (high - low) * rand() ** 1.6, y = 900 - h;
      body += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}"/>`;
      if (rand() > 0.6) body += `<rect x="${(x + w * 0.25).toFixed(0)}" y="${(y - 26).toFixed(0)}" width="${(w * 0.5).toFixed(0)}" height="28"/>`;
      if (rand() > 0.78) body += `<rect x="${(x + w / 2 - 2).toFixed(0)}" y="${(y - 92).toFixed(0)}" width="4" height="94"/>`;
      if (lights) for (let wy = y + 22; wy < 880; wy += 30) for (let wx = x + 14; wx < x + w - 16; wx += 24) if (rand() > 0.72) win += `<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="10" height="14" fill="${rand() > 0.82 ? '#e0182d' : '#fff'}"/>`;
      x += w + (rand() > 0.7 ? step * 0.25 : 0);
    }
    svg.setAttribute('viewBox', '0 0 1600 900'); svg.setAttribute('preserveAspectRatio', 'xMidYMax slice');
    svg.innerHTML = `<g fill="${colour}">${body}</g>${win}`;
  }
  const swinger = $('.swing__ride'), rope = $('.swing .silk path');
  function drawSwing() {
    const p = reduce ? 0.5 : local('swing');
    // Three swings across the page, each from its own anchor above the frame.
    const n = 3, i = Math.min(n - 1, Math.floor(p * n)), t = p * n - i;
    const a = mix(-1, 1, ease(t)), span = vw * 1.16 / n, cx = vw * -0.08 + span * (i + 0.5), w = swinger.offsetWidth;
    const x = cx + a * span / 2, y = vh * (tall ? 0.04 : 0.00) + vh * (tall ? 0.11 : 0.13) * Math.cos(a * 1.35);
    const px = cx + a * span * 0.08, py = -vh * 0.12, tilt = Math.atan2(px - x, y - py + vh * 0.35);
    swinger.style.transform = `translate3d(${(x - w / 2).toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${tilt.toFixed(4)}rad)`;
    // Two threads hold the plank they stand on.
    const h = swinger.offsetHeight; rope.setAttribute('d', `M${w * 0.34} ${-vh}L${w * 0.04} ${h - 14}M${w * 0.66} ${-vh}L${w * 0.96} ${h - 14}`);
    const cities = $$('.city'), drift = (p - 0.5) * vw * -0.06;
    cities[0].style.transform = `translate3d(${(drift * 0.4).toFixed(1)}px,0,0) scale(1.05)`; cities[1].style.transform = `translate3d(${drift.toFixed(1)}px,0,0) scale(1.05)`;
  }

  /* ------------------------------------------------------------------ hunt -- */
  const BUGS = [
    { title: 'The error that arrived late.', text: 'A read ran past the end of memory and the slave answered OKAY. The error only showed up one beat later. That is why this one is always a step behind its own outline.' },
    { title: 'The write that never came back.', text: 'End a write burst one beat early and the slave waits forever for a beat that will not arrive. The write channel locks up, and so did this one.' },
    { title: 'The rejected write that landed anyway.', text: 'The slave refused a burst with the wrong ID, then wrote its data to memory regardless. This one was chewing through everything around it.' }
  ];
  const bugs = $$('#hunt-targets .bug').map((el) => ({ el, caught: false, at: [0, 0], shot: 9, held: null }));
  const net = new Web($('#hunt-web'), { spokes: 21, rings: 10, line: 2.5, colour: '#ffffff', seed: 23 });
  function catchBug(i, from) {
    const b = bugs[i], first = !b.caught, card = $('#hunt-card'), status = $('#hunt-status');
    if (first) { b.caught = true; b.held = b.at.slice(); b.from = from || [vw / 2, vh + 20]; b.shot = reduce ? 9 : 0; }
    b.el.classList.add('is-caught'); b.el.setAttribute('aria-label', 'Caught: ' + BUGS[i].title);
    $('h3', card).textContent = BUGS[i].title; $('p', card).textContent = BUGS[i].text; card.hidden = false;
    const n = bugs.filter((x) => x.caught).length;
    if (first) status.textContent = ['Got it. Two more.', 'One left.', 'That is all three. You would make a good verification engineer.'][n - 1];
    $('#hunt-reveal').textContent = n === 3 ? 'Read the full bug hunt' : 'Catch another for me';
  }
  function initHunt() {
    bugs.forEach((b, i) => b.el.addEventListener('click', () => catchBug(i)));
    $('#hunt-reveal').addEventListener('click', () => {
      const next = bugs.findIndex((b) => !b.caught);
      if (next < 0) location.href = 'projects/axi4-uvm.html#bugs-heading'; else catchBug(next);
    });
  }
  let clock = 3;
  function drawHunt(dt) {
    net.fit();
    net.hub = tall ? [vw * 0.5, vh * 0.70] : [vw * 0.68, vh * 0.5]; net.size = Math.hypot(vw, vh) * 0.86; net.line = tall ? 1.75 : 2.5;
    // Where each one walks: a spoke position and a ring, in web coordinates.
    const beat = 0.85, late = Math.floor(clock / beat) * beat;
    const walk = [
      (t) => net.rest(15.5 + Math.sin(t * 0.55) * 1.7, tall ? 1.9 : 1.9),
      () => net.rest(tall ? 9 : 5.2, tall ? 1.25 : 1.9),
      (t) => net.rest((tall ? 3.6 : 20) + Math.sin(t * 0.42) * (tall ? 1.6 : 1.5), tall ? 1.7 : 2.2)
    ];
    net.broken = null;
    const outline = walk[0](clock);
    bugs.forEach((b, i) => {
      const w = b.el.offsetWidth, h = b.el.offsetHeight, t = i === 0 ? late : clock;
      let [x, y] = b.held || walk[i](t), turn = 0;
      if (!b.held) { const q = walk[i](t + 0.05); turn = i === 1 ? -0.5 : Math.atan2(q[1] - y, q[0] - x); if (Math.abs(turn) > Math.PI / 2) turn = Math.atan2(y - q[1], x - q[0]); }
      else turn = b.turn || 0;
      b.at = [x, y]; if (!b.held) b.turn = turn;
      if (i === 2 && !b.caught) net.broken = [x, y, w * 0.95];
      b.el.style.transform = `translate3d(${(x - w / 2).toFixed(1)}px,${(y - h / 2).toFixed(1)}px,0) rotate(${turn.toFixed(3)}rad)`;
    });
    net.step(dt); net.draw();
    const g = net.g;
    if (!bugs[0].caught) {                                  // the outline runs on time, the bug does not
      const w = bugs[0].el.offsetWidth; g.setLineDash([8, 7]); g.lineWidth = 3; g.strokeStyle = '#ff5a63';
      g.save(); g.translate(...outline); g.rotate(bugs[0].turn || 0); g.strokeRect(-w * 0.32, -w * 0.18, w * 0.62, w * 0.37); g.restore(); g.setLineDash([]);
    }
    g.strokeStyle = '#fff';
    bugs.forEach((b) => {
      if (!b.caught) return;
      const was = b.shot; b.shot += dt; const w = b.el.offsetWidth, k = clamp(b.shot / 0.14);
      if (was < 0.14 && b.shot >= 0.14) net.pluck(b.at[0], b.at[1], (b.at[0] - b.from[0]) * 1.4, (b.at[1] - b.from[1]) * 1.4, 260);
      if (b.shot < 0.9) { g.globalAlpha = clamp(2 - b.shot * 2.3); g.lineWidth = 5; g.beginPath(); g.moveTo(...b.from); g.lineTo(mix(b.from[0], b.at[0], k), mix(b.from[1], b.at[1], k)); g.stroke(); g.globalAlpha = 1; }
    });
    // Caught bugs get wrapped, on a layer above the button so the silk shows.
    bugs.forEach((b) => { if (b.caught && b.shot > 0.14 && !b.wrapped) { b.wrapped = true; wrap(b.el); } });
  }
  function wrap(el) {
    let d = ''; const rand = rng(el.dataset.bug * 31 + 5);
    for (let i = 0; i < 9; i++) { const x = 16 + i * 10.5; d += `M${x + rand() * 8} 22Q${x + 10 - rand() * 22} 52 ${x - 4 + rand() * 10} 82`; }
    for (let i = 0; i < 4; i++) { const y = 32 + i * 13; d += `M14 ${y + rand() * 9}Q60 ${y + 12 - rand() * 20} 104 ${y + rand() * 9}`; }
    $('svg', el).insertAdjacentHTML('beforeend', `<path d="${d}" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round"/>`);
  }

  /* -------------------------------------------------------------- coverage -- */
  const cells = [];
  function initCoverage() {
    const svg = $('#coverage'), S = 14, R = 7, rand = rng(11), r = (i) => 34 + 262 * (i / R) ** 1.15;
    const at = (s, i) => { const a = (s % S) / S * TAU - Math.PI / 2; return [Math.cos(a) * r(i), Math.sin(a) * r(i)]; };
    let html = '';
    const arc = (s, i, back) => { const p = at(back ? s : s + 1, i), m = ((s + 0.5) / S) * TAU - Math.PI / 2, q = r(i) * 0.86; return `Q${(Math.cos(m) * q).toFixed(1)} ${(Math.sin(m) * q).toFixed(1)} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`; };
    for (let s = 0; s < S; s++) for (let i = 0; i < R; i++) {
      const a = at(s, i), c = at(s + 1, i + 1);
      html += `<path class="${rand() > 0.72 ? 'alt' : ''}" d="M${a[0].toFixed(1)} ${a[1].toFixed(1)}${arc(s, i)}L${c[0].toFixed(1)} ${c[1].toFixed(1)}${arc(s, i + 1, true)}Z"/>`;
    }
    svg.innerHTML = html;
    // Random stimulus closes most of it quickly, and the last few take the longest.
    [...svg.children].forEach((el) => cells.push({ el, at: 0 }));
    const order = cells.map((c) => [rand(), c]).sort((x, y) => x[0] - y[0]);
    order.forEach(([, c], i) => { c.at = (i + 1) / order.length; });
  }
  function drawCoverage() {
    const p = reduce ? 1 : clamp(local('coverage') / 0.8);
    cells.forEach((c) => c.el.classList.toggle('hit', p >= c.at - 1e-6));
  }

  /* ------------------------------------------------------------------ FIFO --
     A real behavioural model: 5-bit binary pointers, Gray-coded, crossing
     through two flops each way. Slowed so one nanosecond takes 50 ms.       */
  const fifo = { w: 0, r: 0, w1: 0, w2: 0, r1: 0, r2: 0, tw: 0, tr: 0, pw: 5, pr: 5, turns: [0, 0] };
  const gray = (n) => n ^ (n >> 1);
  const isFull = () => gray(fifo.w) === (fifo.r2 ^ 0b11000);
  const isEmpty = () => gray(fifo.r) === fifo.w2;
  function stepFifo(ms) {
    const NS = 50;
    fifo.tw -= ms; fifo.tr -= ms;
    while (fifo.tw <= 0 || fifo.tr <= 0) {
      if (fifo.tw <= fifo.tr) {
        if (!isFull() && Math.random() < 0.9) { fifo.w = (fifo.w + 1) & 31; fifo.turns[0]++; }
        fifo.r2 = fifo.r1; fifo.r1 = gray(fifo.r); fifo.tw += fifo.pw * NS;
      } else {
        if (!isEmpty() && Math.random() < 0.9) { fifo.r = (fifo.r + 1) & 31; fifo.turns[1]++; }
        fifo.w2 = fifo.w1; fifo.w1 = gray(fifo.w); fifo.tr += fifo.pr * NS;
      }
    }
    const n = (fifo.w - fifo.r) & 31;
    slots.forEach((el, i) => {
      const on = ((i - fifo.r) & 15) < n;
      el.classList.toggle('on', on); el.classList.toggle('new', on && i === ((fifo.w - 1) & 15));
    });
    pointers.forEach((el, k) => { el.style.transform = `rotate(${(fifo.turns[k] + 0.5) * 22.5}deg)`; });
    const put = (k, v) => { const el = $(`[data-f="${k}"]`); if (el.textContent !== v) el.textContent = v; };
    const bits = (v) => gray(v).toString(2).padStart(5, '0');
    put('count', String(n)); put('w', bits(fifo.w)); put('r', bits(fifo.r));
    put('flag', isFull() ? 'FULL' : isEmpty() ? 'EMPTY' : 'none');
  }
  let slots = [], pointers = [];
  function initFifo() {
    const pt = (a, r) => `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
    let html = '';
    for (let i = 0; i < 16; i++) {
      const a = (i + 0.06) / 16 * TAU - Math.PI / 2, b = (i + 0.94) / 16 * TAU - Math.PI / 2;
      html += `<path class="slot" d="M${pt(a, 150)}L${pt(a, 250)}A250 250 0 0 1 ${pt(b, 250)}L${pt(b, 150)}A150 150 0 0 0 ${pt(a, 150)}Z"/>`;
    }
    html += '<g class="ptr"><path d="M0-256l-20-34h40z" fill="#e0182d" stroke="#0b0d1a" stroke-width="5" stroke-linejoin="round"/></g><g class="ptr"><path d="M0-144l-17 30h34z" fill="#fff" stroke="#0b0d1a" stroke-width="5" stroke-linejoin="round"/></g>';
    $('#ring').innerHTML = html; slots = $$('#ring .slot'); pointers = $$('#ring .ptr');
    const buttons = $$('.ratios button');
    buttons.forEach((b) => b.addEventListener('click', () => {
      buttons.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
      fifo.pw = +b.dataset.w; fifo.pr = +b.dataset.r;
      fifo.tw = Math.min(fifo.tw, fifo.pw * 50); fifo.tr = Math.min(fifo.tr, fifo.pr * 50);
    }));
  }

  /* ------------------------------------------------------------- assistant -- */
  const talk = $('.talk'), cite = $('.talk .silk path'), cited = $('.cited'), answer = $('.balloon--answer');
  function drawTalk() {
    const p = reduce ? 1 : local('spec'), find = clamp((p - 0.10) / 0.25), say = clamp((p - 0.33) / 0.12), line = ease(clamp((p - 0.42) / 0.25));
    talk.style.setProperty('--cite', `${(find * 100).toFixed(1)}%`); talk.style.setProperty('--ans', say.toFixed(3));
    const t = talk.getBoundingClientRect(), a = answer.getBoundingClientRect(), c = cited.getBoundingClientRect();
    const x0 = a.left - t.left + a.width * 0.78, y0 = a.top - t.top, x1 = c.right - t.left, y1 = c.top - t.top + c.height / 2;
    cite.setAttribute('d', `M${x0.toFixed(1)} ${y0.toFixed(1)}Q${(x0 + t.width * 0.10).toFixed(1)} ${((y0 + y1) / 2).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`);
    const len = cite.getTotalLength(); cite.style.strokeDasharray = `${len} ${len}`; cite.style.strokeDashoffset = `${len * (1 - line)}`; cite.style.opacity = line > 0 ? 1 : 0;
  }

  /* ---------------------------------------------------------------- memory -- */
  const MESSAGE = 'DHIRAJZEN: OPEN TO DV/RTL ROLES.';
  function initMemory() {
    const box = $('#bytes'), out = $('#decoded');
    box.innerHTML = [...MESSAGE].map((ch) => `<div>${[...ch.charCodeAt(0).toString(2).padStart(8, '0')].map((b) => `<i${b === '1' ? ' class="one"' : ''}></i>`).join('')}<b></b></div>`).join('');
    const cols = [...box.children]; let timer;
    $('#decode').addEventListener('click', () => {
      clearInterval(timer);
      cols.forEach((c) => { c.classList.remove('read'); c.lastChild.textContent = ''; });
      out.textContent = MESSAGE;
      const start = performance.now();
      const read = () => {
        const n = reduce ? 32 : Math.min(32, Math.ceil((performance.now() - start) / 55));
        for (let i = 0; i < n; i++) if (!cols[i].classList.contains('read')) { cols[i].classList.add('read'); cols[i].lastChild.textContent = MESSAGE[i]; }
        if (n === 32) clearInterval(timer);
      };
      timer = setInterval(read, 40); read();
    });
  }

  /* -------------------------------------------------------- videos and email --
     Nothing loads from YouTube's player until someone presses play.          */
  function initVideos() {
    $$('.video-thumb[data-video-id]').forEach((thumb) => {
      thumb.addEventListener('click', (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        const f = document.createElement('iframe');
        f.className = 'video-frame';
        f.src = `https://www.youtube-nocookie.com/embed/${thumb.dataset.videoId}?autoplay=1&rel=0`;
        f.title = thumb.dataset.videoTitle || 'YouTube video player';
        f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
        f.referrerPolicy = 'strict-origin-when-cross-origin';
        f.allowFullscreen = true;
        thumb.replaceWith(f); f.focus();
      });
    });
  }
  function initCopyEmail() {
    if (!navigator.clipboard) return;
    const b = $('.copy-email'), label = b.textContent; let timer;
    b.hidden = false;
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(b.dataset.email); b.textContent = 'Copied'; }
      catch (e) { b.textContent = b.dataset.email; }
      clearTimeout(timer); timer = setTimeout(() => { b.textContent = label; }, 2400);
    });
  }

  /* ---------------------------------------------------- things that hang --
     One pendulum each, pushed by how fast you scroll.                        */
  const hung = [...$$('.hang'), $('.dangle')].map((el, i) => ({ el, a: 0, v: 0, k: 14 + (i % 3) * 5 }));
  let lastY = scrollY;
  function drawHung(dt) {
    const push = clamp((scrollY - lastY) / Math.max(dt, 0.008) / 1000, -4, 4); lastY = scrollY;
    if (reduce) return;
    const idle = Math.sin(performance.now() / 1500);
    hung.forEach((h, i) => {
      h.v += (-h.k * h.a + push * (i % 2 ? 26 : -26) + idle * (i % 2 ? 9 : -9)) * dt; h.v *= Math.exp(-1.5 * dt);
      h.a = clamp(h.a + h.v * dt, -14, 14); h.el.style.setProperty('--sway', `${h.a.toFixed(2)}deg`);
    });
  }

  /* ---------------------------------------------------------------- the rail -- */
  const links = $$('.rail a').map((a) => ({ a, el: $(a.getAttribute('href')) }));
  const rail = $('.rail'); let current = null;
  function drawRail() {
    let here = links[0];
    links.forEach((l) => { if (l.el.getBoundingClientRect().top <= vh * 0.5) here = l; });
    if (here !== current) {
      current = here;
      links.forEach((l) => { if (l === here) l.a.setAttribute('aria-current', 'true'); else l.a.removeAttribute('aria-current'); });
    }
    const i = links.indexOf(here);
    rail.style.setProperty('--rx', tall ? `${i * 2.75}rem` : '0'); rail.style.setProperty('--ry', tall ? '0' : `${i * (vh <= 500 ? 2.1 : 2.75)}rem`); rail.style.setProperty('--rr', tall ? '0deg' : '90deg');
    const past = local('cover') > 0.6 || !seen('cover');
    root.style.setProperty('--name-o', past ? '1' : '0'); root.style.setProperty('--name-v', past ? 'visible' : 'hidden');
  }

  let last = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    const ms = Math.min(48, now - last), dt = ms / 1000; last = now;
    if (document.hidden) return;
    if (!reduce) clock += dt;
    if (pointer.fresh && !reduce) {
      const speed = Math.hypot(pointer.dx, pointer.dy), f = Math.min(1, 60 / (speed + 1)) * 7;
      [['cover', cover], ['hunt', net]].forEach(([name, web]) => {
        if (!seen(name)) return;
        const r = web.canvas.getBoundingClientRect(); web.pluck(pointer.x - r.left, pointer.y - r.top, pointer.dx * f, pointer.dy * f, 130);
      });
    }
    pointer.dx = pointer.dy = 0; pointer.fresh = false;
    if (seen('cover')) drawCover(dt);
    if (seen('swing')) drawSwing();
    if (seen('hunt')) drawHunt(dt);
    if (seen('coverage')) drawCoverage();
    if (seen('ring')) stepFifo(ms);
    if (seen('spec')) drawTalk();
    drawHung(dt); drawRail();
  }

  ScrollCraft.mount(document.body);
  drawCity($$('.city')[0], 5, '#0e2f96', 260, 690, 78, false);
  drawCity($$('.city')[1], 19, '#0b0d1a', 90, 430, 104, true);
  initHunt(); initCoverage(); initFifo(); initMemory(); initVideos(); initCopyEmail();
  measure();
  addEventListener('resize', measure);
  new ResizeObserver(measure).observe($('main'));
  requestAnimationFrame(tick);
  root.classList.add('field-ready');
})();
