// The JOVAN film: one brass ring becomes a shop, the shop fills, an order is
// stamped paid, and the camera lifts to show the whole market built in a ring.
// The picture is a pure function of progress p (0 to 1), so scrolling back
// plays it backwards and any frame can be rendered as a still.
import * as T from './three.film.min.js';
import * as P from './props.js';

const { HEX, mat, plaster, wood, brass, mesh, box } = P;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p, a, b) => clamp((p - a) / (b - a));
const outCubic = (t) => 1 - (1 - t) ** 3;
const inOut = (t) => (t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const outBack = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const mix = (a, b, t) => a + (b - a) * t;

const RING = { x: 0, y: 1.78, r: 1.25 };
const WALL = { w: 7.6, h: 4.5 };

// p, camera position, look-at, horizontal frame shift, vertical frame shift (phones)
const SHOTS = [
  [0.00, [0.5, 1.6, 8.1], [0, 1.82, 0], .215, .15],
  [0.09, [0.2, 1.65, 7.8], [0, 1.82, 0], .215, .15],
  [0.20, [-1.5, 1.8, 7.0], [0, 1.8, 0], .2, .15],
  [0.28, [-4.2, 1.3, 10.2], [0, 2.15, 0], .16, .14],
  [0.37, [-1.6, 1.6, 14.2], [0, 2.35, 0], .17, .12],
  [0.44, [1.4, 1.95, 13.6], [0, 2.35, 0], .17, .12],
  [0.49, [0.1, 1.8, 5.2], [0, 1.78, -2], .06, .04],
  [0.54, [0, 1.76, -.15], [0, 1.68, -5], .1, .1],
  [0.62, [0.15, 1.78, -.4], [0, 1.62, -5], .16, .15],
  [0.68, [0.3, 1.62, -.5], [.05, 1.38, -3.1], .2, .16],
  [0.74, [0.12, 1.55, -.25], [-.05, 1.42, -3.1], .215, .15],
  [0.82, [0.02, 1.52, -.4], [-.05, 1.42, -3.1], .215, .15],
  [0.86, [0, 1.76, 1.6], [0, 1.78, -2], .04, .04],
  [0.91, [0, 3.6, 13], [0, 2.0, 2], 0, 0],
  [1.00, [0, 16.5, 38], [0, 0, 11.2], 0, -.04]
];

function hermite(keys, p, pick) {
  let i = 0;
  while (i < keys.length - 2 && p > keys[i + 1][0]) i++;
  const k0 = keys[i], k1 = keys[i + 1], h = k1[0] - k0[0], t = clamp((p - k0[0]) / h);
  const slope = (j) => {
    if (j <= 0 || j >= keys.length - 1) return 0;
    const a = (pick(keys[j]) - pick(keys[j - 1])) / (keys[j][0] - keys[j - 1][0]);
    const b = (pick(keys[j + 1]) - pick(keys[j])) / (keys[j + 1][0] - keys[j][0]);
    return a * b <= 0 ? 0 : 2 * a * b / (a + b); // monotone, never overshoots into a wall
  };
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * pick(k0) + (t3 - 2 * t2 + t) * h * slope(i) + (-2 * t3 + 3 * t2) * pick(k1) + (t3 - t2) * h * slope(i + 1);
}

/* ── The wall is cut into planks that share one round opening ───────── */
function plankShapes(x0, x1) {
  const { y: cy, r } = RING, top = WALL.h, N = 14;
  const yAt = (x) => Math.sqrt(Math.max(0, r * r - x * x));
  if (x1 <= -r || x0 >= r) {
    const s = new T.Shape(); s.moveTo(x0, 0); s.lineTo(x1, 0); s.lineTo(x1, top); s.lineTo(x0, top); s.closePath();
    return [s];
  }
  const xs = Array.from({ length: N + 1 }, (_, i) => mix(x0, x1, i / N));
  const low = new T.Shape(); low.moveTo(x0, 0); low.lineTo(x1, 0);
  [...xs].reverse().forEach((x) => low.lineTo(x, cy - yAt(x))); low.closePath();
  const high = new T.Shape(); high.moveTo(x0, top);
  xs.forEach((x) => high.lineTo(x, cy + yAt(x))); high.lineTo(x1, top); high.closePath();
  return [low, high];
}

export async function createFilm(canvasEl, { quality = 'high' } = {}) {
  await Promise.all([
    document.fonts?.load('600 100px Fraunces', 'JOVAN'), document.fonts?.load('500 40px "DM Sans"', 'Order ₦'),
    document.fonts?.load('700 40px "DM Sans"', 'PAID ₦')
  ].map((x) => Promise.resolve(x).catch(() => null)));

  const high = quality === 'high';
  const renderer = new T.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;

  const scene = new T.Scene();
  // The night is left open (transparent), so the page's own colour is the sky.
  renderer.setClearColor(0x000000, 0);
  scene.fog = new T.FogExp2(HEX.night, .034);
  const camera = new T.PerspectiveCamera(35, 1, .05, 120);

  /* A small studio of light cards so the brass has something to reflect. */
  {
    const studio = new T.Scene();
    studio.background = new T.Color('#0b0807');
    const card = (w, h, c, i, pos) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide }));
      m.position.set(...pos); m.lookAt(0, 0, 0); studio.add(m);
    };
    card(5, 3, '#ffd9a6', 5, [-5, 5, 4]); card(1.4, 7, '#ff9d73', 4, [6, 1, 2]);
    card(8, 1, '#ffe8c8', 3, [0, 7, -3]); card(9, 3, '#4a2c1e', 1, [0, -5, 2]); card(1, 5, '#fff0d8', 4, [-6, 0, -4]);
    const pm = new T.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(studio, .03).texture;
    scene.environmentIntensity = .42;
    pm.dispose();
  }

  /* ── Light ── */
  const hemi = new T.HemisphereLight('#ffdcb8', '#1a100b', .5);
  const key = new T.DirectionalLight('#ffd2a0', 2.6);
  key.position.set(-5.5, 9, 9); key.target.position.set(0, 1, 0);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(high ? 2048 : 1024);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -5, near: 1, far: 30 });
  key.shadow.bias = -.0006; key.shadow.normalBias = .03; key.shadow.radius = 4;
  const rim = new T.DirectionalLight('#ff8f5e', 1.1); rim.position.set(7, 4, -5);
  const inside = new T.PointLight('#ffc27d', 0, 12, 1.5); inside.position.set(0, 3.5, -2.3);
  const market = new T.PointLight('#ffb870', 0, 46, 1.1); market.position.set(0, 7, 13);
  const doorway = new T.PointLight('#ffc27d', 0, 9, 1.7); doorway.position.set(0, 3.9, 1.7);
  scene.add(hemi, key, key.target, rim, inside, market, doorway);

  /* ── Ground ── */
  const ground = mesh(new T.CircleGeometry(80, 64), new T.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0 })); // only its shadows are kept
  ground.rotation.x = -Math.PI / 2; ground.castShadow = false; scene.add(ground);

  const glowMap = P.glowTexture();
  const glow = (size, x, y, z, color = '#ffc98a') => {
    const s = new T.Sprite(new T.SpriteMaterial({ map: glowMap, color, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    s.scale.setScalar(size); s.position.set(x, y, z); return s;
  };

  /* ── The mark: the market ring, with the logo (MARK_PATH in js/logo.js) inside ── */
  const ringG = new T.Group(); ringG.position.set(RING.x, RING.y, .1);
  const ringMain = mesh(new T.TorusGeometry(RING.r, .075, high ? 28 : 18, high ? 160 : 96), brass());
  const ringThin = mesh(new T.TorusGeometry(RING.r - .15, .012, 10, 128), brass({ roughness: .35 }));
  const ticks = new T.Group();
  for (let i = 0; i < 48; i++) {
    const big = i % 12 === 0, a = i / 48 * Math.PI * 2;
    const t = mesh(new T.BoxGeometry(big ? .02 : .008, big ? .13 : .06, .012), big ? mat(HEX.coral, { emissive: HEX.coral, emissiveIntensity: .35 }) : brass());
    t.position.set(Math.cos(a) * (RING.r + .2), Math.sin(a) * (RING.r + .2), 0); t.rotation.z = a - Math.PI / 2; ticks.add(t);
  }
  ringG.add(ringMain, ringThin, ticks);
  const S = .0545; // one logo unit; the mark is drawn on a 32 by 32 grid
  const lx = (x) => (x - 16) * S, ly = (y) => (16 - y) * S;
  const barMat = mat(HEX.coral, { roughness: .45, emissive: HEX.coral, emissiveIntensity: .12 });
  const bar = mesh(new T.CapsuleGeometry(.07, 1.5, 10, 24), barMat); bar.rotation.z = Math.PI / 2;
  const jPath = new T.CurvePath();
  const v = (x, y) => new T.Vector3(lx(x), ly(y), 0);
  const JX = 15.5, JY = 17.5, JR = 10.5, TOP = 3, PEN = 2 * S, bow = JR * .5523;
  jPath.add(new T.LineCurve3(v(JX + JR, TOP), v(JX + JR, JY)));
  jPath.add(new T.CubicBezierCurve3(v(JX + JR, JY), v(JX + JR, JY + bow), v(JX + bow, JY + JR), v(JX, JY + JR)));
  jPath.add(new T.CubicBezierCurve3(v(JX, JY + JR), v(JX - bow, JY + JR), v(JX - JR, JY + bow), v(JX - JR, JY)));
  const jMat = mat('#f7eddd', { roughness: .32 });
  const jay = new T.Group();
  jay.add(mesh(new T.TubeGeometry(jPath, 120, PEN, 24), jMat), ...[[JX + JR, TOP], [JX - JR, JY]].map(([x, y]) => mesh(new T.CylinderGeometry(PEN, PEN, .012, 24), jMat, lx(x), ly(y), 0)));
  const dot = mesh(new T.SphereGeometry(4.6 * S, 36, 26), mat(HEX.coral, { roughness: .34, emissive: '#ffb65c', emissiveIntensity: .1 }));
  const dotGlow = glow(2.6, 0, 0, 0);
  scene.add(ringG, bar, jay, dot, dotGlow);

  /* ── Chat bubbles, tangled round the ring, then swept through it ── */
  const bubbles = [
    ['How much is this?', {}, [-1.42, 2.72, .7], 1.3], ['Is it still available?', { mine: true }, [1.4, 2.62, .45], 1.35],
    ['Resend the details.', {}, [-1.4, .98, .95], 1.3], ['I have sent it, check your account.', { receipt: true }, [1.22, .92, 1.0], 1.2]
  ].map(([text, o, at, w], i) => {
    const hRatio = o.receipt ? 420 / 768 : 230 / 768;
    const m = new T.Mesh(new T.PlaneGeometry(w, w * hRatio), new T.MeshBasicMaterial({ map: P.bubbleTexture(text, o), transparent: true, depthWrite: false, toneMapped: false }));
    m.position.set(...at); m.renderOrder = 5 + i; scene.add(m);
    return { m, at, i };
  });

  /* ── Shopfront ── */
  const shop = new T.Group(); scene.add(shop);
  const wallMat = plaster("#80523f"), wallAlt = plaster("#774a38");
  const PL = 16, planks = [];
  for (let i = 0; i < PL; i++) {
    const x0 = -WALL.w / 2 + i * WALL.w / PL, x1 = x0 + WALL.w / PL - .012;
    const geo = new T.ExtrudeGeometry(plankShapes(x0, x1), { depth: .16, bevelEnabled: true, bevelSize: .008, bevelThickness: .01, bevelSegments: 2 });
    const m = mesh(geo, i % 2 ? wallMat : wallAlt, 0, 0, -.1);
    m.userData.d = Math.abs((i + .5) / PL - .5) * 2; planks.push(m); shop.add(m);
  }
  const cornice = box(WALL.w + .3, .2, .5, wood(), 0, WALL.h + .08, 0, .03);
  const skirting = box(WALL.w + .1, .28, .3, mat('#3b2417'), 0, .14, .02, .02);
  shop.add(cornice, skirting);

  // Awning: eleven stripes unroll from the coral bar of the logo.
  const awning = new T.Group(); awning.position.set(0, 3.42, .12); awning.rotation.x = .52; shop.add(awning);
  const AW = 7.3, AN = 13, stripes = [];
  for (let i = 0; i < AN; i++) {
    const w = AW / AN, c = mat(i % 2 ? '#f3e6d3' : HEX.coral, { roughness: .95, side: T.DoubleSide });
    const g = new T.Group(); g.position.x = -AW / 2 + w * (i + .5);
    const sheet = mesh(new T.BoxGeometry(w - .004, .02, 1.35), c, 0, 0, .675);
    const lip = mesh(new T.CylinderGeometry(w / 2 - .003, w / 2 - .003, .02, 24, 1, false, -Math.PI / 2, Math.PI), c, 0, -.02, 1.35);
    lip.rotation.x = Math.PI / 2 - .52;
    g.add(sheet, lip); stripes.push({ g, d: Math.abs(i / (AN - 1) - .5) * 2 }); awning.add(g);
  }

  const sign = new T.Group(); sign.position.set(0, 4.06, .22);
  sign.add(box(2.5, .64, .1, mat('#241a16'), 0, 0, 0, .03));
  const face = mesh(new T.PlaneGeometry(2.42, .58), mat('#ffffff', { map: P.signTexture(), roughness: .6, emissive: '#ffffff', emissiveIntensity: 0 }), 0, 0, .056);
  face.material.emissiveMap = face.material.map; sign.add(face); shop.add(sign);

  // Door, right of the ring
  const door = new T.Group(); door.position.set(2.02, 0, .1);
  door.add(box(1.24, 2.5, .08, mat('#241a16'), .55, 1.25, 0, .02));
  const leaf = new T.Group(); leaf.position.set(0, 0, .06);
  leaf.add(box(1.04, 2.34, .07, mat(HEX.forest, { roughness: .5 }), .55, 1.2, 0, .02));
  const pane = mesh(new T.PlaneGeometry(.72, .95), mat('#ffcf94', { emissive: '#ffb765', emissiveIntensity: 0 }), .55, 1.68, .04);
  leaf.add(pane, box(.72, .035, .03, mat(HEX.forest), .55, 1.68, .05, .005), box(.035, .95, .03, mat(HEX.forest), .55, 1.68, .05, .005),
    box(.72, .6, .02, mat('#28513d'), .55, .62, .04, .01), mesh(new T.SphereGeometry(.045, 20, 16), brass(), .96, 1.12, .08));
  door.add(leaf); shop.add(door);

  // Left of the ring: planter bench and crates
  const front = new T.Group(); shop.add(front);
  const bench = box(1.5, .1, .42, wood(), -2.65, .5, .55, .02);
  front.add(bench, box(.08, .5, .36, wood(), -3.25, .25, .55), box(.08, .5, .36, wood(), -2.05, .25, .55));
  const pl1 = P.plant(); pl1.position.set(-3.05, .55, .55); pl1.scale.setScalar(1.35);
  const pl2 = P.vase('#d7aa5b'); pl2.position.set(-2.55, .55, .56);
  const pl3 = P.basket(); pl3.position.set(-2.17, .55, .55);
  const pl4 = P.plant(); pl4.position.set(3.55, 0, .7); pl4.scale.setScalar(2.1);
  front.add(pl1, pl2, pl3, pl4);
  const lampL = glow(1.5, -1.5, 4.66, .55), lampR = glow(1.5, 1.5, 4.66, .55);
  [-1.5, 1.5].forEach((x) => {
    const bulb = mesh(new T.SphereGeometry(.07, 16, 12), new T.MeshBasicMaterial({ color: '#ffe0b0' }), x, 4.6, .55);
    bulb.castShadow = false;
    const arm = box(.03, .03, .5, brass(), x, 4.72, .3, .005);
    const shade = mesh(new T.CylinderGeometry(.05, .16, .13, 24, 1, true), brass({ side: T.DoubleSide }), x, 4.67, .55);
    front.add(bulb, arm, shade);
  });
  front.add(lampL, lampR);

  /* ── Inside ── */
  const room = new T.Group(); scene.add(room);
  const RZ = -5.3;
  const backWall = box(7.4, 4.3, .12, plaster("#6a4a3a"), 0, 2.15, RZ, .01);
  const floor = box(7.4, .04, 5.3, wood({ color: '#b08a70' }), 0, .02, RZ / 2, .005);
  const ceil = box(7.5, .1, 5.4, mat('#2b1b13'), 0, 4.32, RZ / 2 - .05, .01);
  const sideL = box(.12, 4.3, 5.2, plaster("#573b2e"), -3.7, 2.15, RZ / 2, .01), sideR = sideL.clone(); sideR.position.x = 3.7;
  room.add(backWall, floor, ceil, sideL, sideR);
  [[backWall, .4], [sideL, .4], [floor, .5]].forEach(([m, see]) => { m.material.userData.see = see; });
  const shelfY = [.78, 1.6, 2.42], SZ = RZ + .42;
  const shelves = shelfY.map((y) => { const s = box(5.9, .06, .56, wood(), 0, y - .03, SZ, .012); room.add(s); return s; });
  [-2.95, -.98, .98, 2.95].forEach((x) => room.add(box(.06, 2.9, .5, wood(), x, 1.45, SZ - .02, .01)));
  // Soft strip of light under each shelf
  const stripMat = new T.MeshBasicMaterial({ color: '#000000' });
  shelfY.forEach((y) => { const s = new T.Mesh(new T.BoxGeometry(5.7, .012, .02), stripMat); s.position.set(0, y - .068, SZ + .24); room.add(s); });

  const cl = { a: P.cloth.rings(), b: P.cloth.diamonds(), c: P.cloth.leaves(), d: P.cloth.adire() };
  const stock = [
    // shelf, x, object, scale
    [0, -2.5, P.clothRolls(cl.a, cl.b, cl.c), 1.15], [0, -1.7, P.basket(), 1.25], [0, -.62, P.folded([cl.b, cl.c, cl.a, cl.d]), 1.2], [0, .2, P.vase('#e6d3b4'), .98], [0, .62, P.vase(HEX.clay), .82],
    [0, 1.42, P.speaker(HEX.coral), 1.2], [0, 2.1, P.jar('#d7aa5b'), 1.25], [0, 2.52, P.bottle('#8c2f12'), 1.12],
    [1, -2.55, P.bottle('#a8380f'), 1.15], [1, -2.24, P.bottle('#c98a16'), 1.15], [1, -1.9, P.bottle('#8c2f12'), 1.0], [1, -1.42, P.bowls(HEX.coral, '#f0dcbc'), 1.2],
    [1, -.6, P.mug('#e8d8bf'), 1.25], [1, -.27, P.mug(HEX.coral), 1.25], [1, .52, null, 1], [1, 1.45, P.plant(), .85], [1, 1.95, P.jar(HEX.forest), 1.2], [1, 2.4, P.folded([cl.d, cl.a, cl.c]), 1.02],
    [2, -2.45, P.vase(HEX.forest), 1.05], [2, -2.05, P.vase('#d8b27a'), .8], [2, -1.45, P.folded([cl.c, cl.d, cl.b]), 1.1], [2, -.55, P.basket(), 1.1], [2, .05, P.jar(HEX.coral), 1.15], [2, .45, P.jar('#e8d8bf'), 1.15],
    [2, 1.5, P.clothRolls(cl.d, cl.c, cl.b), 1.1], [2, 2.3, P.speaker('#2d4e6b'), 1.05]
  ];
  const tote = P.tote();
  const items = [];
  stock.forEach(([s, x, obj, k], i) => {
    const o = obj || tote;
    const base = { x, y: shelfY[s], z: SZ + .03 };
    o.scale.setScalar(k * (obj ? 1 : .98)); o.position.set(base.x, base.y, base.z); o.rotation.y += ((i * 37) % 10 - 5) * .035;
    scene.add(o);
    items.push({ o, base, k: o.scale.x, r: o.rotation.y, d: ((i * 7) % stock.length) / stock.length, hero: !obj });
  });

  /* ── Counter, printer, slip, stamp ── */
  const desk = new T.Group(); scene.add(desk);
  const DZ = -3.1, DY = .92;
  desk.add(box(3.7, .08, .82, wood({ color: "#cdbcae" }), 0, DY - .04, DZ, .02), box(3.5, DY - .1, .7, mat("#54382b", { roughness: .7 }), 0, (DY - .1) / 2, DZ, .02));
  for (let i = -5; i <= 5; i++) desk.add(box(.03, DY - .16, .02, brass({ roughness: .45 }), i * .32, (DY - .1) / 2, DZ + .36, .004));
  const printer = new T.Group(); printer.position.set(.12, DY, DZ + .02);
  const pm = mat('#2b201a', { roughness: .4 });
  printer.add(box(.92, .16, .16, pm, 0, .08, -.1, .03), box(.92, .16, .16, pm, 0, .08, .1, .03), box(.06, .16, .2, pm, -.43, .08, 0, .01), box(.06, .16, .2, pm, .43, .08, 0, .01),
    box(.8, .012, .012, brass(), 0, .162, .03, .003));
  const led = mesh(new T.SphereGeometry(.013, 10, 8), new T.MeshBasicMaterial({ color: '#6fb894' }), .38, .09, .182); printer.add(led);
  desk.add(printer);
  const pc1 = P.parcel(.46, .3, .34); pc1.position.set(-1.35, DY, DZ - .04); pc1.rotation.y = .2;
  const pc2 = P.parcel(.32, .2, .26); pc2.position.set(-1.33, DY + .3, DZ - .03); pc2.rotation.y = -.16;
  const pc3 = P.plant(); pc3.position.set(1.5, DY, DZ - .06);
  desk.add(pc1, pc2, pc3);

  const SW = .66, SH = .99;
  const slipGeo = new T.PlaneGeometry(SW, SH, 1, 24); slipGeo.translate(0, SH / 2, 0);
  { const a = slipGeo.attributes.position; for (let i = 0; i < a.count; i++) { const y = a.getY(i); a.setZ(i, -.1 * y * y); } slipGeo.computeVertexNormals(); }
  const texOpen = P.slipTexture(false), texPaid = P.slipTexture(true);
  const slip = mesh(slipGeo, mat('#ffffff', { map: texOpen, roughness: .9, side: T.DoubleSide, emissive: '#ffffff', emissiveMap: texOpen, emissiveIntensity: .16 }));
  scene.add(slip);
  const stamp = P.stampTool(); scene.add(stamp);

  /* ── The market: fifteen more shops, standing in a ring ── */
  const town = new T.Group(); scene.add(town);
  const R = 13.2, CZ = 13.2, COUNT = 17, neighbours = [];
  const tones = [['#e07a55', '#6e3524'], ['#d7aa5b', '#4b3324'], ['#5f9a7c', '#2c4a3a'], ['#c65f43', '#5b2d1f'], ['#f0dcbc', '#7d3d28'], ['#6f97b5', '#2a3d4d'], ['#d7aa5b', '#6e3524'], ['#e07a55', '#3f2a20']];
  const shared = {
    body: new T.RoundedBoxGeometry(4.1, 3.4, 2.6, 2, .05), roof: new T.BoxGeometry(4.4, .16, 2.9), sheet: new T.BoxGeometry(.4, .03, 1.15),
    win: new T.PlaneGeometry(1.7, 1.25), round: new T.CircleGeometry(.72, 40), door: new T.PlaneGeometry(.8, 1.9), board: new T.BoxGeometry(1.7, .38, .08), crate: new T.BoxGeometry(.55, .4, .45)
  };
  for (let i = 1; i < COUNT; i++) {
    const a = i / COUNT * Math.PI * 2;                       // 0 is JOVAN's own shop
    if (Math.abs(a - Math.PI) < .62) continue;                 // the way in
    const [c1, c2] = tones[i % tones.length];
    const g = new T.Group();
    g.position.set(Math.sin(a) * R, 0, CZ - Math.cos(a) * R); g.rotation.y = -a;
    const tall = 1 + ((i * 5) % 4) * .07;
    const body = mesh(shared.body, plaster(c2), 0, 1.7 * tall, -1.3); body.scale.y = tall;
    const roof = mesh(shared.roof, mat('#2b1b13'), 0, 3.4 * tall + .06, -1.3);
    const lit = new T.MeshStandardMaterial({ color: '#1b120d', emissive: "#ff9d45", emissiveIntensity: 0, roughness: .5 });
    const win = new T.Mesh(i % 3 ? shared.win : shared.round, lit); win.position.set(-.75, 1.5, .02);
    const dr = new T.Mesh(shared.door, lit); dr.position.set(1.1, .98, .02);
    const aw = new T.Group(); aw.position.set(0, 2.62, 0); aw.rotation.x = .5;
    for (let k = 0; k < 10; k++) aw.add(mesh(shared.sheet, mat(k % 2 ? '#efe1cc' : c1, { roughness: .95 }), -1.8 + k * .4, 0, .56));
    const board = mesh(shared.board, mat('#241a16', { emissive: '#d7aa5b', emissiveIntensity: .05 }), 0, 3.0, .05);
    const halo = glow(6, 0, 1.6, .7);
    g.add(body, roof, win, dr, aw, board, halo);
    if (i % 2) { const c = mesh(shared.crate, mat('#8a5a35'), -1.75, .2, .6); c.rotation.y = .2; g.add(c); }
    town.add(g);
    neighbours.push({ g, lit, halo, d: Math.min(a, Math.PI * 2 - a) / Math.PI });
  }
  // The ring again, laid in the ground, with lights strung from its centre pole.
  const inlay = mesh(new T.TorusGeometry(6.4, .07, 8, 160), brass({ emissive: '#c98a3c', emissiveIntensity: .35 }), 0, .02, CZ); inlay.rotation.x = Math.PI / 2; inlay.castShadow = false;
  const inlay2 = mesh(new T.TorusGeometry(5.9, .025, 6, 160), brass({ emissive: '#c98a3c', emissiveIntensity: .35 }), 0, .02, CZ); inlay2.rotation.x = Math.PI / 2; inlay2.castShadow = false;
  const pole = mesh(new T.TorusGeometry(.5, .035, 10, 60), brass({ emissive: "#c98a3c", emissiveIntensity: .5 }), 0, 6.5, CZ); pole.rotation.x = Math.PI / 2;
  town.add(inlay, inlay2, pole);
  const bulbs = [], STR = 17;
  for (let i = 0; i < STR; i++) {
    const a = i / STR * Math.PI * 2, end = new T.Vector3(Math.sin(a) * (R - .4), 3.7, CZ - Math.cos(a) * (R - .4)), top = new T.Vector3(Math.sin(a) * .5, 6.5, CZ - Math.cos(a) * .5);
    const pts = [];
    for (let k = 0; k <= 20; k++) {
      const t = k / 20, q = top.clone().lerp(end, t); q.y -= Math.sin(t * Math.PI) * 1.25; pts.push(q);
      if (k % 2 && k > 1) bulbs.push(q.x, q.y - .06, q.z);
    }
    town.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: '#4a3527' })));
  }
  const bulbGeo = new T.BufferGeometry(); bulbGeo.setAttribute('position', new T.Float32BufferAttribute(bulbs, 3));
  const bulbMat = new T.PointsMaterial({ map: glowMap, size: .85, color: '#ffd59a', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
  town.add(new T.Points(bulbGeo, bulbMat));

  /* Dust in the light */
  const dr = P.seeded(17), dust = [];
  for (let i = 0; i < (high ? 170 : 70); i++) dust.push(dr() * 12 - 6, dr() * 5, dr() * 10 - 4);
  const dustGeo = new T.BufferGeometry(); dustGeo.setAttribute('position', new T.Float32BufferAttribute(dust, 3));
  const dustPts = new T.Points(dustGeo, new T.PointsMaterial({ map: glowMap, size: .045, color: '#ffcf9a', transparent: true, opacity: .5, blending: T.AdditiveBlending, depthWrite: false }));
  dustPts.visible = false; scene.add(dustPts); // specks cost more bytes than they show

  /* ── See-through night ──
     Far things fade to transparent instead of to black. Surfaces with "see"
     let part of the page colour through, so walls and ground take on the
     visitor's palette. Coral parts are marked in the alpha channel (247 of 255)
     so the player can repaint them in the palette's accent. */
  const CORAL = new T.Color(HEX.coral).getHex();
  scene.traverse((o) => {
    for (const m of [o.material].flat().filter(Boolean)) {
      if (m.userData.veiled) continue; m.userData.veiled = true;
      const see = m.userData.see || 1, accent = !m.transparent && ((m.color?.getHex() === CORAL && !m.map) || m === wallMat || m === wallAlt);
      const code = m.transparent ? 'gl_FragColor.a *= 1.0 - fogFactor;' : `
        float solid = ${m === ground.material ? '.42 * (1.0 - smoothstep(.27, .4, dot(gl_FragColor.rgb, vec3(.3, .59, .11))))' : see.toFixed(2)};
        solid *= 1.0 - fogFactor;
        gl_FragColor = vec4(${m === ground.material ? 'vec3(.07, .04, .03)' : 'gl_FragColor.rgb'} * solid, ${accent ? 'min(solid, 247.0 / 255.0)' : 'solid'});`;
      m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', '{ float fogFactor = 1.0 - exp(-pow(fogDensity * max(0.0, vFogDepth - 16.0), 2.0));' + code + ' }'); };
      m.customProgramCacheKey = () => code;
      m.needsUpdate = true;
    }
  });

  /* ── Frame ── */
  let W = 1, H = 1;
  function resize(w, h, dpr) {
    W = Math.max(1, w); H = Math.max(1, h);
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    camera.aspect = W / H;
  }
  const tmp = new T.Vector3();

  function pose(p, time = 0) {
    const calm = time === 0;
    /* the mark dissolves into the shop */
    const lift = inOut(seg(p, .235, .33)), settle = 1 - inOut(seg(p, .2, .27));
    const bob = calm ? 0 : Math.sin(time * .7) * .035 * settle;
    ringG.position.y = RING.y + bob; ringG.position.z = mix(.1, .1, lift);
    ringG.rotation.y = (calm ? -.24 : -.24 + Math.sin(time * .35) * .16) * settle;
    ticks.rotation.z = (calm ? 0 : time * .05) + p * 5;
    ticks.scale.setScalar(1 - .999 * inOut(seg(p, .2, .27)));
    ringThin.scale.setScalar(mix(1, 1.05, lift));

    ringG.rotation.y -= (1 - outCubic(intro)) * 1.5;
    const c = Math.cos(ringG.rotation.y), s = Math.sin(ringG.rotation.y);
    const local = (o, x, y, z, k) => o.position.set(mix(x * c + z * s, o.userData.tx ?? 0, k), mix(RING.y + bob + y, o.userData.ty, k), mix(.1 - x * s + z * c, o.userData.tz, k));
    // The awning pole is not part of the logo: it grows once the wall is going up.
    const rod = inOut(seg(p, .285, .36));
    bar.position.set(0, 3.44, .16); bar.visible = rod > .01;
    bar.scale.set(.62, Math.max(.001, rod * (AW / 1.64 + .02)), .62);
    const up = inOut(seg(p, .27, .375));
    jay.userData = { tx: 0, ty: 4.06, tz: .3 }; local(jay, 0, 0, 0, up); jay.rotation.y = ringG.rotation.y;
    jay.scale.setScalar(mix(1, .34, up) * (1 - inOut(seg(p, .37, .395)))); jay.visible = p < .395;
    dot.userData = { tx: 0, ty: 4.84, tz: .16 }; local(dot, lx(15.5), ly(14.5), .04, inOut(seg(p, .28, .4)));
    dot.scale.setScalar(mix(1, .58, up));
    const on = seg(p, .4, .44);
    dot.material.emissiveIntensity = .1 + on * 2.3;
    dotGlow.position.copy(dot.position); dotGlow.material.opacity = on * .8;

    /* bubbles spiral through the ring */
    bubbles.forEach(({ m, at, i }) => {
      const t = inOut(seg(p, .105 + i * .016, .2 + i * .014));
      const a = t * 3.4, k = 1 - t;
      const dx = at[0], dy = at[1] - RING.y;
      m.position.set((dx * Math.cos(a) - dy * Math.sin(a)) * k, RING.y + (dx * Math.sin(a) + dy * Math.cos(a)) * k + (calm ? 0 : Math.sin(time * .8 + i * 1.7) * .05 * k), mix(at[2], -2.6, t * t));
      m.quaternion.copy(camera.quaternion); m.rotateZ(-a * .35 + [-.05, .04, .03, -.03][i]);
      m.scale.setScalar(mix(1, .12, t) * Math.max(.001, outBack(seg(intro, .5 + i * .1, .7 + i * .1)))); m.material.opacity = 1 - seg(t, .8, 1); m.visible = t < 1;
    });

    /* the front goes up */
    shop.visible = p > .245;
    planks.forEach((m) => { const d = m.userData.d, t = outCubic(seg(p, .25 + d * .055, .325 + d * .055)); m.position.y = -(1 - t) * (WALL.h + .3); });
    const cor = outBack(seg(p, .365, .4)); cornice.scale.set(Math.max(.001, cor), 1, 1); cornice.visible = cor > .01;
    skirting.scale.x = Math.max(.001, outCubic(seg(p, .33, .37)));
    stripes.forEach(({ g, d }) => { const t = outBack(seg(p, .345 + d * .03, .395 + d * .03)); g.scale.z = Math.max(.001, t); g.visible = t > .01; });
    const sg = outBack(seg(p, .37, .41)); sign.scale.set(1, Math.max(.001, sg), 1); sign.visible = sg > .01;
    const dp = outCubic(seg(p, .33, .385)); door.position.y = -(1 - dp) * 3;
    leaf.rotation.y = -.55 * inOut(seg(p, .425, .46));
    front.children.forEach((o, i) => { const t = outBack(seg(p, .385 + (i % 7) * .005, .415 + (i % 7) * .005)); if (!o.isSprite) { o.userData.k ??= o.scale.x; o.scale.setScalar(Math.max(.001, t * o.userData.k)); } });
    lampL.material.opacity = lampR.material.opacity = on;
    face.material.emissiveIntensity = on * .55; pane.material.emissiveIntensity = on * .8;

    /* inside */
    const rm = outCubic(seg(p, .345, .385)); room.visible = p > .345; room.scale.y = Math.max(.001, rm);
    desk.visible = p > .37; desk.position.y = -(1 - outCubic(seg(p, .37, .42))) * 1.3;
    stripMat.color.set('#ffcf8a').multiplyScalar(on * .9);
    items.forEach((it) => {
      const { o, base, k, r, d, hero } = it;
      const a = hero ? .595 : .5 + d * .09, t = seg(p, a, a + .034);
      o.visible = t > 0;
      const fall = t < .72 ? (1 - (t / .72) ** 2) * 1.5 : Math.sin((t - .72) / .28 * Math.PI) * .05;
      let x = base.x, y = base.y + fall, z = base.z + (1 - Math.min(1, t / .72)) * .25, sc = k, ry = r + (1 - outCubic(t)) * 1.2;
      if (hero) {
        const m = inOut(seg(p, .635, .695));
        x = mix(x, -.62, m); z = mix(z, DZ + .04, m); y = mix(y, DY, m) + Math.sin(m * Math.PI) * .38; sc = mix(k, .92, m); ry = mix(ry, .34, m);
      }
      o.position.set(x, y, z); o.scale.setScalar(sc * Math.min(1, t * 6 + .001)); o.rotation.y = ry;
    });

    /* the slip prints, then the stamp lands */
    const pr = seg(p, .685, .745), feed = (Math.floor(pr * 9) + outCubic((pr * 9) % 1)) / 9;
    slip.visible = pr > 0; slip.position.set(.12, DY + .15 - SH * (1 - Math.min(1, feed)), DZ + .025);
    const hit = .778, down = inOut(seg(p, .75, hit)) ** 2, away = inOut(seg(p, hit + .006, .81));
    stamp.visible = p > .75 && p < .81;
    tmp.set(.17, DY + .515, DZ + .02);
    stamp.position.set(tmp.x + mix(.55, 0, down) + away * .7, tmp.y + mix(.45, 0, down) + away * .4, tmp.z + mix(1.2, .02, down) + away * .6);
    stamp.rotation.set(Math.PI / 2 - .08, 0, 0);
    const paid = p >= hit - .001;
    if (slip.userData.paid !== paid) { slip.userData.paid = paid; slip.material.map = slip.material.emissiveMap = paid ? texPaid : texOpen; }
    const knock = p >= hit && p < hit + .02 ? Math.sin((p - hit) / .02 * Math.PI * 3) * (1 - (p - hit) / .02) * .012 : 0;

    /* the market lights up */
    town.visible = p > .84;
    neighbours.forEach(({ lit, halo, d }, i) => {
      const t = seg(p, .885 + d * .06, .905 + d * .06), f = t > 0 && t < 1 && i % 3 === 0 ? (Math.sin(t * 40) > -.2 ? 1 : .35) : 1;
      lit.emissiveIntensity = t * .95 * f; halo.material.opacity = t * .3 * f;
    });
    const night = seg(p, .87, .97);
    bulbMat.opacity = outCubic(night); market.intensity = night * 95;
    inlay.material.emissiveIntensity = inlay2.material.emissiveIntensity = .1 + night * .8;

    const inn = seg(p, .47, .54) * (1 - seg(p, .83, .87));
    inside.intensity = on * mix(20, 24, inn); doorway.intensity = on * 9 * (1 - inn * .7);
    key.intensity = mix(2.6, 1.15, seg(p, .86, .95)) * (1 - inn * .45); hemi.intensity = mix(.5, .72, inn);
    rim.intensity = 1.1 * (1 - inn * .8);
    ground.material.color.setScalar(.22 * 2.6 / key.intensity); // keeps lit ground equally bright, so only shadows show
    scene.fog.density = mix(mix(.034, .012, seg(p, .84, .92)), .008, seg(p, .92, 1));
    dustPts.rotation.y = calm ? 0 : time * .012; dustPts.position.y = calm ? 0 : Math.sin(time * .2) * .1;
    const wake = inOut(seg(intro, 0, .55));
    renderer.toneMappingExposure = mix(.02, 1.12, wake);
    return knock;
  }

  function aim(pos, target, shiftX, shiftY, fov) {
    const J = jitter;
    const portrait = W / H < .85;
    camera.fov = fov; camera.position.set(...pos); camera.lookAt(...target);
    if (J) { camera.translateX(J.lx); camera.translateY(J.ly); camera.lookAt(...target); }
    camera.setViewOffset(W, H, (portrait ? 0 : -W * shiftX) + (J ? J.px : 0), (portrait ? H * shiftY : 0) + (J ? J.py : 0), W, H);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }

  let jitter = null, intro = 1;
  // Options: still = a fixed camera; jitter = one sample of the lens and lamp; intro = 0..1 opening.
  function render(p, { still = null, j = null, open = 1 } = {}) {
    const time = 0; jitter = j; intro = open;
    key.position.set(-5.5 + (j ? j.kx : 0), 9 + (j ? j.ky : 0), 9);
    p = clamp(p);
    const portrait = W / H < .85;
    const at = (n, k) => hermite(SHOTS, p, (key) => key[n][k]);
    if (still) aim(still.pos, still.target, still.shiftX || 0, still.shiftY || 0, still.fov || 35);
    else {
      const wide = portrait ? mix(50, 58, seg(p, .27, .36) * (1 - seg(p, .44, .5))) + seg(p, .88, 1) * 4 : W / H < 1.25 ? 42 : 35;
      const pos = [at(1, 0), at(1, 1), at(1, 2)], tgt = [at(2, 0), at(2, 1), at(2, 2)];
      if (portrait && p < .44) pos[2] += 1.1 + seg(p, .27, .36) * 2.2;
      if (portrait && p >= .44) pos[2] += 3.3 * (1 - seg(p, .44, .5)) + seg(p, .9, 1) * 9;
      if (portrait) { const k = seg(p, .63, .7) * (1 - seg(p, .83, .86)); pos[2] += k * .17; pos[0] -= k * .16; tgt[0] -= k * .14; }
      aim(pos, tgt, hermite(SHOTS, p, (k) => k[3]), hermite(SHOTS, p, (k) => k[4]), wide);
    }
    camera.position.y += pose(p, time); camera.updateMatrixWorld();
    renderer.render(scene, camera);
  }

  function dispose() { renderer.dispose(); }
  return { render, resize, dispose, renderer };
}
