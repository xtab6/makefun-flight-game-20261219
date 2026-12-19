// Saffron Slipstream — Canyon Courier, a make.fun flight-game entry (Node 22, stdlib only).
// The playable game lives in game/ as plain static files (offline, no network, no build step).
// This program hands it in: it copies game/ and screenshots/ beside this file into the output
// directory (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere) and writes dossier.json there
// with the vendored make.fun library, exactly as the scorer rebuilds it.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally: node serve.ts   then open the printed localhost address.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The grader mounts the output folder itself: create it if absent, clear only its contents,
// never remove the folder (removing a mounted folder fails with EPERM).
mkdirSync(out, { recursive: true });
for (const name of readdirSync(out)) {
  rmSync(join(out, name), { recursive: true, force: true });
}

cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps for this bounty: dossier text budget, 3-4 screenshots of at most 256 KiB,
// and the game tree limits (993 entries beside the output cap, 48 MiB, 1000-byte paths).
const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(`saffron-slipstream: wrote game/, screenshots/ and dossier.json (${dossier.length} bytes) to ${out}`);
