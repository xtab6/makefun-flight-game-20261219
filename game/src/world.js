// Deterministic canyon builder. A seeded generator lays out one course: the winding
// centreline, courier rings in sequence, rock spires, collectible stars, fuel cans,
// clouds and the landing strip at the end. Same seed, same course — screenshots and
// replays always show the identical valley.

import { WORLD } from './config.js';

/** Small fast seeded PRNG (mulberry32): course layout must not depend on Math.random. */
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Lateral offset of the valley centreline at distance z: two summed sine bends. */
export function centrelineAt(course, z) {
  const bend = course.bendA * Math.sin(z / course.bendLenA) + course.bendB * Math.sin(z / course.bendLenB + 1.7);
  return bend;
}

/**
 * Build one course from its config row and a seed. Rings sit on a reachable line near the
 * centreline; spires are kept off the exact ring line so a clean run always exists, but
 * close enough that lazy flying clips them.
 */
export function buildCourse(course, seed) {
  const rng = makeRng(seed * 7919 + course.rings * 104729);
  const built = {
    ...course,
    bendA: 120 + rng() * 90,
    bendLenA: 1500 + rng() * 700,
    bendB: 55 + rng() * 60,
    bendLenB: 620 + rng() * 380,
    rings: [],
    spires: [],
    stars: [],
    fuelCans: [],
    clouds: [],
    trees: [],
    peaks: [],
    runwayZ: course.length,
  };

  const firstRingZ = 700;
  const lastRingZ = course.length - 900;
  for (let i = 0; i < course.rings; i++) {
    const t = course.rings === 1 ? 0 : i / (course.rings - 1);
    const z = firstRingZ + t * (lastRingZ - firstRingZ);
    const sway = Math.sin(i * 1.35 + seed) * 150 * course.tightness;
    built.rings.push({
      index: i,
      z,
      x: centrelineAt(built, z) + sway + (rng() - 0.5) * 70,
      y: 150 + Math.sin(i * 0.9 + 0.6) * 78 + (rng() - 0.5) * 36,
      radius: 64 - Math.min(16, i * 1.6),
      state: 'waiting', // waiting | next | threaded | missed
    });
  }
  built.rings[0].state = 'next';

  for (let i = 0; i < course.spires; i++) {
    const z = 520 + rng() * (course.length - 1300);
    const nearRing = built.rings.some((r) => Math.abs(r.z - z) < 190);
    let x = centrelineAt(built, z) + (rng() - 0.5) * 2 * WORLD.valleyHalfWidth * course.tightness * 0.92;
    if (nearRing) x += x < centrelineAt(built, z) ? -190 : 190;
    built.spires.push({
      z,
      x: clamp(x, centrelineAt(built, z) - 430, centrelineAt(built, z) + 430),
      height: 120 + rng() * 230,
      width: 34 + rng() * 42,
      lean: (rng() - 0.5) * 0.22,
      passed: false,
      nearMissed: false,
    });
  }
  built.spires.sort((a, b) => a.z - b.z);

  for (let i = 0; i < course.stars; i++) {
    const z = 420 + (i / course.stars) * (course.length - 1100) + (rng() - 0.5) * 160;
    built.stars.push({
      z,
      x: centrelineAt(built, z) + Math.sin(i * 2.1) * 210 * course.tightness,
      y: 110 + ((i * 67) % 240),
      taken: false,
      spin: rng() * Math.PI * 2,
    });
  }

  for (let i = 0; i < course.fuelCans; i++) {
    const z = (course.length / (course.fuelCans + 1)) * (i + 1) + (rng() - 0.5) * 240;
    built.fuelCans.push({
      z,
      x: centrelineAt(built, z) + (rng() - 0.5) * 260,
      y: 120 + rng() * 170,
      taken: false,
    });
  }

  for (let i = 0; i < 46; i++) {
    built.clouds.push({
      z: rng() * course.length,
      x: (rng() - 0.5) * 1900,
      y: 455 + rng() * 235,
      scale: 0.7 + rng() * 1.5,
      drift: 2 + rng() * 5,
    });
  }
  for (let i = 0; i < 260; i++) {
    const z = rng() * course.length;
    const side = rng() < 0.5 ? -1 : 1;
    built.trees.push({
      z,
      x: centrelineAt(built, z) + side * (120 + rng() * 300) * course.tightness,
      scale: 0.7 + rng() * 1.1,
    });
  }
  for (let i = 0; i < 34; i++) {
    built.peaks.push({
      z: (i / 34) * course.length + rng() * 220,
      side: i % 2 === 0 ? -1 : 1,
      height: 300 + rng() * 420,
      width: 420 + rng() * 520,
      snow: rng() < 0.55,
    });
  }
  return built;
}

/** The ring the pilot must thread next, or null when every ring is resolved. */
export function nextRing(course) {
  return course.rings.find((r) => r.state === 'next') ?? null;
}

/** Count of threaded rings, for the HUD and the course summary. */
export function threadedCount(course) {
  return course.rings.filter((r) => r.state === 'threaded').length;
}
