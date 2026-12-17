/* =============================================================================
   THE HAMADA JOB — scroll-scrubbed one-take film
   -----------------------------------------------------------------------------
   Built on the scroll-world technique (github.com/oso95/scroll-world): scroll
   drives video.currentTime over a chain of pre-rendered camera flights.
   Differences from the stock engine:
     • Architecture A chain: clip i+1 starts on clip i's ACTUAL last frame, so
       seams are frame-identical and the switch is an instant swap (no dissolve).
     • Momentum: wheel input is smoothed (inertial page scroll) AND the film time
       is critically damped toward the scroll target, so scrubbing feels like
       playing, not stepping.
     • Seek coalescing + neighbour pre-seek so a seam never flashes a stale frame.
     • Figma-prototype HUD: the scroll progress is drawn as a prototype
       connection ("noodle") between frames.
   ========================================================================== */
(() => {
  'use strict';

  const CFG = window.HAMADA_FILM;
  const SCENES = CFG.scenes;           // 7 scene descriptors (copy, still, cursor)
  const CLIPS = CFG.clips;             // 7 clip urls: clip i flies scene i -> i+1 (last = outro)
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(hover: none) and (pointer: coarse)').matches;

  // ---- scroll layout (in viewport heights) ---------------------------------
  const HOLD_START = CFG.holdStart ?? 0.55;   // camera parked on Frame 01 while it greets
  const HOLD_END = CFG.holdEnd ?? 0.35;       // parked on the last frame before unpinning
  const CLIP_W = CFG.clipScroll || [];        // per-clip scroll weight (vh)
  const LINGER = CFG.linger ?? 0.55;          // 0 = linear; >0 slows the camera near seams

  const $ = (s, r = document) => r.querySelector(s);
  const film = $('#film');
  const stage = $('#stage');
  const vidsWrap = $('#vids');
  const poster = $('#poster');

  // ---- build videos ---------------------------------------------------------
  const vids = CLIPS.map((url, i) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    v.className = 'vid';
    v.dataset.i = i;
    vidsWrap.appendChild(v);
    // phones / small screens get the lighter 720p encode of the same film
    const lite = CFG.clipsLite && (coarse || innerWidth <= 860) ? CFG.clipsLite[i] : null;
    return { el: v, url: lite || url, ready: false, dur: CFG.clipDur || 8, want: 0, seeking: false };
  });

  // ---- geometry --------------------------------------------------------------
  let vh = innerHeight, filmTop = 0, filmLen = 0;
  const segs = [];  // {kind:'hold'|'clip', i, a, b} in px relative to filmTop
  function layout() {
    vh = innerHeight;
    segs.length = 0;
    let y = 0;
    segs.push({ kind: 'hold', i: 0, at: 0, a: y, b: (y += HOLD_START * vh) });
    CLIPS.forEach((_, i) => {
      const w = (CLIP_W[i] || 1.6) * vh;
      segs.push({ kind: 'clip', i, a: y, b: (y += w) });
    });
    segs.push({ kind: 'hold', i: CLIPS.length - 1, at: 1, a: y, b: (y += HOLD_END * vh) });
    filmLen = y;
    film.style.height = (filmLen + vh) + 'px';
    filmTop = film.getBoundingClientRect().top + scrollY;
    // scene anchor positions (scroll px where the frame == the scene still)
    SCENES.forEach((s, k) => {
      if (k === 0) s._y = HOLD_START * vh * 0.5;
      else s._y = segs[k].b;   // end of clip k-1 == still k  (segs[0] is the hold)
      if (k === SCENES.length - 1) s._y = segs[k].b + (segs[k + 1].b - segs[k + 1].a) * 0.18;
    });
    buildRail();
  }

  // ---- easing: camera eases near both seams of a clip so copy can breathe ---
  const smooth = u => u * u * (3 - 2 * u);
  const ease = u => (1 - LINGER) * u + LINGER * smooth(u);

  // map scroll px (relative to film) -> {clip index, local 0..1}
  function filmStateAt(y) {
    y = Math.max(0, Math.min(filmLen, y));
    for (const s of segs) {
      if (y <= s.b || s === segs[segs.length - 1]) {
        if (s.kind === 'hold') return { i: s.i, u: s.at };
        return { i: s.i, u: ease((y - s.a) / (s.b - s.a)) };
      }
    }
    return { i: 0, u: 0 };
  }
  // global film position as a single float: clipIndex + local u
  const toG = st => st.i + st.u;

  // ---- smooth (inertial) page scroll for wheel / trackpad ------------------
  const SmoothScroll = (() => {
    let target = scrollY, cur = scrollY, raf = 0, last = 0, mine = false;
    const maxY = () => document.documentElement.scrollHeight - innerHeight;
    function tick(t) {
      const dt = Math.min(64, t - (last || t)); last = t;
      const k = 1 - Math.exp(-dt / 95);          // ~95ms time-constant: buttery, not laggy
      cur += (target - cur) * k;
      if (Math.abs(target - cur) < 0.4) cur = target;
      mine = true; window.scrollTo(0, cur);
      raf = cur !== target ? requestAnimationFrame(tick) : 0;
      if (!raf) last = 0;
    }
    function kick() { if (!raf) raf = requestAnimationFrame(tick); }
    if (!coarse && !reduce) {
      addEventListener('wheel', e => {
        if (e.ctrlKey) return;                     // pinch-zoom
        if (e.target.closest && e.target.closest('[data-native-scroll]')) return;
        e.preventDefault();
        const d = e.deltaMode === 1 ? e.deltaY * 36 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
        target = Math.max(0, Math.min(maxY(), target + d));
        kick();
      }, { passive: false });
    }
    addEventListener('scroll', () => {
      if (mine) { mine = false; return; }
      // keyboard, scrollbar drag, touch: adopt native position
      if (!raf) { target = cur = scrollY; }
    }, { passive: true });
    return {
      to(y, instant) {
        target = Math.max(0, Math.min(maxY(), y));
        if (instant || reduce) { cur = target; window.scrollTo(0, cur); return; }
        kick();
      },
      sync() { target = cur = scrollY; },
    };
  })();
  window.HamadaScroll = SmoothScroll;

  // ---- clip loading as Blobs (always seekable, independent of byte ranges) --
  const order = CLIPS.map((_, i) => i);
  let loadedCount = 0;
  const onProgress = CFG.onProgress || (() => {});
  async function loadClip(i) {
    const c = vids[i];
    if (c.loading) return c.loading;
    c.loading = (async () => {
      const res = await fetch(c.url);
      const total = +res.headers.get('content-length') || 0;
      let blob;
      if (res.body && total && i < 2) {
        // stream the first two clips so the loader can show honest progress
        const reader = res.body.getReader(); const chunks = []; let got = 0;
        for (;;) {
          const { done, value } = await reader.read(); if (done) break;
          chunks.push(value); got += value.length;
          onProgress(i, got / total);
        }
        blob = new Blob(chunks, { type: 'video/mp4' });
      } else blob = await res.blob();
      c.el.src = URL.createObjectURL(blob);
      await new Promise(r => { c.el.addEventListener('loadeddata', r, { once: true }); c.el.load(); });
      c.dur = c.el.duration || c.dur;
      c.ready = true; loadedCount++;
      onProgress(i, 1);
      c.el.addEventListener('seeked', () => { c.seeking = false; pump(c); if (+c.el.dataset.i === active) reveal(); });
      return c;
    })();
    return c.loading;
  }
  async function loadAll() {
    await Promise.all([loadClip(0), loadClip(1)]);
    CFG.onReady && CFG.onReady();
    for (const i of order.slice(2)) { try { await loadClip(i); } catch (e) { console.warn('clip', i, e); } }
  }

  // ---- seeking: coalesced, frame-quantized ---------------------------------
  const FPS = 24;
  function quant(c, u) {
    const t = u * (c.dur - 1 / FPS);
    return Math.round(t * FPS) / FPS;
  }
  function pump(c) {
    if (!c.ready || c.seeking) return;
    if (Math.abs(c.el.currentTime - c.want) < 0.5 / FPS) return;
    c.seeking = true;
    if (c.el.fastSeek && coarse) c.el.fastSeek(c.want); else c.el.currentTime = c.want;
  }
  function seek(i, u) {
    const c = vids[i]; if (!c) return;
    c.want = quant(c, u);
    pump(c);
  }

  // ---- active clip swap (frame-identical seams => instant swap) ------------
  let active = -1, shown = -1;
  function reveal() {
    const c = vids[active];
    if (!c || !c.ready || c.seeking) return;
    if (shown === active) return;
    vids.forEach((v, j) => v.el.classList.toggle('on', j === active));
    shown = active;
    poster.classList.add('off');
  }

  // ---- render loop with critically-damped film time -------------------------
  let G = 0, Gv = 0, lastT = 0, targetG = 0, scrollRel = 0;
  function frame(t) {
    const dt = Math.min(80, t - (lastT || t)) / 1000; lastT = t;
    scrollRel = scrollY - filmTop;
    targetG = toG(filmStateAt(scrollRel));
    if (reduce) { G = targetG; }
    else {
      // critically damped spring toward targetG (omega ~ 14/s) — momentum without overshoot
      const w = 14, x = G - targetG;
      const a = -w * w * x - 2 * w * Gv;
      Gv += a * dt; G += Gv * dt;
      if (Math.abs(G - targetG) < 1e-4 && Math.abs(Gv) < 1e-3) { G = targetG; Gv = 0; }
    }
    const n = CLIPS.length;
    let i = Math.min(n - 1, Math.max(0, Math.floor(G)));
    let u = G - i;
    if (G >= n) { i = n - 1; u = 1; }
    if (i !== active) { active = i; }
    if (!reduce) {
      seek(i, u);
      // pre-seek neighbours to the shared seam frame so swaps are instant
      if (u > 0.75 && vids[i + 1]) seek(i + 1, 0);
      if (u < 0.25 && vids[i - 1]) seek(i - 1, 1);
      reveal();
    }
    HUD.update(scrollRel, G, i, u);
    requestAnimationFrame(frame);
  }

  // ===========================================================================
  // HUD — Figma prototype layer
  // ===========================================================================
  const HUD = (() => {
    const copies = [...document.querySelectorAll('.scene-copy')];
    const frameName = $('#frameName');
    const frameIdx = $('#frameIdx');
    const mc = $('#mcursor');
    const mcBubble = $('#mcBubble');
    const rail = $('#rail');
    const railFill = $('#railFill');
    const railHead = $('#railHead');
    const railLabel = $('#railLabel');
    const hint = $('#hint');
    const finale = $('#finale');
    const hudEls = [...document.querySelectorAll('[data-film-hud]')];
    let lastScene = -1;

    function sceneOpacity(k, y) {
      const s = SCENES[k];
      const half = (k === 0 ? 0.9 : 0.62) * vh;
      if (k === 0 && y < s._y) return 1;
      if (k === SCENES.length - 1 && y > s._y) return Math.max(0, 1 - (y - s._y) / (0.9 * vh));
      const d = Math.abs(y - s._y) / half;
      return d >= 1 ? 0 : 1 - smooth(d);
    }

    function update(y, G, i, u) {
      // copy cards
      let best = 0, bestO = -1;
      copies.forEach((el, k) => {
        const o = sceneOpacity(k, y);
        if (o > bestO) { bestO = o; best = k; }
        el.style.opacity = o.toFixed(3);
        el.style.transform = `translate3d(0, ${((1 - o) * 18 * Math.sign(y - SCENES[k]._y || 1)).toFixed(2)}px, 0)`;
        el.style.visibility = o < 0.01 ? 'hidden' : 'visible';
        el.classList.toggle('live', o > 0.6);
      });
      if (bestO < 0.01) {   // between copy windows: follow the nearest scene anchor
        let dmin = Infinity;
        SCENES.forEach((s, k) => { const d = Math.abs(y - s._y); if (d < dmin) { dmin = d; best = k; } });
      }
      // finale title over the dawn sky once the Getaway copy has gone
      const last = SCENES[SCENES.length - 1];
      const fo = smooth(Math.max(0, Math.min(1, (y - last._y - 0.75 * vh) / (0.55 * vh))));
      finale.style.opacity = fo.toFixed(3);
      finale.style.transform = `translate3d(-50%, ${((1 - fo) * 24).toFixed(1)}px, 0)`;
      finale.classList.toggle('live', fo > 0.5);
      if (best !== lastScene) {
        lastScene = best;
        const s = SCENES[best];
        frameName.textContent = s.frame;
        frameIdx.textContent = String(best + 1).padStart(2, '0');
        mc.style.left = s.cursor[0] + '%'; mc.style.top = s.cursor[1] + '%';
        mcBubble.textContent = s.note;
        document.querySelectorAll('.rail-node').forEach((n, k) => n.classList.toggle('on', k <= best));
        document.querySelectorAll('.rail-node').forEach((n, k) => n.classList.toggle('cur', k === best));
        document.documentElement.style.setProperty('--scene-accent', s.accent);
        if (reduce && s.still) { poster.src = s.still; poster.alt = s.alt || s.frame; }
      }
      mc.classList.toggle('show', bestO > 0.55);
      // prototype noodle progress (drawn by scroll, not by film time, so it never lags)
      const p = Math.max(0, Math.min(1, y / filmLen));
      railFill.style.transform = `scaleY(${p})`;
      railHead.style.top = (p * 100) + '%';
      const next = SCENES[Math.min(SCENES.length - 1, Math.floor(G + 0.02) + 1)];
      railLabel.innerHTML = G >= CLIPS.length - 0.02
        ? 'On scroll → <b>Hire Hamada</b>'
        : `On scroll → <b>${next.frame.split(' — ')[0]}</b><span>Smart animate · ${Math.round((vids[i]?.dur || 8) * 1000)}ms</span>`;
      // hide film HUD once the film has scrolled away
      const past = y > filmLen + vh * 0.25;
      hudEls.forEach(el => el.classList.toggle('gone', past));
      hint.classList.toggle('gone', y > 40);
    }
    return { update };
  })();

  // rail nodes, placed at each scene's scroll anchor
  function buildRail() {
    const nodes = $('#railNodes');
    nodes.innerHTML = '';
    SCENES.forEach((s, k) => {
      const b = document.createElement('button');
      b.className = 'rail-node';
      b.style.top = (s._y / filmLen * 100) + '%';
      b.innerHTML = `<i></i><span><em>${String(k + 1).padStart(2, '0')}</em>${s.short}</span>`;
      b.setAttribute('aria-label', `Jump to ${s.frame}`);
      b.addEventListener('click', () => SmoothScroll.to(filmTop + s._y));
      nodes.appendChild(b);
    });
    const end = document.createElement('button');
    end.className = 'rail-node rail-end';
    end.style.top = '100%';
    end.innerHTML = `<i></i><span><em>→</em>Hire Hamada</span>`;
    end.addEventListener('click', () => { const c = $('#contact'); SmoothScroll.to(c.getBoundingClientRect().top + scrollY); });
    nodes.appendChild(end);
  }

  // ---- boot ------------------------------------------------------------------
  layout();
  let rw = innerWidth;
  addEventListener('resize', () => {
    if (coarse && innerWidth === rw) return;   // ignore URL-bar resizes on phones
    rw = innerWidth; layout(); SmoothScroll.sync();
  });
  if (!reduce) loadAll(); else { CFG.onReady && CFG.onReady(); }
  requestAnimationFrame(frame);

  // first touch primes iOS videos so a seeked frame paints
  addEventListener('touchstart', () => vids.forEach(c => { if (c.ready) c.el.play().then(() => c.el.pause()).catch(() => {}); }), { once: true, passive: true });

  window.HamadaFilm = { layout, scenes: SCENES, get filmTop() { return filmTop; } };
})();
