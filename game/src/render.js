// All painting for Saffron Slipstream: pseudo-3D canyon projection, terrain strips,
// peaks, river, trees, clouds, rock spires, courier rings, stars, fuel cans, the lit
// landing strip, the aircraft itself (chase view, banking), particles, the instrument
// HUD (altitude, speed, heading, fuel, hull, ring progress) and every menu screen.
// Pure canvas 2D, no images: every pixel is drawn from the course data each frame.

import { VIEW, WORLD, HULL_MAX, CONTROLS_TEXT } from './config.js';
import { centrelineAt, threadedCount } from './world.js';

const W = VIEW.width;
const H = VIEW.height;
const FOCAL = 540;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** Project a world point (x lateral m, y altitude m, z distance m) to screen space. */
export function project(state, x, y, z) {
  const dz = z - state.player.z;
  const scale = FOCAL / Math.max(24, FOCAL + dz);
  return {
    x: W / 2 + (x - state.camera.x) * scale * 1.18,
    y: VIEW.horizon + (state.camera.y - y) * scale * 1.18,
    scale,
    dz,
  };
}

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * factor), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * factor), 0, 255);
  const b = clamp(Math.round((n & 255) * factor), 0, 255);
  return `rgb(${r},${g},${b})`;
}

function poly(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, value, x, y, size, color, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

/** Sky gradient, sun with halo, and far silhouette peaks that parallax against the camera. */
function drawSky(ctx, state) {
  const p = state.course.palette;
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.horizon + 160);
  grad.addColorStop(0, p.skyTop);
  grad.addColorStop(0.55, p.skyMid);
  grad.addColorStop(1, p.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const sunX = W * 0.76 - state.camera.x * 0.05;
  const sunY = 118;
  const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  halo.addColorStop(0, 'rgba(255,244,196,0.95)');
  halo.addColorStop(0.25, 'rgba(255,214,140,0.45)');
  halo.addColorStop(1, 'rgba(255,214,140,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.beginPath();
  ctx.arc(sunX, sunY, 44, 0, Math.PI * 2);
  ctx.fillStyle = p.sun;
  ctx.fill();

  // Two parallax ridge lines, offset by camera travel so the valley feels deep.
  for (const layer of [
    { base: VIEW.horizon + 6, amp: 150, color: p.farPeak, speed: 0.012, seed: 3.1 },
    { base: VIEW.horizon + 26, amp: 96, color: p.nearPeak, speed: 0.03, seed: 7.7 },
  ]) {
    ctx.beginPath();
    ctx.moveTo(0, layer.base);
    for (let x = 0; x <= W; x += 32) {
      const t = x / W;
      const ridge =
        Math.sin(t * 9 + layer.seed + state.player.z * layer.speed * 0.01) * 0.55 +
        Math.sin(t * 23 + layer.seed * 2) * 0.3 +
        Math.sin(t * 41 + layer.seed) * 0.15;
      ctx.lineTo(x, layer.base - (0.45 + ridge * 0.5) * layer.amp);
    }
    ctx.lineTo(W, layer.base);
    ctx.closePath();
    ctx.fillStyle = layer.color;
    ctx.globalAlpha = 0.82;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

/** Terrain strips far-to-near: valley floor, river ribbon, canyon walls with strata. */
function drawTerrain(ctx, state) {
  const p = state.course.palette;
  const tight = state.course.tightness;
  const startZ = Math.floor(state.player.z / WORLD.segmentLength) * WORLD.segmentLength + WORLD.segmentLength;
  const strips = [];
  for (let i = 0; i < WORLD.viewDistance / WORLD.segmentLength + 2; i++) {
    const z0 = startZ + i * WORLD.segmentLength;
    strips.push(z0);
  }
  for (let i = strips.length - 1; i >= 0; i--) {
    const z0 = strips[i];
    const z1 = z0 + WORLD.segmentLength;
    const c0 = centrelineAt(state.course, z0);
    const c1 = centrelineAt(state.course, z1);
    const half = WORLD.valleyHalfWidth * tight;
    const wallTop = 330;
    const band = Math.floor(z0 / WORLD.segmentLength) % 2 === 0;

    const fl0 = project(state, c0 - half, 0, z0);
    const fr0 = project(state, c0 + half, 0, z0);
    const fl1 = project(state, c1 - half, 0, z1);
    const fr1 = project(state, c1 + half, 0, z1);
    poly(ctx, [fl0, fr0, fr1, fl1], band ? p.floor : p.floorShade);

    // River: a bright ribbon hugging the centreline, offset so it snakes.
    const riverOff0 = Math.sin(z0 / 480) * 90 * tight;
    const riverOff1 = Math.sin(z1 / 480) * 90 * tight;
    const rw = 46 * tight;
    poly(
      ctx,
      [
        project(state, c0 + riverOff0 - rw, 1, z0),
        project(state, c0 + riverOff0 + rw, 1, z0),
        project(state, c1 + riverOff1 + rw, 1, z1),
        project(state, c1 + riverOff1 - rw, 1, z1),
      ],
      p.river,
    );

    // Canyon walls: floor edge up to a jagged rim, strata bands alternating.
    for (const side of [-1, 1]) {
      const rim0 = wallTop + Math.sin(z0 / 310 + side * 2) * 66;
      const rim1 = wallTop + Math.sin(z1 / 310 + side * 2) * 66;
      const base0 = project(state, c0 + side * half, 0, z0);
      const base1 = project(state, c1 + side * half, 0, z1);
      const top0 = project(state, c0 + side * (half + 260), rim0, z0);
      const top1 = project(state, c1 + side * (half + 260), rim1, z1);
      poly(ctx, [base0, base1, top1, top0], band ? p.wall : p.wallShade);
      // A lighter strata ledge halfway up each wall.
      const ledge0 = project(state, c0 + side * (half + 118), rim0 * 0.52, z0);
      const ledge1 = project(state, c1 + side * (half + 118), rim1 * 0.52, z1);
      const ledgeTop0 = project(state, c0 + side * (half + 150), rim0 * 0.62, z0);
      const ledgeTop1 = project(state, c1 + side * (half + 150), rim1 * 0.62, z1);
      poly(ctx, [ledge0, ledge1, ledgeTop1, ledgeTop0], shade(p.wall, 1.22));
    }
  }
}

/** Snow-capped side peaks rising behind the canyon rims. */
function drawPeaks(ctx, state) {
  const p = state.course.palette;
  const sorted = [...state.course.peaks].sort((a, b) => b.z - a.z);
  for (const peak of sorted) {
    const dz = peak.z - state.player.z;
    if (dz < -300 || dz > WORLD.viewDistance) continue;
    const cx = centrelineAt(state.course, peak.z) + peak.side * (WORLD.valleyHalfWidth * state.course.tightness + 560);
    const baseL = project(state, cx - peak.width / 2, 0, peak.z);
    const baseR = project(state, cx + peak.width / 2, 0, peak.z);
    const apex = project(state, cx, peak.height, peak.z);
    poly(ctx, [baseL, baseR, apex], shade(p.farPeak, 0.92));
    poly(ctx, [apex, baseR, { x: (apex.x + baseR.x) / 2, y: (apex.y + baseR.y) / 2 }], shade(p.farPeak, 0.74));
    if (peak.snow) {
      const t = 0.34;
      poly(
        ctx,
        [
          apex,
          { x: lerp(apex.x, baseL.x, t), y: lerp(apex.y, baseL.y, t) },
          { x: lerp(apex.x, baseR.x, t * 0.8), y: lerp(apex.y, baseR.y, t * 0.8) },
        ],
        'rgba(255,252,246,0.95)',
      );
    }
  }
}

function drawCloud(ctx, x, y, scale, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#ffffff';
  for (const [dx, dy, r] of [[0, 0, 46], [-44, 8, 34], [46, 9, 36], [-16, -16, 32], [22, -13, 30]]) {
    ctx.beginPath();
    ctx.ellipse(x + dx * scale, y + dy * scale, r * scale, r * 0.52 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawClouds(ctx, state, time) {
  const sorted = [...state.course.clouds].sort((a, b) => b.z - a.z);
  for (const cloud of sorted) {
    const dz = cloud.z - state.player.z;
    if (dz < -160 || dz > WORLD.viewDistance) continue;
    const driftedX = cloud.x + Math.sin(time * 0.05 + cloud.z) * 30 + time * cloud.drift;
    const at = project(state, centrelineAt(state.course, cloud.z) + driftedX, cloud.y, cloud.z);
    drawCloud(ctx, at.x, at.y, cloud.scale * at.scale * 1.4, clamp(0.76 - dz / 5200, 0.18, 0.76));
  }
}

function drawTrees(ctx, state) {
  const p = state.course.palette;
  const sorted = [...state.course.trees].sort((a, b) => b.z - a.z);
  for (const tree of sorted) {
    const dz = tree.z - state.player.z;
    if (dz < -40 || dz > 1700) continue;
    const at = project(state, tree.x, 0, tree.z);
    const h = 54 * tree.scale * at.scale * 2.2;
    if (h < 3) continue;
    ctx.fillStyle = '#5d422a';
    ctx.fillRect(at.x - h * 0.045, at.y - h * 0.24, h * 0.09, h * 0.24);
    ctx.fillStyle = p.tree;
    for (let tier = 0; tier < 3; tier++) {
      const w = h * (0.52 - tier * 0.13);
      const yBase = at.y - h * (0.2 + tier * 0.26);
      poly(ctx, [
        { x: at.x - w / 2, y: yBase },
        { x: at.x + w / 2, y: yBase },
        { x: at.x, y: yBase - h * 0.42 },
      ], shade(p.tree, 1 + tier * 0.14));
    }
  }
}

/** A rock spire: tapered, leaning, with a lit face and a shadow face. */
function drawSpire(ctx, state, spire) {
  const p = state.course.palette;
  const base = project(state, spire.x, 0, spire.z);
  const tip = project(state, spire.x + spire.lean * spire.height, spire.height, spire.z);
  const halfBase = spire.width * base.scale * 1.5;
  const midL = { x: lerp(base.x - halfBase, tip.x, 0.55) - halfBase * 0.18, y: lerp(base.y, tip.y, 0.55) };
  const midR = { x: lerp(base.x + halfBase, tip.x, 0.55) + halfBase * 0.1, y: lerp(base.y, tip.y, 0.5) };
  poly(ctx, [{ x: base.x - halfBase, y: base.y }, { x: base.x + halfBase, y: base.y }, midR, tip, midL], shade(p.wall, 0.86));
  poly(ctx, [{ x: base.x, y: base.y }, { x: base.x + halfBase, y: base.y }, midR, tip], shade(p.wall, 0.62));
  poly(ctx, [tip, midL, { x: lerp(tip.x, midL.x, 0.4), y: lerp(tip.y, midL.y, 0.4) }], shade(p.wall, 1.28));
}

/** A courier ring: glowing torus with a pulsing guide beam on the next ring. */
function drawRing(ctx, state, ring, time) {
  const at = project(state, ring.x, ring.y, ring.z);
  const r = ring.radius * at.scale * 1.55;
  if (r < 2) return;
  const isNext = ring.state === 'next';
  const done = ring.state === 'threaded';
  const missed = ring.state === 'missed';
  const pulse = isNext ? 1 + Math.sin(time * 5) * 0.045 : 1;

  if (isNext) {
    const ground = project(state, ring.x, 0, ring.z);
    const beam = ctx.createLinearGradient(0, at.y, 0, ground.y);
    beam.addColorStop(0, 'rgba(255,209,102,0.34)');
    beam.addColorStop(1, 'rgba(255,209,102,0)');
    ctx.fillStyle = beam;
    ctx.fillRect(at.x - r * 0.16, at.y, r * 0.32, Math.max(0, ground.y - at.y));
  }

  ctx.save();
  ctx.shadowColor = done ? 'rgba(110,255,170,0.9)' : missed ? 'rgba(120,120,140,0.5)' : 'rgba(255,190,60,0.95)';
  ctx.shadowBlur = isNext ? 26 : 12;
  ctx.beginPath();
  ctx.ellipse(at.x, at.y, r * pulse, r * 0.94 * pulse, 0, 0, Math.PI * 2);
  ctx.lineWidth = Math.max(2, r * 0.13);
  ctx.strokeStyle = done ? '#6effaa' : missed ? 'rgba(150,150,165,0.55)' : isNext ? '#ffd166' : 'rgba(255,209,102,0.62)';
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(at.x, at.y, r * 0.82 * pulse, r * 0.77 * pulse, 0, 0, Math.PI * 2);
  ctx.lineWidth = Math.max(1, r * 0.045);
  ctx.strokeStyle = done ? 'rgba(220,255,235,0.9)' : 'rgba(255,246,220,0.85)';
  ctx.stroke();
  ctx.restore();

  // Four courier lanterns riding the rim.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + time * (isNext ? 0.9 : 0.25);
    const lx = at.x + Math.cos(a) * r * pulse;
    const ly = at.y + Math.sin(a) * r * 0.94 * pulse;
    ctx.beginPath();
    ctx.arc(lx, ly, Math.max(1.6, r * 0.075), 0, Math.PI * 2);
    ctx.fillStyle = done ? '#c9ffe0' : '#fff3c4';
    ctx.fill();
  }
  if (isNext && at.dz > 60) {
    text(ctx, `${Math.round(at.dz)} m`, at.x, at.y - r - 18, clamp(r * 0.34, 13, 22), '#ffe9b0', 'center');
  }
}

function drawStar(ctx, state, star, time) {
  const at = project(state, star.x, star.y + Math.sin(time * 2.4 + star.spin) * 7, star.z);
  const r = 17 * at.scale * 2.1;
  if (r < 2) return;
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(Math.sin(time * 2 + star.spin) * 0.35);
  ctx.shadowColor = 'rgba(255,224,130,0.95)';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.46;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#ffe082';
  ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.09);
  ctx.strokeStyle = '#e8a33d';
  ctx.stroke();
  ctx.restore();
}

function drawFuelCan(ctx, state, can, time) {
  const at = project(state, can.x, can.y + Math.sin(time * 2 + can.z) * 6, can.z);
  const s = at.scale * 2.3;
  if (s < 0.06) return;
  const w = 34 * s;
  const h = 46 * s;
  ctx.save();
  ctx.shadowColor = 'rgba(255,120,80,0.8)';
  ctx.shadowBlur = 12;
  roundRect(ctx, at.x - w / 2, at.y - h / 2, w, h, 6 * s);
  ctx.fillStyle = '#e8552f';
  ctx.fill();
  ctx.shadowBlur = 0;
  roundRect(ctx, at.x - w / 2, at.y - h / 2, w, h * 0.24, 6 * s);
  ctx.fillStyle = '#ffb36b';
  ctx.fill();
  text(ctx, 'FUEL', at.x, at.y + h * 0.14, Math.max(7, 13 * s), '#fff7e8', 'center');
  ctx.restore();
}

/** The landing strip at the end of the course, threshold lights blinking in sequence. */
function drawRunway(ctx, state, time) {
  const z0 = state.course.runwayZ;
  const c = centrelineAt(state.course, z0 + 300);
  const near = z0;
  const far = z0 + 620;
  const half = 95;
  poly(ctx, [
    project(state, c - half, 2, near),
    project(state, c + half, 2, near),
    project(state, c + half, 2, far),
    project(state, c - half, 2, far),
  ], '#3a3f4a');
  // Centreline dashes.
  for (let i = 0; i < 7; i++) {
    const za = near + 40 + i * 84;
    const zb = za + 42;
    poly(ctx, [
      project(state, c - 7, 3, za),
      project(state, c + 7, 3, za),
      project(state, c + 7, 3, zb),
      project(state, c - 7, 3, zb),
    ], '#f5f2e8');
  }
  // Threshold bar and edge lights.
  poly(ctx, [
    project(state, c - half, 3, near),
    project(state, c + half, 3, near),
    project(state, c + half, 3, near + 26),
    project(state, c - half, 3, near + 26),
  ], '#ffd166');
  for (let i = 0; i < 9; i++) {
    const z = near + i * 76;
    for (const side of [-1, 1]) {
      const at = project(state, c + side * (half + 16), 8, z);
      const lit = Math.floor(time * 3 + i) % 3 === 0;
      ctx.beginPath();
      ctx.arc(at.x, at.y, Math.max(1.5, 5 * at.scale * 2), 0, Math.PI * 2);
      ctx.fillStyle = lit ? '#ffe082' : '#8a7a4a';
      ctx.fill();
    }
  }
  const label = project(state, c, 90, near + 120);
  if (label.dz < 1900 && label.dz > -80) {
    text(ctx, 'LANDING STRIP', label.x, label.y, clamp(30 * label.scale * 2, 12, 30), '#ffe9b0', 'center');
  }
}

/** Every world object, far to near, so nearer things paint over farther ones. */
function drawObjects(ctx, state, time) {
  const items = [];
  for (const spire of state.course.spires) items.push({ z: spire.z, draw: () => drawSpire(ctx, state, spire) });
  for (const ring of state.course.rings) items.push({ z: ring.z, draw: () => drawRing(ctx, state, ring, time) });
  for (const star of state.course.stars) if (!star.taken) items.push({ z: star.z, draw: () => drawStar(ctx, state, star, time) });
  for (const can of state.course.fuelCans) if (!can.taken) items.push({ z: can.z, draw: () => drawFuelCan(ctx, state, can, time) });
  items.push({ z: state.course.runwayZ + 300, draw: () => drawRunway(ctx, state, time) });
  items.sort((a, b) => b.z - a.z);
  for (const item of items) {
    const dz = item.z - state.player.z;
    if (dz < -24 || dz > WORLD.viewDistance) continue;
    item.draw();
  }
}

/** The courier plane from chase view: banking wings, striped tail, spinning prop blur. */
export function drawPlane(ctx, state, time) {
  const player = state.player;
  const at = project(state, player.x, player.y, player.z + 130);
  const bob = Math.sin(time * 7) * 2.2;
  const x = at.x;
  const y = at.y + 118 + bob;
  const s = 1.12;
  const bank = player.bankVisual;

  // Ground shadow: altitude read at a glance.
  const ground = project(state, player.x, 0, player.z + 130);
  const shadowScale = clamp(1.25 - player.y / 520, 0.35, 1.15);
  ctx.save();
  ctx.globalAlpha = clamp(0.42 - player.y / 1400, 0.1, 0.42);
  ctx.fillStyle = '#1c2a1a';
  ctx.beginPath();
  ctx.ellipse(ground.x, ground.y + 108, 118 * shadowScale, 20 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(bank * 0.52);
  ctx.scale(s, s);

  // Main wing behind the fuselage, tips swept and striped saffron.
  const wing = ctx.createLinearGradient(-168, 0, 168, 0);
  wing.addColorStop(0, '#e8552f');
  wing.addColorStop(0.5, '#f5a83d');
  wing.addColorStop(1, '#e8552f');
  poly(ctx, [
    { x: -172, y: 26 }, { x: -58, y: -6 }, { x: 58, y: -6 }, { x: 172, y: 26 },
    { x: 150, y: 44 }, { x: 52, y: 20 }, { x: -52, y: 20 }, { x: -150, y: 44 },
  ], wing);
  poly(ctx, [{ x: -172, y: 26 }, { x: -150, y: 44 }, { x: -118, y: 36 }, { x: -132, y: 18 }], '#fff3c4');
  poly(ctx, [{ x: 172, y: 26 }, { x: 150, y: 44 }, { x: 118, y: 36 }, { x: 132, y: 18 }], '#fff3c4');
  // Wingtip lanterns: red port, green starboard, blinking strobe.
  const strobe = Math.floor(time * 2.4) % 2 === 0;
  ctx.beginPath(); ctx.arc(-168, 30, 6, 0, Math.PI * 2); ctx.fillStyle = '#ff4d4d'; ctx.fill();
  ctx.beginPath(); ctx.arc(168, 30, 6, 0, Math.PI * 2); ctx.fillStyle = '#4dff88'; ctx.fill();
  if (strobe) { ctx.beginPath(); ctx.arc(0, -34, 4.5, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill(); }

  // Tailplane and fin.
  poly(ctx, [{ x: -64, y: 62 }, { x: 64, y: 62 }, { x: 46, y: 78 }, { x: -46, y: 78 }], '#d9482b');
  poly(ctx, [{ x: -7, y: 66 }, { x: 7, y: 66 }, { x: 5, y: 18 }, { x: -5, y: 18 }], '#f5a83d');
  poly(ctx, [{ x: -5, y: 30 }, { x: 5, y: 30 }, { x: 5, y: 42 }, { x: -5, y: 42 }], '#fff3c4');

  // Fuselage: cream body, saffron cheatline, teal canopy with a pilot silhouette.
  const body = ctx.createLinearGradient(0, -58, 0, 84);
  body.addColorStop(0, '#fff8ea');
  body.addColorStop(0.55, '#f7e3bc');
  body.addColorStop(1, '#d9b77c');
  ctx.beginPath();
  ctx.ellipse(0, 10, 43, 57, 0, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 34, 39, 30, 0, 0, Math.PI);
  ctx.fillStyle = '#e8552f';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -16, 25, 34, 0, 0, Math.PI * 2);
  const canopy = ctx.createLinearGradient(0, -50, 0, 18);
  canopy.addColorStop(0, '#bfeaf2');
  canopy.addColorStop(1, '#2b7a8c');
  ctx.fillStyle = canopy;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -22, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#3a2a3f';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-9, -30, 9, 16, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fill();
  // Courier satchel stripe and registration dots on the rear fuselage.
  text(ctx, 'SS-7', 0, 52, 17, '#fff7e8', 'center');

  // Propeller blur disc at the nose, with two blade ghosts.
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.beginPath();
  ctx.ellipse(0, -66, 74, 15, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2b2b3a';
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(0, -66);
  ctx.rotate(time * 46);
  ctx.fillStyle = 'rgba(43,43,58,0.55)';
  ctx.fillRect(-72, -3.5, 144, 7);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(0, -66, 10, 0, Math.PI * 2);
  ctx.fillStyle = '#e8552f';
  ctx.fill();
  ctx.restore();

  // Boost flame trails from the exhausts.
  if (player.boosting && state.mode === 'flying') {
    for (const side of [-1, 1]) {
      const fx = x + side * 34 * s + Math.sin(time * 40 + side) * 3;
      const fy = y + 78 * s;
      const flame = ctx.createLinearGradient(0, fy, 0, fy + 74);
      flame.addColorStop(0, 'rgba(255,209,102,0.9)');
      flame.addColorStop(0.5, 'rgba(255,120,60,0.55)');
      flame.addColorStop(1, 'rgba(255,80,40,0)');
      ctx.fillStyle = flame;
      poly(ctx, [{ x: fx - 9, y: fy }, { x: fx + 9, y: fy }, { x: fx, y: fy + 74 }], flame);
    }
  }
  return { x, y };
}

function drawParticles(ctx, state) {
  for (const particle of state.particles) {
    ctx.save();
    ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function panel(ctx, x, y, w, h, alpha = 0.62) {
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = `rgba(18,14,38,${alpha})`;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255,190,92,0.45)';
  ctx.stroke();
}

/** Compass ribbon across the top centre, heading in degrees with cardinal ticks. */
function drawCompass(ctx, state) {
  const heading = ((state.course.heading + state.player.bankVisual * 26) % 360 + 360) % 360;
  const cx = W / 2;
  panel(ctx, cx - 190, 16, 380, 46);
  const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round(heading / 15) * 15 + d) % 360 + 360) % 360;
    const x = cx + (deg - heading + (deg - heading > 180 ? -360 : deg - heading < -180 ? 360 : 0)) * 2.6;
    if (x < cx - 178 || x > cx + 178) continue;
    const label = cardinals[deg];
    if (label) text(ctx, label, x, 32, 15, '#ffe9b0', 'center');
    else {
      ctx.fillStyle = 'rgba(255,247,232,0.65)';
      ctx.fillRect(x - 1, 26, 2, 10);
    }
  }
  poly(ctx, [{ x: cx - 8, y: 50 }, { x: cx + 8, y: 50 }, { x: cx, y: 60 }], '#ffd166');
  text(ctx, `${String(Math.round(heading)).padStart(3, '0')}°`, cx, 82, 19, '#fff7e8', 'center');
}

/** Vertical tape gauge (altitude left, speed right) with a lit digital readout. */
function drawTape(ctx, x, label, value, unit, min, max, step, dangerBelow = null, windowSpan = null) {
  const y0 = 170;
  const y1 = 540;
  panel(ctx, x, y0 - 34, 92, y1 - y0 + 68);
  text(ctx, label, x + 46, y0 - 16, 14, '#ffcf87', 'center');
  const span = windowSpan ?? (max - min);
  const firstTick = Math.ceil((value - span / 2) / step) * step;
  for (let v = firstTick; v <= value + span / 2; v += step) {
    if (v < min || v > max) continue;
    const y = (y0 + y1) / 2 - ((v - value) / span) * (y1 - y0);
    ctx.fillStyle = 'rgba(255,247,232,0.55)';
    ctx.fillRect(x + 10, y - 1, 14, 2);
    text(ctx, String(v), x + 30, y, 13, 'rgba(255,247,232,0.85)', 'left', 600);
  }
  const danger = dangerBelow !== null && value < dangerBelow;
  roundRect(ctx, x + 6, (y0 + y1) / 2 - 19, 80, 38, 8);
  ctx.fillStyle = danger ? '#b32318' : '#f5a83d';
  ctx.fill();
  text(ctx, `${Math.round(value)}`, x + 46, (y0 + y1) / 2 - 1, 24, '#241436', 'center', 800);
  text(ctx, unit, x + 46, y1 + 20, 13, '#ffcf87', 'center');
}

function bar(ctx, x, y, w, h, fraction, fill, label, valueText) {
  text(ctx, label, x, y - 12, 13, '#ffcf87', 'left');
  text(ctx, valueText, x + w, y - 12, 13, '#fff7e8', 'right');
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  if (fraction > 0) {
    roundRect(ctx, x, y, Math.max(h, w * clamp(fraction, 0, 1)), h, h / 2);
    ctx.fillStyle = fill;
    ctx.fill();
  }
}

/** The full instrument HUD shown while flying. */
export function drawHud(ctx, state, time) {
  const player = state.player;
  drawCompass(ctx, state);
  drawTape(ctx, 18, 'ALT', player.y, 'metres', 0, 440, 40, 70, 240);
  drawTape(ctx, W - 110, 'SPEED', player.speed, 'knots', 0, 260, 20, null, 150);

  // Score, course and clock across the top corners.
  panel(ctx, 18, 16, 252, 74);
  text(ctx, 'SCORE', 36, 36, 13, '#ffcf87');
  text(ctx, String(state.score).padStart(6, '0'), 36, 66, 34, '#fff7e8', 'left', 800);
  panel(ctx, W - 270, 16, 252, 74);
  text(ctx, state.course.name.toUpperCase(), W - 36, 36, 13, '#ffcf87', 'right');
  const mins = Math.floor(state.elapsed / 60);
  const secs = Math.floor(state.elapsed % 60);
  text(ctx, `${mins}:${String(secs).padStart(2, '0')}  /  par ${Math.floor(state.course.parSeconds / 60)}:${String(state.course.parSeconds % 60).padStart(2, '0')}`, W - 36, 66, 24, '#fff7e8', 'right', 800);

  // Ring progress pips, centred under the compass.
  const total = state.course.rings.length;
  const pipW = 26;
  const startX = W / 2 - (total * pipW) / 2;
  state.course.rings.forEach((ring, i) => {
    const x = startX + i * pipW + pipW / 2;
    ctx.beginPath();
    ctx.arc(x, 122, 9, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle =
      ring.state === 'threaded' ? '#6effaa' : ring.state === 'missed' ? 'rgba(160,160,175,0.6)' : ring.state === 'next' ? '#ffd166' : 'rgba(255,209,102,0.4)';
    ctx.stroke();
    if (ring.state === 'threaded') {
      ctx.beginPath();
      ctx.arc(x, 122, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#6effaa';
      ctx.fill();
    }
  });
  text(ctx, `RINGS ${threadedCount(state.course)}/${total}`, W / 2, 148, 14, '#ffe9b0', 'center');

  // Fuel, hull and course progress along the bottom.
  panel(ctx, 18, H - 96, 300, 78);
  const fuelColor = player.fuel < 22 ? (Math.floor(time * 4) % 2 === 0 ? '#ff5a4d' : '#ffb36b') : '#ffd166';
  bar(ctx, 36, H - 58, 264, 14, player.fuel / 100, fuelColor, 'FUEL', `${Math.ceil(player.fuel)}%`);
  text(ctx, 'HULL', 36, H - 30, 13, '#ffcf87');
  for (let i = 0; i < HULL_MAX; i++) {
    const x = 92 + i * 34;
    poly(ctx, [
      { x, y: H - 40 }, { x: x + 22, y: H - 30 }, { x, y: H - 20 }, { x: x + 6, y: H - 30 },
    ], i < player.hull ? '#6effaa' : 'rgba(255,255,255,0.18)');
  }
  if (state.course.wind > 0) {
    text(ctx, `WIND ${state.windNow >= 0 ? '→' : '←'} ${Math.abs(Math.round(state.windNow))}`, 210, H - 30, 14, '#bfeaf2');
  }

  panel(ctx, W / 2 - 230, H - 64, 460, 46);
  bar(ctx, W / 2 - 212, H - 38, 424, 12, player.z / state.course.runwayZ, '#57d9c9', 'COURSE', `${Math.max(0, Math.round(state.course.runwayZ - player.z))} m to strip`);

  panel(ctx, W - 318, H - 96, 300, 78);
  text(ctx, 'STARS', W - 300, H - 72, 13, '#ffcf87');
  text(ctx, `★ ${state.stars}`, W - 300, H - 42, 26, '#ffe082', 'left', 800);
  text(ctx, state.muted ? 'SOUND OFF (M)' : 'SOUND ON (M)', W - 36, H - 42, 14, 'rgba(255,247,232,0.8)', 'right');

  if (player.fuel < 22 && state.mode === 'flying') {
    text(ctx, 'LOW FUEL — FIND A RED CAN', W / 2, 196, 24, Math.floor(time * 4) % 2 === 0 ? '#ff8a7a' : '#ffe9b0', 'center', 800);
  }
  if (state.message && time < state.messageUntil) {
    const fade = clamp((state.messageUntil - time) / 0.4, 0, 1);
    ctx.save();
    ctx.globalAlpha = fade;
    panel(ctx, W / 2 - 280, 214, 560, 58, 0.55);
    text(ctx, state.message, W / 2, 244, 27, '#fff7e8', 'center', 800);
    ctx.restore();
  }
  if (state.flash > 0) {
    ctx.fillStyle = `rgba(255,70,50,${state.flash * 0.28})`;
    ctx.fillRect(0, 0, W, H);
  }
}

/** Title screen: the live valley behind, big name, course cards and controls. */
export function drawTitle(ctx, state, time) {
  ctx.fillStyle = 'rgba(16,10,36,0.34)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'SAFFRON SLIPSTREAM', W / 2, 104, 76, '#ffd166', 'center', 900);
  text(ctx, 'C A N Y O N   C O U R I E R', W / 2, 152, 30, '#fff7e8', 'center', 800);
  text(ctx, 'Thread the courier rings. Dodge the spires. Land the strip.', W / 2, 192, 21, '#ffe9b0', 'center', 600);

  state.courses.forEach((course, i) => {
    const x = 150 + i * 340;
    const selected = i === state.courseIndex;
    panel(ctx, x, 404, 310, 150, selected ? 0.82 : 0.58);
    if (selected) {
      roundRect(ctx, x, 404, 310, 150, 14);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffd166';
      ctx.stroke();
    }
    text(ctx, course.name, x + 22, 436, 21, selected ? '#ffd166' : '#fff7e8');
    const words = course.brief.split(' ');
    let line = '';
    let ly = 468;
    for (const word of words) {
      if ((line + word).length > 34) {
        text(ctx, line.trim(), x + 22, ly, 15, 'rgba(255,247,232,0.88)', 'left', 500);
        ly += 21;
        line = '';
      }
      line += `${word} `;
    }
    if (line.trim()) text(ctx, line.trim(), x + 22, ly, 15, 'rgba(255,247,232,0.88)', 'left', 500);
    text(ctx, `Press ${i + 1}`, x + 22, 532, 14, '#ffcf87');
  });

  const pulse = 0.72 + Math.sin(time * 4) * 0.28;
  ctx.save();
  ctx.globalAlpha = pulse;
  text(ctx, 'PRESS ENTER OR CLICK TO TAKE OFF', W / 2, 606, 30, '#ffffff', 'center', 900);
  ctx.restore();
  text(ctx, CONTROLS_TEXT.slice(0, 3).join('   ·   '), W / 2, 648, 16, 'rgba(255,247,232,0.92)', 'center', 600);
  text(ctx, CONTROLS_TEXT.slice(3).join('   ·   '), W / 2, 672, 16, 'rgba(255,247,232,0.92)', 'center', 600);
  text(ctx, `Best score ${state.bestScore} · Rings pay 500, centre bonus, stars and near-misses add up`, W / 2, 696, 15, 'rgba(255,233,176,0.85)', 'center', 500);
}

/** Course-complete / victory / wreck summary panel with the full score breakdown. */
export function drawSummary(ctx, state) {
  ctx.fillStyle = 'rgba(16,10,36,0.52)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 330, 120, 660, 470, 0.88);
  const s = state.summary;
  text(ctx, s.title, W / 2, 182, 46, s.won ? '#6effaa' : '#ff8a7a', 'center', 900);
  text(ctx, s.subtitle, W / 2, 226, 20, '#ffe9b0', 'center', 600);
  const rows = [
    ['Rings threaded', `${s.rings} / ${s.ringsTotal}`],
    ['Stars collected', String(s.stars)],
    ['Near misses', String(s.nearMisses)],
    ['Time', `${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')} (par ${Math.floor(s.par / 60)}:${String(s.par % 60).padStart(2, '0')})`],
    ['Time bonus', `+${s.timeBonus}`],
    ['Hull bonus', `+${s.hullBonus}`],
    ['Course score', String(s.courseScore)],
    ['Total score', String(state.score)],
  ];
  rows.forEach(([label, value], i) => {
    const y = 278 + i * 34;
    text(ctx, label, W / 2 - 270, y, 20, 'rgba(255,247,232,0.88)', 'left', 600);
    text(ctx, value, W / 2 + 270, y, 20, '#fff7e8', 'right', 800);
  });
  text(ctx, s.nextLabel, W / 2, 556, 24, '#ffd166', 'center', 800);
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(16,10,36,0.55)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'PAUSED', W / 2, H / 2 - 30, 64, '#ffd166', 'center', 900);
  text(ctx, 'P or Esc to resume · R to restart the course', W / 2, H / 2 + 28, 22, '#fff7e8', 'center', 600);
}

/** One full frame: sky, peaks, terrain, trees, objects, clouds, plane, particles. */
export function drawScene(ctx, state, time) {
  drawSky(ctx, state);
  drawPeaks(ctx, state);
  drawTerrain(ctx, state);
  drawTrees(ctx, state);
  drawObjects(ctx, state, time);
  drawClouds(ctx, state, time);
  const planeAt = drawPlane(ctx, state, time);
  drawParticles(ctx, state);
  // Gentle vignette so the HUD edges stay readable over bright sky.
  const vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vignette.addColorStop(0, 'rgba(10,6,26,0)');
  vignette.addColorStop(1, 'rgba(10,6,26,0.34)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);
  return planeAt;
}
