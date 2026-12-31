// Everything in the JOVAN film is modelled here in code: no stock models, no
// downloaded textures. Each function returns a Group whose base sits at y = 0.
import * as T from './three.film.min.js';
import { WORD_PATH, WORD_SUN } from '../../js/logo.js';
import { proofCode } from '../../js/proof-code.js';

const EXAMPLE_CODE = proofCode('order', 'a1b2c3d4-0000-4000-8000-000000000000');

// The JOVAN lettering, drawn centred on x with its top at y.
function lettering(g, x, y, width, ink, sun) {
  g.save(); g.translate(x - width / 2, y); g.scale(width / 223, width / 223); g.translate(1, 0);
  g.strokeStyle = ink; g.lineWidth = 5; g.miterLimit = 8; g.stroke(new Path2D(WORD_PATH));
  g.fillStyle = sun; g.beginPath(); g.arc(...WORD_SUN, 0, 7); g.fill(); g.restore();
}

export const HEX = {
  night: '#14100e', surface: '#1e1815', cream: '#f5ece0', muted: '#b8ada2',
  coral: '#e07a55', clay: '#a64f30', gold: '#d7aa5b', forest: '#2f5d46',
  ochre: '#b0791f', rust: '#9b2d1f', info: '#2d4e6b', wood: '#6b4128', woodDark: '#3b2417'
};

/* ── Canvas textures ─────────────────────────────────────────────────── */
function canvas(w, h, draw, { repeat } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

// Small seeded generator so the shop looks the same on every visit.
export function seeded(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

const grain = (() => {
  let tex;
  return () => tex || (tex = canvas(256, 256, (g, w, h) => {
    const r = seeded(7);
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const v = 100 + r() * 70;
      g.fillStyle = `rgba(${v},${v},${v},.35)`;
      g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
    }
  }, { repeat: [2, 2] }));
})();

const plankTexture = (base, dark, repeat = [1, 1]) => canvas(512, 512, (g, w, h) => {
  const r = seeded(21);
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = dark; g.globalAlpha = .08 + r() * .2; g.lineWidth = .6 + r() * 2;
    const y = r() * h;
    g.beginPath(); g.moveTo(0, y);
    g.bezierCurveTo(w * .3, y + r() * 14 - 7, w * .7, y + r() * 14 - 7, w, y);
    g.stroke();
  }
  g.globalAlpha = 1;
}, { repeat });

// Four wax-print cloths. Drawn, not photographed.
export const cloth = {
  rings: () => canvas(512, 512, (g, w) => {
    g.fillStyle = '#a64f30'; g.fillRect(0, 0, w, w);
    const s = w / 4;
    for (let y = -1; y < 5; y++) for (let x = -1; x < 5; x++) {
      const cx = x * s + (y % 2 ? s / 2 : 0) + s / 2, cy = y * s + s / 2;
      [['#f5ece0', .47], ['#241a16', .4], ['#d7aa5b', .32], ['#2f5d46', .23], ['#f5ece0', .13], ['#a64f30', .07]]
        .forEach(([c, k]) => { g.fillStyle = c; g.beginPath(); g.arc(cx, cy, s * k, 0, 7); g.fill(); });
      for (let a = 0; a < 16; a++) {
        g.fillStyle = '#f5ece0'; g.beginPath();
        g.arc(cx + Math.cos(a * Math.PI / 8) * s * .36, cy + Math.sin(a * Math.PI / 8) * s * .36, s * .018, 0, 7); g.fill();
      }
    }
  }, { repeat: [1, 1] }),
  diamonds: () => canvas(512, 512, (g, w) => {
    g.fillStyle = '#2d4e6b'; g.fillRect(0, 0, w, w);
    const s = w / 4;
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
      [['#f5ece0', .5], ['#241a16', .4], ['#d7aa5b', .28], ['#9b2d1f', .14]].forEach(([c, k]) => {
        g.fillStyle = c; g.beginPath();
        g.moveTo(x * s, y * s - s * k); g.lineTo(x * s + s * k, y * s);
        g.lineTo(x * s, y * s + s * k); g.lineTo(x * s - s * k, y * s); g.fill();
      });
    }
  }, { repeat: [1, 1] }),
  leaves: () => canvas(512, 512, (g, w) => {
    g.fillStyle = '#d7aa5b'; g.fillRect(0, 0, w, w);
    const s = w / 4;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      g.save(); g.translate(x * s + s / 2, y * s + s / 2); g.rotate((x + y) % 2 ? .8 : -.8);
      g.fillStyle = '#2f5d46'; g.beginPath(); g.ellipse(0, 0, s * .17, s * .42, 0, 0, 7); g.fill();
      g.strokeStyle = '#f5ece0'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, -s * .36); g.lineTo(0, s * .36); g.stroke();
      g.restore();
    }
  }, { repeat: [1, 1] }),
  adire: () => canvas(512, 512, (g, w) => {
    g.fillStyle = '#20384d'; g.fillRect(0, 0, w, w);
    const r = seeded(9);
    g.strokeStyle = '#dfe6ea'; g.lineWidth = 5; g.globalAlpha = .85;
    for (let i = 0; i < 16; i++) for (let k = 1; k < 5; k++) {
      g.beginPath(); g.arc((i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 64, k * 13 + r() * 3, r(), 5.2 + r()); g.stroke();
    }
    g.globalAlpha = 1;
  }, { repeat: [1, 1] })
};

const FONT = '"DM Sans", system-ui, sans-serif';

export const signTexture = () => canvas(1024, 256, (g, w, h) => {
  g.fillStyle = '#241a16'; g.fillRect(0, 0, w, h);
  g.strokeStyle = HEX.gold; g.lineWidth = 5; g.strokeRect(20, 20, w - 40, h - 40);
  lettering(g, w / 2, 72, 625, HEX.cream, HEX.coral);
});

// An example order: paid by bank transfer, matched by its proof code, then
// confirmed by the store, as the page beside it explains.
export const slipTexture = (paid) => canvas(1024, 1536, (g, w, h) => {
  g.fillStyle = '#fbf4e8'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#241a16'; g.textBaseline = 'alphabetic';
  g.textAlign = 'center'; lettering(g, w / 2, 112, 480, '#241a16', HEX.coral);
  g.font = `500 42px ${FONT}`; g.fillStyle = '#6b5b52';
  g.fillText('Order JV261219-A1B2C3', w / 2, 264);
  g.setLineDash([16, 14]); g.strokeStyle = '#b9a88f'; g.lineWidth = 4;
  const rule = (y) => { g.beginPath(); g.moveTo(90, y); g.lineTo(w - 90, y); g.stroke(); };
  rule(320);
  const row = (y, a, b, bold) => {
    g.fillStyle = '#241a16'; g.font = `${bold ? 700 : 500} ${bold ? 62 : 52}px ${FONT}`;
    g.textAlign = 'left'; g.fillText(a, 90, y); g.textAlign = 'right'; g.fillText(b, w - 90, y);
  };
  row(414, 'Ankara tote × 1', '₦8,900');
  row(506, 'Delivery - Lagos', '₦1,500');
  rule(562);
  row(660, 'Total', '₦10,400', true);
  row(752, 'Paid by', 'Bank transfer');
  g.setLineDash([]);
  const r = seeded(33); g.fillStyle = '#241a16';
  for (let x = 170; x < w - 170;) { const bw = 4 + r() * 12; g.fillRect(x, 1330, bw, 90); x += bw + 5 + r() * 10; }
  g.font = `700 58px ${FONT}`; g.textAlign = 'center'; g.fillText(EXAMPLE_CODE, w / 2, 1290);
  if (paid) {
    g.save(); g.translate(w / 2 + 70, 985); g.rotate(-.2);
    g.strokeStyle = '#2f6b4c'; g.fillStyle = '#2f6b4c'; g.globalAlpha = .93;
    g.lineWidth = 17; g.beginPath(); g.roundRect(-315, -138, 630, 276, 28); g.stroke();
    g.lineWidth = 5; g.beginPath(); g.roundRect(-287, -110, 574, 220, 16); g.stroke();
    g.font = `800 150px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if ('letterSpacing' in g) g.letterSpacing = '24px';
    g.fillText('PAID', 12, -24);
    if ('letterSpacing' in g) g.letterSpacing = '1px';
    g.font = `700 40px ${FONT}`; g.fillText('CONFIRMED BY THE STORE', 0, 74);
    // worn ink
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#fbf4e8'; g.globalAlpha = .55;
    for (let i = 0; i < 320; i++) g.fillRect(r() * 660 - 330, r() * 290 - 145, 2 + r() * 5, 2 + r() * 4);
    g.restore();
  }
});

export const bubbleTexture = (text, { mine, receipt } = {}) => canvas(768, receipt ? 420 : 230, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = receipt ? '#fbf4e8' : mine ? '#4a372c' : '#362a23';
  g.beginPath(); g.roundRect(12, receipt ? 46 : 12, w - 24, h - (receipt ? 58 : 24), mine ? [64, 64, 14, 64] : [64, 64, 64, 14]); g.fill();
  if (!receipt) { g.strokeStyle = 'rgba(245,236,224,.28)'; g.lineWidth = 3; g.stroke(); }
  g.fillStyle = receipt ? '#241a16' : HEX.cream; g.textBaseline = 'middle';
  g.font = `500 ${receipt ? 40 : 58}px ${FONT}`;
  if (receipt) {
    g.fillText(text, 62, 340, w - 120);
    g.fillStyle = '#d9cbb6'; [130, 186, 242].forEach((y, i) => g.fillRect(62, y, [560, 330, 600][i], 24));
    g.save(); g.translate(560, 74); g.rotate(.09);
    g.fillStyle = '#fbf4e8'; g.strokeStyle = '#9a6612'; g.lineWidth = 7;
    g.beginPath(); g.roundRect(-160, -42, 320, 84, 14); g.fill(); g.stroke();
    g.fillStyle = '#9a6612'; g.font = `700 42px ${FONT}`; g.textAlign = 'center'; g.fillText('UNVERIFIED', 0, 4); g.restore();
  } else { g.textAlign = 'center'; g.fillText(text, w / 2, h / 2 + 3, w - 110); }
});

export const glowTexture = () => canvas(128, 128, (g, w) => {
  const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  r.addColorStop(0, 'rgba(255,214,150,.95)'); r.addColorStop(.25, 'rgba(255,184,110,.34)'); r.addColorStop(1, 'rgba(255,160,90,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, w);
});

/* ── Materials ───────────────────────────────────────────────────────── */
export const mat = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: .78, metalness: 0, ...o });
export const plaster = (color, o = {}) => mat(color, { bumpMap: grain(), bumpScale: 1.4, roughness: .92, ...o });
export const wood = (o = {}) => mat('#ffffff', { map: plankTexture(HEX.wood, HEX.woodDark), roughness: .62, ...o });
export const brass = (o = {}) => mat('#e0b264', { metalness: 1, roughness: .24, ...o });

export function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}
const lathe = (pts, material, seg = 72) => mesh(new T.LatheGeometry(pts.map(([x, y]) => new T.Vector2(x, y)), seg), material);
// Thrown pots need a continuous curve, not straight facets.
const thrown = (pts, material) => lathe(new T.CatmullRomCurve3(pts.map(([x, y]) => new T.Vector3(x, y, 0)), false, "centripetal").getPoints(70).map((q) => [Math.max(0, q.x), q.y]), material);
export const box = (w, h, d, material, x = 0, y = 0, z = 0, r = .012) =>
  mesh(new T.RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), material, x, y, z);
const group = (...kids) => { const g = new T.Group(); g.add(...kids); return g; };

/* ── Stock on the shelves ────────────────────────────────────────────── */
export function mug(color) {
  const m = mat(color, { roughness: .42, side: T.DoubleSide });
  const cup = lathe([[0, 0], [.085, 0], [.1, .02], [.105, .19], [.098, .2], [.092, .19], [.088, .03], [0, .025]], m);
  const h = mesh(new T.TorusGeometry(.055, .013, 10, 20, Math.PI * 1.15), m, .1, .105, 0);
  h.rotation.z = -Math.PI * .57;
  return group(cup, h);
}
export const vase = (color) => thrown([[0, 0], [.09, 0], [.15, .09], [.165, .19], [.13, .31], [.062, .4], [.055, .47], [.085, .52], [.075, .52], [.045, .47], [0, .44]],
  mat(color, { roughness: .5, bumpMap: grain(), bumpScale: .8 }));
export function bowls(a, b) {
  const p = [[0, 0], [.07, 0], [.075, .015], [.15, .075], [.185, .13], [.176, .13], [.14, .08], [0, .03]];
  const one = lathe(p, mat(a, { roughness: .4, side: T.DoubleSide })), two = lathe(p, mat(b, { roughness: .4, side: T.DoubleSide }));
  two.position.y = .055; two.scale.setScalar(.97);
  return group(one, two);
}
export function bottle(color, label = '#f5ece0') {
  const glass = lathe([[0, 0], [.075, 0], [.082, .015], [.082, .26], [.06, .32], [.028, .355], [.028, .42], [0, .42]],
    mat(color, { roughness: .14, emissive: color, emissiveIntensity: .12 }));
  const cap = mesh(new T.CylinderGeometry(.033, .033, .05, 20), mat('#241a16', { roughness: .4 }), 0, .44, 0);
  const tag = mesh(new T.CylinderGeometry(.0835, .0835, .12, 32, 1, true, -1.1, 2.2), mat(label, { side: T.DoubleSide }), 0, .15, 0);
  return group(glass, cap, tag);
}
export function clothRolls(texA, texB, texC) {
  const roll = (tex, x, y) => {
    const m = mat('#ffffff', { map: tex, roughness: .9 });
    const c = mesh(new T.CylinderGeometry(.075, .075, .5, 28), [m, mat('#efe3d0'), mat('#efe3d0')], x, y, 0);
    c.rotation.x = Math.PI / 2; c.rotation.y = x * 4;
    return c;
  };
  return group(roll(texA, -.082, .075), roll(texB, .082, .075), roll(texC, 0, .215));
}
export function folded(texs) {
  return group(...texs.map((tex, i) => {
    const b = box(.4 - i * .012, .062, .3, mat('#ffffff', { map: tex, roughness: .95 }), (i % 2) * .012, .031 + i * .064, 0, .026);
    b.rotation.y = (i % 2 ? .05 : -.04);
    return b;
  }));
}
export function basket() {
  const weave = canvas(256, 128, (g, w, h) => {
    g.fillStyle = '#b98a4c'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) {
      g.fillStyle = (x + y) % 2 ? '#8b6231' : '#cfa262'; g.fillRect(x * 16 + 1, y * 16 + 2, 14, 12);
    }
  }, { repeat: [3, 1] });
  const body = lathe([[0, 0], [.13, 0], [.17, .1], [.18, .22], [.165, .22], [.15, .1], [0, .03]], mat('#ffffff', { map: weave, bumpMap: weave, bumpScale: 2, side: T.DoubleSide }));
  const rim = mesh(new T.TorusGeometry(.174, .014, 8, 32), mat('#8b6231'), 0, .22, 0); rim.rotation.x = Math.PI / 2;
  const kids = [body, rim];
  [[-.06, .2, .04, HEX.coral], [.06, .2, .05, '#c4a02e'], [0, .22, -.06, HEX.rust], [.02, .26, .01, HEX.coral]].forEach(([x, y, z, c]) =>
    kids.push(mesh(new T.SphereGeometry(.062, 18, 14), mat(c, { roughness: .45 }), x, y, z)));
  return group(...kids);
}
export function speaker(color) {
  const b = box(.36, .26, .17, mat(color, { roughness: .5 }), 0, .13, 0, .04);
  const dark = mat('#17110e', { roughness: .85 });
  const kids = [b];
  [-.085, .085].forEach((x) => {
    const c = mesh(new T.CylinderGeometry(.068, .068, .012, 32), dark, x, .125, .087); c.rotation.x = Math.PI / 2;
    kids.push(c, mesh(new T.TorusGeometry(.068, .007, 8, 32), brass(), x, .125, .093));
  });
  const handle = mesh(new T.TorusGeometry(.11, .01, 8, 24, Math.PI), brass(), 0, .255, 0);
  kids.push(handle);
  return group(...kids);
}
export function jar(color) {
  const j = lathe([[0, 0], [.09, 0], [.1, .015], [.1, .15], [.09, .17], [0, .17]], mat(color, { roughness: .3 }));
  return group(j, mesh(new T.CylinderGeometry(.094, .094, .04, 28), brass({ roughness: .4 }), 0, .19, 0));
}
export function plant() {
  const pot = lathe([[0, 0], [.1, 0], [.14, .2], [.15, .2], [.15, .235], [.125, .235], [0, .21]], mat(HEX.clay));
  const g = group(pot);
  const leaf = new T.SphereGeometry(1, 12, 8);
  const r = seeded(5);
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4, tilt = .35 + r() * .65;
    const m = mesh(leaf, mat(i % 3 ? '#3f7356' : '#2f5d46', { roughness: .6 }));
    m.scale.set(.05, .19 + r() * .07, .012);
    m.position.set(Math.cos(a) * .1 * tilt * 1.6, .36 + r() * .12, Math.sin(a) * .1 * tilt * 1.6);
    m.rotation.set(Math.sin(a) * tilt, -a + Math.PI / 2, -Math.cos(a) * tilt, 'YXZ');
    g.add(m);
  }
  return g;
}
export function tote() {
  const s = new T.Shape();
  s.moveTo(-.2, .03); s.quadraticCurveTo(-.2, 0, -.17, 0); s.lineTo(.17, 0); s.quadraticCurveTo(.2, 0, .2, .03);
  s.lineTo(.235, .44); s.quadraticCurveTo(0, .425, -.235, .44); s.closePath();
  const geo = new T.ExtrudeGeometry(s, { depth: .09, bevelEnabled: true, bevelSize: .022, bevelThickness: .026, bevelSegments: 4, curveSegments: 16 });
  geo.translate(0, .02, -.045);
  const tex = cloth.rings(); tex.repeat.set(2.1, 2.1);
  const body = mesh(geo, mat('#ffffff', { map: tex, roughness: .88 }));
  const strap = (z) => {
    const c = new T.CatmullRomCurve3([[-.115, .4, z], [-.125, .55, z], [-.07, .69, z * .7], [0, .725, z * .6], [.07, .69, z * .7], [.125, .55, z], [.115, .4, z]].map((p) => new T.Vector3(...p)));
    return mesh(new T.TubeGeometry(c, 40, .014, 8), mat('#5a2f1b', { roughness: .5 }));
  };
  const band = box(.48, .035, .15, mat('#5a2f1b', { roughness: .55 }), 0, .445, 0, .012);
  const tag = group(box(.085, .12, .006, mat('#f5ece0'), 0, -.06, 0, .003), mesh(new T.TorusGeometry(.012, .003, 6, 16), brass(), 0, -.014, .004));
  tag.position.set(.15, .42, .09); tag.rotation.z = .16;
  return group(body, strap(.07), strap(-.07), band, tag);
}
export function parcel(w = .4, h = .26, d = .3) {
  return group(box(w, h, d, mat('#b58a5a', { bumpMap: grain(), bumpScale: .6 }), 0, h / 2, 0, .01),
    box(w + .004, .004, .05, mat('#e3cda6'), 0, h, 0, .001), box(.05, h * .4, .004, mat('#e3cda6'), 0, h * .8, d / 2, .001));
}
export function stampTool() {
  const h = lathe([[0, 0], [.13, 0], [.13, .035], [.06, .06], [.035, .1], [.04, .16], [.065, .21], [.055, .26], [0, .28]], mat('#7a3b22', { roughness: .35 }));
  const pad = mesh(new T.CylinderGeometry(.132, .132, .02, 36), mat('#2f6b4c'), 0, -.008, 0);
  return group(h, pad);
}
