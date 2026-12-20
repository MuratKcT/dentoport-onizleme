// DentoPort · etkileşimli 3D implant (ONNO modeli) · All-on-4 / All-on-6, akrilik / zirkon fiyatı
// Sözleşme: .jaw-stage#jaw3d (içinde .jaw-fallback) + .jaw-controls (data-implants / data-material düğmeleri, #jawPrice)
// Tek sahne: kaydırınca parçalar birleşir; malzeme düğmesi kronun rengini değiştirir.
// 3D yalnızca görünür olunca ve cihaz uygunsa yüklenir; değilse sabit çizim kalır, fiyat düğmeleri yine çalışır.

const PRICES = { '4-acryl': 4490, '4-zirconia': 5790, '6-acryl': 5190, '6-zirconia': 6490 };
const state = { implants: '4', material: 'acryl' };
const scenes = []; // 3D hazır olan her sahne: { setConfig }

const stage = document.getElementById('jaw3d');
const controls = document.querySelector('.jaw-controls');
const priceOut = document.getElementById('jawPrice');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

function fmt(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' €';
}

// ---------- Düğmeler ve fiyat (3D olmadan da çalışır) ----------
if (controls) {
  controls.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const key = b.dataset.implants ? 'implants' : b.dataset.material ? 'material' : null;
    if (!key) return;
    const val = b.dataset[key];
    if (state[key] === val) {
      // Seçili All-on düğmesine tekrar basmak da montajı oynatır
      if (key === 'implants') scenes.forEach((s) => s.setConfig({ ...state }, key));
      return;
    }
    state[key] = val;
    b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (priceOut) priceOut.textContent = fmt(PRICES[`${state.implants}-${state.material}`]);
    scenes.forEach((s) => s.setConfig({ ...state }, key));
  });
}

// ---------- 3D uygun mu? ----------
function canRun3D() {
  if (!stage) return false;
  if (navigator.connection && navigator.connection.saveData) return false;
  if (navigator.connection && /2g/.test(navigator.connection.effectiveType || '')) return false;
  if ((navigator.hardwareConcurrency || 4) <= 2) return false;
  if (navigator.deviceMemory && navigator.deviceMemory <= 2) return false;
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

if (canRun3D()) {
  const io = new IntersectionObserver((entries) => {
    if (entries.some((en) => en.isIntersecting)) {
      io.disconnect();
      // Sayfa ve yazı önce gelsin, 3D boşta kalınca yüklensin (LCP ile yarışmasın)
      const go = () => {
        start(stage).catch((err) => console.warn('[jaw3d] 3D yüklenemedi, sabit çizim kalıyor', err));
      };
      const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 2000 }) : setTimeout(go, 300));
      if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });
    }
  }, { rootMargin: '200px' });
  io.observe(stage);
} else if (stage && stage.classList.contains('jaw-stage--single')) {
  stage.hidden = true; // 3B çalışmıyorsa boş kutu kalmasın
}

// Masaüstünde model sütunu sabit kalır (sticky). Sütun ekrandan uzunsa üst boşluk küçülür
// ki model ekranda kalsın.
const jawColumn = stage && stage.closest('.jaw');
function fitSticky() {
  if (!jawColumn) return;
  jawColumn.style.top = '';
  const cs = getComputedStyle(jawColumn);
  if (cs.position !== 'sticky') return;
  const base = parseFloat(cs.top) || 0;
  jawColumn.style.top = Math.min(base, innerHeight - jawColumn.offsetHeight - 12) + 'px';
}
if (jawColumn) {
  addEventListener('resize', fitSticky, { passive: true });
  new ResizeObserver(fitSticky).observe(jawColumn);
  fitSticky();
}


// ---------- Sahne: ONNO implantı (kron + dayanak + vida) ----------
// Kaynak: MuratKcT/lviv-dent-tur · components/three/ImplantModel.tsx + ImplantScene.tsx
// React/R3F'ten düz three.js'e çevrildi; geometri, malzeme ve ışık ayarları aynen korundu.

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

const easeOutExpo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -9 * x));
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, t) => a + (b - a) * t;

async function start(stage) {
  const THREE = await import('three');
  const full = !(matchMedia('(pointer: coarse)').matches && (navigator.hardwareConcurrency || 4) <= 4);

  const renderer = new THREE.WebGLRenderer({ antialias: full, alpha: true, stencil: false });
  renderer.setPixelRatio(full ? Math.min(devicePixelRatio || 1, 1.85) : 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // Gerçek gölge: kron vidanın üstüne, implant zemine gölge düşürür (yumuşak kenarlı)
  renderer.shadowMap.enabled = full; // zayıf telefonda gerçek gölge kapalı; yumuşak zemin lekesi yeter
  renderer.shadowMap.type = THREE.VSMShadowMap; // bulanık, yumuşak kenarlı gölge
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.touchAction = 'pan-y'; // dikey kaydırma sayfayı kaydırır, yatay sürükleme modeli çevirir
  stage.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 30);
  camera.position.set(0, 0, 7);

  // ----- Işıklar (ONNO ile aynı; turkuaz DentoPort tonuna çekildi) -----
  // Ortam ışığı az, ana ışık güçlü: bir yan aydınlık, öbür yan gölgede kalır (hacim hissi)
  scene.add(new THREE.AmbientLight(0xffffff, full ? 0.26 : 0.34));
  const key = new THREE.DirectionalLight(0xffffff, full ? 2.1 : 2.2);
  key.position.set(-3.4, 5, 3); // ışık soldan: modelin sağ yanı gölgede
  scene.add(key);
  // Zemin gölgesi: soldan ~80° gelen zayıf ışık; gölge sağa hafif uzar, gölge alanının içinde kalır, çok yumuşak kenarlı
  const sun = new THREE.DirectionalLight(0xffffff, 0.35);
  sun.position.set(-1.25, 6.6, 0.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(512, 512);
  Object.assign(sun.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 2, far: 18 });
  sun.shadow.radius = 40;
  sun.shadow.blurSamples = 25;
  sun.shadow.bias = -0.002;
  scene.add(sun);
  const teal = new THREE.PointLight(0x22c7c0, 11, 12, 2);
  teal.position.set(3.2, 0, -2.4);
  scene.add(teal);
  const fill = new THREE.PointLight(0xf0f4f6, 7, 10, 2);
  fill.position.set(-2.6, 0, 2.2);
  scene.add(fill);

  // ----- Stüdyo yansımaları: ışık panellerinden bir kez pişirilen ortam -----
  const envScene = new THREE.Scene();
  const panel = (w, h, pos, color, intensity, ring = false) => {
    const geo = ring ? new THREE.RingGeometry(0.42, 0.5, 48) : new THREE.PlaneGeometry(1, 1);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide, toneMapped: false,
    }));
    m.scale.set(w, h, 1);
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    envScene.add(m);
  };
  panel(8, 3, [0, 3.4, 2], 0xffffff, 3.2);
  panel(3, 11, [-4, 0, 1], 0x9fe6e2, 1.5);
  if (full) {
    panel(3, 11, [4, 0, 1], 0xf2f4f5, 2.2);
    panel(5, 5, [0, -3, -3], 0x54707c, 1.6, true);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0).texture;
  pmrem.dispose();

  // ----- Parçalar -----
  const radial = full ? 48 : 24;
  const crownGeo = buildCrownGeometry(THREE, radial, full ? 22 : 12);
  const postGeo = new THREE.LatheGeometry(postProfile(THREE, full ? 8 : 5), radial);
  postGeo.computeVertexNormals();
  closeLatheSeam(postGeo, radial);
  const abutGeo = new THREE.CylinderGeometry(0.2, 0.285, 0.2, radial, 1);

  // Kron malzemesi: zirkonyum = ONNO'nun porseleni; akrilik = biraz daha sıcak ve mat
  const MAT = {
    zirconia: { color: new THREE.Color(0xf5f4ef), roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.09, sheen: 0.4 },
    acryl: { color: new THREE.Color(0xf2ece1), roughness: 0.26, clearcoat: 0.8, clearcoatRoughness: 0.12, sheen: 0.25 },
  };
  const m0 = MAT[state.material];
  const ceramic = new THREE.MeshPhysicalMaterial({
    color: m0.color.clone(), roughness: m0.roughness, metalness: 0, clearcoat: m0.clearcoat,
    clearcoatRoughness: m0.clearcoatRoughness, reflectivity: 0.42, sheen: m0.sheen, sheenColor: new THREE.Color(0xe6ded2),
  });

  const pivot = new THREE.Group(); // kullanıcının çevirdiği kat
  const group = new THREE.Group(); // ONNO'nun montaj hareketi
  pivot.add(group);
  scene.add(pivot);
  const crown = new THREE.Mesh(crownGeo, ceramic);
  const abutment = new THREE.Mesh(abutGeo, new THREE.MeshStandardMaterial({ color: 0x93a0a4, roughness: 0.4, metalness: 0.84 }));
  const post = new THREE.Mesh(postGeo, new THREE.MeshStandardMaterial({ color: 0xa5b1b6, roughness: 0.34, metalness: 0.86 }));
  group.add(crown, abutment, post);
  for (const m of [crown, abutment, post]) m.castShadow = true;

  // ----- Yumuşak zemin gölgesi (açık zeminde havada asılı durmasın) -----
  const sc = document.createElement('canvas');
  sc.width = sc.height = 128;
  const sx = sc.getContext('2d');
  const grd = sx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grd.addColorStop(0, 'rgba(15,42,46,0.16)');
  grd.addColorStop(1, 'rgba(15,42,46,0)');
  sx.fillStyle = grd;
  sx.fillRect(0, 0, 128, 128);
  const shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.1), shadowMat);
  shadow.rotation.x = -Math.PI / 2 + 0.25;
  shadow.position.y = -1.75;
  scene.add(shadow);
  // Işığın düşürdüğü gölgeyi yakalayan görünmez zemin
  // Gölge, implantın altından dışa doğru yumuşakça söner: tuvalin kenarına varıp düz bir çizgiyle kesilmez
  const groundMat = new THREE.ShadowMaterial({ color: 0x0f2a2e, opacity: 0.32 });
  groundMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'varying vec2 vGp;\nvoid main() {\n  vGp = position.xy;');
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'varying vec2 vGp;\nvoid main() {')
      .replace('gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );',
        'gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) * ( 1.0 - smoothstep( 0.45, 1.15, length( vGp ) ) ) );');
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.72;
  ground.receiveShadow = true;
  scene.add(ground);

  // ----- Kamera -----
  const camLook = new THREE.Vector3(0, 0, 0);

  // ----- Montaj ilerlemesi (ONNO gibi): sayfa kaydırıldıkça parçalar birleşir -----
  // 0 = parçalar ayrık, 1 = takılı. Masaüstünde model sütunu sabit kalır (sticky),
  // telefonda model ekranın üst kısmına yaklaştıkça birleşir.
  const jawCol = stage.closest('.jaw') || stage;
  function scrollTarget() {
    if (reduceMotion) return 1;
    const cs = getComputedStyle(jawCol);
    if (cs.position === 'sticky') {
      // Sütun, kendi ızgara alanının sonuna kadar sabit kalır; ilerleme bu yol boyunca 0 → 1
      const wr = jawCol.parentElement.getBoundingClientRect();
      const top = parseFloat(cs.top) || 0;
      const range = Math.max(200, wr.height - jawCol.offsetHeight);
      return clamp01((top - wr.top) / range);
    }
    const vh = innerHeight, r = stage.getBoundingClientRect();
    return clamp01((vh * 0.95 - r.top) / (vh * 0.83));
  }
  let pScroll = scrollTarget(); // yumuşatılmış kaydırma değeri (ONNO'daki "scrub")
  let p = pScroll;

  // Malzeme düğmesine basınca kısa ayrılma: p, (1 - dip) değerini geçemez
  let dip = 0, dipAnim = null;
  const animateDip = (to, ms) => {
    if (reduceMotion) { dip = to; return Promise.resolve(); }
    return new Promise((res) => { dipAnim = { from: dip, to, t0: performance.now(), ms, res }; });
  };
  let busy = Promise.resolve();

  function setMaterial(name, ms = 700) {
    const m = MAT[name];
    const c0 = ceramic.color.clone(), r0 = ceramic.roughness, cc0 = ceramic.clearcoat, cr0 = ceramic.clearcoatRoughness, s0 = ceramic.sheen;
    if (reduceMotion) ms = 0;
    const t0 = performance.now();
    return new Promise((res) => {
      const step = () => {
        const x = ms ? easeInOut(clamp01((performance.now() - t0) / ms)) : 1;
        ceramic.color.copy(c0).lerp(m.color, x);
        ceramic.roughness = lerp(r0, m.roughness, x);
        ceramic.clearcoat = lerp(cc0, m.clearcoat, x);
        ceramic.clearcoatRoughness = lerp(cr0, m.clearcoatRoughness, x);
        ceramic.sheen = lerp(s0, m.sheen, x);
        if (x < 1) requestAnimationFrame(step); else res();
      };
      step();
    });
  }

  scenes.push({
    setConfig(cfg, changed) {
      if (changed !== 'material') return; // All-on-4/6 yalnızca fiyatı değiştirir
      busy = busy.then(async () => {
        // Kron kalkar, malzemesi değişir, yerine oturur
        await animateDip(0.85, 450);
        await setMaterial(cfg.material);
        await animateDip(0, 1100);
      }).catch((err) => console.warn('[jaw3d]', err));
    },
  });

  // ----- Fare: imleci takip eden hafif eğim + sürükleyerek çevirme -----
  let dragging = false, lastX = 0, vel = 0, idleUntil = 0, spin = 0, userRot = 0;
  let aimX = 0, aimY = 0, tiltX = 0, tiltY = 0;
  if (!reduceMotion) {
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const r = stage.getBoundingClientRect();
      aimY = THREE.MathUtils.clamp((e.clientX - (r.left + r.width / 2)) / (innerWidth / 2), -1, 1);
      aimX = THREE.MathUtils.clamp((e.clientY - (r.top + r.height / 2)) / (innerHeight / 2), -1, 1);
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => { aimX = aimY = 0; });
  }
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; lastX = e.clientX; vel = 0;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    vel = dx * 0.008;
    userRot += vel;
    idleUntil = performance.now() + 3000;
  });
  const end = () => { dragging = false; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  // ----- Boyut -----
  let scale = 1.05;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    scale = w < 360 ? 0.92 : 1.05;
  }
  const ro = new ResizeObserver(resize);
  ro.observe(stage); ro.observe(canvas);
  resize();

  // ----- Döngü: yalnızca görünürken çizer -----
  let visible = true;
  new IntersectionObserver((en) => { visible = en.some((x) => x.isIntersecting); }).observe(stage);
  const clock0 = performance.now();
  let last = clock0;
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!visible || document.hidden) return;

    // Kaydırma → ilerleme (yumuşak takip), düğme animasyonu → geçici ayrılma
    pScroll += (scrollTarget() - pScroll) * (1 - Math.exp(-dt / 0.2));
    if (dipAnim) {
      const x = clamp01((now - dipAnim.t0) / dipAnim.ms);
      dip = lerp(dipAnim.from, dipAnim.to, easeInOut(x));
      if (x >= 1) { const r = dipAnim.res; dipAnim = null; r(); }
    }
    p = Math.min(pScroll, 1 - dip);

    const t = reduceMotion ? 0 : (now - clock0) / 1000;
    const e = easeOutExpo(p);

    if (!dragging) {
      vel *= 0.92;
      userRot += vel;
      if (!reduceMotion && now > idleUntil) spin += dt * 0.16;
    }
    const k = 1 - Math.exp(-dt / 0.25);
    tiltX += (aimX * 0.22 - tiltX) * k;
    tiltY += (aimY * 0.45 - tiltY) * k;
    pivot.rotation.y = userRot + tiltY;
    pivot.rotation.x = tiltX;

    // ONNO'nun montaj hareketi
    group.rotation.y = p * Math.PI * 2.15 + spin;
    group.rotation.x = lerp(0.34, 0.06, e) + Math.sin(t * 0.4) * 0.025;
    group.rotation.z = lerp(-0.16, 0, e);
    group.position.y = lerp(-0.12, 0.06, e);
    group.scale.setScalar(scale * lerp(0.9, 1.06, e));
    crown.position.y = lerp(0.275 + 0.775, 0.275, easeOutExpo(clamp01(p * 1.35)));
    crown.rotation.y = lerp(0.9, 0, e);
    abutment.position.y = lerp(0.18 + 0.32, 0.18, easeOutExpo(clamp01(p * 1.15)));
    post.position.y = lerp(0.08 - 0.93, 0.08, easeOutExpo(clamp01(p * 1.05)));
    post.rotation.y = lerp(-1.4, 0, e);
    shadowMat.opacity = lerp(0.35, 1, e);
    camera.lookAt(camLook);

    renderer.render(scene, camera);
  }
  requestAnimationFrame(loop);
  stage.classList.add('is-3d');
  if (new URLSearchParams(location.search).has('jawdebug')) window.__jaw = { pivot, group, camera, get p() { return p; } };
}
