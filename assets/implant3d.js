// DentoPort · 3D implant (kron + dayanak + vida). Eski sitedeki jaw3d.js sahnesinin yeni tasarıma uyarlanmış hâli.
// Kutunun ölçüsü CSS'te sabittir ve içinde aynı modelin fotoğrafı durur: 3D geç gelse de, hiç gelmese de sayfa kaymaz.
// Telefonda hareket kaydırmaya bağlı değildir: model görününce bir kez açılıp birleşir ve durur.
// Bilgisayarda bölüm ekranda sabit durur; kaydırdıkça model önce tamamen ayrılır, bekler, sonra tamamen birleşir.
// Yalnızca bir şey hareket ederken çizilir (pil dostu).
const stage = document.getElementById('implant3d');
const btn = document.getElementById('implantBtn');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const scrollLinked = matchMedia('(min-width: 1000px) and (min-height: 640px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
const section = stage?.closest('.build');
const frame = section?.querySelector('.build-grid');
const pinned = () => section.classList.contains('is-pinned');
const syncPin = () => section.classList.toggle('is-pinned', scrollLinked.matches);

function canRun3D() {
  const c = navigator.connection;
  if (!stage || c?.saveData || /2g/.test(c?.effectiveType || '')) return false;
  if ((navigator.hardwareConcurrency || 4) <= 2 || (navigator.deviceMemory || 4) <= 2) return false;
  try {
    const k = document.createElement('canvas');
    return !!(k.getContext('webgl2'));
  } catch { return false; }
}

if (canRun3D() && 'IntersectionObserver' in window) {
  syncPin(); // bölümün boyu sayfa açılırken belli olur, sonradan değişmez
  scrollLinked.addEventListener('change', syncPin);
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    const go = () => start().catch((err) => {
      console.warn('[implant3d] 3D yüklenemedi, fotoğraf kalıyor', err);
      scrollLinked.removeEventListener('change', syncPin);
      section.classList.remove('is-pinned');
    });
    const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 2000 }) : setTimeout(go, 300));
    if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });
  }, { rootMargin: '500px' });
  io.observe(stage);
}

// ---------- Geometri (jaw3d.js ile aynı) ----------
/** Hermite eğrisiyle (konum, değer) noktaları arasında yumuşak geçiş. */
function profile(points, v) {
  const last = points.length - 1;
  const x = v < 0 ? 0 : v > 1 ? 1 : v;
  for (let i = 0; i < last; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    if (x < x0 || x > x1) continue;
    const h = x1 - x0;
    if (h === 0) return y1;
    const prev = points[i > 0 ? i - 1 : i];
    const next = points[i + 1 < last ? i + 2 : i + 1];
    const m0 = (y1 - prev[1]) / (x1 - prev[0] || h);
    const m1 = (next[1] - y0) / (next[0] - x0 || h);
    const t = (x - x0) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m1;
  }
  return points[last][1];
}
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Süperelips: 2 = daire, büyüdükçe yuvarlak köşeli kare. */
function squareness(u, n) {
  const c = Math.abs(Math.cos(u)), s = Math.abs(Math.sin(u));
  return 1 / Math.pow(Math.pow(c, n) + Math.pow(s, n), 1 / n);
}

function buildCrownGeometry(THREE, segU, segV, CUSP = 0.095) {
  const RADIUS = [[0, 0.32], [0.18, 0.44], [0.38, 0.52], [0.72, 0.51], [0.88, 0.45], [1, 0]];
  const HEIGHT = [[0, 0], [0.18, 0.2], [0.38, 0.45], [0.72, 0.79], [0.88, 0.94], [1, 0.97]];
  const SQUARE = [[0, 2.1], [0.5, 2.8], [1, 3.5]];
  const H = 0.88;
  const pos = [], index = [], row = segU + 1;
  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    const r = profile(RADIUS, v), yBase = profile(HEIGHT, v) * H, n = profile(SQUARE, v);
    const bump = smoothstep(0.5, 0.84, v) * (1 - smoothstep(0.9, 1, v)); // tepecikler, ortada çukur
    for (let i = 0; i <= segU; i++) {
      const u = (i / segU) * Math.PI * 2;
      const rr = r * squareness(u, n);
      const cusp = CUSP * bump * (1 - Math.cos(4 * u)) * 0.5;
      pos.push(Math.cos(u) * rr, yBase + cusp, Math.sin(u) * rr);
    }
  }
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const centre = pos.length / 3; // boyun kapağı
  pos.push(0, 0, 0);
  for (let i = 0; i < segU; i++) index.push(centre, i, i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // Dikiş: u=0 ve u=2π halkalarının normallerini birleştir
  const normal = g.getAttribute('normal');
  for (let j = 0; j <= segV; j++) {
    const a = j * row, b = a + segU;
    const nx = normal.getX(a) + normal.getX(b), ny = normal.getY(a) + normal.getY(b), nz = normal.getZ(a) + normal.getZ(b);
    const len = Math.hypot(nx, ny, nz) || 1;
    normal.setXYZ(a, nx / len, ny / len, nz / len);
    normal.setXYZ(b, nx / len, ny / len, nz / len);
  }
  normal.needsUpdate = true;
  return g;
}

function postProfile(THREE, threads) {
  const pts = [new THREE.Vector2(0, 0.02)];
  const top = 0, bottom = -1.16, span = top - bottom;
  pts.push(new THREE.Vector2(0.285, top));
  for (let i = 0; i < threads; i++) {
    const t0 = i / threads, t1 = (i + 0.5) / threads, taper = 1 - t0 * 0.34;
    pts.push(new THREE.Vector2(0.285 * taper, top - t0 * span));
    pts.push(new THREE.Vector2(0.215 * taper, top - t1 * span));
  }
  pts.push(new THREE.Vector2(0.15, bottom + 0.1));
  pts.push(new THREE.Vector2(0, bottom));
  return pts.reverse(); // Lathe yükselen profil ister; yoksa normaller içe döner
}

function closeLatheSeam(geo, segments) {
  const normal = geo.getAttribute('normal');
  const points = normal.count / (segments + 1);
  for (let j = 0; j < points; j++) {
    const a = j, b = segments * points + j;
    const nx = (normal.getX(a) + normal.getX(b)) / 2, ny = (normal.getY(a) + normal.getY(b)) / 2, nz = (normal.getZ(a) + normal.getZ(b)) / 2;
    const len = Math.hypot(nx, ny, nz) || 1;
    normal.setXYZ(a, nx / len, ny / len, nz / len);
    normal.setXYZ(b, nx / len, ny / len, nz / len);
  }
  normal.needsUpdate = true;
}

const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, t) => a + (b - a) * t;

async function start() {
  const THREE = await import('./three-0.170.0.min.js');
  const touch = matchMedia('(pointer: coarse)').matches;
  const full = !touch; // gerçek gölge ve ince ağ yalnızca bilgisayarda

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = full;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 30);
  camera.position.set(0, 0, 7);

  // ----- Işıklar -----
  scene.add(new THREE.AmbientLight(0xffffff, full ? 0.26 : 0.34));
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(-3.4, 5, 3);
  scene.add(key);
  const sun = new THREE.DirectionalLight(0xffffff, 0.35);
  sun.position.set(-1.25, 6.6, 0.4);
  sun.castShadow = full;
  sun.shadow.mapSize.set(512, 512);
  Object.assign(sun.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 2, far: 18 });
  sun.shadow.radius = 40;
  sun.shadow.blurSamples = 25;
  sun.shadow.bias = -0.002;
  scene.add(sun);
  const teal = new THREE.PointLight(0x2ccfc6, 11, 12, 2);
  teal.position.set(3.2, 0, -2.4);
  scene.add(teal);
  const fill = new THREE.PointLight(0xf0f4f6, 7, 10, 2);
  fill.position.set(-2.6, 0, 2.2);
  scene.add(fill);

  // ----- Stüdyo yansımaları -----
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0xb4dedb); // siyah yansıma kronun kenarında koyu çizgi bırakıyordu
  const panel = (w, h, pos, color, intensity) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide, toneMapped: false,
    }));
    m.scale.set(w, h, 1);
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    envScene.add(m);
  };
  panel(8, 3, [0, 3.4, 2], 0xffffff, 3.2);
  panel(3, 11, [-4, 0, 1], 0x9fe6e2, 1.5);
  panel(3, 11, [4, 0, 1], 0xf2f4f5, 2.2);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0).texture;
  pmrem.dispose();

  // ----- Parçalar -----
  const radial = full ? 64 : 48;
  const postGeo = new THREE.LatheGeometry(postProfile(THREE, 8), radial);
  postGeo.computeVertexNormals();
  closeLatheSeam(postGeo, radial);
  const crown = new THREE.Mesh(buildCrownGeometry(THREE, radial, 22), new THREE.MeshPhysicalMaterial({
    color: 0xf5f4ef, roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.09,
    reflectivity: 0.42, sheen: 0.4, sheenColor: new THREE.Color(0xe6ded2),
  }));
  const abutment = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.285, 0.2, radial, 1),
    new THREE.MeshStandardMaterial({ color: 0x7d8a8f, roughness: 0.36, metalness: 0.9 }));
  const post = new THREE.Mesh(postGeo, new THREE.MeshStandardMaterial({ color: 0x87949a, roughness: 0.3, metalness: 0.92 }));
  const pivot = new THREE.Group(); // ziyaretçinin çevirdiği kat
  const group = new THREE.Group(); // montaj hareketi
  group.add(crown, abutment, post);
  for (const m of group.children) m.castShadow = true;
  pivot.add(group);
  scene.add(pivot);

  // ----- Zemin gölgesi -----
  const sc = document.createElement('canvas');
  sc.width = sc.height = 128;
  const sx = sc.getContext('2d');
  const grd = sx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grd.addColorStop(0, 'rgba(4,56,59,0.42)');
  grd.addColorStop(1, 'rgba(4,56,59,0)');
  sx.fillStyle = grd;
  sx.fillRect(0, 0, 128, 128);
  const shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.1), shadowMat);
  shadow.rotation.x = -Math.PI / 2 + 0.25;
  shadow.position.y = -1.66;
  scene.add(shadow);

  // ----- Durum: 1 = takılı, 0 = parçalar ayrı -----
  let open = 0, anim = null, token = 0; // open: düğmeyle ya da telefonda kendiliğinden açılma
  let pScroll = 1, need = true;
  const wake = () => { need = true; };
  const moveOpen = (to, ms) => new Promise((res) => {
    if (calm) { open = to; wake(); res(); return; }
    anim = { from: open, to, t0: performance.now(), ms, res };
  });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const label = (isOpen) => {
    if (!btn) return;
    btn.textContent = isOpen ? btn.dataset.close : btn.dataset.open;
  };

  // Telefonda kendiliğinden oynama: açıl, dur, birleş. Düğmeye basılırsa bırakır.
  async function play() {
    const mine = ++token;
    await moveOpen(1, 1100);
    if (mine !== token) return;
    await wait(700);
    if (mine !== token) return;
    await moveOpen(0, 1900);
  }
  let wanted = false;
  btn?.addEventListener('click', () => {
    if (pinned()) { // bilgisayarda düğme, sayfayı modelin ayrık ya da birleşik durduğu yere kaydırır
      const { start: y, travel } = track();
      scrollTo({ top: y + travel * (pScroll > 0.5 ? 0.48 : 0.97), behavior: 'smooth' });
      return;
    }
    token++;
    wanted = !wanted;
    label(wanted);
    moveOpen(wanted ? 1 : 0, wanted ? 1100 : 1700);
  });

  /** Bölümün ekranda sabit kaldığı kaydırma aralığı (piksel). */
  function track() {
    const top = parseFloat(getComputedStyle(frame).top) || 0;
    return { start: section.getBoundingClientRect().top + scrollY - top, travel: section.offsetHeight - frame.offsetHeight };
  }
  function scrollTarget() {
    if (!pinned()) return 1;
    const { start: y, travel } = track();
    const t = clamp01((scrollY - y) / travel);
    // 0.04-0.40 ayrılır, 0.40-0.56 ayrık bekler, 0.56-0.92 birleşir; yukarı kaydırınca aynısı tersten
    return t < 0.5 ? 1 - clamp01((t - 0.04) / 0.36) : clamp01((t - 0.56) / 0.36);
  }
  const progress = () => (pinned() ? pScroll : 1 - open);

  // ----- Fareyle hafif eğim, yatay sürükleyerek çevirme -----
  let drag = null, vel = 0, userRot = 0, aimX = 0, aimY = 0, tiltX = 0, tiltY = 0;
  if (!calm) {
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || !visible) return;
      const r = stage.getBoundingClientRect();
      aimY = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (innerWidth / 2)));
      aimX = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (innerHeight / 2)));
      wake();
    }, { passive: true });
  }
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, x0: e.clientX, on: false }; vel = 0; });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.on) { // sayfayı kaydıran parmak modeli oynatmasın: önce belirgin yatay hareket gerekir
      const dx = Math.abs(e.clientX - drag.x0), dy = Math.abs(e.clientY - drag.y);
      if (dx < 8 || dx < dy * 1.5) return;
      drag.on = true;
      drag.x = e.clientX;
      canvas.setPointerCapture(e.pointerId);
    }
    vel = (e.clientX - drag.x) * 0.008;
    drag.x = e.clientX;
    userRot += vel;
    wake();
  });
  const end = () => { drag = null; wake(); };
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, end);

  // ----- Çizim -----
  function draw() {
    const p = progress(), e = smoothstep(0, 1, p); // konum ve dönüş aynı eğriyle ilerler: dönüş hareketi gölgelemez
    pivot.rotation.set(tiltX, userRot + tiltY, 0);
    group.rotation.set(lerp(0.3, 0.08, e), Math.PI * (0.15 - 0.5 * (1 - e)), lerp(-0.14, 0, e));
    group.position.y = lerp(-0.1, 0.02, e);
    group.scale.setScalar(lerp(0.92, 1.3, e));
    crown.position.y = lerp(0.95, 0.275, smoothstep(0.3, 1, p));
    crown.rotation.y = lerp(0.9, 0, e);
    abutment.position.y = lerp(0.22, 0.18, smoothstep(0, 0.75, p));
    post.position.y = lerp(-0.55, 0.08, smoothstep(0, 0.75, p));
    post.rotation.y = lerp(-1.4, 0, e);
    shadowMat.opacity = lerp(0.35, 1, e);
    renderer.render(scene, camera);
  }
  let W = 0, H = 0;
  function resize() { // yalnızca kutunun ölçüsü gerçekten değişince; hemen yeniden çizilir, yanıp sönmez
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h || (w === W && h === H)) return;
    W = w; H = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  }

  let visible = true, last = performance.now(), raf = 0;
  function loop(now) {
    raf = visible ? requestAnimationFrame(loop) : 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const d = scrollTarget() - pScroll;
    if (Math.abs(d) > 0.0005) { pScroll += d * (1 - Math.exp(-dt / 0.2)); need = true; }
    if (pinned() && wanted !== pScroll < 0.5) { wanted = !wanted; label(wanted); }
    if (anim) {
      const a = anim, x = clamp01((now - a.t0) / a.ms);
      open = lerp(a.from, a.to, easeInOut(x));
      if (x >= 1) { anim = null; a.res(); }
      need = true;
    }
    if (!drag && Math.abs(vel) > 0.0004) { vel *= 0.92; userRot += vel; need = true; }
    const k = 1 - Math.exp(-dt / 0.25), ax = aimX * 0.2 - tiltX, ay = aimY * 0.4 - tiltY;
    if (Math.abs(ax) + Math.abs(ay) > 0.001) { tiltX += ax * k; tiltY += ay * k; need = true; }
    if (!need) return;
    need = false;
    draw();
  }

  stage.appendChild(canvas);
  resize();
  new ResizeObserver(resize).observe(stage);
  canvas.addEventListener('webglcontextlost', () => stage.classList.remove('is-3d')); // fotoğraf geri gelir
  canvas.addEventListener('webglcontextrestored', () => { stage.classList.add('is-3d'); wake(); });
  stage.classList.add('is-3d');
  btn?.classList.add('is-on');

  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
  }).observe(stage);
  if (!calm) {
    let armed = true;
    new IntersectionObserver(([e]) => {
      if (pinned()) return;
      if (e.intersectionRatio >= 0.6 && armed && !wanted) { armed = false; play(); }
      if (!e.isIntersecting) armed = true; // ekrandan tamamen çıkıp dönünce bir kez daha oynar
    }, { threshold: [0, 0.6] }).observe(stage);
  }
  if (location.hostname === 'localhost') window.__implant = { renderer, draw, get p() { return progress(); }, frames: () => renderer.info.render.frame };
}
