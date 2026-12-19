# makefun-flight-game-20261219

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/xtab6/makefun-flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/xtab6/makefun-flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Saffron Slipstream — Canyon Courier**, a complete original flight game that plays offline in a desktop browser from static files. You are the canyon courier: thread glowing rings in sequence down three winding valleys (Dawn Valley, Ember Gorge, Dusk Summit), dodge rock spires for near-miss pay, scoop stars, grab red fuel cans before the tank runs dry, and put the plane down on the lit landing strip at the end of each course. Chase view over recognisable terrain — river, pine slopes, snow-capped peaks, canyon walls — with the aircraft in frame, instruments lit (altitude tape, speed tape, heading compass, fuel and hull), a target ring or runway always ahead, synthesised engine/chime/fanfare sound, and a full score summary after every course.

Controls: arrow keys or WASD to bank, climb and dive; Shift to boost (burns fuel); Space air brake; mouse steers toward the pointer and click boosts; touch drag steers; P pause, M mute, R restart, 1/2/3 pick a course on the title screen, Enter takes off.

## Run it

```sh
node serve.ts
# then open http://localhost:8080/
```

The graded entrypoint copies `game/` and `screenshots/` to the output directory and writes `dossier.json`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

No dependencies, no build step, no network requests: plain canvas 2D and WebAudio, all art drawn in code.

---

<sub>Entered on [make.fun](https://make.fun/?ref=dying&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
