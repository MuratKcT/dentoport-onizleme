// Rota haritası: ziyaretçi nereden yola çıktığını seçer, rota çizilir ve küçük bir nokta kliniğe (Lviv) kadar gider.
// Kendi kendine sırayla şehirleri gösterir; ziyaretçi bir şehre dokununca durur ve onun rotasında kalır.
(() => {
  const fig = document.querySelector('.route-map[data-routes]');
  if (!fig) return;
  const svg = fig.querySelector('svg');
  const chips = [...fig.querySelectorAll('.rt-chips button')];
  const live = svg.querySelector('.rt-live');
  const car = svg.querySelector('.rt-car');
  const nameEl = fig.querySelector('[data-r="name"]');
  const metaEl = fig.querySelector('[data-r="meta"]');
  if (!chips.length || !live || !car) return;

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const HOLD = 2400; // nokta klinikte ne kadar bekler (ms)
  const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  let cur = null, geo = null, len = 0, dur = 0, t0 = 0, raf = 0, drawn = false;
  let auto = !still, onScreen = false;

  fig.classList.add('rt-ready');

  const put = (e) => {
    const p = geo.getPointAtLength(e * len);
    car.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
  };

  function frame(now) {
    raf = 0;
    if (!onScreen || document.hidden) return;
    const p = Math.min(1, (now - t0) / dur);
    const e = ease(p);
    if (!drawn) live.style.strokeDashoffset = String(1 - e);
    put(e);
    car.style.opacity = p < 1 ? '1' : String(Math.max(0, 1 - (now - t0 - dur) / 700));
    if (now - t0 >= dur + HOLD) {
      if (auto) {
        const i = chips.findIndex((b) => b.dataset.from === cur);
        select(chips[(i + 1) % chips.length].dataset.from, false);
        return;
      }
      drawn = true; // seçilen rota çizili kalır, nokta yeniden yola çıkar
      t0 = now;
    }
    raf = requestAnimationFrame(frame);
  }

  function restart() {
    drawn = false;
    t0 = performance.now();
    if (still) {
      live.style.strokeDashoffset = '0';
      car.style.opacity = '0';
      return;
    }
    live.style.strokeDashoffset = '1';
    car.style.opacity = '0';
    if (!raf && onScreen) raf = requestAnimationFrame(frame);
  }

  function select(id, byUser) {
    if (byUser) auto = false;
    cur = id;
    geo = svg.querySelector(`.rt-base[data-from="${id}"]`);
    live.setAttribute('d', geo.getAttribute('d'));
    len = geo.getTotalLength();
    dur = 900 + len * 4;
    chips.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.from === id)));
    svg.querySelectorAll('.rt-pt').forEach((g) => g.classList.toggle('is-from', g.dataset.from === id));
    const chip = chips.find((b) => b.dataset.from === id);
    nameEl.textContent = chip.textContent.trim();
    metaEl.textContent = chip.dataset.meta;
    restart();
  }

  chips.forEach((b) => b.addEventListener('click', () => select(b.dataset.from, true)));
  svg.querySelectorAll('.rt-pt').forEach((g) => g.addEventListener('click', () => select(g.dataset.from, true)));

  new IntersectionObserver(([en]) => {
    onScreen = en.isIntersecting;
    if (onScreen) restart();
    else if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }, { threshold: 0.3 }).observe(fig);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && onScreen && !raf && !still) raf = requestAnimationFrame(frame);
  });

  const first = chips.find((b) => b.getAttribute('aria-pressed') === 'true') || chips[0];
  select(first.dataset.from, false);
})();
