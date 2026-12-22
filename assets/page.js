// Açılış videosu: sayfa yüklendikten sonra gelir. Hareketi azalt ya da veri tasarrufu açıksa yalnızca fotoğraf kalır.
(() => {
  const v = document.getElementById('hv'), b = document.querySelector('.vbtn');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!v || !b || calm || navigator.connection?.saveData) return;
  let byUser = false;
  const start = () => v.play().catch(() => {}); // tarayıcı izin vermezse fotoğraf kalır
  v.addEventListener('playing', () => { v.classList.add('is-on'); b.hidden = false; });
  addEventListener('load', () => { v.src = v.dataset.src; start(); });
  b.addEventListener('click', () => {
    byUser = !v.paused;
    byUser ? v.pause() : start();
    b.classList.toggle('is-paused', byUser);
    b.setAttribute('aria-label', byUser ? b.dataset.play : b.dataset.pause);
  });
  new IntersectionObserver(([e]) => {
    if (!v.src || byUser) return;
    e.isIntersecting ? start() : v.pause();
  }).observe(v);
})();
// Fotoğraflar ekrana gelince yumuşakça belirir. JS yoksa hiçbir şey gizlenmez.
(() => {
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.documentElement.classList.add('io');
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el));
})();
// Telefonda alttaki düğme: açılış ekranı ve iletişim bölümü görünmüyorken durur.
(() => {
  const dock = document.querySelector('.dock');
  if (!dock || !('IntersectionObserver' in window)) return;
  const seen = new Set(['wait']);
  const io = new IntersectionObserver((es) => {
    seen.delete('wait');
    es.forEach((e) => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target)));
    dock.hidden = seen.size > 0;
  });
  document.querySelectorAll('.hero, #kontakt, .foot').forEach((el) => io.observe(el));
})();
