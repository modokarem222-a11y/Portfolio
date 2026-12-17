/* THE HAMADA JOB — page chrome: copy cards, loader, sound, work grid, cursor */
(() => {
  'use strict';
  const CFG = window.HAMADA_FILM;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---- scene copy cards (Figma selection boxes) ------------------------------
  const copies = $('#copies');
  CFG.scenes.forEach((s, k) => {
    const n = String(k + 1).padStart(2, '0');
    const el = document.createElement('article');
    el.className = 'scene-copy sel' + (k === 0 ? ' first' : '') + (s.cta ? ' last' : '');
    el.style.setProperty('--acc', s.accent);
    el.innerHTML = `
      <span class="h tl"></span><span class="h tr"></span><span class="h bl"></span><span class="h br"></span>
      <p class="sc-eyebrow"><span class="sc-num">${n}</span>${esc(s.stage)}</p>
      <h2 class="sc-title">${esc(s.title)}</h2>
      <p class="sc-body">${esc(s.body)}</p>
      <ul class="sc-tags">${s.tags.map(t => `<li><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 .8 9.2 5 5 9.2.8 5z"/></svg>${esc(t)}</li>`).join('')}</ul>
      ${k === 0 ? `<p class="sc-kicker">I build modern websites. <b>Let’s make yours stand out.</b></p>` : ''}
      ${s.cta ? `<div class="sc-cta"><a class="btn-hire big" href="#contact" data-jump="contact">Start a project →</a><a class="btn-ghost" href="#work" data-jump="work">View projects</a></div>` : ''}
      <span class="dim">${k === 0 ? 'Mohamed Karem · Web Developer · Cairo' : 'Stage ' + n + ' / 07'}</span>`;
    copies.appendChild(el);
  });

  // ---- loader ------------------------------------------------------------------
  const prog = [0, 0];
  const fill = $('#ldFill'), pct = $('#ldPct'), txt = $('#ldText');
  const msgs = ['Loading portfolio…', 'Building your experience…', 'Getting things ready…'];
  CFG.onProgress = (i, p) => {
    if (i > 1) return;
    prog[i] = p;
    const v = (prog[0] + prog[1]) / 2;
    fill.style.transform = `scaleX(${v})`;
    pct.textContent = Math.round(v * 100) + '%';
    txt.textContent = msgs[Math.min(2, Math.floor(v * 3))];
  };
  let done = false;
  const finish = () => {
    if (done) return; done = true;
    fill.style.transform = 'scaleX(1)'; pct.textContent = '100%';
    setTimeout(() => document.body.classList.add('loaded'), 250);
  };
  CFG.onReady = finish;
  setTimeout(finish, 12000);   // never trap a visitor behind the loader

  // ---- jump links (smooth, via the film's inertial scroller) -------------------
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-jump]');
    if (!a) return;
    e.preventDefault();
    const id = a.dataset.jump;
    const y = id === 'top' ? 0 : ($('#' + id).getBoundingClientRect().top + scrollY - 70);
    (window.HamadaScroll ? window.HamadaScroll.to(y) : scrollTo({ top: y, behavior: 'smooth' }));
  });

  // ---- score on/off ---------------------------------------------------------------
  const audio = $('#score'), btn = $('#soundBtn');
  let fadeRaf = 0;
  function fadeTo(v, after) {
    cancelAnimationFrame(fadeRaf);
    const from = audio.volume, t0 = performance.now(), D = 900;
    const step = t => {
      const k = Math.min(1, (t - t0) / D);
      audio.volume = from + (v - from) * k;
      if (k < 1) fadeRaf = requestAnimationFrame(step); else after && after();
    };
    fadeRaf = requestAnimationFrame(step);
  }
  btn.addEventListener('click', () => {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Turn score off' : 'Turn score on');
    btn.querySelector('b').textContent = on ? 'on' : 'off';
    btn.classList.toggle('on', on);
    try { localStorage.setItem('hj-score', on ? '1' : '0'); } catch (_) {}
    if (on) { audio.volume = 0; audio.play().then(() => fadeTo(0.55)).catch(() => {}); }
    else fadeTo(0, () => audio.pause());
  });

  // ---- work grid --------------------------------------------------------------------
  const grid = $('#workGrid');
  (window.HAMADA_WORK || []).forEach((w, k) => {
    const el = document.createElement('article');
    el.className = 'case';
    el.style.setProperty('--case-bg', w.bg);
    el.innerHTML = `
      <div class="case-label"><span>Frame</span> ${esc(w.name)}</div>
      <div class="case-shot sel"><img src="${esc(w.img)}" alt="${esc(w.name)} — ${esc(w.kind)} design case study" loading="lazy">
        <span class="h tl"></span><span class="h tr"></span><span class="h bl"></span><span class="h br"></span></div>
      <div class="case-meta">
        <div>
          <p class="case-kind">${esc(w.kind)}</p>
          <h3>${esc(w.name)}</h3>
          <p class="case-line">${esc(w.line)}</p>
          <p class="case-role">${esc(w.role)}</p>
        </div>
        <div class="case-metric"><b>${esc(w.metric)}</b><span>${esc(w.metricLabel)}</span></div>
      </div>`;
    grid.appendChild(el);
  });

  // ---- process list mirrors the film ---------------------------------------------
  const pl = $('#processList');
  CFG.scenes.forEach((s, k) => {
    const li = document.createElement('li');
    li.innerHTML = `<button data-scene="${k}"><span class="pn">${String(k + 1).padStart(2, '0')}</span><span class="pt">${esc(s.stage)}</span><span class="pf">${esc(s.frame)} ↗</span></button>`;
    pl.appendChild(li);
  });
  pl.addEventListener('click', e => {
    const b = e.target.closest('[data-scene]'); if (!b || !window.HamadaFilm) return;
    const s = window.HamadaFilm.scenes[+b.dataset.scene];
    window.HamadaScroll.to(window.HamadaFilm.filmTop + s._y);
  });

  // ---- copy email ---------------------------------------------------------------------
  const ce = $('#copyEmail');
  ce.addEventListener('click', () => {
    const em = ce.dataset.email;
    (navigator.clipboard ? navigator.clipboard.writeText(em) : Promise.reject()).then(
      () => { ce.querySelector('em').textContent = 'Copied ✓'; setTimeout(() => ce.querySelector('em').textContent = 'Copy', 1800); },
      () => { location.href = 'mailto:' + em; });
  });

  // ---- reveal on scroll -----------------------------------------------------------------
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
  document.querySelectorAll('.reveal, .case').forEach(el => io.observe(el));

  // ---- "You · client" multiplayer cursor (desktop only) ----------------------------------
  const yc = $('#youCursor');
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let x = -100, y = -100, cx = x, cy = y, raf = 0;
    addEventListener('pointermove', e => { x = e.clientX; y = e.clientY; yc.classList.add('show'); if (!raf) raf = requestAnimationFrame(tick); }, { passive: true });
    document.addEventListener('pointerleave', () => yc.classList.remove('show'));
    function tick() {
      cx += (x - cx) * 0.35; cy += (y - cy) * 0.35;
      yc.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      raf = (Math.abs(x - cx) + Math.abs(y - cy) > 0.3) ? requestAnimationFrame(tick) : 0;
    }
    document.addEventListener('pointerover', e => yc.classList.toggle('hot', !!e.target.closest('a,button')));
  }
})();
