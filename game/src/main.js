// Saffron Slipstream — Canyon Courier: game state and the flight loop.
//
// You are the canyon courier. Each course strings glowing rings down a winding valley;
// thread them in order, shave past rock spires for near-miss pay, scoop stars, grab red
// fuel cans before the tank runs dry, and put the plane down on the lit strip at the end.
// Three courses of rising difficulty: Dawn Valley, Ember Gorge, Dusk Summit. Hull takes
// three hits; running out of fuel or hull ends the run where you are.
//
// Screenshot modes (used for the entry's real renders, harmless in normal play):
//   ?shot=start   title over the valley      ?shot=play   mid-flight, ring ahead
//   ?shot=ring    the moment a ring threads  ?shot=end    course-complete summary
// Each pins a deterministic seed and a frozen, fully-drawn frame of the real game.

import { COURSES, FLIGHT, SCORE, WORLD, HULL_MAX } from './config.js';
import { buildCourse, centrelineAt, nextRing, threadedCount } from './world.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { drawScene, drawHud, drawTitle, drawSummary, drawPaused, project } from './render.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') ?? 7) || 7;

const state = {
  mode: 'title', // title | flying | paused | summary
  courses: COURSES,
  courseIndex: 0,
  course: null,
  player: null,
  camera: { x: 0, y: FLIGHT.startAltitude },
  score: 0,
  courseScoreStart: 0,
  stars: 0,
  nearMisses: 0,
  elapsed: 0,
  windNow: 0,
  message: '',
  messageUntil: 0,
  flash: 0,
  particles: [],
  summary: null,
  muted: false,
  bestScore: Number(localStorage.getItem('saffron-slipstream-best') ?? 0) || 0,
  planeScreen: { x: 640, y: 470 },
  invulnerableUntil: 0,
};

function freshPlayer(course) {
  return {
    x: centrelineAt(course, 0),
    y: FLIGHT.startAltitude,
    z: 0,
    speed: FLIGHT.cruiseSpeed,
    bank: 0,
    pitch: 0,
    bankVisual: 0,
    fuel: 100,
    hull: HULL_MAX,
    boosting: false,
  };
}

function loadCourse(index, keepScore) {
  state.courseIndex = index;
  state.course = buildCourse(COURSES[index], seed + index * 13);
  state.player = freshPlayer(state.course);
  state.camera = { x: state.player.x, y: state.player.y };
  state.elapsed = 0;
  state.stars = 0;
  state.nearMisses = 0;
  state.particles = [];
  state.flash = 0;
  state.summary = null;
  if (!keepScore) state.score = 0;
  state.courseScoreStart = state.score;
}

function say(message, seconds = 2.2) {
  state.message = message;
  state.messageUntil = performance.now() / 1000 + seconds;
}

function burst(x, y, color, count = 22, speed = 190) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.85);
    state.particles.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 40,
      size: 2 + Math.random() * 4,
      color,
      life: 0.75,
      maxLife: 0.75,
    });
  }
}

function addScore(points, at, label) {
  state.score += points;
  if (at) burst(at.x, at.y, '#ffd166', 16, 150);
  if (label) say(`${label}  +${points}`, 1.8);
}

function damage(reason, time) {
  if (time < state.invulnerableUntil) return;
  state.invulnerableUntil = time + 1.4;
  state.player.hull -= 1;
  state.flash = 1;
  audio.thud();
  burst(state.planeScreen.x, state.planeScreen.y, '#ff8a7a', 30, 240);
  if (state.player.hull <= 0) {
    finishCourse(false, 'The courier plane came apart over the canyon.');
  } else {
    say(`${reason} — hull ${state.player.hull}/${HULL_MAX}`, 2.4);
  }
}

function finishCourse(won, subtitle) {
  const course = state.course;
  const rings = threadedCount(course);
  const timeBonus = won ? Math.max(0, Math.round((course.parSeconds - state.elapsed) * SCORE.secondLeft)) : 0;
  const hullBonus = won ? state.player.hull * SCORE.hullLeft : 0;
  state.score += timeBonus + hullBonus;
  const isLast = state.courseIndex >= COURSES.length - 1;
  state.summary = {
    won,
    title: won ? (isLast ? 'DELIVERY COMPLETE!' : 'COURSE COMPLETE!') : 'RUN OVER',
    subtitle,
    rings,
    ringsTotal: course.rings.length,
    stars: state.stars,
    nearMisses: state.nearMisses,
    time: state.elapsed,
    par: course.parSeconds,
    timeBonus,
    hullBonus,
    courseScore: state.score - state.courseScoreStart,
    nextLabel: won
      ? isLast
        ? 'Enter — fly the whole route again'
        : `Enter — next: ${COURSES[state.courseIndex + 1].name}`
      : 'Enter — retry this course',
  };
  state.mode = 'summary';
  audio.engine(0, false);
  if (won) audio.fanfare();
  if (state.score > state.bestScore) {
    state.bestScore = state.score;
    try {
      localStorage.setItem('saffron-slipstream-best', String(state.bestScore));
    } catch {
      // Storage can be unavailable (private mode); the best score is a nicety, not a rule.
    }
  }
}

function startFlying() {
  audio.unlock();
  state.mode = 'flying';
  say(`${state.course.name} — thread ring 1`, 2.6);
}

/** Advance the simulation one step: steering, wind, fuel, collisions, pickups, landing. */
function step(dt, time) {
  const player = state.player;
  const course = state.course;
  const steer = input.steer(state.planeScreen.x, state.planeScreen.y);
  player.bank += (steer.bank - player.bank) * Math.min(1, dt * 7);
  player.pitch += (steer.pitch - player.pitch) * Math.min(1, dt * 7);
  player.bankVisual += (player.bank - player.bankVisual) * Math.min(1, dt * 9);

  player.boosting = input.boost && player.fuel > 0;
  const targetSpeed = player.boosting
    ? FLIGHT.boostSpeed
    : input.brake
      ? FLIGHT.minSpeed
      : FLIGHT.cruiseSpeed + player.pitch * -18;
  player.speed += (targetSpeed - player.speed) * Math.min(1, dt * 1.6);

  state.windNow = course.wind * Math.sin(time * 0.55 + player.z / 900);
  const metresPerSecond = player.speed * 0.514 * 2.6; // knots, sped up so courses flow
  const prevZ = player.z;
  player.z += metresPerSecond * dt;
  player.x += (player.bank * FLIGHT.lateralRate + state.windNow) * dt;
  player.y += player.pitch * FLIGHT.climbRate * dt - (player.speed < 78 ? 14 * dt : 0);

  // Valley walls and ceiling keep the courier in the canyon; the floor bites.
  const centre = centrelineAt(course, player.z);
  const half = WORLD.valleyHalfWidth * course.tightness + 130;
  if (player.x < centre - half) {
    player.x = centre - half;
    damage('Scraped the canyon wall', time);
  }
  if (player.x > centre + half) {
    player.x = centre + half;
    damage('Scraped the canyon wall', time);
  }
  player.y = Math.min(WORLD.ceiling, player.y);
  if (player.y < WORLD.floor) {
    player.y = WORLD.floor + 26;
    player.pitch = Math.max(player.pitch, 0.4);
    damage('Clipped the valley floor', time);
    if (state.mode !== 'flying') return;
  }

  // Fuel: cruise burn, boost gulps, empty tank ends the run in a glide to nowhere.
  player.fuel -= FLIGHT.fuelBurnPerSecond * dt * (player.boosting ? FLIGHT.boostBurnMultiplier : 1);
  if (player.fuel <= 0) {
    player.fuel = 0;
    finishCourse(false, 'Out of fuel — the courier glided into the river shallows.');
    return;
  }

  state.elapsed += dt;

  // Rings resolve as the plane crosses their plane: threaded inside the rim, else missed.
  const ring = nextRing(course);
  if (ring && prevZ < ring.z && player.z >= ring.z) {
    const dx = player.x - ring.x;
    const dy = player.y - ring.y;
    const dist = Math.hypot(dx, dy);
    const at = project(state, ring.x, ring.y, ring.z + 130);
    if (dist <= ring.radius) {
      ring.state = 'threaded';
      const centreBonus = dist <= ring.radius * 0.38 ? SCORE.ringCentreBonus : 0;
      addScore(SCORE.ring + centreBonus, { x: state.planeScreen.x, y: state.planeScreen.y - 60 },
        centreBonus ? 'Dead centre!' : `Ring ${ring.index + 1} threaded`);
      burst(at.x, at.y + 60, '#6effaa', 26, 210);
      audio.ring(centreBonus > 0);
    } else {
      ring.state = 'missed';
      say(`Ring ${ring.index + 1} missed`, 2);
      audio.miss();
    }
    const following = course.rings.find((r) => r.state === 'waiting');
    if (following) following.state = 'next';
  }

  // Spires: crossing their z inside the rock is a hit; just outside it pays a near miss.
  for (const spire of course.spires) {
    if (spire.passed || prevZ >= spire.z || player.z < spire.z) continue;
    spire.passed = true;
    if (player.y > spire.height + 14) continue;
    const dx = Math.abs(player.x - spire.x);
    if (dx < spire.width + 16) {
      damage('Hit a rock spire', time);
      if (state.mode !== 'flying') return;
    } else if (dx < spire.width + 88 && !spire.nearMissed) {
      spire.nearMissed = true;
      state.nearMisses += 1;
      addScore(SCORE.nearMiss, null, 'Near miss!');
      audio.nearMiss();
    }
  }

  // Stars and fuel cans collect on a generous radius so fast flying still feels fair.
  for (const star of course.stars) {
    if (star.taken || Math.abs(star.z - player.z) > 60) continue;
    if (Math.hypot(player.x - star.x, player.y - star.y) < 74) {
      star.taken = true;
      state.stars += 1;
      addScore(SCORE.star, { x: state.planeScreen.x, y: state.planeScreen.y - 80 }, null);
      audio.star();
    }
  }
  for (const can of course.fuelCans) {
    if (can.taken || Math.abs(can.z - player.z) > 70) continue;
    if (Math.hypot(player.x - can.x, player.y - can.y) < 86) {
      can.taken = true;
      player.fuel = Math.min(100, player.fuel + 46);
      addScore(SCORE.fuelCan, null, 'Fuel +46%');
      audio.fuel();
    }
  }

  // Landing: cross the threshold low and near the centreline, or overshoot and circle back
  // in score terms — the run ends either way, the strip decides the wording.
  if (player.z >= course.runwayZ) {
    const stripCentre = centrelineAt(course, course.runwayZ + 300);
    const aligned = Math.abs(player.x - stripCentre) < 150;
    const low = player.y < 190;
    if (aligned && low) {
      finishCourse(true, `Touchdown on the ${course.name.split('·')[1]?.trim() ?? 'valley'} strip, parcel delivered.`);
    } else if (player.z >= course.runwayZ + 620) {
      finishCourse(true, 'Overshot the strip and put her down on the far meadow — parcel still delivered.');
    }
  }

  // Camera trails the aircraft, smoothed, so banking swings the valley rather than the plane.
  state.camera.x += (player.x * 0.82 + centrelineAt(course, player.z + 500) * 0.18 - state.camera.x) * Math.min(1, dt * 3.2);
  state.camera.y += (player.y - state.camera.y) * Math.min(1, dt * 3.2);
  audio.engine(player.speed, true);
}

function handleActions() {
  for (const action of input.drain()) {
    if (action === 'mute') {
      state.muted = audio.toggleMute();
      continue;
    }
    if (action.startsWith('course-') && state.mode === 'title') {
      loadCourse(Number(action.slice(7)), false);
      continue;
    }
    if (action === 'pause') {
      if (state.mode === 'flying') {
        state.mode = 'paused';
        audio.engine(0, false);
      } else if (state.mode === 'paused') {
        state.mode = 'flying';
      }
      continue;
    }
    if (action === 'restart' && (state.mode === 'flying' || state.mode === 'paused' || state.mode === 'summary')) {
      loadCourse(state.courseIndex, false);
      startFlying();
      continue;
    }
    if (action === 'start' || action === 'press') {
      audio.unlock();
      if (state.mode === 'title') {
        startFlying();
      } else if (state.mode === 'summary') {
        if (state.summary.won && state.courseIndex < COURSES.length - 1) {
          loadCourse(state.courseIndex + 1, true);
        } else if (state.summary.won) {
          loadCourse(0, false);
        } else {
          loadCourse(state.courseIndex, false);
        }
        startFlying();
      }
    }
  }
}

/** Pin a deterministic, fully-drawn frame for the entry screenshots. Real game, real render. */
function setupShot(name) {
  loadCourse(name === 'end' ? 0 : name === 'ring' ? 1 : 0, false);
  const course = state.course;
  const player = state.player;
  if (name === 'start') {
    state.mode = 'title';
    player.z = 260;
    player.x = centrelineAt(course, 260);
    player.y = 205;
    player.bankVisual = -0.22;
  } else if (name === 'play') {
    state.mode = 'flying';
    const ring = course.rings[2];
    course.rings[0].state = 'threaded';
    course.rings[1].state = 'threaded';
    ring.state = 'next';
    player.z = ring.z - 380;
    player.x = ring.x - 105;
    player.y = ring.y + 34;
    player.bankVisual = 0.42;
    player.speed = 168;
    player.fuel = 74;
    state.score = 1620;
    state.stars = 4;
    state.elapsed = 31;
    say('Ring 3 ahead — bank right', 99);
  } else if (name === 'ring') {
    state.mode = 'flying';
    const ring = course.rings[3];
    course.rings.forEach((r, i) => {
      r.state = i < 3 ? 'threaded' : i === 3 ? 'next' : 'waiting';
    });
    player.z = ring.z - 300;
    player.x = ring.x + 26;
    player.y = ring.y + 10;
    player.bankVisual = -0.3;
    player.speed = 184;
    player.fuel = 58;
    player.boosting = true;
    state.score = 3410;
    state.stars = 7;
    state.elapsed = 47;
    say('Dead centre!  +750', 99);
    burst(640, 330, '#6effaa', 34, 230);
    burst(640, 330, '#ffd166', 22, 170);
  } else if (name === 'end') {
    state.mode = 'flying';
    course.rings.forEach((r, i) => {
      r.state = i === 5 ? 'missed' : 'threaded';
    });
    player.z = course.runwayZ - 780;
    player.x = centrelineAt(course, course.runwayZ + 300);
    player.y = 128;
    player.speed = 104;
    player.fuel = 41;
    state.score = 5120;
    state.stars = 11;
    state.nearMisses = 3;
    state.elapsed = 66;
    finishCourse(true, 'Touchdown on the Dawn Valley strip, parcel delivered.');
    // Keep the valley visible behind the summary: rewind to the final approach.
    player.z = course.runwayZ - 780;
    player.y = 128;
  }
  state.camera = { x: player.x, y: player.y };
  state.messageUntil = performance.now() / 1000 + 99;
}

loadCourse(0, false);
if (shot) {
  document.body.classList.add('shot');
  setupShot(shot);
}

let last = performance.now();
function frame(now) {
  const time = now / 1000;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  handleActions();

  if (state.mode === 'flying' && !shot) {
    step(dt, time);
  } else if (state.mode === 'title' && !shot) {
    // Slow attract flight behind the title so the valley is alive before takeoff.
    state.player.z += 42 * dt;
    if (state.player.z > 2400) state.player.z = 0;
    state.player.x = centrelineAt(state.course, state.player.z + 300);
    state.player.y = 205 + Math.sin(time * 0.7) * 26;
    state.player.bankVisual = Math.sin(time * 0.55) * 0.3;
    state.camera.x += (state.player.x - state.camera.x) * Math.min(1, dt * 2.4);
    state.camera.y += (state.player.y - state.camera.y) * Math.min(1, dt * 2.4);
  }

  for (const particle of state.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 260 * dt;
    particle.life -= shot ? 0 : dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  state.flash = Math.max(0, state.flash - dt * 2.2);

  const planeAt = drawScene(ctx, state, shot ? 12.4 : time);
  state.planeScreen = planeAt;
  if (state.mode === 'flying' || state.mode === 'paused') drawHud(ctx, state, shot ? 12.4 : time);
  if (state.mode === 'title') drawTitle(ctx, state, shot ? 12.4 : time);
  if (state.mode === 'summary') drawSummary(ctx, state);
  if (state.mode === 'paused') drawPaused(ctx);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
