/* Home page behaviour: which formation the dots hold, the bug hunt, the FIFO
   model, the memory, the videos. The dots themselves are in assets/dots.js. */
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = (t) => t * t * (3 - 2 * t);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

  const GROUND = {
    lime: { bg: rgb('#c6d037'), fg: rgb('#14160d'), acc: rgb('#f7f9e8') },
    night: { bg: rgb('#14160d'), fg: rgb('#e4e7cf'), acc: rgb('#d0dc3c') },
    bone: { bg: rgb('#eceedd'), fg: rgb('#14160d'), acc: rgb('#93a000') }
  };

  /* ------------------------------------------------------------ the camera --
     cam = [yaw, pitch, distance, scale], shift = where the formation sits on
     screen, both from local scroll progress p. "tall" is a phone.           */
  const short = (asp) => asp > 0.52 && asp < 0.66;           // a small, stubby phone: less room under the words
  const VIEW = {
    portrait(p, tall, asp) {
      const z = ease(clamp((p - 0.12) / 0.80));             // push in, to the left lens
      const s = tall ? (short(asp) ? 0.47 : Math.min(0.64, asp * 1.28)) : 0.80, base = tall ? -1 + s : -1 + s * 0.985;
      const fx = -0.158, fy = 0.44;                         // the lens, in portrait units
      const dist = mix(3, 0.42, z), w = 3 / dist;
      const x0 = tall ? 0 : 0.35, k = ease(clamp(z * 1.6));
      return { cam: [mix(0, 0.12, z), 0, dist, s], shift: [mix(x0, -fx * s * w / asp, k), mix(base, -fy * s * w, k)] };
    },
    chip: (p, tall) => ({ cam: [mix(0.55, -0.5, p), mix(-1.02, -0.62, p), mix(2.2, 3.2, p), tall ? 0.72 : 1.12], shift: [0, tall ? -0.02 : mix(-0.10, 0.06, p)] }),
    field: (p, tall) => ({ cam: [0, tall ? -0.35 : -0.42, 3, 1], shift: [0, 0] }),
    coverage: (p, tall) => ({ cam: [mix(-0.5, -0.22, p), -0.12, 3, tall ? 0.62 * 0.9 : 0.80], shift: [tall ? 0 : 0.42, tall ? -0.46 : 0] }),
    ring: (p, tall, asp) => ({ cam: [0, mix(-0.5, -0.18, p), 3, tall ? (short(asp) ? 0.25 : Math.min(0.38, asp * 0.9)) : 0.84], shift: [tall ? 0 : 0.40, tall ? (short(asp) ? -0.60 : -0.49) : 0] }),
    sheets: (p, tall) => ({ cam: [mix(0.95, 0.62, p), 0.16, 3.4, tall ? 0.44 : 0.90], shift: [tall ? -0.08 : -0.44, tall ? -0.42 : 0] }),
    memory: (p, tall, asp) => ({ cam: [mix(0.10, -0.10, p), tall ? 0 : -0.28, 3, tall ? Math.min(0.6, asp * 1.08) : Math.min(1, asp * 0.56)], shift: [0, tall ? -0.38 : -0.42] }),
    wave: (p, tall) => ({ cam: [mix(0.10, -0.10, p), -0.05, 3, tall ? 0.92 : 1], shift: [0, 0] }),
    play: (p, tall) => ({ cam: [reduce ? -0.3 : mix(-0.75, 0.5, clamp(p * 2.4)), 0.08, 3, tall ? 0.42 : 0.84], shift: [(tall ? 0.05 : 0.42) + 2.2 * ease(clamp((p - 0.12) / 0.4)), tall ? -0.36 : 0] }),
    globe(p, tall) {
      const lon = mix(70, -62, ease(clamp((p - 0.04) / 0.62)));
      return { cam: [-lon * Math.PI / 180, tall ? 0.95 : 0.60, 3, tall ? 0.43 : 0.84], shift: [tall ? 0 : 0.40, tall ? -0.46 : -0.08] };
    },
    grad: (p, tall, asp) => {
      const s = tall ? (short(asp) ? 0.45 : Math.min(0.56, asp * 1.12)) : 0.93;
      return { cam: [0, 0, 3, s], shift: [tall ? 0 : 0.46, -1 + s * 0.985] };
    }
  };

  /* --------------------------------------------------------------- the FIFO --
     A real behavioural model: 5-bit binary pointers, Gray-coded, crossing
     through two flops each way. Slowed so one nanosecond takes 50 ms.       */
  const fifo = { w: 0, r: 0, w1: 0, w2: 0, r1: 0, r2: 0, tw: 0, tr: 0, pw: 5, pr: 5, slots: new Float32Array(16) };
  const gray = (n) => n ^ (n >> 1);
  const isFull = () => gray(fifo.w) === (fifo.r2 ^ 0b11000);
  const isEmpty = () => gray(fifo.r) === fifo.w2;
  function stepFifo(ms) {
    const NS = 50;
    fifo.tw -= ms; fifo.tr -= ms;
    while (fifo.tw <= 0 || fifo.tr <= 0) {
      if (fifo.tw <= fifo.tr) {
        if (!isFull() && Math.random() < 0.9) fifo.w = (fifo.w + 1) & 31;
        fifo.r2 = fifo.r1; fifo.r1 = gray(fifo.r); fifo.tw += fifo.pw * NS;
      } else {
        if (!isEmpty() && Math.random() < 0.9) fifo.r = (fifo.r + 1) & 31;
        fifo.w2 = fifo.w1; fifo.w1 = gray(fifo.w); fifo.tr += fifo.pr * NS;
      }
    }
    const n = (fifo.w - fifo.r) & 31;
    for (let i = 0; i < 16; i++) {
      const on = ((i - fifo.r) & 15) < n ? 1 : 0;
      fifo.slots[i] = reduce ? on : fifo.slots[i] + (on - fifo.slots[i]) * Math.min(1, ms / 90);
    }
    const put = (k, v) => { const el = $(`[data-f="${k}"]`); if (el.textContent !== v) el.textContent = v; };
    const bits = (v) => gray(v).toString(2).padStart(5, '0');
    put('count', String(n)); put('w', bits(fifo.w)); put('r', bits(fifo.r));
    put('flag', isFull() ? 'FULL' : isEmpty() ? 'EMPTY' : 'none');
  }
  function initFifo() {
    const buttons = $$('.ratios button');
    buttons.forEach((b) => b.addEventListener('click', () => {
      buttons.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
      fifo.pw = +b.dataset.w; fifo.pr = +b.dataset.r;
      fifo.tw = Math.min(fifo.tw, fifo.pw * 50); fifo.tr = Math.min(fifo.tr, fifo.pr * 50);
    }));
  }

  /* --------------------------------------------------------------- the hunt -- */
  const BUGS = [
    { wide: [-0.02, 0.52], tall: [-0.25, -0.12], title: 'The error that arrived late.', text: 'A read ran past the end of memory and the slave answered OKAY. The error only showed up one beat later. That spot blinks out of step with the wave around it.' },
    { wide: [0.62, -0.42], tall: [0.24, -0.34], title: 'The write that never came back.', text: 'End a write burst one beat early and the slave waits forever for a beat that will not arrive. The write channel locks up. That spot is frozen while everything else moves.' },
    { wide: [1.18, 0.30], tall: [-0.10, -0.60], title: 'The rejected write that landed anyway.', text: 'The slave refused a burst with the wrong ID, then wrote its data to memory regardless. That spot is quietly corrupting its neighbours.' }
  ];
  const caught = [false, false, false];
  const ripple = [0, 0, 9, -1];
  let tall = false, studCaught = false;

  function initHunt() {
    const status = $('#hunt-status'), card = $('#hunt-card'), reveal = $('#hunt-reveal');
    const targets = $$('#hunt-targets .bug-target');
    const words = ['Two more to find.', 'One left.', 'That is all three. You would make a good verification engineer.'];
    const catchBug = (i) => {
      const bug = BUGS[i], first = !caught[i];
      caught[i] = true;
      targets[i].classList.add('is-caught'); targets[i].classList.remove('is-hint');
      targets[i].setAttribute('aria-label', 'Caught: ' + bug.title);
      const xy = tall ? bug.tall : bug.wide;
      if (!reduce) { ripple[0] = xy[0]; ripple[1] = xy[1]; ripple[2] = 0; ripple[3] = 2; }
      $('h3', card).textContent = bug.title; $('p', card).textContent = bug.text; card.hidden = false;
      const n = caught.filter(Boolean).length;
      if (first) status.textContent = words[n - 1];
      reveal.textContent = n === 3 ? 'Read the full bug hunt' : 'Show me another';
    };
    targets.forEach((b, i) => b.addEventListener('click', () => catchBug(i)));
    reveal.addEventListener('click', () => {
      const next = caught.indexOf(false);
      if (next < 0) location.href = 'projects/axi4-uvm.html#bugs-heading';
      else catchBug(next);
    });
    $('#stud').addEventListener('click', () => {
      studCaught = true;
      $('#stud').classList.add('is-caught');
      $('#stud-note').textContent = 'Good eye. That was the warm-up: three real bugs are waiting further down.';
    });
  }

  /* ------------------------------------------------------------- the memory -- */
  let decode = 0;
  function initMemory() {
    const out = $('#decoded'), btn = $('#decode'); let timer;
    btn.addEventListener('click', () => {
      clearInterval(timer); decode = 1;
      const text = Dots.MESSAGE;
      if (reduce) { out.textContent = text; return; }
      const start = performance.now(); out.textContent = '';
      out.setAttribute('aria-busy', 'true');
      timer = setInterval(() => {
        const n = Math.ceil((performance.now() - start) / 38);
        out.textContent = text.slice(0, n);
        if (n >= text.length) { clearInterval(timer); out.removeAttribute('aria-busy'); }
      }, 38);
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

  /* ------------------------------------------------------------- the scenes -- */
  const scenes = $$('.scene').map((el) => ({ el, name: el.dataset.scene, ground: el.dataset.ground, top: 0, h: 1 }));
  const root = document.documentElement;
  let vw = 1, vh = 1, dpr = 1;
  function measure() {
    vw = root.clientWidth; vh = innerHeight;
    scenes.forEach((s) => { const r = s.el.getBoundingClientRect(); s.top = r.top + scrollY; s.h = r.height; });
  }
  const local = (s, y) => clamp((y - s.top) / Math.max(1, s.h - vh));

  const flows = ['wave', 'play', 'globe'];
  const links = $$('.rail a').map((a) => ({ a, el: $(a.getAttribute('href')) }));
  function chrome(y) {
    let g = scenes[0], here = links[0];
    scenes.forEach((s) => { if (s.top <= y + vh * 0.55) g = s; });
    if (document.body.dataset.ground !== g.ground) document.body.dataset.ground = g.ground;
    document.body.toggleAttribute('data-flow', flows.includes(g.name) && g.top < y + vh * 0.1);
    links.forEach((l) => { if (l.el.getBoundingClientRect().top <= vh * 0.5) here = l; });
    links.forEach((l) => { if (l === here) l.a.setAttribute('aria-current', 'true'); else l.a.removeAttribute('aria-current'); });
    const hp = local(scenes[0], y);
    root.style.setProperty('--name-o', hp > 0.3 ? '1' : '0');
    root.style.setProperty('--wm-o', String(clamp(1 - (hp - 0.12) / 0.3)));
    root.style.setProperty('--wm-v', hp > 0.45 ? 'hidden' : 'visible');
    root.style.setProperty('--wm-s', String(reduce ? 1 : 1 + ease(clamp(hp * 1.6)) * 0.45));
  }

  function initField() {
    const canvas = $('#field');
    const small = Math.min(innerWidth, innerHeight) < 700;
    let field = null;
    try { field = Dots.create(canvas, { count: small ? 20000 : 32000 }); } catch (e) { console.error(e); }
    const giveUp = () => root.classList.add('no-field');
    if (!field) { giveUp(); return; }
    canvas.addEventListener('webglcontextlost', giveUp);

    let shape = null;
    const relayout = () => {
      measure();
      tall = vw < 800 || vw <= vh;
      const h = canvas.clientHeight || vh;
      dpr = Math.min(devicePixelRatio || 1, small ? 2 : 1.75);
      field.resize(vw, h, dpr);
      const next = tall ? 'tall' : 'wide';
      if (next !== shape) { shape = next; field.layout(next); }
    };

    const mouse = [9, 9, 0]; let want = 0, mx = 9, my = 9;
    if (!reduce && matchMedia('(hover: hover) and (pointer: fine)').matches) {
      addEventListener('pointermove', (e) => { mx = e.clientX / vw * 2 - 1; my = 1 - e.clientY / canvas.clientHeight * 2; want = 1; }, { passive: true });
      document.addEventListener('mouseleave', () => { want = 0; });
    }

    const quietEls = $$('.chrome a, [data-quiet]'), quiet = new Float32Array(32);
    const targets = $$('#hunt-targets .bug-target'), stud = $('#stud');
    const bugs = new Float32Array(12);
    let shown = null, last = 0, clock = reduce ? 2.2 : 0;

    const place = (el, pt, view, on) => {
      const [cx, cy] = Dots.project(pt, view.cam, view.shift, canvas.width / canvas.height);
      const box = el.parentElement.getBoundingClientRect();
      const x = (cx * 0.5 + 0.5) * vw - box.left, y = (0.5 - cy * 0.5) * canvas.clientHeight - box.top;
      el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      el.classList.toggle('is-live', on);
    };

    function tick(now) {
      requestAnimationFrame(tick);
      if (document.hidden) { last = now; return; }
      const ms = Math.min(64, now - last || 16); last = now;
      if (!reduce) clock += ms / 1000;

      // Where we are: a whole number is "holding formation n", in between is a morph.
      let S = 0;
      const y = scrollY;
      for (let i = 1; i < scenes.length; i++) S += clamp((vh * 0.92 - (scenes[i].top - y)) / (vh * 0.92));
      if (reduce) S = Math.round(S);
      shown = shown === null || reduce || Math.abs(S - shown) > 2.5 ? S : shown + (S - shown) * (1 - Math.exp(-ms / 95));
      if (Math.abs(S - shown) < 0.0008) shown = S;

      const i = Math.min(scenes.length - 1, Math.floor(shown)), j = Math.min(scenes.length - 1, i + 1), t = i === j ? 0 : shown - i;
      const A = scenes[i], B = scenes[j], asp = canvas.width / canvas.height;
      const calm = reduce ? (s) => (s.name === 'coverage' || s.name === 'globe' ? 1 : 0) : (s) => local(s, y);
      const pa = calm(A), pb = calm(B);
      const va = VIEW[A.name](pa, tall, asp), vb = VIEW[B.name](pb, tall, asp);
      mouse[0] = mx; mouse[1] = my; mouse[2] += (want * (A.name === 'field' && t < 0.6 ? 0.18 : 1) - mouse[2]) * 0.12;   // gentle in the hunt, so a bug can't dodge
      // The portraits turn a little to face you.
      [[A, va], [B, vb]].forEach(([s, v]) => {
        if ((s.name === 'portrait' || s.name === 'grad') && mouse[2] > 0.01) { v.cam[0] += mx * 0.16 * mouse[2] * (1 - (s === A ? pa : 0)); v.cam[1] -= my * 0.07 * mouse[2] * (1 - (s === A && s.name === 'portrait' ? pa : 0)); }
      });

      const near = (name) => (A.name === name && t < 0.5) || (B.name === name && t >= 0.5);
      if (A.name === 'ring' || B.name === 'ring') {
        stepFifo(ms);
        const v = A.name === 'ring' ? va : vb;
        root.style.setProperty('--ring-x', `${((v.shift[0] * 0.5 + 0.5) * 100).toFixed(2)}%`);
        root.style.setProperty('--ring-y', `${((0.5 - v.shift[1] * 0.5) * 100).toFixed(2)}%`);
      }
      const hunting = near('field'), huntView = A.name === 'field' ? va : vb;
      BUGS.forEach((b, k) => {
        const p = tall ? b.tall : b.wide;
        bugs.set([p[0], p[1], k, caught[k] ? 1 : 0], k * 4);
        if (hunting) place(targets[k], [p[0], p[1], 0.1], huntView, true); else targets[k].classList.remove('is-live');
      });
      if (A.name === 'portrait') place(stud, [0.267, 0.241, 0.24], va, pa < 0.2 && t < 0.05); else stud.classList.remove('is-live');
      ripple[2] += ms / 1000;

      quiet.fill(0); let n = 0;
      for (const el of quietEls) {
        if (n >= 8) break;
        const r = el.getBoundingClientRect();
        if (r.bottom < -60 || r.top > vh + 60 || !r.width) continue;
        if (el.style.opacity !== '' && +el.style.opacity < 0.15) continue;
        const pad = tall ? 0 : 6;
        quiet.set([(r.left + r.width / 2) * dpr, (r.top + r.height / 2) * dpr, (r.width / 2 + pad) * dpr, (r.height / 2 + pad) * dpr], n++ * 4);
      }

      const ga = GROUND[A.ground], gb = GROUND[B.ground];
      field.frame({
        a: A.name, b: B.name, t, pa, pb, time: clock, dpr: dpr * (tall ? 0.45 : 1),
        camA: va.cam, camB: vb.cam, shift: [...va.shift, ...vb.shift],
        fgA: ga.fg, fgB: gb.fg, accA: ga.acc, accB: gb.acc, bug: studCaught && A.name === 'portrait' ? GROUND.lime.acc : rgb('#ff4a26'),
        occ: fifo.slots, ptr: [(fifo.w - 1) & 15, fifo.r & 15], bugs, ripple, mouse, quiet, decode,
        maskColour: ga.bg, maskAlpha: clamp(1 - pa * 4)
      });
      canvas.dataset.scVerifyState = [A.name, B.name, t.toFixed(2), ...va.cam.map((c) => c.toFixed(2)), pa.toFixed(2)].join(' ');
    }

    relayout();
    field.load({ me: 'assets/me-dots.webp', grad: 'assets/grad-dots.webp', land: 'assets/land.png' })
      .then(() => { relayout(); requestAnimationFrame(tick); root.classList.add('field-ready'); })
      .catch((e) => { console.error(e); giveUp(); });
    addEventListener('resize', relayout);
    new ResizeObserver(measure).observe($('main'));
  }

  ScrollCraft.mount(document.body);
  measure();
  initHunt(); initFifo(); initMemory(); initVideos(); initCopyEmail(); initField();
  let queued = false;
  const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; chrome(scrollY); }); } };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', () => { measure(); onScroll(); });
  chrome(scrollY);
})();
