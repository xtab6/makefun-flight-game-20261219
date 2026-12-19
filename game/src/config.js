// Saffron Slipstream — shared constants: view size, flight model tuning, scoring and the
// three courier courses. Everything the other modules need to agree on lives here so the
// world builder, the renderer and the flight loop never drift apart.

export const VIEW = { width: 1280, height: 720, horizon: 318 };
export const WORLD = {
  viewDistance: 2600, // metres of canyon drawn ahead of the aircraft
  segmentLength: 100, // one terrain strip, in metres
  valleyHalfWidth: 460, // lateral metres from centreline to the canyon wall base
  ceiling: 420, // highest flyable altitude, metres above the river
  floor: 26, // lowest safe altitude before the ground bites
};
export const FLIGHT = {
  cruiseSpeed: 118, // knots at neutral throttle
  minSpeed: 62,
  maxSpeed: 196,
  boostSpeed: 232,
  lateralRate: 210, // metres per second of sideways travel at full bank
  climbRate: 96, // metres per second at full pitch
  startAltitude: 190,
  fuelBurnPerSecond: 1.55, // percent of tank per second at cruise
  boostBurnMultiplier: 2.4,
};
export const SCORE = {
  ring: 500,
  ringCentreBonus: 250, // threading the middle of a ring
  star: 120,
  fuelCan: 60,
  nearMiss: 175, // shaving past a spire without touching it
  secondLeft: 12, // time bonus per second under par
  hullLeft: 400,
};
export const HULL_MAX = 3;

// Each course: a name the HUD shows, its ring count, par time, how tight the valley runs,
// how many rock spires guard it, the wind that pushes the aircraft sideways, and the
// palette the renderer paints its sky, walls and river with.
export const COURSES = [
  {
    id: 'dawn-valley',
    name: 'Course 1 · Dawn Valley',
    brief: 'Eight courier rings over a wide green valley. Learn the bank, mind the river.',
    rings: 8,
    parSeconds: 78,
    length: 5600,
    tightness: 1.0,
    spires: 9,
    stars: 14,
    fuelCans: 3,
    wind: 0,
    heading: 42,
    palette: {
      skyTop: '#2e5aa8', skyMid: '#7fb2e5', skyLow: '#ffd9a0', sun: '#fff3c4',
      farPeak: '#5d7fb8', nearPeak: '#3f6b4f', wall: '#7a5a3a', wallShade: '#5d422a',
      floor: '#69a854', floorShade: '#4e8a3e', river: '#4fc3d9', tree: '#2f6b35',
    },
  },
  {
    id: 'ember-gorge',
    name: 'Course 2 · Ember Gorge',
    brief: 'Ten rings through a red-rock gorge. Spires crowd the line; fuel runs thin.',
    rings: 10,
    parSeconds: 92,
    length: 7000,
    tightness: 0.78,
    spires: 17,
    stars: 16,
    fuelCans: 4,
    wind: 14,
    heading: 118,
    palette: {
      skyTop: '#4a2a7a', skyMid: '#c65d7b', skyLow: '#ffb36b', sun: '#ffe9b0',
      farPeak: '#7a4a6b', nearPeak: '#8a4a38', wall: '#a85a38', wallShade: '#7c3f28',
      floor: '#b07a45', floorShade: '#8a5c33', river: '#57b8c9', tree: '#5d6b2f',
    },
  },
  {
    id: 'dusk-summit',
    name: 'Course 3 · Dusk Summit',
    brief: 'Twelve rings above the snowline at dusk, gusting crosswind, one lit runway home.',
    rings: 12,
    parSeconds: 108,
    length: 8400,
    tightness: 0.64,
    spires: 24,
    stars: 18,
    fuelCans: 5,
    wind: 30,
    heading: 274,
    palette: {
      skyTop: '#1c2450', skyMid: '#5a4a9a', skyLow: '#ff9a7a', sun: '#ffd9a8',
      farPeak: '#4a5a9a', nearPeak: '#3a4a7a', wall: '#5a5f7a', wallShade: '#40445e',
      floor: '#8a94b8', floorShade: '#6b7396', river: '#7ad9e8', tree: '#2f4a5e',
    },
  },
];

export const CONTROLS_TEXT = [
  '← → or A D — bank left / right',
  '↑ ↓ or W S — climb / dive',
  'Shift — boost (burns fuel)   Space — air brake',
  'Mouse — steer toward pointer   Click — boost',
  'P pause · M mute · R restart · Enter start',
];
