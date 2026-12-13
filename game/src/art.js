// art.js — every pixel of Emberbanner is drawn here, in canvas paths.
// No images, no fonts, no emoji: isometric terrain with elevation, trees,
// ruins and a living river; unit figures with capes, weapons and heraldic
// emblems; painted portraits for the turn-order chips and unit cards.

import { tileHash } from './rng.js';

export const TW = 84; // tile width  (diamond)
export const TH = 42; // tile height (diamond)

// ------------------------------------------------------------ palettes
export const PALETTES = {
  dawn: {
    sky: ['#2e2438', '#6b4250', '#c97b4a'], horizon: '#e8a05c', sun: '#ffd9a0',
    fog: 'rgba(232,160,92,0.10)', vignette: 'rgba(20,10,16,0.42)',
    plain: ['#7d8f4e', '#6d7f42'], road: ['#a98d63', '#977c54'], forest: ['#5d7340', '#4e6236'],
    hill: ['#8a9a58', '#77854a'], river: ['#3f7d96', '#356b82'], ford: ['#6fa3ad', '#5d8f99'],
    ruins: ['#8d8574', '#7a7260'], wall: ['#6e675c', '#5b554c'], shrine: ['#93a05c', '#7f8c4e'],
    ash: ['#9a8f7d', '#877c6a'], side: '#4c3d2c', sideDark: '#3a2e20', tree: '#33502e', treeDark: '#243d22',
  },
  rain: {
    sky: ['#1c2733', '#33465a', '#5d768c'], horizon: '#8aa4b8', sun: '#cfdde8',
    fog: 'rgba(140,170,195,0.13)', vignette: 'rgba(8,14,22,0.5)',
    plain: ['#5d7350', '#4f6443'], road: ['#7d6f57', '#6c5f4a'], forest: ['#445c3a', '#384e30'],
    hill: ['#687c52', '#576a44'], river: ['#33657e', '#2a5469'], ford: ['#5d8a99', '#4e7684'],
    ruins: ['#767061', '#655f52'], wall: ['#5d594f', '#4d4a42'], shrine: ['#6d7f52', '#5c6d44'],
    ash: ['#7f7768', '#6d6658'], side: '#3d342a', sideDark: '#2e2720', tree: '#2a452c', treeDark: '#1e3320',
  },
  night: {
    sky: ['#0d0f24', '#232040', '#4a2c40'], horizon: '#8e4a3a', sun: '#ffb37a',
    fog: 'rgba(90,60,110,0.14)', vignette: 'rgba(4,4,14,0.58)',
    plain: ['#4d5c46', '#404e3a'], road: ['#6e5f4c', '#5e5140'], forest: ['#3a4c34', '#2f3f2a'],
    hill: ['#57664a', '#49563e'], river: ['#274b63', '#1f3f54'], ford: ['#466f80', '#3a5f6e'],
    ruins: ['#655e52', '#554f45'], wall: ['#504b44', '#423e38'], shrine: ['#5c6b48', '#4e5c3d'],
    ash: ['#6e6557', '#5e564a'], side: '#322a24', sideDark: '#241e19', tree: '#22381f', treeDark: '#182a17',
  },
};

// ------------------------------------------------------------ iso math
/** Screen position of a tile centre. origin = centre of tile (0,0). */
export function tileToScreen(origin, x, y, lift = 0) {
  return {
    x: origin.x + (x - y) * (TW / 2),
    y: origin.y + (x + y) * (TH / 2) - lift,
  };
}

/** Inverse: which tile is under a screen point (ignoring lift)? */
export function screenToTile(origin, px, py) {
  const dx = (px - origin.x) / (TW / 2);
  const dy = (py - origin.y) / (TH / 2);
  return { x: Math.round((dx + dy) / 2), y: Math.round((dy - dx) / 2) };
}

/** Elevation lift in px: hills and walls stand proud of the field. */
export function tileLift(terrKey) {
  if (terrKey === 'hill') return 13;
  if (terrKey === 'wall') return 22;
  if (terrKey === 'ruins') return 5;
  if (terrKey === 'river') return -4;
  return 0;
}

export function diamondPath(ctx, cx, cy, w = TW, h = TH) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - h / 2);
  ctx.lineTo(cx + w / 2, cy);
  ctx.lineTo(cx, cy + h / 2);
  ctx.lineTo(cx - w / 2, cy);
  ctx.closePath();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amt));
  const b = Math.max(0, Math.min(255, (n & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}
export { shade };

// ------------------------------------------------------------ terrain
/**
 * Draw one terrain tile (top face, side faces for raised tiles, and its
 * props). `t` is seconds for water shimmer and shrine glow.
 */
export function drawTile(ctx, pal, terrKey, cx, cy, gx, gy, t) {
  const lift = tileLift(terrKey);
  const topY = cy - lift;
  const colors = pal[terrKey] || pal.plain;
  const vary = tileHash(gx, gy) > 0.5 ? 0 : 1;

  // Side faces for anything raised (or sunken) so the board has volume.
  if (lift !== 0) {
    ctx.fillStyle = pal.side;
    ctx.beginPath();
    ctx.moveTo(cx - TW / 2, topY); ctx.lineTo(cx, topY + TH / 2);
    ctx.lineTo(cx, cy + TH / 2); ctx.lineTo(cx - TW / 2, cy);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = pal.sideDark;
    ctx.beginPath();
    ctx.moveTo(cx + TW / 2, topY); ctx.lineTo(cx, topY + TH / 2);
    ctx.lineTo(cx, cy + TH / 2); ctx.lineTo(cx + TW / 2, cy);
    ctx.closePath(); ctx.fill();
  }

  // Top face with a soft vertical gradient.
  const grad = ctx.createLinearGradient(cx, topY - TH / 2, cx, topY + TH / 2);
  grad.addColorStop(0, shade(colors[vary], 14));
  grad.addColorStop(1, shade(colors[vary], -12));
  diamondPath(ctx, cx, topY);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,14,8,0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const h1 = tileHash(gx, gy, 1), h2 = tileHash(gx, gy, 2), h3 = tileHash(gx, gy, 3);

  if (terrKey === 'plain' || terrKey === 'hill' || terrKey === 'shrine') {
    // Grass tufts and the odd wildflower, fixed per tile.
    ctx.strokeStyle = 'rgba(30,50,22,0.55)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) {
      const gx2 = cx + (tileHash(gx, gy, 10 + i) - 0.5) * TW * 0.62;
      const gy2 = topY + (tileHash(gx, gy, 20 + i) - 0.5) * TH * 0.55;
      ctx.beginPath();
      ctx.moveTo(gx2, gy2); ctx.lineTo(gx2 - 2, gy2 - 5);
      ctx.moveTo(gx2, gy2); ctx.lineTo(gx2 + 2, gy2 - 6);
      ctx.stroke();
    }
    if (h3 > 0.82) {
      ctx.fillStyle = h1 > 0.5 ? '#e8c85a' : '#d98ab0';
      ctx.beginPath(); ctx.arc(cx + (h1 - 0.5) * 34, topY + (h2 - 0.5) * 14, 2.2, 0, 7); ctx.fill();
    }
    if (terrKey === 'hill') { // rocky crown
      ctx.fillStyle = 'rgba(90,84,74,0.85)';
      ctx.beginPath();
      ctx.moveTo(cx - 14, topY + 4); ctx.lineTo(cx - 4, topY - 8); ctx.lineTo(cx + 6, topY - 3);
      ctx.lineTo(cx + 13, topY + 5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(cx - 4, topY - 8); ctx.lineTo(cx + 6, topY - 3); ctx.lineTo(cx - 1, topY + 1);
      ctx.closePath(); ctx.fill();
    }
  }

  if (terrKey === 'road') {
    ctx.strokeStyle = 'rgba(80,62,40,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - TW / 2 + 4, topY + 2); ctx.lineTo(cx + TW / 2 - 4, topY - 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(70,54,36,0.55)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(cx + (tileHash(gx, gy, 30 + i) - 0.5) * 44, topY + (tileHash(gx, gy, 40 + i) - 0.5) * 16, 4, 2, 0, 0, 7);
      ctx.fill();
    }
  }

  if (terrKey === 'ash') {
    ctx.fillStyle = 'rgba(60,52,44,0.35)';
    ctx.beginPath(); ctx.ellipse(cx - 8, topY + 3, 15, 5, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 12, topY - 2, 11, 4, 0, 0, 7); ctx.fill();
    if (h2 > 0.6) { // a buried ember, breathing
      const glow = 0.45 + 0.35 * Math.sin(t * 2.2 + gx * 1.7 + gy);
      ctx.fillStyle = `rgba(255,${110 + Math.floor(glow * 60)},40,${glow})`;
      ctx.beginPath(); ctx.arc(cx + (h1 - 0.5) * 30, topY + (h3 - 0.5) * 12, 2.4, 0, 7); ctx.fill();
    }
  }

  if (terrKey === 'river' || terrKey === 'ford') {
    // Moving light on the water.
    ctx.strokeStyle = 'rgba(220,240,250,0.4)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const phase = (t * 0.35 + tileHash(gx, gy, 50 + i)) % 1;
      const wx = cx - 24 + phase * 48;
      const wy = topY - 7 + i * 7 + Math.sin(t * 2 + i * 2 + gx) * 1.2;
      ctx.beginPath(); ctx.moveTo(wx - 7, wy); ctx.lineTo(wx + 7, wy - 2); ctx.stroke();
    }
    if (terrKey === 'ford') { // stepping stones
      ctx.fillStyle = '#8d9296';
      for (let i = 0; i < 4; i++) {
        const sx = cx - 22 + i * 14 + (tileHash(gx, gy, 60 + i) - 0.5) * 6;
        const sy = topY + (i % 2 ? 5 : -4);
        ctx.beginPath(); ctx.ellipse(sx, sy, 7.5, 3.6, 0, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath(); ctx.ellipse(sx - 2, sy - 1.4, 3.6, 1.6, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#8d9296';
      }
    }
  }

  if (terrKey === 'forest') drawPines(ctx, pal, cx, topY, gx, gy, h1);
  if (terrKey === 'ruins') drawRuins(ctx, cx, topY, gx, gy);
  if (terrKey === 'wall') drawWall(ctx, cx, topY, gx, gy);
  if (terrKey === 'shrine') drawShrine(ctx, cx, topY, t);
}

function drawPines(ctx, pal, cx, cy, gx, gy, h1) {
  const trees = [
    { x: cx - 16, y: cy + 2, s: 0.85 },
    { x: cx + 13, y: cy - 3, s: 1.05 },
    { x: cx + 1, y: cy + 7, s: 0.7 },
  ];
  for (const [i, tree] of trees.entries()) {
    if (i === 2 && tileHash(gx, gy, 70) < 0.35) continue;
    const s = tree.s * (0.9 + tileHash(gx, gy, 71 + i) * 0.25);
    // Charred trunk.
    ctx.strokeStyle = '#2c211a';
    ctx.lineWidth = 3.4 * s;
    ctx.beginPath(); ctx.moveTo(tree.x, tree.y); ctx.lineTo(tree.x, tree.y - 12 * s); ctx.stroke();
    // Three skirts of needles, darker at the base.
    for (let layer = 0; layer < 3; layer++) {
      const w = (17 - layer * 4.4) * s;
      const yBase = tree.y - (8 + layer * 9) * s;
      const yTip = yBase - 15 * s;
      ctx.fillStyle = layer === 2 ? pal.tree : pal.treeDark;
      ctx.beginPath();
      ctx.moveTo(tree.x - w, yBase);
      ctx.quadraticCurveTo(tree.x - w * 0.4, yBase - 6 * s, tree.x, yTip);
      ctx.quadraticCurveTo(tree.x + w * 0.4, yBase - 6 * s, tree.x + w, yBase);
      ctx.quadraticCurveTo(tree.x, yBase + 4.5 * s, tree.x - w, yBase);
      ctx.fill();
    }
    if (h1 > 0.72) { // one tree still smoulders
      ctx.fillStyle = 'rgba(255,120,40,0.75)';
      ctx.beginPath(); ctx.arc(tree.x + 4 * s, tree.y - 16 * s, 1.8, 0, 7); ctx.fill();
    }
  }
}

function drawRuins(ctx, cx, cy, gx, gy) {
  // Broken pillars and a fallen lintel.
  const stone = '#9a927f', stoneDark = '#7c7565';
  const pillar = (px, py, hgt) => {
    ctx.fillStyle = stoneDark;
    ctx.fillRect(px + 3, py - hgt, 5, hgt);
    ctx.fillStyle = stone;
    ctx.fillRect(px - 4, py - hgt, 7, hgt);
    ctx.fillRect(px - 5.5, py - hgt - 3, 10, 3.4); // capital
    ctx.fillRect(px - 5.5, py - 3, 11, 3);         // base
  };
  pillar(cx - 17, cy + 5, 20 + tileHash(gx, gy, 80) * 8);
  pillar(cx + 16, cy + 1, 12 + tileHash(gx, gy, 81) * 7);
  ctx.fillStyle = stoneDark;
  ctx.save();
  ctx.translate(cx + 1, cy + 8); ctx.rotate(0.16);
  ctx.fillRect(-15, -3, 30, 6);
  ctx.restore();
  ctx.fillStyle = 'rgba(70,64,54,0.6)';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(cx + (tileHash(gx, gy, 82 + i) - 0.5) * 46, cy + 6 + (tileHash(gx, gy, 86 + i) - 0.5) * 10, 4.5, 2.4, 0, 0, 7);
    ctx.fill();
  }
}

function drawWall(ctx, cx, cy, gx, gy) {
  // A standing stretch of tollhouse wall with a crenellated top.
  const w = 30, hgt = 34;
  ctx.fillStyle = '#5d574e';
  ctx.fillRect(cx, cy - hgt, w / 2 + 6, hgt + 6);
  ctx.fillStyle = '#7b7466';
  ctx.fillRect(cx - w / 2 - 6, cy - hgt, w / 2 + 6, hgt + 6);
  // Stone courses.
  ctx.strokeStyle = 'rgba(30,26,20,0.35)';
  ctx.lineWidth = 1;
  for (let r = 0; r < 4; r++) {
    const yy = cy - hgt + 7 + r * 8;
    ctx.beginPath(); ctx.moveTo(cx - w / 2 - 6, yy); ctx.lineTo(cx + w / 2 + 6, yy); ctx.stroke();
    for (let cix = 0; cix < 3; cix++) {
      const xx = cx - w / 2 + cix * 12 + (r % 2) * 6;
      ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx, yy + 8); ctx.stroke();
    }
  }
  // Merlons.
  ctx.fillStyle = '#8a8272';
  for (let i = 0; i < 3; i++) ctx.fillRect(cx - w / 2 - 4 + i * 14, cy - hgt - 7, 8, 8);
  if (tileHash(gx, gy, 90) > 0.5) { // ivy / scorch
    ctx.fillStyle = 'rgba(40,60,34,0.65)';
    ctx.beginPath(); ctx.ellipse(cx - 12, cy - 12, 7, 11, 0.3, 0, 7); ctx.fill();
  }
}

function drawShrine(ctx, cx, cy, t) {
  // A stone plinth, two posts and a waiting banner socket, softly glowing.
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
  const glow = ctx.createRadialGradient(cx, cy - 16, 2, cx, cy - 16, 44);
  glow.addColorStop(0, `rgba(255,190,90,${0.32 + pulse * 0.16})`);
  glow.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy - 16, 44, 0, 7); ctx.fill();
  ctx.fillStyle = '#8d8574';
  ctx.beginPath(); ctx.ellipse(cx, cy + 3, 17, 7, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#a39a86';
  ctx.beginPath(); ctx.ellipse(cx, cy, 13, 5.4, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#4a3a28';
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(cx - 9, cy); ctx.lineTo(cx - 9, cy - 30); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx + 9, cy); ctx.lineTo(cx + 9, cy - 30); ctx.stroke();
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(cx - 11, cy - 30); ctx.lineTo(cx + 11, cy - 30); ctx.stroke();
  // The empty banner cloth, stirring.
  const sway = Math.sin(t * 1.8) * 2.4;
  ctx.fillStyle = '#b8452e';
  ctx.beginPath();
  ctx.moveTo(cx - 9, cy - 30); ctx.lineTo(cx + 9, cy - 30);
  ctx.lineTo(cx + 9 + sway, cy - 13); ctx.lineTo(cx + sway * 0.6, cy - 17);
  ctx.lineTo(cx - 9 + sway, cy - 13); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2c14e';
  ctx.beginPath(); ctx.arc(cx + sway * 0.4, cy - 23, 3.2, 0, 7); ctx.fill();
}

// ------------------------------------------------------------ emblems
/** Heraldic device drawn inside a shield or chip. */
export function drawEmblem(ctx, kind, cx, cy, s, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  const poly = (pts) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath(); ctx.fill();
  };
  switch (kind) {
    case 'flame':
      ctx.beginPath();
      ctx.moveTo(0, -8); ctx.quadraticCurveTo(6, -1, 4.6, 4);
      ctx.quadraticCurveTo(3.6, 8, 0, 8); ctx.quadraticCurveTo(-3.6, 8, -4.6, 4);
      ctx.quadraticCurveTo(-6, -1, 0, -8); ctx.fill();
      break;
    case 'leaf':
      ctx.beginPath();
      ctx.moveTo(0, -8); ctx.quadraticCurveTo(7, -2, 0, 8);
      ctx.quadraticCurveTo(-7, -2, 0, -8); ctx.fill();
      break;
    case 'star': {
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 3.4 : 8, a = -Math.PI / 2 + i * Math.PI / 5;
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      poly(pts);
      break;
    }
    case 'tower':
      ctx.fillRect(-4.5, -3, 9, 11);
      ctx.fillRect(-5.5, -8, 3, 5); ctx.fillRect(-1.5, -8, 3, 5); ctx.fillRect(2.5, -8, 3, 5);
      break;
    case 'cross':
      ctx.fillRect(-2, -8, 4, 16); ctx.fillRect(-7, -3, 14, 4.4);
      break;
    case 'skull':
      ctx.beginPath(); ctx.arc(0, -1.5, 6, 0, 7); ctx.fill();
      ctx.fillRect(-3.4, 3, 6.8, 4.4);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath(); ctx.arc(-2.4, -1.5, 1.7, 0, 7); ctx.arc(2.4, -1.5, 1.7, 0, 7); ctx.fill();
      break;
    case 'fang':
      poly([[-5, -7], [-1, -7], [-3.4, 6]]); poly([[1, -7], [5, -7], [3.4, 6]]);
      break;
    case 'bolt':
      poly([[1, -8], [5, -8], [0, 0], [4, 0], [-2, 8], [0, 1], [-4, 1]]);
      break;
    case 'fist':
      ctx.beginPath(); ctx.arc(0, 0, 6.4, 0, 7); ctx.fill();
      break;
    case 'eye':
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 4.6, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, 7); ctx.fill();
      break;
    case 'standard':
      ctx.fillRect(-1, -8, 2, 16);
      poly([[1, -8], [8, -5.4], [1, -2.6]]);
      break;
    default:
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------------------ unit figures
/**
 * Draw a unit standing with feet at (cx, cy). opts: scale, facing (-1/1),
 * bob (px), lunge (px toward facing), flash (0..1 white), ghost (alpha),
 * selected ring handled by caller. Figures are ~52px tall at scale 1.
 */
export function drawFigure(ctx, unit, cx, cy, opts = {}) {
  const look = unit.look;
  const s = (opts.scale || 1) * (unit.boss ? 1.22 : 1);
  const facing = opts.facing || 1;
  const bob = opts.bob || 0;
  const lunge = (opts.lunge || 0) * facing;
  ctx.save();
  if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;

  // Ground shadow + faction ring.
  ctx.fillStyle = 'rgba(10,6,4,0.34)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 2, 17 * s, 6 * s, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = unit.side === 'hero' ? 'rgba(110,200,255,0.85)' : 'rgba(255,96,64,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(cx, cy + 2, 16 * s, 5.6 * s, 0, 0, 7); ctx.stroke();

  ctx.translate(cx + lunge, cy + bob);
  ctx.scale(facing * s, s);

  if (look.weapon === 'hound') drawHound(ctx, look);
  else drawHumanoid(ctx, unit, look, opts);

  if (opts.flash > 0) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(255,255,255,${opts.flash * 0.75})`;
    ctx.fillRect(-26, -62, 52, 64);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
}

function drawHound(ctx, look) {
  // Cinder hound: lean body, ember cracks, spiked collar, lolling jaw.
  ctx.strokeStyle = look.armor; ctx.lineWidth = 4.6; ctx.lineCap = 'round';
  // Legs
  for (const [lx, ly] of [[-11, -2], [-6, 0], [9, 0], [14, -2]]) {
    ctx.beginPath(); ctx.moveTo(lx, -13); ctx.lineTo(lx + (ly ? 2 : -1), 0); ctx.stroke();
  }
  // Tail, ember-tipped
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(-16, -20); ctx.quadraticCurveTo(-26, -26, -24, -34); ctx.stroke();
  ctx.fillStyle = '#ff7a2e';
  ctx.beginPath(); ctx.arc(-24, -35, 2.6, 0, 7); ctx.fill();
  // Body
  ctx.fillStyle = look.armor;
  ctx.beginPath(); ctx.ellipse(0, -19, 18, 9.5, -0.06, 0, 7); ctx.fill();
  ctx.fillStyle = shade(look.armor, 22);
  ctx.beginPath(); ctx.ellipse(-2, -23, 14, 6, -0.06, 0, 7); ctx.fill();
  // Ember cracks along the ribs
  ctx.strokeStyle = 'rgba(255,122,46,0.9)'; ctx.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-8 + i * 7, -25); ctx.lineTo(-5 + i * 7, -18); ctx.lineTo(-9 + i * 7, -13);
    ctx.stroke();
  }
  // Neck + head
  ctx.fillStyle = look.armor;
  ctx.beginPath(); ctx.ellipse(16, -26, 8, 7, 0.4, 0, 7); ctx.fill();
  ctx.beginPath(); // snout
  ctx.moveTo(19, -30); ctx.lineTo(31, -25); ctx.lineTo(30, -20); ctx.lineTo(19, -20);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8e0d0'; // fangs
  ctx.beginPath(); ctx.moveTo(26, -21); ctx.lineTo(28, -21); ctx.lineTo(27, -16.5); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(21, -20.5); ctx.lineTo(23, -20.5); ctx.lineTo(22, -16.8); ctx.closePath(); ctx.fill();
  // Ears + eye
  ctx.fillStyle = look.cloth;
  ctx.beginPath(); ctx.moveTo(11, -31); ctx.lineTo(13, -40); ctx.lineTo(17, -32); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffb03a';
  ctx.beginPath(); ctx.arc(20, -27.5, 1.9, 0, 7); ctx.fill();
  // Spiked collar
  ctx.strokeStyle = '#6e2a1c'; ctx.lineWidth = 3.6;
  ctx.beginPath(); ctx.moveTo(10, -31); ctx.lineTo(14, -19); ctx.stroke();
  ctx.fillStyle = '#c8ccd2';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(9 + i * 1.6, -29 + i * 4); ctx.lineTo(5 + i * 1.6, -27 + i * 4); ctx.lineTo(10 + i * 1.6, -25 + i * 4);
    ctx.closePath(); ctx.fill();
  }
}

function drawHumanoid(ctx, unit, look, opts) {
  const brute = unit.typeId === 'brute';
  const w = brute ? 1.3 : 1; // shoulder width factor

  // Cape behind everything, stirring in the wind.
  const sway = Math.sin((opts.t || 0) * 2.1 + unit.uid * 1.3) * 2.2;
  ctx.fillStyle = look.cape;
  ctx.beginPath();
  ctx.moveTo(-6 * w, -38);
  ctx.quadraticCurveTo(-15 * w + sway, -22, -12 * w + sway, -2);
  ctx.lineTo(-3, -5); ctx.lineTo(1, -36);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.moveTo(-6 * w, -38); ctx.quadraticCurveTo(-11 * w + sway, -22, -9 * w + sway, -4);
  ctx.lineTo(-5, -6); ctx.lineTo(-2, -36); ctx.closePath(); ctx.fill();

  // Legs + boots.
  ctx.strokeStyle = shade(look.cloth, -14);
  ctx.lineWidth = 5.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-3.4, -17); ctx.lineTo(-5, -1); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(3.4, -17); ctx.lineTo(6, -1); ctx.stroke();
  ctx.fillStyle = '#2e2118';
  ctx.fillRect(-8.6, -3.4, 7.4, 3.4);
  ctx.fillRect(2.8, -3.4, 7.8, 3.4);

  // Torso armour with a breastplate sheen and belt.
  ctx.fillStyle = look.armor;
  ctx.beginPath();
  ctx.moveTo(-8.4 * w, -39); ctx.lineTo(8.4 * w, -39);
  ctx.lineTo(6.6 * w, -16); ctx.lineTo(-6.6 * w, -16);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.moveTo(-8.4 * w, -39); ctx.lineTo(-1, -39); ctx.lineTo(-2.4, -16); ctx.lineTo(-6.6 * w, -16);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = shade(look.armor, -26);
  ctx.fillRect(-6.8 * w, -20.5, 13.6 * w, 3.4); // belt
  ctx.fillStyle = look.trim;
  ctx.fillRect(-2, -20.8, 4, 4); // buckle
  // Pauldrons.
  ctx.fillStyle = shade(look.armor, 18);
  ctx.beginPath(); ctx.ellipse(-9 * w, -38, 5.4 * w, 4.4, 0.4, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(9 * w, -38, 5.4 * w, 4.4, -0.4, 0, 7); ctx.fill();
  ctx.strokeStyle = look.trim; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.ellipse(9 * w, -38, 5.4 * w, 4.4, -0.4, 0.2, 2.6); ctx.stroke();

  // Back arm.
  ctx.strokeStyle = shade(look.armor, -10);
  ctx.lineWidth = 4.8;
  ctx.beginPath(); ctx.moveTo(-8 * w, -36); ctx.quadraticCurveTo(-12 * w, -27, -10 * w, -20); ctx.stroke();
  ctx.fillStyle = look.skin;
  ctx.beginPath(); ctx.arc(-10 * w, -19, 2.7, 0, 7); ctx.fill();

  drawWeapon(ctx, unit, look, opts);
  drawHead(ctx, unit, look);
}

function drawWeapon(ctx, unit, look, opts) {
  const raise = opts.raise || 0; // 0 rest .. 1 mid-swing
  ctx.save();
  ctx.lineCap = 'round';
  switch (look.weapon) {
    case 'lance': {
      // Couched lance + pennant, shield on the other arm.
      ctx.strokeStyle = '#7a5a38'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(2, -24 - raise * 6); ctx.lineTo(30, -34 - raise * 10); ctx.stroke();
      ctx.fillStyle = '#d8dde2';
      ctx.beginPath(); ctx.moveTo(30, -34 - raise * 10); ctx.lineTo(38, -36.5 - raise * 11); ctx.lineTo(30.5, -30.5 - raise * 9.4); ctx.closePath(); ctx.fill();
      const wave = Math.sin((opts.t || 0) * 3.4 + unit.uid) * 1.8;
      ctx.fillStyle = '#b8452e';
      ctx.beginPath();
      ctx.moveTo(24, -32.4 - raise * 9); ctx.lineTo(13, -29.4 - raise * 8 + wave); ctx.lineTo(24, -26.6 - raise * 7.6);
      ctx.closePath(); ctx.fill();
      drawShield(ctx, look, -11, -27, 0.92);
      // Front arm to the lance grip.
      ctx.strokeStyle = shade(look.armor, -6); ctx.lineWidth = 4.8;
      ctx.beginPath(); ctx.moveTo(8, -36); ctx.quadraticCurveTo(12, -29, 9, -25 - raise * 5); ctx.stroke();
      break;
    }
    case 'bow': {
      ctx.strokeStyle = '#5d4126'; ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.arc(13, -30, 15, -1.25, 1.25); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,235,220,0.85)'; ctx.lineWidth = 1;
      const pull = raise * 7;
      ctx.beginPath();
      ctx.moveTo(13 + Math.cos(-1.25) * 15, -30 + Math.sin(-1.25) * 15);
      ctx.lineTo(13 - pull, -30);
      ctx.lineTo(13 + Math.cos(1.25) * 15, -30 + Math.sin(1.25) * 15);
      ctx.stroke();
      if (raise > 0.05) { // nocked arrow
        ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(13 - pull, -30); ctx.lineTo(30, -30); ctx.stroke();
        ctx.fillStyle = '#d8dde2';
        ctx.beginPath(); ctx.moveTo(30, -30); ctx.lineTo(25, -32); ctx.lineTo(25, -28); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = shade(look.armor, -6); ctx.lineWidth = 4.6;
      ctx.beginPath(); ctx.moveTo(8, -36); ctx.lineTo(15, -31); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-8, -36); ctx.quadraticCurveTo(-4, -29, 9 - pull, -30); ctx.stroke();
      // Quiver on the back.
      ctx.fillStyle = '#4d3a26';
      ctx.save(); ctx.translate(-9, -34); ctx.rotate(0.5); ctx.fillRect(-2.6, 0, 5.2, 13); ctx.restore();
      break;
    }
    case 'crossbow': {
      ctx.strokeStyle = '#4d3a26'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(4, -27 - raise * 3); ctx.lineTo(24, -29 - raise * 3); ctx.stroke();
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(23, -29 - raise * 3, 10, -1.35, 1.35); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,235,220,0.8)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(25.5, -38.4 - raise * 3); ctx.lineTo(25.5, -19.6 - raise * 3); ctx.stroke();
      ctx.strokeStyle = shade(look.armor, -6); ctx.lineWidth = 4.6;
      ctx.beginPath(); ctx.moveTo(8, -36); ctx.lineTo(14, -28 - raise * 3); ctx.stroke();
      break;
    }
    case 'staff': case 'hexstaff': {
      const orbColor = look.weapon === 'staff' ? '#ff9a3c' : '#b06ae8';
      ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(11, -8); ctx.lineTo(14, -52 - raise * 5); ctx.stroke();
      const pulse = 0.6 + 0.4 * Math.sin((opts.t || 0) * 3 + unit.uid * 2);
      const glow = ctx.createRadialGradient(14, -55 - raise * 5, 1, 14, -55 - raise * 5, 15);
      glow.addColorStop(0, orbColor);
      glow.addColorStop(1, 'rgba(255,140,50,0)');
      ctx.globalAlpha = 0.35 + pulse * 0.3;
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(14, -55 - raise * 5, 15, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = orbColor;
      ctx.beginPath(); ctx.arc(14, -55 - raise * 5, 4.2, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(12.8, -56.4 - raise * 5, 1.4, 0, 7); ctx.fill();
      // Claw prongs holding the orb.
      ctx.strokeStyle = '#2e2118'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(10.5, -50 - raise * 5); ctx.quadraticCurveTo(9.5, -55 - raise * 5, 11, -58 - raise * 5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(17.5, -50 - raise * 5); ctx.quadraticCurveTo(18.5, -55 - raise * 5, 17, -58 - raise * 5); ctx.stroke();
      ctx.strokeStyle = shade(look.armor, -6); ctx.lineWidth = 4.6;
      ctx.beginPath(); ctx.moveTo(8, -36); ctx.quadraticCurveTo(13, -31, 12, -26); ctx.stroke();
      break;
    }
    case 'shield': {
      drawShield(ctx, look, 12, -26, 1.28);
      // Short sword behind the shield rim.
      ctx.strokeStyle = '#c8ccd2'; ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.moveTo(-9, -22); ctx.lineTo(-16, -34 - raise * 8); ctx.stroke();
      ctx.strokeStyle = '#7a5a38'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(-12.4, -28.6 - raise * 5); ctx.lineTo(-8, -30.6 - raise * 5); ctx.stroke();
      break;
    }
    case 'lantern': {
      // Lantern on a short staff — Odette's dawn, carried.
      ctx.strokeStyle = '#5d4a30'; ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.moveTo(10, -10); ctx.lineTo(13, -46); ctx.stroke();
      const flicker = 0.75 + 0.25 * Math.sin((opts.t || 0) * 7 + unit.uid);
      const glow = ctx.createRadialGradient(17, -42, 1, 17, -42, 20);
      glow.addColorStop(0, `rgba(255,205,110,${0.55 * flicker})`);
      glow.addColorStop(1, 'rgba(255,205,110,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(17, -42, 20, 0, 7); ctx.fill();
      ctx.strokeStyle = '#3a2e20'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(13, -46); ctx.quadraticCurveTo(17, -49, 17, -46); ctx.stroke();
      ctx.fillStyle = '#ffd98a';
      ctx.fillRect(13.4, -46, 7.2, 9);
      ctx.strokeRect(13.4, -46, 7.2, 9);
      ctx.fillStyle = '#fff3d0';
      ctx.beginPath(); ctx.ellipse(17, -41.5, 1.8, 2.8, 0, 0, 7); ctx.fill();
      // Satchel with the red cross.
      ctx.fillStyle = '#8e8574';
      ctx.fillRect(-14, -24, 9, 10);
      drawEmblem(ctx, 'cross', -9.5, -19, 0.42, '#c23b2e');
      ctx.strokeStyle = shade(look.armor, -10); ctx.lineWidth = 4.6;
      ctx.beginPath(); ctx.moveTo(8, -36); ctx.quadraticCurveTo(12, -32, 11.4, -27); ctx.stroke();
      break;
    }
    case 'axe': {
      ctx.save();
      ctx.translate(10, -26); ctx.rotate(-0.5 - raise * 1.5);
      ctx.strokeStyle = '#5d4126'; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(0, -20); ctx.stroke();
      ctx.fillStyle = '#b9bfc6';
      ctx.beginPath();
      ctx.moveTo(0, -21); ctx.quadraticCurveTo(13, -19, 12, -8);
      ctx.quadraticCurveTo(6, -12, 0, -11); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = shade(look.armor, -6); ctx.lineWidth = 4.8;
      ctx.beginPath(); ctx.moveTo(8, -36); ctx.lineTo(10, -26); ctx.stroke();
      break;
    }
    case 'maul': {
      ctx.save();
      ctx.translate(11, -24); ctx.rotate(-0.35 - raise * 1.4);
      ctx.strokeStyle = '#4d3a26'; ctx.lineWidth = 3.8;
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -22); ctx.stroke();
      ctx.fillStyle = '#6e675c';
      ctx.fillRect(-7, -31, 14, 11);
      ctx.fillStyle = '#8a8272';
      ctx.fillRect(-7, -31, 14, 3.4);
      ctx.strokeStyle = '#3c362e'; ctx.lineWidth = 1.6;
      ctx.strokeRect(-7, -31, 14, 11);
      ctx.restore();
      ctx.strokeStyle = shade(look.armor, -6); ctx.lineWidth = 5.6;
      ctx.beginPath(); ctx.moveTo(10, -36); ctx.lineTo(11, -24); ctx.stroke();
      break;
    }
    case 'greatsword': {
      // Vane's ash-black greatsword, ember runes along the fuller.
      ctx.save();
      ctx.translate(11, -25); ctx.rotate(0.42 - raise * 1.9);
      ctx.fillStyle = '#3a3f47';
      ctx.beginPath();
      ctx.moveTo(-2.6, 0); ctx.lineTo(-2.6, -34); ctx.lineTo(0, -41); ctx.lineTo(2.6, -34); ctx.lineTo(2.6, 0);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,106,42,0.95)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, -33); ctx.stroke();
      ctx.strokeStyle = '#8e2f22'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-6, 1.5); ctx.lineTo(6, 1.5); ctx.stroke();
      ctx.strokeStyle = '#241d18'; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(0, 1.5); ctx.lineTo(0, 8); ctx.stroke();
      ctx.restore();
      // The Ashen Standard on his back.
      ctx.strokeStyle = '#2c211a'; ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.moveTo(-8, -14); ctx.lineTo(-13, -58); ctx.stroke();
      const wave = Math.sin((opts.t || 0) * 2.6) * 2;
      ctx.fillStyle = '#571f14';
      ctx.beginPath();
      ctx.moveTo(-13, -58); ctx.lineTo(-30 + wave, -53); ctx.lineTo(-26 + wave, -46); ctx.lineTo(-12, -47);
      ctx.closePath(); ctx.fill();
      drawEmblem(ctx, 'flame', -19 + wave * 0.6, -52, 0.55, '#ff8a3c');
      ctx.strokeStyle = shade(look.armor, -6); ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(9, -36); ctx.lineTo(11, -25); ctx.stroke();
      break;
    }
    default: break;
  }
  ctx.restore();
}

function drawShield(ctx, look, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy); ctx.scale(s, s);
  ctx.fillStyle = shade(look.armor, 8);
  ctx.beginPath();
  ctx.moveTo(-8, -11); ctx.lineTo(8, -11); ctx.lineTo(8, 2);
  ctx.quadraticCurveTo(8, 10, 0, 14);
  ctx.quadraticCurveTo(-8, 10, -8, 2);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = look.trim; ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.moveTo(-8, -11); ctx.lineTo(-1, -11); ctx.lineTo(-1, 12); ctx.quadraticCurveTo(-8, 9, -8, 2); ctx.closePath(); ctx.fill();
  drawEmblem(ctx, look.emblem, 0, -1, 0.78, look.trim);
  ctx.restore();
}

function drawHead(ctx, unit, look) {
  const hy = -46;
  // Neck + face.
  ctx.fillStyle = shade(look.skin, -18);
  ctx.fillRect(-2.6, -41, 5.2, 5);
  ctx.fillStyle = look.skin;
  ctx.beginPath(); ctx.ellipse(0.6, hy, 6.4, 7.2, 0, 0, 7); ctx.fill();
  // Eye + brow (profile-ish three-quarter).
  ctx.fillStyle = '#241a12';
  ctx.beginPath(); ctx.arc(3.6, hy - 0.6, 1.05, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(36,26,18,0.7)'; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(2.2, hy - 2.8); ctx.lineTo(5, hy - 2.4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(3.4, hy + 3.8); ctx.lineTo(5.6, hy + 3.8); ctx.stroke(); // mouth

  ctx.fillStyle = look.hair;
  switch (look.hairStyle) {
    case 'braid':
      ctx.beginPath(); ctx.ellipse(-0.4, hy - 3.4, 6.8, 4.6, -0.15, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = look.hair; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-5.4, hy - 2); ctx.quadraticCurveTo(-9, hy + 8, -7, hy + 17); ctx.stroke();
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath(); ctx.arc(-7, hy + 18, 1.9, 0, 7); ctx.fill();
      break;
    case 'hood':
      ctx.fillStyle = look.cloth;
      ctx.beginPath();
      ctx.moveTo(-7.6, hy + 6); ctx.quadraticCurveTo(-8.6, hy - 9, 0.6, hy - 9.4);
      ctx.quadraticCurveTo(9.4, hy - 8.6, 7.8, hy + 3);
      ctx.quadraticCurveTo(4, hy - 5.4, 0.4, hy - 5.2);
      ctx.quadraticCurveTo(-4.4, hy - 5.6, -7.6, hy + 6);
      ctx.fill();
      break;
    case 'long':
      ctx.beginPath(); ctx.ellipse(-0.6, hy - 3, 7, 5, -0.1, Math.PI, 0); ctx.fill();
      ctx.fillRect(-7.4, hy - 4, 4.4, 19);
      ctx.fillRect(3.6, hy - 4.6, 3.4, 12);
      ctx.fillStyle = '#ff9a3c'; // ember hairpin
      ctx.beginPath(); ctx.arc(-4.6, hy - 6.4, 1.8, 0, 7); ctx.fill();
      break;
    case 'beard':
      ctx.beginPath(); ctx.ellipse(-0.4, hy - 3.8, 6.6, 4.2, 0, Math.PI, 0); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-5.6, hy + 1); ctx.quadraticCurveTo(0, hy + 15, 6, hy + 1.6);
      ctx.quadraticCurveTo(3, hy + 5.4, 0.4, hy + 5.2);
      ctx.quadraticCurveTo(-3, hy + 5.2, -5.6, hy + 1);
      ctx.fill();
      break;
    case 'bun':
      ctx.beginPath(); ctx.ellipse(-0.4, hy - 3.6, 6.7, 4.4, -0.1, Math.PI, 0); ctx.fill();
      ctx.beginPath(); ctx.arc(-4.8, hy - 7.6, 3.4, 0, 7); ctx.fill();
      ctx.strokeStyle = '#c23b2e'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(-7.6, hy - 9.6); ctx.lineTo(-2, hy - 5.4); ctx.stroke();
      break;
    case 'mohawk':
      ctx.beginPath();
      ctx.moveTo(-5, hy - 4); ctx.lineTo(-3, hy - 13); ctx.lineTo(0, hy - 8);
      ctx.lineTo(3, hy - 14); ctx.lineTo(5.4, hy - 4);
      ctx.quadraticCurveTo(0, hy - 7, -5, hy - 4);
      ctx.fill();
      break;
    case 'cap':
      ctx.fillStyle = look.cloth;
      ctx.beginPath(); ctx.ellipse(0, hy - 3.6, 7, 4.6, 0, Math.PI, 0); ctx.fill();
      ctx.fillRect(1, hy - 4.6, 8.6, 2.2);
      break;
    case 'horns': {
      // Vane's horned helm.
      ctx.fillStyle = '#2e2a33';
      ctx.beginPath(); ctx.ellipse(0, hy - 2.4, 7.4, 6, 0, Math.PI, 0); ctx.fill();
      ctx.fillRect(-7.4, hy - 3, 14.8, 2.6);
      ctx.strokeStyle = '#d8cfc0'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-6.4, hy - 5); ctx.quadraticCurveTo(-13, hy - 9, -12.4, hy - 17); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(6.4, hy - 5); ctx.quadraticCurveTo(13, hy - 9, 12.4, hy - 17); ctx.stroke();
      ctx.fillStyle = '#ff6a2a';
      ctx.beginPath(); ctx.arc(0, hy - 6.4, 2, 0, 7); ctx.fill();
      break;
    }
    case 'bald':
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath(); ctx.ellipse(-1.6, hy - 4.6, 3.4, 2, -0.4, 0, 7); ctx.fill();
      // Scar.
      ctx.strokeStyle = 'rgba(140,60,44,0.8)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(4.6, hy - 3.4); ctx.lineTo(2.8, hy + 1.4); ctx.stroke();
      break;
    default: break;
  }
}

// ------------------------------------------------------------ portraits
/**
 * A painted bust portrait inside rect (x, y, w, h), clipped to a rounded
 * frame the caller strokes. Used in turn-order chips and unit cards.
 */
export function drawPortrait(ctx, unit, x, y, w, h) {
  const look = unit.look;
  ctx.save();
  roundRectPath(ctx, x, y, w, h, Math.min(10, w * 0.18));
  ctx.clip();
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  if (unit.side === 'hero') { bg.addColorStop(0, '#3d4a63'); bg.addColorStop(1, '#232c3f'); }
  else { bg.addColorStop(0, '#5c332a'); bg.addColorStop(1, '#38201c'); }
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  // Radiant backdrop rays.
  ctx.strokeStyle = 'rgba(255,220,160,0.13)';
  ctx.lineWidth = 5;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y + h * 0.62);
    ctx.lineTo(x + w * (i / 4), y - 6);
    ctx.stroke();
  }
  if (look.weapon === 'hound') {
    ctx.save();
    ctx.translate(x + w / 2 - w * 0.04, y + h * 0.94);
    ctx.scale(w / 56, w / 56);
    drawHound(ctx, look);
    ctx.restore();
    ctx.restore();
    return;
  }
  const cx = x + w / 2;
  const headY = y + h * 0.44;
  const hr = Math.min(w, h) * 0.27;
  // Shoulders / armour.
  ctx.fillStyle = look.armor;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.46, y + h);
  ctx.quadraticCurveTo(cx - w * 0.44, headY + hr * 1.25, cx - hr * 0.7, headY + hr * 1.05);
  ctx.lineTo(cx + hr * 0.7, headY + hr * 1.05);
  ctx.quadraticCurveTo(cx + w * 0.44, headY + hr * 1.25, cx + w * 0.46, y + h);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.46, y + h);
  ctx.quadraticCurveTo(cx - w * 0.44, headY + hr * 1.25, cx - hr * 0.7, headY + hr * 1.05);
  ctx.lineTo(cx - hr * 0.1, headY + hr * 1.05);
  ctx.lineTo(cx - w * 0.12, y + h);
  ctx.closePath(); ctx.fill();
  // Collar trim + emblem.
  ctx.strokeStyle = look.trim; ctx.lineWidth = Math.max(2, w * 0.035);
  ctx.beginPath();
  ctx.moveTo(cx - hr * 0.72, headY + hr * 1.08);
  ctx.quadraticCurveTo(cx, headY + hr * 1.62, cx + hr * 0.72, headY + hr * 1.08);
  ctx.stroke();
  drawEmblem(ctx, look.emblem, cx, y + h * 0.9, w / 68, look.trim);
  // Neck + head.
  ctx.fillStyle = shade(look.skin, -16);
  ctx.fillRect(cx - hr * 0.34, headY + hr * 0.62, hr * 0.68, hr * 0.62);
  ctx.fillStyle = look.skin;
  ctx.beginPath(); ctx.ellipse(cx, headY, hr * 0.82, hr, 0, 0, 7); ctx.fill();
  // Face: two eyes, brows, nose shadow, mouth.
  ctx.fillStyle = '#241a12';
  for (const sgn of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(cx + sgn * hr * 0.34, headY - hr * 0.04, hr * 0.1, hr * 0.13, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(36,26,18,0.75)';
    ctx.lineWidth = Math.max(1.4, hr * 0.07);
    ctx.beginPath();
    ctx.moveTo(cx + sgn * hr * 0.18, headY - hr * 0.34);
    ctx.lineTo(cx + sgn * hr * 0.5, headY - hr * 0.28);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(120,74,44,0.55)';
  ctx.lineWidth = Math.max(1.2, hr * 0.06);
  ctx.beginPath(); ctx.moveTo(cx + hr * 0.06, headY + hr * 0.12); ctx.lineTo(cx - hr * 0.04, headY + hr * 0.36); ctx.stroke();
  ctx.strokeStyle = 'rgba(110,52,40,0.85)';
  ctx.beginPath();
  ctx.moveTo(cx - hr * 0.24, headY + hr * 0.62);
  ctx.quadraticCurveTo(cx, headY + hr * 0.7, cx + hr * 0.24, headY + hr * 0.62);
  ctx.stroke();
  drawPortraitHair(ctx, look, cx, headY, hr);
  ctx.restore();
}

function drawPortraitHair(ctx, look, cx, headY, hr) {
  ctx.fillStyle = look.hair;
  switch (look.hairStyle) {
    case 'braid':
      ctx.beginPath(); ctx.ellipse(cx, headY - hr * 0.52, hr * 0.92, hr * 0.62, 0, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = look.hair; ctx.lineWidth = hr * 0.34; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - hr * 0.8, headY - hr * 0.2);
      ctx.quadraticCurveTo(cx - hr * 1.15, headY + hr * 0.9, cx - hr * 0.95, headY + hr * 1.7);
      ctx.stroke();
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath(); ctx.arc(cx - hr * 0.95, headY + hr * 1.78, hr * 0.16, 0, 7); ctx.fill();
      break;
    case 'hood':
      ctx.fillStyle = look.cloth;
      ctx.beginPath();
      ctx.moveTo(cx - hr * 1.06, headY + hr * 1.05);
      ctx.quadraticCurveTo(cx - hr * 1.24, headY - hr * 1.3, cx, headY - hr * 1.34);
      ctx.quadraticCurveTo(cx + hr * 1.24, headY - hr * 1.3, cx + hr * 1.06, headY + hr * 1.05);
      ctx.quadraticCurveTo(cx + hr * 0.72, headY - hr * 0.72, cx, headY - hr * 0.78);
      ctx.quadraticCurveTo(cx - hr * 0.72, headY - hr * 0.72, cx - hr * 1.06, headY + hr * 1.05);
      ctx.fill();
      break;
    case 'long':
      ctx.beginPath(); ctx.ellipse(cx, headY - hr * 0.5, hr * 0.94, hr * 0.64, 0, Math.PI, 0); ctx.fill();
      ctx.fillRect(cx - hr * 1.02, headY - hr * 0.55, hr * 0.42, hr * 2.3);
      ctx.fillRect(cx + hr * 0.6, headY - hr * 0.55, hr * 0.42, hr * 1.9);
      ctx.fillStyle = '#ff9a3c';
      ctx.beginPath(); ctx.arc(cx - hr * 0.72, headY - hr * 0.86, hr * 0.15, 0, 7); ctx.fill();
      break;
    case 'beard':
      ctx.beginPath(); ctx.ellipse(cx, headY - hr * 0.58, hr * 0.9, hr * 0.56, 0, Math.PI, 0); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - hr * 0.8, headY + hr * 0.18);
      ctx.quadraticCurveTo(cx, headY + hr * 2.05, cx + hr * 0.8, headY + hr * 0.18);
      ctx.quadraticCurveTo(cx + hr * 0.4, headY + hr * 0.78, cx, headY + hr * 0.8);
      ctx.quadraticCurveTo(cx - hr * 0.4, headY + hr * 0.78, cx - hr * 0.8, headY + hr * 0.18);
      ctx.fill();
      break;
    case 'bun':
      ctx.beginPath(); ctx.ellipse(cx, headY - hr * 0.54, hr * 0.92, hr * 0.6, 0, Math.PI, 0); ctx.fill();
      ctx.beginPath(); ctx.arc(cx - hr * 0.66, headY - hr * 1.06, hr * 0.42, 0, 7); ctx.fill();
      ctx.strokeStyle = '#c23b2e'; ctx.lineWidth = hr * 0.14;
      ctx.beginPath(); ctx.moveTo(cx - hr * 1.06, headY - hr * 1.34); ctx.lineTo(cx - hr * 0.26, headY - hr * 0.78); ctx.stroke();
      break;
    case 'mohawk':
      ctx.beginPath();
      ctx.moveTo(cx - hr * 0.62, headY - hr * 0.5);
      ctx.lineTo(cx - hr * 0.36, headY - hr * 1.72);
      ctx.lineTo(cx, headY - hr * 1.06);
      ctx.lineTo(cx + hr * 0.36, headY - hr * 1.8);
      ctx.lineTo(cx + hr * 0.62, headY - hr * 0.5);
      ctx.quadraticCurveTo(cx, headY - hr * 0.92, cx - hr * 0.62, headY - hr * 0.5);
      ctx.fill();
      break;
    case 'cap':
      ctx.fillStyle = look.cloth;
      ctx.beginPath(); ctx.ellipse(cx, headY - hr * 0.54, hr * 0.94, hr * 0.6, 0, Math.PI, 0); ctx.fill();
      ctx.fillRect(cx - hr * 0.2, headY - hr * 0.68, hr * 1.3, hr * 0.2);
      break;
    case 'horns':
      ctx.fillStyle = '#2e2a33';
      ctx.beginPath(); ctx.ellipse(cx, headY - hr * 0.36, hr * 0.98, hr * 0.8, 0, Math.PI, 0); ctx.fill();
      ctx.fillRect(cx - hr * 0.98, headY - hr * 0.44, hr * 1.96, hr * 0.3);
      ctx.strokeStyle = '#d8cfc0'; ctx.lineWidth = hr * 0.3; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - hr * 0.86, headY - hr * 0.72);
      ctx.quadraticCurveTo(cx - hr * 1.72, headY - hr * 1.16, cx - hr * 1.62, headY - hr * 2.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + hr * 0.86, headY - hr * 0.72);
      ctx.quadraticCurveTo(cx + hr * 1.72, headY - hr * 1.16, cx + hr * 1.62, headY - hr * 2.1);
      ctx.stroke();
      ctx.fillStyle = '#ff6a2a';
      ctx.beginPath(); ctx.arc(cx, headY - hr * 0.92, hr * 0.2, 0, 7); ctx.fill();
      break;
    case 'bald':
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath(); ctx.ellipse(cx - hr * 0.3, headY - hr * 0.66, hr * 0.4, hr * 0.22, -0.4, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(140,60,44,0.85)'; ctx.lineWidth = hr * 0.09;
      ctx.beginPath(); ctx.moveTo(cx + hr * 0.58, headY - hr * 0.44); ctx.lineTo(cx + hr * 0.36, headY + hr * 0.2); ctx.stroke();
      break;
    default: break;
  }
}

// ------------------------------------------------------------ UI helpers
export function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/** The game's parchment-and-iron panel. */
export function drawPanel(ctx, x, y, w, h, opts = {}) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  roundRectPath(ctx, x, y, w, h, 10);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, opts.light ? 'rgba(52,42,34,0.94)' : 'rgba(34,27,22,0.94)');
  grad.addColorStop(1, 'rgba(22,17,14,0.96)');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = opts.accent || 'rgba(216,164,92,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  roundRectPath(ctx, x + 3.5, y + 3.5, w - 7, h - 7, 7);
  ctx.strokeStyle = 'rgba(216,164,92,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

export function drawBar(ctx, x, y, w, h, frac, color, back = 'rgba(0,0,0,0.55)') {
  ctx.fillStyle = back;
  roundRectPath(ctx, x, y, w, h, h / 2); ctx.fill();
  const fw = Math.max(0, Math.min(1, frac)) * w;
  if (fw > 1) {
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, shade(color.startsWith('#') ? color : '#888888', 34));
    grad.addColorStop(1, color);
    ctx.fillStyle = grad;
    roundRectPath(ctx, x, y, fw, h, h / 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, x, y, w, h, h / 2); ctx.stroke();
}

export const FONT = {
  title: (px) => `700 ${px}px Georgia, 'Times New Roman', serif`,
  head: (px) => `700 ${px}px Georgia, 'Times New Roman', serif`,
  body: (px) => `${px}px Georgia, 'Times New Roman', serif`,
  small: (px) => `${px}px Verdana, Geneva, sans-serif`,
  smallBold: (px) => `700 ${px}px Verdana, Geneva, sans-serif`,
};

export function text(ctx, str, x, y, { font, color = '#f0e6d2', align = 'left', shadow = true } = {}) {
  ctx.font = font || FONT.body(15);
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (shadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillText(str, x + 1.4, y + 1.4);
  }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

/** Word-wrap into lines of at most maxWidth px at the current font. */
export function wrapText(ctx, str, maxWidth) {
  const words = String(str).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = trial;
  }
  if (line) lines.push(line);
  return lines;
}
