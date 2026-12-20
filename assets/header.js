// Telefonda üst çubuk aşağı kaydırırken gizlenir, yukarı kaydırınca geri gelir (ekranda daha çok yer kalır).
(() => {
  const bar = document.querySelector('header.top');
  if (!bar) return;
  const mq = matchMedia('(max-width: 900px)');
  let lastY = scrollY;
  const update = () => {
    const y = scrollY, dy = y - lastY;
    if (!mq.matches || y < 120 || bar.contains(document.activeElement)) bar.classList.remove('is-tucked');
    else if (dy > 6) bar.classList.add('is-tucked');
    else if (dy < -6) bar.classList.remove('is-tucked');
    if (Math.abs(dy) > 6 || y < 120) lastY = y;
  };
  addEventListener('scroll', update, { passive: true }); // yalnızca bir sınıf değişir, ucuz
  // Menüden bir bölüme atlayınca (#tsiny gibi) çubuk açık kalsın diye focusin'de de güncelle
  bar.addEventListener('focusin', () => bar.classList.remove('is-tucked'));
})();
