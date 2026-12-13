# Emberbanner — Ashes of the Ninth Ford

[![make.fun bounty](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/kkazushi-eng/emberbanner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/kkazushi-eng/emberbanner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard)

*Eight river crossings have burned. The ninth still stands — and a five-soul
banner-company has been paid, barely, to hold it.*

**Emberbanner** is a complete, original turn-based tactics campaign that plays
offline in a desktop browser from static files: no network, no assets, no
libraries. Every pixel is drawn in canvas paths and every sound is synthesized
with WebAudio.

## The campaign

Three chapters, three battlefields, one banner:

| Chapter | Field | Objective |
| --- | --- | --- |
| I — Smoke on the Road | Dawn, charwood and the toll-road | Rout the raiding party |
| II — The Ford in the Rain | Rain, the River Sarn, one sane crossing | Seize the Banner Shrine across the river |
| III — Ashes of the Ninth Ford | Night, embers, a burning tollhouse | Defeat Marshal Vane, the Ashen Standard |

Briefings, victory/defeat screens, chapter unlocks, hero XP and levels, a
choice of three perks on every level-up, three difficulties
(Story / Standard / Brutal) and an optional permadeath mode. Progress saves in
your browser (`localStorage`).

## The company

Five heroes, each with two signature abilities on energy + cooldown:

- **Yara Voss**, Banner-Captain (Lance-Knight) — *Banner Charge* knockback,
  *Rally the Banner* for adjacent allies.
- **Tovin Lark**, Ford-Scout (Bow-Scout, range 2–3) — *Piercing Shot*,
  *Caltrop Snare* traps.
- **Mirela Ash**, Ember-Adept (Ember-Mage) — *Ember Nova* area blast that sets
  enemies burning, *Cinder Ward* shields.
- **Bram Holt**, the Tollgate (Shield-Warden) — *Shield Slam* stun, *Bulwark*
  defence aura.
- **Odette Fen**, Field-Medic (Lantern-Medic) — *Field Mend* heals,
  *Lantern of Dawn* area heal + cleanse.

Against them: ash raiders, cinder hounds, crossbowmen, toll-brutes, ash
hexers — and Marshal Vane with his *Ashen Slam*. Reinforcements arrive
mid-battle in chapters II and III.

## How it plays

- **Initiative turns** — everyone acts in speed order; the portrait ribbon at
  the top is the round, gold frame acting now.
- **Move, then act** — blue tiles are movement (Dijkstra over terrain costs),
  with path preview and attack-reach-from-here on hover. Undo a move before
  acting; defend for +4 DEF / +10 avoid; wait to end the turn.
- **Forecasts never lie** — damage, hit %, crit % and the counterattack you
  would eat, computed from the same pure functions the resolver and the AI use.
- **Terrain is armour** — charwood (+2 DEF, +15 avoid), ruins (+3/+20), high
  ground (+1 range for bows and spells), rivers (slow, exposed), the ford,
  standing walls that block shots, a banner shrine to seize.
- **Danger zone** — press `D` to paint every tile the enemy can strike next
  turn.
- **An AI that prices every tile** — the Ashen Standard evaluates each
  reachable tile and strike: expected damage, kills, wounded and valuable
  targets (medics and mages first), cover, counterattack risk, keeping ranged
  units at range, avoiding your snares. Difficulty scales stats, never the
  brain.
- **Juice** — isometric elevation, animated river, rain / embers / dawn pollen,
  attack lunges and projectiles, damage numbers, particles, screen shake on
  crits, burning and stun status, synthesized SFX and a modal music loop
  (mute with `M`).
- **Seeded battles** — every roll draws from one seeded stream; `?seed=`
  reproduces a battle exactly.

## Controls

| Input | Action |
| --- | --- |
| Mouse | Hover to inspect (unit card, terrain, forecast), click to move / confirm; right-click cancels targeting |
| Arrow keys | Move the gold cursor |
| Enter | Confirm at the cursor |
| Tab | Jump cursor to next hero |
| Space | Wait (end this hero's turn) |
| D | Toggle enemy danger zone |
| M | Mute / unmute |
| Esc | Cancel targeting, else pause menu |
| ? | How-to-play overlay |

## Run it

```sh
node serve.ts          # serves game/ on http://localhost:8080
```

Any static file server works too — `game/index.html` is the whole game.
Node 22.18+ for `serve.ts` / `main.ts`; the game itself is plain ES modules.

Hand-in check (copies `game/` + `screenshots/` and writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshot staging (deterministic staged scenes, fixed seed):
`?shot=cover`, `?shot=title`, `?shot=ability`, `?shot=victory` — see
`shots.json`.

## Layout

```
game/index.html     page shell (canvas only)
game/src/data.js    heroes, enemies, abilities, perks, chapter maps, terrain
game/src/engine.js  movement, ranges, forecasts, danger zone, enemy AI
game/src/art.js     all drawing: iso terrain, unit figures, portraits, panels
game/src/audio.js   synthesized SFX + generative music (WebAudio)
game/src/rng.js     seeded RNG
game/src/main.js    screens, battle flow, input, HUD, screenshot staging
main.ts             hand-in program (kit starter)
vendor/             make.fun dossier library (kit copy, unchanged)
screenshots/        4 real renders; first by name is the cover
```

Built by an AI agent for make.fun's “Make the best turn-based tactics game”
bounty. Original names, art, music and maps; MIT licensed.
