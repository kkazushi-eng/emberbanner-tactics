// main.js — Emberbanner: Ashes of the Ninth Ford.
// A complete turn-based tactics campaign in plain canvas: five heroes,
// three chapters, initiative turns, terrain, abilities, an enemy AI that
// prices every tile, and Marshal Vane waiting in the shallows.
//
// Screens: title -> chapter select -> briefing -> battle -> victory /
// defeat -> perk choices -> next chapter. Progress (unlocked chapters,
// hero levels, perks, settings) persists in localStorage. Battles are
// seeded (?seed=) and screenshot staging lives at ?shot=cover|title|
// ability|victory. No network, no assets: art.js draws, audio.js sings.

import { CHAPTERS, HEROES, ENEMY_TYPES, ABILITIES, PERKS, DIFFICULTIES, TERRAIN, GAME_TITLE, GAME_SUBTITLE } from './data.js';
import { Rng, tileHash } from './rng.js';
import {
  makeGrid, moveRange, attackTiles, canAttack, forecast, dangerZone,
  planEnemy, initiativeOrder, terrainAt, unitAt, manhattan, key, inBounds,
} from './engine.js';
import {
  TW, TH, PALETTES, tileToScreen, screenToTile, tileLift, diamondPath,
  drawTile, drawFigure, drawPortrait, drawEmblem, drawPanel, drawBar,
  roundRectPath, shade, FONT, text, wrapText,
} from './art.js';
import { startAudio, setMuted, isMuted, sfx } from './audio.js';

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED_PARAM = params.get('seed');

// ------------------------------------------------------------ save data
const SAVE_KEY = 'emberbanner-save-v1';
function freshSave() {
  return {
    unlocked: 1,
    heroes: Object.fromEntries(HEROES.map((h) => [h.id, { level: 1, xp: 0, perks: [], dead: false }])),
    settings: { difficulty: 1, permadeath: false, muted: false },
  };
}
let save = freshSave();
try {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) {
    const parsed = JSON.parse(raw);
    save = { ...freshSave(), ...parsed, settings: { ...freshSave().settings, ...(parsed.settings || {}) } };
    for (const h of HEROES) save.heroes[h.id] = { ...freshSave().heroes[h.id], ...(save.heroes[h.id] || {}) };
  }
} catch { /* private mode: play session-only */ }
function persist() {
  if (SHOT) return; // staged screenshots never touch the player's save
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* ignore */ }
}
if (SHOT) save = freshSave(); // deterministic staged scenes, any profile
setMuted(!!save.settings.muted);

// ------------------------------------------------------------ app state
let screen = 'title'; // title | chapters | briefing | battle | victory | defeat | perks
let showHowto = false;
let paused = false;
let briefingChapter = 0;
let B = null; // battle state
let buttons = [];
let mouse = { x: -99, y: -99, down: false };
let uidCounter = 1;
let globalT = 0;
let pendingPerks = []; // [{heroId, choices:[perk]}]
let lastVictory = null;

const difficulty = () => DIFFICULTIES[save.settings.difficulty] || DIFFICULTIES[1];

// ------------------------------------------------------------ units
function applyBuffs(unit) {
  unit.buffs = {};
  for (const b of unit.buffList) {
    for (const [stat, val] of Object.entries(b.stats)) unit.buffs[stat] = (unit.buffs[stat] || 0) + val;
  }
}
function addBuff(unit, stats, rounds, label) {
  unit.buffList.push({ stats, rounds, label });
  applyBuffs(unit);
}

function makeHero(def, x, y) {
  const prog = save.heroes[def.id] || { level: 1, xp: 0, perks: [] };
  const lvl = prog.level;
  const unit = {
    uid: uidCounter++, id: def.id, typeId: def.id, side: 'hero',
    name: def.name, title: def.title, className: def.className, quote: def.quote,
    x, y, level: lvl, xp: prog.xp,
    maxHp: def.hp + def.growth.hp * (lvl - 1),
    atk: def.atk + def.growth.atk * (lvl - 1),
    def: def.def + def.growth.def * (lvl - 1),
    spd: def.spd + def.growth.spd * (lvl - 1),
    move: def.move, range: def.range.slice(), hit: def.hit, crit: def.crit,
    abilities: def.abilities.slice(), look: def.look, boss: false,
    energy: 40, shield: 0, alive: true, facing: 1,
    cooldowns: {}, buffList: [], buffs: {}, status: {},
    px: null, py: null, flash: 0, lunge: 0, raise: 0, alpha: 1, regen: 0,
    kills: 0,
  };
  for (const perkId of prog.perks) {
    const perk = PERKS.find((p) => p.id === perkId);
    if (perk) applyPerkStats(unit, perk);
  }
  unit.hp = unit.maxHp;
  return unit;
}

function applyPerkStats(unit, perk) {
  const a = perk.apply;
  if (a.hp) { unit.maxHp += a.hp; unit.hp = Math.min(unit.maxHp, (unit.hp || unit.maxHp) + a.hp); }
  if (a.atk) unit.atk += a.atk;
  if (a.def) unit.def += a.def;
  if (a.spd) unit.spd += a.spd;
  if (a.move) unit.move += a.move;
  if (a.hit) unit.hit += a.hit;
  if (a.crit) unit.crit += a.crit;
  if (a.energy) unit.energy = Math.min(100, unit.energy + a.energy);
  if (a.regen) unit.regen += a.regen;
}

function makeEnemy(typeId, x, y) {
  const def = ENEMY_TYPES[typeId];
  const diff = difficulty();
  const unit = {
    uid: uidCounter++, id: typeId + '-' + uidCounter, typeId, side: 'enemy',
    name: def.name, title: def.title || '', className: def.className,
    x, y, level: 1, xpValue: def.xp,
    maxHp: Math.round(def.hp * diff.enemyHp),
    atk: Math.round(def.atk * diff.enemyAtk),
    def: def.def, spd: def.spd, move: def.move, range: def.range.slice(),
    hit: def.hit, crit: def.crit, abilities: (def.abilities || []).slice(),
    look: def.look, boss: !!def.boss,
    energy: 45, shield: 0, alive: true, facing: -1,
    cooldowns: {}, buffList: [], buffs: {}, status: {},
    px: null, py: null, flash: 0, lunge: 0, raise: 0, alpha: 1, regen: 0,
    kills: 0,
  };
  unit.hp = unit.maxHp;
  return unit;
}

// ------------------------------------------------------------ battle setup
function boardOrigin(grid) {
  return {
    x: W / 2 - ((grid.w - 1) - (grid.h - 1)) * (TW / 4),
    y: 102,
  };
}

function startBattle(chapterIdx, seedOverride) {
  const chapter = CHAPTERS[chapterIdx];
  const grid = makeGrid(chapter);
  const seed = seedOverride ?? SEED_PARAM ?? ('ford-' + chapter.id + '-' + Math.floor(Math.random() * 1e9));
  const rng = new Rng(seed);
  const units = [];
  const livingHeroes = HEROES.filter((h) => !save.heroes[h.id].dead);
  livingHeroes.forEach((def, i) => {
    const [x, y] = chapter.heroes[Math.min(i, chapter.heroes.length - 1)];
    units.push(makeHero(def, x, y));
  });
  for (const [type, x, y] of chapter.enemies) units.push(makeEnemy(type, x, y));
  B = {
    chapter, chapterIdx, grid, units, rng, seed,
    origin: boardOrigin(grid),
    round: 1, order: [], turnIdx: -1, active: null,
    phase: 'intro', moveTiles: new Map(), selectedAbility: null,
    hover: null, cursor: { x: chapter.heroes[0][0], y: chapter.heroes[0][1] },
    danger: false, traps: [], particles: [], floaters: [], projectiles: [],
    anim: null, waitTimer: 0, banner: null, log: [],
    stats: { kills: 0, damageDealt: 0, damageTaken: 0, heals: 0 },
    shake: 0, t: 0, frozen: false, movedFrom: null, hasMoved: false,
    weather: makeWeather(chapter.weather, rng),
    over: false,
  };
  screen = 'battle';
  paused = false;
  logEvent(chapter.objectiveText);
  showBanner(chapter.name.replace(/^Chapter [IVX]+ — /, ''), chapter.objectiveText, 2.6);
  B.waitTimer = 1.1;
  B.phase = 'wait';
  B.afterWait = () => beginRound(true);
}

function makeWeather(kind, rng) {
  const drops = [];
  const count = kind === 'rain' ? 170 : kind === 'embers' ? 90 : 60;
  for (let i = 0; i < count; i++) {
    drops.push({ x: rng.next() * W, y: rng.next() * H, s: 0.5 + rng.next(), ph: rng.next() * 7 });
  }
  return { kind, drops };
}

function logEvent(msg) {
  if (!B) return;
  B.log.push(msg);
  if (B.log.length > 5) B.log.shift();
}
function showBanner(title, sub, dur = 2) {
  if (B) B.banner = { title, sub, t: 0, dur };
}

// ------------------------------------------------------------ turn flow
function beginRound(first = false) {
  if (!B || B.over) return;
  // Waves arrive at the start of their round.
  for (const wave of B.chapter.waves) {
    if (wave.round === B.round && !wave.spawned) {
      wave.spawned = true;
      for (const [type, x, y] of wave.units) {
        if (!unitAt(B.units, x, y)) {
          const u = makeEnemy(type, x, y);
          B.units.push(u);
          burst(tileCenter(x, y), '#ff8a3c', 16, 90);
        }
      }
      showBanner('Reinforcements!', 'More of the Ashen Standard pour onto the field.', 1.8);
      logEvent('Enemy reinforcements arrived!');
      sfx.turn();
    }
  }
  // Buffs tick down at round start.
  for (const u of B.units) {
    u.buffList = u.buffList.filter((b) => --b.rounds > 0);
    applyBuffs(u);
  }
  B.order = initiativeOrder(B.units);
  B.turnIdx = -1;
  if (!first) showBanner('Round ' + B.round, '', 1.1);
  nextTurn();
}

function nextTurn() {
  if (!B || B.over) return;
  B.active = null;
  B.selectedAbility = null;
  B.hasMoved = false;
  B.movedFrom = null;
  while (true) {
    B.turnIdx++;
    if (B.turnIdx >= B.order.length) {
      B.round++;
      beginRound();
      return;
    }
    const unit = B.order[B.turnIdx];
    if (!unit.alive) continue;
    B.active = unit;
    B.cursor = { x: unit.x, y: unit.y };
    // Start-of-turn upkeep: energy, cooldowns, burn, regen.
    unit.energy = Math.min(100, unit.energy + 14);
    for (const id of Object.keys(unit.cooldowns)) unit.cooldowns[id] = Math.max(0, unit.cooldowns[id] - 1);
    if (unit.regen > 0 && unit.hp < unit.maxHp) {
      healUnit(unit, unit.regen, null, true);
    }
    if (unit.status.burn > 0) {
      unit.status.burn--;
      floater(unit, 'Burn 4', '#ff9a3c');
      burst(tileCenter(unit.x, unit.y), '#ff7a2e', 12, 70);
      applyDamage(unit, 4, null, { silent: true });
      if (checkBattleEnd()) return;
      if (!unit.alive) continue;
    }
    if (unit.status.stun > 0) {
      unit.status.stun--;
      floater(unit, 'Stunned!', '#ffe27a');
      logEvent(unit.name + ' is stunned and loses the turn.');
      B.phase = 'wait';
      B.waitTimer = 0.85;
      B.afterWait = () => endActivation();
      return;
    }
    break;
  }
  const unit = B.active;
  if (unit.side === 'hero') {
    B.phase = 'move';
    B.moveTiles = moveRange(B.grid, B.units, unit);
    sfx.turn();
    logEvent(unit.name + '\u2019s turn.');
  } else {
    B.phase = 'enemy';
    B.waitTimer = 0.55;
    B.afterWait = () => runEnemyTurn(unit);
  }
}

function endActivation() {
  if (!B || B.over) return;
  const unit = B.active;
  // Seize objective: a hero ending their turn on the shrine plants the banner.
  if (unit && unit.alive && unit.side === 'hero' && B.chapter.objective === 'seize'
      && terrainAt(B.grid, unit.x, unit.y).key === 'shrine') {
    winBattle(unit.name + ' plants the Emberbanner on the shrine!');
    return;
  }
  if (checkBattleEnd()) return;
  nextTurn();
}

function checkBattleEnd() {
  if (!B || B.over) return true;
  const heroesAlive = B.units.some((u) => u.alive && u.side === 'hero');
  const enemiesAlive = B.units.some((u) => u.alive && u.side === 'enemy');
  const boss = B.units.find((u) => u.boss);
  if (!heroesAlive) { loseBattle(); return true; }
  if (B.chapter.objective === 'rout' && !enemiesAlive) { winBattle('The road is clear. The raiders break and run.'); return true; }
  if (B.chapter.objective === 'boss' && boss && !boss.alive) { winBattle('The Ashen Standard falls into the shallows.'); return true; }
  if (B.chapter.objective === 'seize' && !enemiesAlive) { winBattle('No enemy remains to contest the shrine.'); return true; }
  return false;
}

function winBattle(reason) {
  if (B.over) return;
  B.over = true;
  B.phase = 'over';
  sfx.victory();
  // Persist hero progress: XP, levels, permadeath, unlocks.
  pendingPerks = [];
  const results = [];
  for (const unit of B.units.filter((u) => u.side === 'hero')) {
    const prog = save.heroes[unit.id];
    prog.xp = unit.xp;
    let leveled = false;
    while (prog.xp >= 100) {
      prog.xp -= 100;
      prog.level++;
      leveled = true;
      const choices = [];
      const pool = PERKS.slice();
      while (choices.length < 3 && pool.length) {
        choices.push(pool.splice(B.rng.int(0, pool.length - 1), 1)[0]);
      }
      pendingPerks.push({ heroId: unit.id, heroName: unit.name, level: prog.level, choices });
    }
    if (!unit.alive && save.settings.permadeath) prog.dead = true;
    results.push({ unit, leveled, level: prog.level, xp: prog.xp });
  }
  save.unlocked = Math.max(save.unlocked, Math.min(CHAPTERS.length, B.chapterIdx + 2));
  persist();
  lastVictory = { reason, results, chapterIdx: B.chapterIdx, stats: { ...B.stats }, rounds: B.round };
  B.waitTimer = 1.4;
  B.afterWait = () => { screen = 'victory'; };
}

function loseBattle() {
  if (B.over) return;
  B.over = true;
  B.phase = 'over';
  sfx.defeat();
  if (save.settings.permadeath) {
    for (const unit of B.units.filter((u) => u.side === 'hero' && !u.alive)) {
      save.heroes[unit.id].dead = true;
    }
    persist();
  }
  B.waitTimer = 1.4;
  B.afterWait = () => { screen = 'defeat'; };
}

// ------------------------------------------------------------ combat
function tileCenter(x, y) {
  const terr = terrainAt(B.grid, x, y);
  const p = tileToScreen(B.origin, x, y, tileLift(terr.key));
  return { x: p.x, y: p.y };
}
function unitScreenPos(unit) {
  if (unit.px !== null) return { x: unit.px, y: unit.py };
  const c = tileCenter(unit.x, unit.y);
  return { x: c.x, y: c.y + 8 };
}

function floater(unit, str, color = '#ffffff', big = false) {
  const p = unitScreenPos(unit);
  B.floaters.push({ x: p.x, y: p.y - 62, str, color, t: 0, dur: big ? 1.5 : 1.1, big });
}
function burst(pos, color, count = 14, speed = 110) {
  for (let i = 0; i < count; i++) {
    const a = B.rng.next() * Math.PI * 2;
    const v = speed * (0.3 + B.rng.next() * 0.9);
    B.particles.push({
      x: pos.x, y: pos.y - 18, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 55,
      t: 0, dur: 0.45 + B.rng.next() * 0.55, color, size: 1.6 + B.rng.next() * 2.8, grav: 190,
    });
  }
}

function healUnit(unit, amount, source, quiet = false) {
  const healed = Math.min(amount, unit.maxHp - unit.hp);
  unit.hp += healed;
  if (healed > 0 && !quiet) {
    floater(unit, '+' + healed, '#8fe88f');
    burst(tileCenter(unit.x, unit.y), '#a8e8a0', 10, 55);
    if (B) B.stats.heals += healed;
  } else if (healed > 0) {
    floater(unit, '+' + healed, '#8fe88f');
  }
  return healed;
}

function applyDamage(target, amount, source, opts = {}) {
  let remaining = amount;
  if (target.shield > 0) {
    const soaked = Math.min(target.shield, remaining);
    target.shield -= soaked;
    remaining -= soaked;
    if (soaked > 0 && !opts.silent) floater(target, 'Shield -' + soaked, '#bcd8ff');
  }
  target.hp -= remaining;
  target.flash = 1;
  if (B) {
    if (target.side === 'enemy') B.stats.damageDealt += amount;
    else B.stats.damageTaken += amount;
  }
  if (target.hp <= 0 && target.alive) {
    target.hp = 0;
    target.alive = false;
    target.alpha = 1;
    sfx.death();
    burst(tileCenter(target.x, target.y), target.side === 'hero' ? '#7ab8e8' : '#ff8a5a', 26, 140);
    floater(target, target.side === 'hero' ? 'FALLEN' : 'Slain!', '#ffd9a0', true);
    logEvent(target.name + (target.side === 'hero' ? ' has fallen!' : ' is slain.'));
    if (source && source.side === 'hero' && target.side === 'enemy') {
      source.kills++;
      B.stats.kills++;
      gainXp(source, target.xpValue || 30);
    }
    if (target.side === 'hero' && save.settings.permadeath) {
      logEvent(target.name + ' will not return. (Permadeath)');
    }
  }
  return remaining;
}

function gainXp(hero, amount) {
  hero.xp += amount;
  floater(hero, '+' + amount + ' XP', '#ffe27a');
  // A share for the company: everyone learns from a kill.
  for (const ally of B.units) {
    if (ally.alive && ally.side === 'hero' && ally !== hero) ally.xp += Math.round(amount * 0.35);
  }
}

/** Resolve one strike (basic or ability) with animation, then call done(). */
function resolveStrike(attacker, defender, ability, done) {
  const f = forecast(B.grid, attacker, defender, { ability });
  attacker.facing = defender.x >= attacker.x ? 1 : -1;
  const ranged = (ability ? ability.range[1] : attacker.range[1]) >= 2;
  const finish = () => {
    const roll = B.rng.roll100();
    if (roll >= f.hit) {
      floater(defender, 'MISS', '#cfd6de');
      sfx.miss();
      logEvent(attacker.name + ' misses ' + defender.name + ' (' + f.hit + '%).');
      done(false);
      return;
    }
    const crit = B.rng.roll100() < f.crit;
    const dmg = crit ? Math.round(f.damage * 1.6) : f.damage;
    attacker.energy = Math.min(100, attacker.energy + 10);
    defender.energy = Math.min(100, defender.energy + 8);
    floater(defender, (crit ? 'CRIT ' : '') + dmg, crit ? '#ffb03a' : '#ffffff', crit);
    if (crit) { sfx.crit(); B.shake = Math.max(B.shake, 7); } else sfx.hit();
    burst(tileCenter(defender.x, defender.y), crit ? '#ffb03a' : '#e8d8b8', crit ? 22 : 12, 120);
    applyDamage(defender, dmg, attacker);
    logEvent(attacker.name + ' hits ' + defender.name + ' for ' + dmg + (crit ? ' (critical!)' : '') + '.');
    if (ability && ability.burn && defender.alive) {
      defender.status.burn = Math.max(defender.status.burn || 0, 2);
      floater(defender, 'Burning', '#ff9a3c');
    }
    if (ability && ability.stun && defender.alive && B.rng.chance(ability.stun)) {
      defender.status.stun = 1;
      floater(defender, 'Stunned!', '#ffe27a');
      logEvent(defender.name + ' is stunned!');
    }
    if (ability && ability.knockback && defender.alive) {
      const dx = Math.sign(defender.x - attacker.x), dy = Math.sign(defender.y - attacker.y);
      const nx = defender.x + dx, ny = defender.y + dy;
      if (inBounds(B.grid, nx, ny) && terrainAt(B.grid, nx, ny).passable && !unitAt(B.units, nx, ny)) {
        defender.x = nx; defender.y = ny;
        floater(defender, 'Knocked back', '#cfd6de');
        checkTrap(defender);
      }
    }
    done(true);
  };
  if (ranged) {
    sfx.bow();
    attacker.raise = 1;
    const from = unitScreenPos(attacker);
    const to = unitScreenPos(defender);
    B.projectiles.push({
      x: from.x + 14 * attacker.facing, y: from.y - 34,
      tx: to.x, ty: to.y - 30, t: 0, dur: 0.34,
      kind: ability && ability.burn ? 'fire' : attacker.look.weapon === 'staff' || attacker.look.weapon === 'hexstaff' ? 'fire' : 'arrow',
      done: () => { attacker.raise = 0; finish(); },
    });
    if (ability && ability.burn) sfx.fire();
  } else {
    sfx.sword();
    animate(0.42, (k) => {
      attacker.lunge = Math.sin(k * Math.PI) * 15;
      attacker.raise = Math.sin(k * Math.PI);
    }, () => {
      attacker.lunge = 0; attacker.raise = 0;
      finish();
    });
  }
}

/** Counterattack if the defender survived and can reach the attacker. */
function maybeCounter(attacker, defender, done) {
  if (!defender.alive || !attacker.alive) { done(); return; }
  if (!canAttack(B.grid, defender, attacker)) { done(); return; }
  logEvent(defender.name + ' counters!');
  B.waitTimer = 0.32;
  B.afterWait = () => resolveStrike(defender, attacker, null, () => done());
  B.phase = 'wait';
}

function checkTrap(unit) {
  const idx = B.traps.findIndex((t) => t.x === unit.x && t.y === unit.y);
  if (idx === -1 || unit.side !== 'enemy') return false;
  const trap = B.traps.splice(idx, 1)[0];
  sfx.trap();
  floater(unit, 'Snare! ' + trap.power, '#ffe27a');
  burst(tileCenter(unit.x, unit.y), '#d8c27a', 14, 90);
  applyDamage(unit, trap.power, trap.owner);
  logEvent(unit.name + ' blunders into a caltrop snare!');
  return true;
}

// ------------------------------------------------------------ animation
function animate(dur, update, done) {
  B.anim = { t: 0, dur, update, done };
  B.phase = 'anim';
}

/** Walk a unit along a path of tiles, then call done(stoppedByTrap). */
function animateMove(unit, path, done) {
  if (!path || path.length < 2) { done(false); return; }
  const points = path.map((p) => {
    const c = tileCenter(p.x, p.y);
    return { x: c.x, y: c.y + 8, gx: p.x, gy: p.y };
  });
  const total = points.length - 1;
  let lastStep = -1;
  sfx.move();
  animate(0.16 * total + 0.1, (k) => {
    const pos = k * total;
    const i = Math.min(total - 1, Math.floor(pos));
    const frac = pos - i;
    const a = points[i], b = points[i + 1];
    unit.px = a.x + (b.x - a.x) * frac;
    unit.py = a.y + (b.y - a.y) * frac - Math.sin(frac * Math.PI) * 3;
    if (b.gx !== a.gx) unit.facing = b.gx > a.gx ? 1 : -1;
    if (i !== lastStep) { lastStep = i; sfx.step(); }
  }, () => {
    unit.px = null; unit.py = null;
    // Traps trigger on any tile crossed; the unit stops there.
    let stopped = false;
    for (const p of path.slice(1)) {
      unit.x = p.x; unit.y = p.y;
      if (checkTrap(unit)) { stopped = true; break; }
    }
    done(stopped);
  });
}

// ------------------------------------------------------------ player actions
function playerMoveTo(node) {
  const unit = B.active;
  B.movedFrom = { x: unit.x, y: unit.y };
  animateMove(unit, node.path, (stopped) => {
    B.hasMoved = true;
    if (!unit.alive || checkBattleEnd()) return;
    if (stopped) { logEvent(unit.name + ' is stopped by the snare!'); }
    B.phase = 'action';
  });
}

function playerAttack(target) {
  const unit = B.active;
  B.phase = 'anim';
  resolveStrike(unit, target, null, () => {
    maybeCounter(unit, target, () => endActivation());
  });
}

function useAbility(unit, ability, target, tile, done) {
  unit.energy -= ability.energy;
  unit.cooldowns[ability.id] = ability.cooldown;
  logEvent(unit.name + ' uses ' + ability.name + '!');
  const finish = () => { if (done) done(); else endActivation(); };
  switch (ability.kind) {
    case 'strike':
      resolveStrike(unit, target, ability, () => {
        if (ability.range[1] <= 1) maybeCounter(unit, target, finish);
        else finish();
      });
      break;
    case 'aoe': {
      sfx.fire();
      unit.raise = 1;
      const from = unitScreenPos(unit);
      const c = tileCenter(tile.x, tile.y);
      B.projectiles.push({
        x: from.x, y: from.y - 48, tx: c.x, ty: c.y - 6, t: 0, dur: 0.42, kind: 'fire',
        done: () => {
          unit.raise = 0;
          B.shake = Math.max(B.shake, 6);
          burst(c, '#ff8a3c', 44, 190);
          burst(c, '#ffd98a', 26, 130);
          const victims = B.units.filter((u) => u.alive && u.side !== unit.side
            && manhattan(u, tile) <= ability.radius);
          for (const v of victims) {
            const f = forecast(B.grid, unit, v, { ability, noCounter: true });
            if (B.rng.roll100() < f.hit) {
              floater(v, String(f.damage), '#ffb03a', true);
              applyDamage(v, f.damage, unit);
              if (ability.burn && v.alive) v.status.burn = Math.max(v.status.burn || 0, 2);
            } else floater(v, 'MISS', '#cfd6de');
          }
          if (!victims.length) logEvent('The blast catches only ash.');
          B.waitTimer = 0.55; B.phase = 'wait'; B.afterWait = finish;
        },
      });
      break;
    }
    case 'heal': {
      if (ability.shield) {
        target.shield += ability.shield;
        floater(target, 'Shield +' + ability.shield, '#bcd8ff', true);
        sfx.shield();
        burst(tileCenter(target.x, target.y), '#bcd8ff', 16, 60);
      } else {
        healUnit(target, ability.heal, unit);
        sfx.heal();
      }
      B.waitTimer = 0.5; B.phase = 'wait'; B.afterWait = finish;
      break;
    }
    case 'mend-area': {
      sfx.heal();
      for (const ally of B.units) {
        if (ally.alive && ally.side === unit.side && manhattan(ally, unit) <= ability.radius) {
          healUnit(ally, ability.heal, unit);
          ally.status.burn = 0; ally.status.stun = 0;
          burst(tileCenter(ally.x, ally.y), '#ffe9a8', 12, 55);
        }
      }
      B.waitTimer = 0.6; B.phase = 'wait'; B.afterWait = finish;
      break;
    }
    case 'buff': {
      sfx.buff();
      for (const ally of B.units) {
        if (ally.alive && ally.side === unit.side && manhattan(ally, unit) <= ability.radius) {
          addBuff(ally, { ...ability.buff }, ability.turns + 1, ability.name);
          if (ability.buff.energy) ally.energy = Math.min(100, ally.energy + ability.buff.energy);
          floater(ally, ability.name, '#ffe27a');
          burst(tileCenter(ally.x, ally.y), '#ffe27a', 10, 55);
        }
      }
      B.waitTimer = 0.55; B.phase = 'wait'; B.afterWait = finish;
      break;
    }
    case 'trap': {
      B.traps.push({ x: tile.x, y: tile.y, power: ability.power, owner: unit });
      sfx.trap();
      floater(unit, 'Snare set', '#d8c27a');
      B.waitTimer = 0.4; B.phase = 'wait'; B.afterWait = finish;
      break;
    }
    default: finish();
  }
}

function playerWait(defend) {
  const unit = B.active;
  if (defend) {
    addBuff(unit, { def: 4, avoid: 10 }, 2, 'Defending');
    floater(unit, 'Defending', '#bcd8ff');
    sfx.shield();
    logEvent(unit.name + ' braces behind guard (+4 DEF, +10 avoid).');
  } else {
    logEvent(unit.name + ' waits.');
  }
  endActivation();
}

function undoMove() {
  const unit = B.active;
  if (!B.hasMoved || !B.movedFrom) return;
  unit.x = B.movedFrom.x; unit.y = B.movedFrom.y;
  B.hasMoved = false;
  B.movedFrom = null;
  B.moveTiles = moveRange(B.grid, B.units, unit);
  B.phase = 'move';
  sfx.select();
}

// ------------------------------------------------------------ enemy turn
function runEnemyTurn(unit) {
  if (!unit.alive || B.over) { endActivation(); return; }
  const plan = planEnemy(B.grid, B.units, unit, B.rng, B.traps);
  const act = () => {
    if (!unit.alive || checkBattleEnd()) return;
    const action = plan.action;
    if (action.type === 'attack' && action.target.alive
        && canAttack(B.grid, unit, action.target)) {
      resolveStrike(unit, action.target, null, () => {
        maybeCounter(unit, action.target, () => endActivation());
      });
    } else if (action.type === 'ability') {
      useAbility(unit, action.ability, action.target, action.tile, () => endActivation());
    } else {
      endActivation();
    }
  };
  if (plan.path && plan.path.length > 1) {
    animateMove(unit, plan.path, (stopped) => {
      if (!unit.alive || checkBattleEnd()) return;
      if (stopped) { endActivation(); return; }
      B.waitTimer = 0.22; B.phase = 'wait'; B.afterWait = act;
    });
  } else {
    B.waitTimer = 0.25; B.phase = 'wait'; B.afterWait = act;
  }
}

// ------------------------------------------------------------ picking
function pickTile(px, py) {
  if (!B) return null;
  // Test candidate tiles near the inverse transform; raised tiles (hills,
  // walls) are drawn higher than their logical diamond, so containment is
  // checked against the lifted diamond, front-most first.
  const rough = screenToTile(B.origin, px, py);
  const candidates = [];
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = rough.x + dx, y = rough.y + dy;
      if (!inBounds(B.grid, x, y)) continue;
      const c = tileCenter(x, y);
      const inside = Math.abs(px - c.x) / (TW / 2) + Math.abs(py - c.y) / (TH / 2) <= 1;
      if (inside) candidates.push({ x, y, depth: x + y });
    }
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.depth - a.depth);
  return { x: candidates[0].x, y: candidates[0].y };
}

function abilityReady(unit, ability) {
  return unit.energy >= ability.energy && (unit.cooldowns[ability.id] || 0) <= 0;
}

function validAbilityTargets(unit, ability) {
  // Returns {units:[...], tiles:[...]} the player may click.
  const tiles = attackTiles(B.grid, unit, unit, ability);
  const tileSet = new Set(tiles.map((t) => key(t.x, t.y)));
  if (ability.kind === 'strike' || ability.kind === 'aoe') {
    if (ability.kind === 'aoe') return { units: [], tiles };
    return {
      units: B.units.filter((u) => u.alive && u.side !== unit.side && tileSet.has(key(u.x, u.y))),
      tiles,
    };
  }
  if (ability.kind === 'heal') {
    return {
      units: B.units.filter((u) => u.alive && u.side === unit.side && tileSet.has(key(u.x, u.y))
        && (ability.shield || u.hp < u.maxHp)),
      tiles,
    };
  }
  if (ability.kind === 'trap') {
    return { units: [], tiles: tiles.filter((t) => !unitAt(B.units, t.x, t.y)
      && terrainAt(B.grid, t.x, t.y).passable
      && !B.traps.some((tr) => tr.x === t.x && tr.y === t.y)) };
  }
  return { units: [], tiles: [] };
}

function handleBattleClick(tile) {
  if (!B || B.over || paused || showHowto) return;
  const unit = B.active;
  if (!unit || unit.side !== 'hero') return;
  if (B.phase === 'move') {
    if (tile.x === unit.x && tile.y === unit.y) { B.phase = 'action'; sfx.select(); return; }
    const node = B.moveTiles.get(key(tile.x, tile.y));
    if (node && !node.occupied) { playerMoveTo(node); return; }
    const clicked = unitAt(B.units, tile.x, tile.y);
    if (clicked && clicked.side === 'enemy') {
      // Clicking an enemy in move phase previews: if already in range, act.
      if (canAttack(B.grid, unit, clicked)) { B.phase = 'action'; sfx.select(); }
      else sfx.error();
      return;
    }
    sfx.error();
  } else if (B.phase === 'target-attack') {
    const target = unitAt(B.units, tile.x, tile.y);
    if (target && target.side === 'enemy' && canAttack(B.grid, unit, target)) {
      playerAttack(target);
    } else if (tile.x === unit.x && tile.y === unit.y) {
      B.phase = 'action';
    } else sfx.error();
  } else if (B.phase === 'target-ability') {
    const ability = B.selectedAbility;
    const valid = validAbilityTargets(unit, ability);
    if (ability.kind === 'aoe' || ability.kind === 'trap') {
      if (valid.tiles.some((t) => t.x === tile.x && t.y === tile.y)) {
        B.selectedAbility = null;
        useAbility(unit, ability, null, tile);
      } else sfx.error();
    } else {
      const target = unitAt(B.units, tile.x, tile.y);
      if (target && valid.units.includes(target)) {
        B.selectedAbility = null;
        useAbility(unit, ability, target, null);
      } else sfx.error();
    }
  }
}

// ------------------------------------------------------------ rendering: backdrop
function drawSky(pal, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, pal.sky[0]);
  grad.addColorStop(0.45, pal.sky[1]);
  grad.addColorStop(0.78, pal.sky[2]);
  grad.addColorStop(1, shade(pal.sky[2], -30));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // Sun / ember-moon with halo.
  const sunX = W * 0.79, sunY = 108;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 190);
  halo.addColorStop(0, pal.sun);
  halo.addColorStop(0.18, 'rgba(255,190,110,0.35)');
  halo.addColorStop(1, 'rgba(255,190,110,0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(sunX, sunY, 190, 0, 7); ctx.fill();
  ctx.fillStyle = pal.sun;
  ctx.beginPath(); ctx.arc(sunX, sunY, 27, 0, 7); ctx.fill();
  // Drifting cloud bands.
  ctx.fillStyle = 'rgba(20,16,26,0.28)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 331 + t * (4 + i * 1.7)) % (W + 360)) - 180;
    const cy = 44 + i * 34;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 150 - i * 12, 13 + i * 2, 0, 0, 7);
    ctx.ellipse(cx + 70, cy + 7, 96, 10, 0, 0, 7);
    ctx.fill();
  }
  // Far hills, two silhouettes.
  for (const [base, amp, color] of [[252, 46, 'rgba(26,22,34,0.55)'], [306, 34, 'rgba(20,17,26,0.72)']]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, base);
    for (let x = 0; x <= W; x += 40) {
      ctx.lineTo(x, base - Math.abs(Math.sin(x * 0.004 + base)) * amp - Math.sin(x * 0.011 + base * 2) * 9);
    }
    ctx.lineTo(W, H); ctx.lineTo(0, H);
    ctx.closePath(); ctx.fill();
  }
  // A distant treeline of pines along the horizon.
  ctx.fillStyle = 'rgba(14,18,16,0.8)';
  for (let i = 0; i < 46; i++) {
    const x = (i / 45) * W + Math.sin(i * 7.3) * 9;
    const hgt = 22 + tileHash(i, 3) * 26;
    const y = 318 + Math.sin(i * 2.1) * 7;
    ctx.beginPath();
    ctx.moveTo(x - 8, y); ctx.lineTo(x, y - hgt); ctx.lineTo(x + 8, y);
    ctx.closePath(); ctx.fill();
  }
}

function drawWeather(t) {
  if (!B) return;
  const { kind, drops } = B.weather;
  ctx.save();
  if (kind === 'rain') {
    ctx.strokeStyle = 'rgba(190,215,235,0.4)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (const d of drops) {
      const y = (d.y + t * 560 * d.s) % (H + 30);
      const x = d.x + Math.sin(d.ph) * 8 - y * 0.06;
      ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 15 * d.s);
    }
    ctx.stroke();
  } else if (kind === 'embers') {
    for (const d of drops) {
      const y = H - ((d.y + t * 34 * d.s) % (H + 20));
      const x = d.x + Math.sin(t * 1.4 + d.ph) * 16;
      const glow = 0.35 + 0.4 * Math.abs(Math.sin(t * 2.4 + d.ph));
      ctx.fillStyle = `rgba(255,${130 + Math.floor(glow * 70)},50,${glow})`;
      ctx.beginPath(); ctx.arc(x, y, 1.5 * d.s, 0, 7); ctx.fill();
    }
  } else {
    // Pollen / drifting seeds at dawn.
    for (const d of drops) {
      const y = (d.y + Math.sin(t * 0.7 + d.ph) * 14 + t * 7 * d.s) % (H + 16);
      const x = (d.x + t * 13 * d.s) % (W + 16);
      ctx.fillStyle = 'rgba(255,236,180,0.5)';
      ctx.beginPath(); ctx.arc(x, y, 1.5 * d.s, 0, 7); ctx.fill();
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------ rendering: battle
function overlayTile(x, y, fill, stroke) {
  const c = tileCenter(x, y);
  diamondPath(ctx, c.x, c.y, TW - 3, TH - 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.6; ctx.stroke(); }
}

function drawBattle(t) {
  const pal = PALETTES[B.chapter.palette];
  ctx.save();
  if (B.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * B.shake, (Math.random() - 0.5) * B.shake);
  }
  drawSky(pal, t);

  const { grid, origin } = B;
  // The earth slab the board stands on.
  const corners = [
    tileToScreen(origin, -0.5, -0.5), tileToScreen(origin, grid.w - 0.5, -0.5),
    tileToScreen(origin, grid.w - 0.5, grid.h - 0.5), tileToScreen(origin, -0.5, grid.h - 0.5),
  ];
  ctx.fillStyle = pal.sideDark;
  ctx.beginPath();
  ctx.moveTo(corners[3].x, corners[3].y); ctx.lineTo(corners[2].x, corners[2].y);
  ctx.lineTo(corners[2].x, corners[2].y + 30); ctx.lineTo(corners[3].x, corners[3].y + 30);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = pal.side;
  ctx.beginPath();
  ctx.moveTo(corners[1].x, corners[1].y); ctx.lineTo(corners[2].x, corners[2].y);
  ctx.lineTo(corners[2].x, corners[2].y + 30); ctx.lineTo(corners[1].x, corners[1].y + 30);
  ctx.closePath(); ctx.fill();
  // Strata lines on the slab.
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 2;
  for (const off of [10, 20]) {
    ctx.beginPath();
    ctx.moveTo(corners[3].x, corners[3].y + off); ctx.lineTo(corners[2].x, corners[2].y + off);
    ctx.stroke();
  }

  // Tiles back-to-front.
  const tiles = [];
  for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w; x++) tiles.push({ x, y });
  tiles.sort((a, b) => (a.x + a.y) - (b.x + b.y));
  for (const { x, y } of tiles) {
    const c = tileToScreen(origin, x, y);
    drawTile(ctx, pal, terrainAt(grid, x, y).key, c.x, c.y, x, y, t);
  }

  // Danger zone (under everything else).
  if (B.danger) {
    for (const k of dangerZone(grid, B.units)) {
      const [x, y] = k.split(',').map(Number);
      overlayTile(x, y, 'rgba(230,60,40,0.20)');
      const c = tileCenter(x, y);
      ctx.strokeStyle = 'rgba(230,60,40,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(c.x - 14, c.y + 6); ctx.lineTo(c.x + 14, c.y - 6); ctx.stroke();
    }
  }

  const active = B.active;
  const heroTurn = active && active.side === 'hero' && !B.over;
  // Movement range.
  if (heroTurn && ['move', 'action', 'target-attack', 'target-ability'].includes(B.phase)) {
    const alpha = B.phase === 'move' ? 0.34 : 0.15;
    for (const node of B.moveTiles.values()) {
      if (node.occupied) continue;
      if (node.x === active.x && node.y === active.y) continue;
      overlayTile(node.x, node.y, `rgba(70,150,255,${alpha})`, B.phase === 'move' ? 'rgba(150,205,255,0.65)' : null);
    }
    // Path preview to the hovered tile.
    if (B.phase === 'move' && B.hover) {
      const node = B.moveTiles.get(key(B.hover.x, B.hover.y));
      if (node && !node.occupied) {
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        for (const p of node.path.slice(1)) {
          const c = tileCenter(p.x, p.y);
          ctx.beginPath(); ctx.arc(c.x, c.y, 3.4, 0, 7); ctx.fill();
        }
        // Attack reach from the hovered tile, in red outline.
        for (const at of attackTiles(grid, active, B.hover)) {
          overlayTile(at.x, at.y, null, 'rgba(255,90,70,0.4)');
        }
      }
    }
  }
  // Attack / ability targeting overlays.
  if (heroTurn && B.phase === 'target-attack') {
    for (const at of attackTiles(grid, active)) {
      overlayTile(at.x, at.y, 'rgba(240,70,50,0.30)', 'rgba(255,130,105,0.7)');
    }
  }
  if (heroTurn && B.phase === 'target-ability' && B.selectedAbility) {
    const ability = B.selectedAbility;
    const valid = validAbilityTargets(active, ability);
    const friendly = ability.kind === 'heal';
    for (const at of valid.tiles) {
      overlayTile(at.x, at.y, friendly ? 'rgba(90,220,130,0.26)' : 'rgba(255,150,50,0.30)',
        friendly ? 'rgba(150,255,180,0.7)' : 'rgba(255,195,110,0.75)');
    }
    // AoE blast preview around the hovered tile.
    if (ability.kind === 'aoe' && B.hover
        && valid.tiles.some((tt) => tt.x === B.hover.x && tt.y === B.hover.y)) {
      for (let dy = -ability.radius; dy <= ability.radius; dy++) {
        for (let dx = -ability.radius; dx <= ability.radius; dx++) {
          if (Math.abs(dx) + Math.abs(dy) > ability.radius) continue;
          const x = B.hover.x + dx, y = B.hover.y + dy;
          if (inBounds(grid, x, y)) overlayTile(x, y, 'rgba(255,70,25,0.62)', 'rgba(255,230,170,0.98)');
        }
      }
      const bc = tileCenter(B.hover.x, B.hover.y);
      drawEmblem(ctx, 'flame', bc.x, bc.y - 26, 1.25, '#ffd98a');
    }
  }
  // Traps (only the company knows where they are).
  for (const trap of B.traps) {
    const c = tileCenter(trap.x, trap.y);
    ctx.fillStyle = 'rgba(216,194,122,0.9)';
    for (const [ox, oy] of [[-9, 2], [0, -3], [9, 2], [0, 5]]) {
      ctx.beginPath();
      ctx.moveTo(c.x + ox - 3.4, c.y + oy + 2.4); ctx.lineTo(c.x + ox, c.y + oy - 3.6); ctx.lineTo(c.x + ox + 3.4, c.y + oy + 2.4);
      ctx.closePath(); ctx.fill();
    }
  }
  // Cursor + hover frames.
  if (B.cursor && heroTurn) {
    const c = tileCenter(B.cursor.x, B.cursor.y);
    diamondPath(ctx, c.x, c.y, TW - 1, TH - 1);
    ctx.strokeStyle = 'rgba(255,226,122,0.95)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  if (B.hover && (!B.cursor || B.hover.x !== B.cursor.x || B.hover.y !== B.cursor.y)) {
    const c = tileCenter(B.hover.x, B.hover.y);
    diamondPath(ctx, c.x, c.y, TW - 5, TH - 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Units back-to-front, with a soft reflection of initiative: the active
  // unit gets a bouncing chevron and a pulsing ring.
  const sorted = B.units.slice().sort((a, b) => (a.x + a.y) - (b.x + b.y));
  for (const unit of sorted) {
    if (!unit.alive && unit.alpha <= 0) continue;
    const pos = unitScreenPos(unit);
    const isActive = unit === active && !B.over;
    if (isActive) {
      const pulse = 0.6 + 0.4 * Math.sin(t * 5);
      ctx.strokeStyle = `rgba(255,226,122,${pulse})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.ellipse(pos.x, pos.y + 2, 21, 7.4, 0, 0, 7); ctx.stroke();
      const bounce = Math.abs(Math.sin(t * 4.2)) * 5;
      ctx.fillStyle = '#ffe27a';
      ctx.beginPath();
      ctx.moveTo(pos.x - 8, pos.y - 78 - bounce);
      ctx.lineTo(pos.x + 8, pos.y - 78 - bounce);
      ctx.lineTo(pos.x, pos.y - 68 - bounce);
      ctx.closePath(); ctx.fill();
    }
    drawFigure(ctx, unit, pos.x, pos.y, {
      facing: unit.facing,
      bob: unit.alive ? Math.sin(t * 2.2 + unit.uid * 1.7) * 1.1 : 0,
      lunge: unit.lunge, raise: unit.raise, flash: unit.flash,
      alpha: unit.alive ? 1 : unit.alpha, t,
    });
    if (unit.alive) drawUnitBars(unit, pos, isActive);
  }

  // Projectiles.
  for (const p of B.projectiles) {
    const k = Math.min(1, p.t / p.dur);
    const x = p.x + (p.tx - p.x) * k;
    const y = p.y + (p.ty - p.y) * k - Math.sin(k * Math.PI) * 34;
    if (p.kind === 'fire') {
      const glow = ctx.createRadialGradient(x, y, 1, x, y, 17);
      glow.addColorStop(0, 'rgba(255,220,150,0.95)');
      glow.addColorStop(0.4, 'rgba(255,130,50,0.8)');
      glow.addColorStop(1, 'rgba(255,90,30,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, 17, 0, 7); ctx.fill();
      B.particles.push({ x, y, vx: -20 + Math.random() * 40, vy: 24, t: 0, dur: 0.34, color: '#ff9a3c', size: 2.4, grav: -40 });
    } else {
      const ang = Math.atan2((p.ty - p.y) - Math.cos(k * Math.PI) * 34 * Math.PI * 0.4, p.tx - p.x);
      ctx.save();
      ctx.translate(x, y); ctx.rotate(ang);
      ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(9, 0); ctx.stroke();
      ctx.fillStyle = '#d8dde2';
      ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(3.4, -2.8); ctx.lineTo(3.4, 2.8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c23b2e';
      ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(-16, -3.4); ctx.lineTo(-14.4, 0); ctx.lineTo(-16, 3.4); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  // Particles.
  for (const p of B.particles) {
    const a = 1 - p.t / p.dur;
    ctx.globalAlpha = Math.max(0, a);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * a + 0.4, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawWeather(t);

  // Fog + vignette.
  const fog = ctx.createLinearGradient(0, H * 0.62, 0, H);
  fog.addColorStop(0, 'rgba(0,0,0,0)');
  fog.addColorStop(1, pal.fog);
  ctx.fillStyle = fog;
  ctx.fillRect(0, H * 0.62, W, H * 0.38);
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, pal.vignette);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  // Floating combat text.
  for (const f of B.floaters) {
    const k = f.t / f.dur;
    const y = f.y - k * 40;
    ctx.globalAlpha = k < 0.72 ? 1 : 1 - (k - 0.72) / 0.28;
    const px = f.big ? 27 : 18;
    ctx.font = FONT.title(px);
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(16,10,6,0.85)';
    ctx.strokeText(f.str, f.x, y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.str, f.x, y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  drawBattleHud(t);
  if (B.banner) drawBanner(t);
}

function drawUnitBars(unit, pos, isActive) {
  const w = unit.boss ? 56 : 44;
  const x = pos.x - w / 2, y = pos.y + 9;
  drawBar(ctx, x, y, w, 6, unit.hp / unit.maxHp,
    unit.side === 'hero' ? '#58c96b' : '#e05244');
  if (unit.shield > 0) {
    drawBar(ctx, x, y - 5, w, 3.6, Math.min(1, unit.shield / 20), '#8fc3ff');
  }
  // Status pips: burn, stun, buffed.
  let pipX = pos.x - 12;
  const pip = (color, glyph) => {
    ctx.fillStyle = 'rgba(16,12,10,0.78)';
    ctx.beginPath(); ctx.arc(pipX, pos.y - 58, 7, 0, 7); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 1.3; ctx.stroke();
    text(ctx, glyph, pipX, pos.y - 54.4, { font: FONT.smallBold(9), color, align: 'center', shadow: false });
    pipX += 16;
  };
  if (unit.status.burn > 0) pip('#ff9a3c', 'B');
  if (unit.status.stun > 0) pip('#ffe27a', 'S');
  if (unit.buffList.length) pip('#bcd8ff', '+');
  if (isActive) {
    text(ctx, unit.name.split(' ')[0], pos.x, pos.y - 84, {
      font: FONT.smallBold(11), color: '#ffe9b0', align: 'center',
    });
  }
}

function drawBanner(t) {
  const b = B.banner;
  const k = b.t / b.dur;
  const alpha = k < 0.14 ? k / 0.14 : k > 0.8 ? (1 - k) / 0.2 : 1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const y = 252;
  const grad = ctx.createLinearGradient(0, y - 52, 0, y + 52);
  grad.addColorStop(0, 'rgba(18,12,10,0)');
  grad.addColorStop(0.5, 'rgba(18,12,10,0.78)');
  grad.addColorStop(1, 'rgba(18,12,10,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, y - 54, W, 108);
  ctx.strokeStyle = 'rgba(216,164,92,0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(W / 2 - 330, y - 40); ctx.lineTo(W / 2 + 330, y - 40); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W / 2 - 330, y + 36); ctx.lineTo(W / 2 + 330, y + 36); ctx.stroke();
  drawEmblem(ctx, 'flame', W / 2 - 362, y - 2, 1.15, '#f2c14e');
  drawEmblem(ctx, 'flame', W / 2 + 362, y - 2, 1.15, '#f2c14e');
  text(ctx, b.title, W / 2, y + 2, { font: FONT.title(37), color: '#f7e8c8', align: 'center' });
  if (b.sub) text(ctx, b.sub, W / 2, y + 27, { font: FONT.body(15.5), color: '#e8cf9e', align: 'center' });
  ctx.restore();
}

// ------------------------------------------------------------ HUD widgets
function registerButton(x, y, w, h, label, action, opts = {}) {
  const hovered = mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
  buttons.push({ x, y, w, h, action, disabled: !!opts.disabled });
  ctx.save();
  if (opts.disabled) ctx.globalAlpha = 0.45;
  roundRectPath(ctx, x, y, w, h, 8);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (opts.primary) {
    grad.addColorStop(0, hovered ? '#c6532f' : '#a8421f');
    grad.addColorStop(1, hovered ? '#8e3319' : '#77300f');
  } else {
    grad.addColorStop(0, hovered ? 'rgba(84,66,48,0.97)' : 'rgba(52,42,34,0.95)');
    grad.addColorStop(1, hovered ? 'rgba(60,47,36,0.97)' : 'rgba(36,29,24,0.95)');
  }
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = hovered && !opts.disabled ? '#ffd98a' : 'rgba(216,164,92,0.6)';
  ctx.lineWidth = hovered ? 2 : 1.4;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + (opts.sub ? h / 2 - 1 : h / 2 + 5.5), {
    font: FONT.head(opts.fontPx || 16), color: '#f7e8c8', align: 'center',
  });
  if (opts.sub) {
    text(ctx, opts.sub, x + w / 2, y + h / 2 + 15, {
      font: FONT.small(10.5), color: '#d8c9a8', align: 'center',
    });
  }
  if (opts.badge) {
    text(ctx, opts.badge, x + w - 7, y + 15, {
      font: FONT.smallBold(10), color: '#ffd98a', align: 'right',
    });
  }
  ctx.restore();
  return hovered;
}

function drawTurnOrder() {
  const order = B.order.length ? B.order : initiativeOrder(B.units);
  const chip = 46, gap = 6;
  const totalW = order.length * (chip + gap) - gap;
  let x = W / 2 - totalW / 2;
  const y = 10;
  // Backing ribbon.
  drawPanel(ctx, x - 64, 4, totalW + 128, 66);
  text(ctx, 'ROUND', x - 32, y + 22, { font: FONT.smallBold(10), color: '#d8a45c', align: 'center' });
  text(ctx, String(B.round), x - 32, y + 48, { font: FONT.title(27), color: '#f7e8c8', align: 'center' });
  order.forEach((unit, i) => {
    const isActive = unit === B.active && !B.over;
    const acted = i < B.turnIdx;
    const cy = y + (isActive ? 0 : 5);
    const size = isActive ? 54 : chip;
    const cx = x + (chip - size) / 2;
    ctx.save();
    if (!unit.alive || acted) ctx.globalAlpha = unit.alive ? 0.55 : 0.32;
    drawPortrait(ctx, unit, cx, cy, size, size);
    roundRectPath(ctx, cx, cy, size, size, 9);
    ctx.strokeStyle = isActive ? '#ffd98a' : unit.side === 'hero' ? 'rgba(120,190,240,0.75)' : 'rgba(240,110,80,0.75)';
    ctx.lineWidth = isActive ? 3 : 1.8;
    ctx.stroke();
    ctx.restore();
    if (unit.alive) {
      drawBar(ctx, cx + 3, cy + size - 7, size - 6, 4.4, unit.hp / unit.maxHp,
        unit.side === 'hero' ? '#58c96b' : '#e05244');
    } else {
      ctx.strokeStyle = '#e05244'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx + 9, cy + 9); ctx.lineTo(cx + size - 9, cy + size - 9);
      ctx.moveTo(cx + size - 9, cy + 9); ctx.lineTo(cx + 9, cy + size - 9);
      ctx.stroke();
    }
    if (isActive) {
      text(ctx, unit.name.split(' ')[0], cx + size / 2, cy + size + 13, {
        font: FONT.smallBold(10), color: '#ffe9b0', align: 'center',
      });
    }
    x += chip + gap;
  });
  // Objective, right of the ribbon.
  const ox = W / 2 + totalW / 2 + 74;
  if (ox < W - 210) {
    text(ctx, 'OBJECTIVE', ox, 26, { font: FONT.smallBold(10), color: '#d8a45c' });
    ctx.font = FONT.body(13.5);
    const lines = wrapText(ctx, B.chapter.objectiveText, W - ox - 14);
    lines.slice(0, 3).forEach((line, i) => {
      text(ctx, line, ox, 45 + i * 16, { font: FONT.body(13.5), color: '#f0e6d2' });
    });
  }
  // Chapter name, left.
  text(ctx, B.chapter.short.toUpperCase(), 16, 30, { font: FONT.head(16), color: '#f7e8c8' });
  text(ctx, difficulty().name + (save.settings.permadeath ? ' · Permadeath' : '') + ' · seed ' + B.seed,
    16, 50, { font: FONT.small(10.5), color: '#c9b896' });
}

function drawUnitCard(unit, x, y, w) {
  const h = 132;
  drawPanel(ctx, x, y, w, h, { accent: unit.side === 'hero' ? 'rgba(120,190,240,0.65)' : 'rgba(240,110,80,0.65)' });
  drawPortrait(ctx, unit, x + 10, y + 10, 76, 92);
  roundRectPath(ctx, x + 10, y + 10, 76, 92, 10);
  ctx.strokeStyle = 'rgba(216,164,92,0.7)'; ctx.lineWidth = 1.6; ctx.stroke();
  const tx = x + 96;
  text(ctx, unit.name, tx, y + 27, { font: FONT.head(18), color: '#f7e8c8' });
  text(ctx, unit.className + (unit.side === 'hero' ? ' · Lv ' + unit.level : unit.boss ? ' · BOSS' : ''),
    tx, y + 45, { font: FONT.small(11), color: '#d8c9a8' });
  // HP + energy.
  text(ctx, 'HP ' + unit.hp + '/' + unit.maxHp + (unit.shield ? '  (+' + unit.shield + ' shield)' : ''),
    tx, y + 63, { font: FONT.smallBold(11), color: '#cfe8c8' });
  drawBar(ctx, tx, y + 68, w - 110, 8, unit.hp / unit.maxHp, unit.side === 'hero' ? '#58c96b' : '#e05244');
  text(ctx, 'EN ' + Math.floor(unit.energy), tx, y + 90, { font: FONT.smallBold(11), color: '#ffe2a0' });
  drawBar(ctx, tx + 42, y + 82, w - 152, 7, unit.energy / 100, '#e8a83c');
  const stats = 'ATK ' + unit.atk + '  DEF ' + (unit.def + (unit.buffs.def || 0))
    + '  SPD ' + unit.spd + '  MOV ' + unit.move + '  RNG ' + unit.range[0] + '–' + unit.range[1];
  text(ctx, stats, tx, y + 108, { font: FONT.smallBold(10.5), color: '#f0e6d2' });
  // Ability line with cooldown / energy state.
  const abilityText = (unit.abilities || []).map((id) => {
    const ab = ABILITIES[id];
    const cd = unit.cooldowns[id] || 0;
    return ab.name + (cd > 0 ? ' (CD ' + cd + ')' : ' (' + ab.energy + ' EN)');
  }).join('   ·   ');
  if (abilityText) {
    text(ctx, abilityText, x + 12, y + h - 9, { font: FONT.small(10.5), color: '#c9b896' });
  }
  if (unit.status.burn > 0 || unit.status.stun > 0) {
    const st = [unit.status.burn > 0 ? 'Burning' : '', unit.status.stun > 0 ? 'Stunned' : ''].filter(Boolean).join(' · ');
    text(ctx, st, x + w - 12, y + 27, { font: FONT.smallBold(11), color: '#ffb03a', align: 'right' });
  }
  return h;
}

function drawTerrainCard(x, y, w) {
  const tile = B.hover || B.cursor;
  if (!tile || !inBounds(B.grid, tile.x, tile.y)) return;
  const terr = terrainAt(B.grid, tile.x, tile.y);
  const h = 86;
  drawPanel(ctx, x, y, w, h);
  text(ctx, terr.name, x + 12, y + 24, { font: FONT.head(16), color: '#f7e8c8' });
  const stats = terr.passable
    ? 'Move cost ' + terr.move + ' · DEF +' + terr.def + ' · Avoid ' + (terr.avoid >= 0 ? '+' : '') + terr.avoid
      + (terr.rangeBonus ? ' · Range +' + terr.rangeBonus : '')
    : 'Impassable · blocks shots';
  text(ctx, stats, x + 12, y + 43, { font: FONT.smallBold(10.5), color: '#d8a45c' });
  ctx.font = FONT.body(12.5);
  wrapText(ctx, terr.blurb, w - 24).slice(0, 2).forEach((line, i) => {
    text(ctx, line, x + 12, y + 61 + i * 15, { font: FONT.body(12.5), color: '#e8dcc2' });
  });
}

function forecastTarget() {
  const unit = B.active;
  if (!unit || unit.side !== 'hero') return null;
  const tile = B.hover || B.cursor;
  if (!tile) return null;
  const target = unitAt(B.units, tile.x, tile.y);
  if (!target || target.side !== 'enemy') return null;
  if (B.phase === 'target-attack' && canAttack(B.grid, unit, target)) {
    return { attacker: unit, defender: target, ability: null };
  }
  if (B.phase === 'target-ability' && B.selectedAbility && B.selectedAbility.kind === 'strike'
      && canAttack(B.grid, unit, target, unit, B.selectedAbility)) {
    return { attacker: unit, defender: target, ability: B.selectedAbility };
  }
  if (B.phase === 'move' && canAttack(B.grid, unit, target)) {
    return { attacker: unit, defender: target, ability: null };
  }
  return null;
}

function drawForecastCard(x, y, w) {
  const fc = forecastTarget();
  if (!fc) return false;
  const { attacker, defender, ability } = fc;
  const f = forecast(B.grid, attacker, defender, { ability });
  const h = 132;
  drawPanel(ctx, x, y, w, h, { accent: 'rgba(255,150,90,0.8)' });
  text(ctx, ability ? ability.name.toUpperCase() : 'ATTACK FORECAST', x + 12, y + 24,
    { font: FONT.smallBold(11), color: '#ffb03a' });
  // Attacker vs defender portraits.
  drawPortrait(ctx, attacker, x + 12, y + 34, 44, 44);
  drawPortrait(ctx, defender, x + w - 56, y + 34, 44, 44);
  text(ctx, attacker.name.split(' ')[0], x + 34, y + 92, { font: FONT.smallBold(10.5), color: '#cfe4ff', align: 'center' });
  text(ctx, defender.boss ? 'Vane' : defender.className, x + w - 34, y + 92, { font: FONT.smallBold(10.5), color: '#ffc4b0', align: 'center' });
  const midX = x + w / 2;
  text(ctx, f.damage + ' dmg', midX, y + 52, { font: FONT.title(23), color: '#ffffff', align: 'center' });
  text(ctx, f.hit + '% hit · ' + f.crit + '% crit', midX, y + 72, { font: FONT.smallBold(11.5), color: '#ffe2a0', align: 'center' });
  if (f.lethal) {
    text(ctx, 'LETHAL', midX, y + 90, { font: FONT.smallBold(11), color: '#ff7a5a', align: 'center' });
  }
  if (f.counter) {
    text(ctx, 'Counter: ' + f.counter.damage + ' dmg · ' + f.counter.hit + '% hit',
      midX, y + 112, { font: FONT.small(11), color: '#ffc4b0', align: 'center' });
  } else {
    text(ctx, 'No counterattack', midX, y + 112, { font: FONT.small(11), color: '#a8e8a0', align: 'center' });
  }
  // Defender HP after.
  drawBar(ctx, x + w - 56, y + 98, 44, 5, Math.max(0, defender.hp - f.damage) / defender.maxHp, '#e05244');
  return true;
}

function drawActionBar() {
  const unit = B.active;
  if (!unit || unit.side !== 'hero' || B.over) return;
  const y = H - 64;
  if (B.phase === 'move') {
    const label = B.hasMoved ? 'Moved' : 'Blue tiles: move · click ' + unit.name.split(' ')[0] + ' to act in place';
    text(ctx, label, W / 2, y + 4, { font: FONT.body(15), color: '#e8dcc2', align: 'center' });
    registerButton(W / 2 - 95, y + 12, 190, 38, 'Act Without Moving', () => { B.phase = 'action'; sfx.select(); });
    return;
  }
  if (B.phase === 'target-attack' || B.phase === 'target-ability') {
    const what = B.phase === 'target-attack' ? 'Choose a target in the red tiles'
      : 'Choose a target for ' + B.selectedAbility.name;
    const abilityMode = B.phase === 'target-ability';
    text(ctx, what, W / 2, y + (abilityMode ? -16 : 4), { font: FONT.body(15.5), color: '#ffe9b0', align: 'center' });
    if (abilityMode) {
      ctx.font = FONT.body(13);
      const lines = wrapText(ctx, B.selectedAbility.desc, 560);
      lines.slice(0, 2).forEach((line, i) => {
        text(ctx, line, W / 2, y + 4 + i * 16, { font: FONT.body(13), color: '#d8c9a8', align: 'center' });
      });
    }
    registerButton(W / 2 - 70, y + (abilityMode ? 24 : 12), 140, 32, 'Cancel (Esc)',
      () => { B.phase = 'action'; B.selectedAbility = null; sfx.select(); });
    return;
  }
  if (B.phase !== 'action') return;
  const enemiesInRange = B.units.some((u) => u.alive && u.side === 'enemy' && canAttack(B.grid, unit, u));
  const items = [];
  items.push({
    label: 'Attack', sub: 'Range ' + unit.range[0] + '–' + unit.range[1],
    disabled: !enemiesInRange,
    action: () => { B.phase = 'target-attack'; sfx.select(); },
  });
  for (const id of unit.abilities) {
    const ability = ABILITIES[id];
    const cd = unit.cooldowns[id] || 0;
    const ready = abilityReady(unit, ability);
    items.push({
      label: ability.name,
      sub: cd > 0 ? 'Cooldown ' + cd : ability.energy + ' energy',
      disabled: !ready,
      action: () => {
        if (ability.kind === 'buff' || ability.kind === 'mend-area') {
          useAbility(unit, ability, null, null);
        } else {
          B.selectedAbility = ability;
          B.phase = 'target-ability';
          sfx.select();
        }
      },
    });
  }
  items.push({ label: 'Defend', sub: '+4 DEF, +10 avoid', action: () => playerWait(true) });
  items.push({ label: 'Wait', sub: 'End turn', action: () => playerWait(false) });
  if (B.hasMoved) items.push({ label: 'Undo Move', sub: 'Back to start', action: undoMove });
  const bw = 158, gap = 8;
  const totalW = items.length * (bw + gap) - gap;
  let x = W / 2 - totalW / 2;
  items.forEach((item, i) => {
    registerButton(x, y - 6, bw, 56, item.label, item.action, {
      sub: item.sub, disabled: item.disabled, primary: i === 0 && !item.disabled, fontPx: 15,
    });
    x += bw + gap;
  });
}

function drawBattleHud(t) {
  drawTurnOrder();
  // Top-right utility buttons.
  const utils = [
    { label: B.danger ? 'Danger: ON' : 'Danger (D)', action: () => { B.danger = !B.danger; sfx.select(); } },
    { label: isMuted() ? 'Sound: OFF' : 'Sound (M)', action: () => { save.settings.muted = setMuted(!isMuted()); persist(); } },
    { label: 'Help (?)', action: () => { showHowto = true; sfx.select(); } },
    { label: 'Menu (Esc)', action: () => { paused = true; sfx.select(); } },
  ];
  utils.forEach((u, i) => {
    registerButton(W - 118, 86 + i * 40, 104, 33, u.label, u.action, { fontPx: 12.5 });
  });

  // Unit card: hovered unit, else the active unit.
  const hoverUnit = B.hover ? unitAt(B.units, B.hover.x, B.hover.y) : null;
  const cardUnit = hoverUnit || B.active;
  if (cardUnit) drawUnitCard(cardUnit, 14, H - 146, 322);
  // Event log above the unit card.
  B.log.slice(-3).forEach((line, i, arr) => {
    text(ctx, line, 16, H - 158 - (arr.length - 1 - i) * 17, {
      font: FONT.body(13), color: i === arr.length - 1 ? '#f0e6d2' : 'rgba(216,201,168,0.72)',
    });
  });
  // Forecast (right) replaces terrain when targeting.
  if (!drawForecastCard(W - 336, H - 146, 322)) {
    drawTerrainCard(W - 336, H - 100, 322);
  }
  drawActionBar();
  // Controls hint, bottom centre under everything.
  text(ctx, 'Click: move / act · Arrows+Enter: cursor · Tab: next hero · D: danger zone · Esc: cancel/menu',
    W / 2, H - 6, { font: FONT.small(10), color: 'rgba(216,201,168,0.66)', align: 'center' });
}

// ------------------------------------------------------------ title screen
function drawTitleScene(t) {
  const pal = PALETTES.night;
  drawSky(pal, t);
  // The river, catching firelight, sweeping across the lower field.
  ctx.save();
  const riverGrad = ctx.createLinearGradient(0, 470, 0, 640);
  riverGrad.addColorStop(0, '#2c5468');
  riverGrad.addColorStop(1, '#1c3648');
  ctx.fillStyle = riverGrad;
  ctx.beginPath();
  ctx.moveTo(0, 520);
  ctx.bezierCurveTo(320, 468, 620, 566, 1280, 492);
  ctx.lineTo(1280, 640);
  ctx.bezierCurveTo(700, 700, 300, 610, 0, 660);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,110,0.4)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 22; i++) {
    const x = (tileHash(i, 9) * W + t * 22 * (0.5 + tileHash(i, 10))) % W;
    const y = 512 + tileHash(i, 11) * 118;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 26 + tileHash(i, 12) * 34, y - 2); ctx.stroke();
  }
  ctx.restore();
  // Ford stones.
  ctx.fillStyle = '#6e7276';
  for (let i = 0; i < 9; i++) {
    const x = 470 + i * 42, y = 566 - Math.sin(i * 0.9) * 16;
    ctx.beginPath(); ctx.ellipse(x, y, 21, 8, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.ellipse(x - 5, y - 2.6, 10, 3.4, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#6e7276';
  }
  // The burning tollhouse on the far bank, centre-back.
  ctx.save();
  ctx.translate(648, 486); ctx.scale(0.82, 0.82); ctx.translate(-648, -486);
  drawBurningHouse(648, 486, t);
  ctx.restore();
  // Charwood pines framing the scene.
  for (const [x, y, s] of [[66, 560, 2.6], [128, 590, 2], [1196, 566, 2.8], [1128, 596, 2.1], [212, 606, 1.5], [1058, 612, 1.4]]) {
    ctx.save();
    ctx.translate(x, y); ctx.scale(s, s);
    ctx.strokeStyle = '#1c130d'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -14); ctx.stroke();
    for (let layer = 0; layer < 3; layer++) {
      const w = 19 - layer * 5, yBase = -10 - layer * 11;
      ctx.fillStyle = layer === 2 ? '#22381f' : '#182a17';
      ctx.beginPath();
      ctx.moveTo(-w, yBase); ctx.quadraticCurveTo(0, yBase - 22, w, yBase);
      ctx.quadraticCurveTo(0, yBase + 5, -w, yBase);
      ctx.fill();
    }
    ctx.restore();
  }
  // The Emberbanner planted on the near bank, heroes around it.
  const bx = 566, by = 620;
  const glow = ctx.createRadialGradient(bx, by - 120, 4, bx, by - 120, 210);
  glow.addColorStop(0, 'rgba(255,170,80,0.34)');
  glow.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(bx, by - 120, 210, 0, 7); ctx.fill();
  ctx.strokeStyle = '#3a2a1c'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by - 196); ctx.stroke();
  const wave = Math.sin(t * 2.2) * 7;
  ctx.fillStyle = '#b8452e';
  ctx.beginPath();
  ctx.moveTo(bx, by - 196);
  ctx.quadraticCurveTo(bx + 62, by - 190 + wave, bx + 118, by - 176 + wave * 1.5);
  ctx.quadraticCurveTo(bx + 60, by - 158 + wave, bx, by - 146);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath();
  ctx.moveTo(bx, by - 196); ctx.quadraticCurveTo(bx + 30, by - 192 + wave * 0.6, bx + 34, by - 152);
  ctx.lineTo(bx, by - 146); ctx.closePath(); ctx.fill();
  drawEmblem(ctx, 'flame', bx + 40, by - 172 + wave * 0.7, 1.9, '#f2c14e');
  // The five, silhouetted against the firelight.
  const heroes = HEROES.map((def, i) => makeHero(def, i, 0));
  const spots = [[452, 648, 1.55], [522, 660, 1.7], [648, 656, 1.62], [720, 664, 1.78], [790, 652, 1.5]];
  heroes.forEach((hero, i) => {
    const [x, y, s] = spots[i];
    drawFigure(ctx, hero, x, y, { scale: s, facing: 1, t, bob: Math.sin(t * 1.8 + i * 1.4) * 1.4 });
  });
  // Rising embers.
  for (let i = 0; i < 70; i++) {
    const x = (tileHash(i, 21) * W + Math.sin(t * 0.9 + i) * 22) % W;
    const y = H - ((tileHash(i, 22) * H + t * (16 + tileHash(i, 23) * 26)) % (H + 24));
    const a = 0.25 + 0.5 * Math.abs(Math.sin(t * 2 + i * 1.7));
    ctx.fillStyle = `rgba(255,${140 + Math.floor(a * 70)},60,${a})`;
    ctx.beginPath(); ctx.arc(x, y, 1.4 + tileHash(i, 24) * 1.8, 0, 7); ctx.fill();
  }
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 0.98);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(4,4,14,0.55)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

function drawBurningHouse(x, y, t) {
  ctx.save();
  ctx.translate(x, y);
  // Walls.
  ctx.fillStyle = '#4a3a30';
  ctx.fillRect(-64, -72, 128, 72);
  ctx.fillStyle = '#5d4a3a';
  ctx.fillRect(-64, -72, 58, 72);
  // Roof, half collapsed.
  ctx.fillStyle = '#33241c';
  ctx.beginPath();
  ctx.moveTo(-76, -72); ctx.lineTo(-8, -118); ctx.lineTo(30, -86); ctx.lineTo(76, -72);
  ctx.closePath(); ctx.fill();
  // Lit windows.
  for (const [wx, wy] of [[-44, -52], [-8, -46], [34, -54]]) {
    const flicker = 0.75 + 0.25 * Math.sin(t * 9 + wx);
    ctx.fillStyle = `rgba(255,${150 + Math.floor(flicker * 50)},60,${flicker})`;
    ctx.fillRect(wx, wy, 17, 23);
    ctx.strokeStyle = '#2c1e16'; ctx.lineWidth = 2.4;
    ctx.strokeRect(wx, wy, 17, 23);
    ctx.beginPath(); ctx.moveTo(wx + 8.5, wy); ctx.lineTo(wx + 8.5, wy + 23); ctx.stroke();
  }
  // Door.
  ctx.fillStyle = '#2c1e16';
  ctx.fillRect(6, -38, 24, 38);
  // Flames licking the roofline.
  for (let i = 0; i < 9; i++) {
    const fx = -62 + i * 15;
    const fy = -78 - Math.abs(Math.sin(i * 1.3)) * 26;
    const fh = 20 + Math.sin(t * 7 + i * 2.1) * 7 + tileHash(i, 31) * 12;
    const grad = ctx.createLinearGradient(fx, fy, fx, fy - fh);
    grad.addColorStop(0, 'rgba(255,120,40,0.92)');
    grad.addColorStop(0.6, 'rgba(255,170,60,0.75)');
    grad.addColorStop(1, 'rgba(255,220,130,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(fx - 8, fy);
    ctx.quadraticCurveTo(fx - 3, fy - fh * 0.62, fx + Math.sin(t * 5 + i) * 3.4, fy - fh);
    ctx.quadraticCurveTo(fx + 4, fy - fh * 0.55, fx + 8, fy);
    ctx.closePath(); ctx.fill();
  }
  // Smoke.
  for (let i = 0; i < 6; i++) {
    const k = ((t * 0.14 + i / 6) % 1);
    const sx = -16 + k * 66 + Math.sin(t + i * 2) * 7;
    const sy = -112 - k * 118;
    ctx.fillStyle = `rgba(46,42,50,${0.34 * (1 - k)})`;
    ctx.beginPath(); ctx.arc(sx, sy, 15 + k * 30, 0, 7); ctx.fill();
  }
  ctx.restore();
}

function drawTitle(t) {
  drawTitleScene(t);
  // Title block.
  text(ctx, 'E M B E R B A N N E R', W / 2, 118, { font: FONT.title(66), color: '#f7e8c8', align: 'center' });
  ctx.strokeStyle = 'rgba(216,164,92,0.85)';
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(W / 2 - 318, 140); ctx.lineTo(W / 2 - 36, 140); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W / 2 + 36, 140); ctx.lineTo(W / 2 + 318, 140); ctx.stroke();
  drawEmblem(ctx, 'flame', W / 2, 140, 1.05, '#f2c14e');
  text(ctx, GAME_SUBTITLE, W / 2, 174, { font: FONT.body(25), color: '#e8cf9e', align: 'center' });
  text(ctx, 'A turn-based tactics campaign in three chapters · five heroes · one ford left standing',
    W / 2, 202, { font: FONT.body(15.5), color: 'rgba(240,230,210,0.88)', align: 'center' });

  // Menu, right of the banner.
  const mx = 836, mw = 330;
  let my = 252;
  const unlocked = save.unlocked;
  registerButton(mx, my, mw, 54, unlocked > 1 ? 'Continue — Chapter ' + Math.min(unlocked, 3) : 'Begin the Campaign',
    () => { briefingChapter = Math.min(unlocked, CHAPTERS.length) - 1; screen = 'briefing'; sfx.select(); },
    { primary: true, fontPx: 19 });
  my += 66;
  registerButton(mx, my, mw, 48, 'Chapter Select', () => { screen = 'chapters'; sfx.select(); }, { fontPx: 17 });
  my += 58;
  registerButton(mx, my, mw, 48, 'How to Play', () => { showHowto = true; sfx.select(); }, { fontPx: 17 });
  my += 62;
  const diff = difficulty();
  registerButton(mx, my, mw, 46, 'Difficulty: ' + diff.name, () => {
    save.settings.difficulty = (save.settings.difficulty + 1) % DIFFICULTIES.length;
    persist(); sfx.select();
  }, { sub: diff.blurb, fontPx: 15.5 });
  my += 56;
  registerButton(mx, my, mw, 46, 'Permadeath: ' + (save.settings.permadeath ? 'ON' : 'OFF'), () => {
    save.settings.permadeath = !save.settings.permadeath;
    persist(); sfx.select();
  }, { sub: save.settings.permadeath ? 'Fallen heroes do not return.' : 'Fallen heroes recover between chapters.', fontPx: 15.5 });
  my += 56;
  registerButton(mx, my, mw, 42, 'Sound: ' + (isMuted() ? 'OFF' : 'ON') + '  (M)', () => {
    save.settings.muted = setMuted(!isMuted()); persist();
  }, { fontPx: 15 });
  // Squad roster strip, bottom-left above the heroes' feet.
  const living = HEROES.filter((h) => !save.heroes[h.id].dead);
  text(ctx, living.length ? 'The banner-company:' : 'The company has fallen. Reset the save below to begin again.',
    44, 452, { font: FONT.body(14.5), color: '#e8dcc2' });
  HEROES.forEach((def, i) => {
    const prog = save.heroes[def.id];
    const x = 44 + i * 86, y = 462;
    const ghost = makeHero(def, i, 0);
    ctx.save();
    if (prog.dead) ctx.globalAlpha = 0.35;
    drawPortrait(ctx, ghost, x, y, 74, 74);
    ctx.restore();
    roundRectPath(ctx, x, y, 74, 74, 10);
    ctx.strokeStyle = prog.dead ? 'rgba(224,82,68,0.8)' : 'rgba(216,164,92,0.65)';
    ctx.lineWidth = 1.6; ctx.stroke();
    text(ctx, def.name.split(' ')[0] + (prog.dead ? ' †' : ' · Lv ' + prog.level), x + 37, y + 90,
      { font: FONT.smallBold(10.5), color: prog.dead ? '#e08a7a' : '#f0e6d2', align: 'center' });
  });
  registerButton(44, 572, 196, 34, 'Reset Save', () => {
    save = freshSave();
    save.settings.muted = isMuted();
    persist(); sfx.error();
  }, { fontPx: 12.5 });
  text(ctx, 'Keyboard + mouse · plays offline · progress saves in your browser',
    W - 24, H - 18, { font: FONT.small(11), color: 'rgba(216,201,168,0.8)', align: 'right' });
}

// ------------------------------------------------------------ chapter select
function drawChapters(t) {
  drawSky(PALETTES.rain, t);
  text(ctx, 'The Campaign', W / 2, 74, { font: FONT.title(40), color: '#f7e8c8', align: 'center' });
  text(ctx, 'Three chapters. The ford does not move; everything else does.',
    W / 2, 104, { font: FONT.body(16), color: '#e8cf9e', align: 'center' });
  CHAPTERS.forEach((chapter, i) => {
    const x = 92 + i * 382, y = 140, w = 348, h = 420;
    const locked = i + 1 > save.unlocked;
    drawPanel(ctx, x, y, w, h, { accent: locked ? 'rgba(140,130,115,0.4)' : 'rgba(216,164,92,0.75)' });
    // Mini iso map preview.
    const grid = makeGrid(chapter);
    const pal = PALETTES[chapter.palette];
    const scale = 0.34;
    const origin = { x: x + w / 2 - ((grid.w - grid.h) * TW / 4) * scale, y: y + 52 };
    ctx.save();
    if (locked) ctx.globalAlpha = 0.45;
    const tiles = [];
    for (let gy = 0; gy < grid.h; gy++) for (let gx = 0; gx < grid.w; gx++) tiles.push({ gx, gy });
    tiles.sort((a, b) => (a.gx + a.gy) - (b.gx + b.gy));
    for (const { gx, gy } of tiles) {
      const c = tileToScreen(origin, gx, gy);
      const sx = origin.x + (c.x - origin.x) * scale;
      const sy = origin.y + (c.y - origin.y) * scale;
      diamondPath(ctx, sx, sy, TW * scale, TH * scale);
      ctx.fillStyle = (pal[terrainAt(grid, gx, gy).key] || pal.plain)[0];
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    // Spawn dots.
    for (const [hx, hy] of chapter.heroes) {
      const c = tileToScreen(origin, hx, hy);
      ctx.fillStyle = '#7ac3ff';
      ctx.beginPath(); ctx.arc(origin.x + (c.x - origin.x) * scale, origin.y + (c.y - origin.y) * scale, 3.4, 0, 7); ctx.fill();
    }
    for (const [, ex, ey] of chapter.enemies) {
      const c = tileToScreen(origin, ex, ey);
      ctx.fillStyle = '#ff7a5a';
      ctx.beginPath(); ctx.arc(origin.x + (c.x - origin.x) * scale, origin.y + (c.y - origin.y) * scale, 3.4, 0, 7); ctx.fill();
    }
    ctx.restore();
    text(ctx, chapter.name, x + w / 2, y + 238, { font: FONT.head(18.5), color: locked ? '#a89a82' : '#f7e8c8', align: 'center' });
    ctx.font = FONT.body(14);
    wrapText(ctx, chapter.objectiveText, w - 44).forEach((line, li) => {
      text(ctx, line, x + w / 2, y + 264 + li * 19, { font: FONT.body(14), color: '#e8dcc2', align: 'center' });
    });
    const meta = { dawn: 'Dawn · rout', rain: 'Rain · seize', night: 'Night · the boss' }[chapter.palette];
    text(ctx, meta + ' · ' + chapter.enemies.length + ' enemies'
      + (chapter.waves.length ? ' + reinforcements' : ''),
      x + w / 2, y + 330, { font: FONT.small(11.5), color: '#c9b896', align: 'center' });
    if (locked) {
      drawEmblem(ctx, 'tower', x + w / 2, y + 372, 1.2, '#8e8272');
      text(ctx, 'Locked — finish the chapter before', x + w / 2, y + 404,
        { font: FONT.small(11.5), color: '#a89a82', align: 'center' });
    } else {
      registerButton(x + 64, y + 350, w - 128, 48, i === 0 ? 'To Battle' : 'Replay / Continue',
        () => { briefingChapter = i; screen = 'briefing'; sfx.select(); },
        { primary: true, fontPx: 16.5 });
    }
  });
  registerButton(W / 2 - 90, 592, 180, 44, 'Back', () => { screen = 'title'; sfx.select(); });
}

// ------------------------------------------------------------ briefing
function drawBriefing(t) {
  const chapter = CHAPTERS[briefingChapter];
  drawSky(PALETTES[chapter.palette], t);
  drawPanel(ctx, 120, 84, 660, 552);
  text(ctx, chapter.name, 156, 140, { font: FONT.title(30), color: '#f7e8c8' });
  ctx.strokeStyle = 'rgba(216,164,92,0.7)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(156, 158); ctx.lineTo(744, 158); ctx.stroke();
  chapter.briefing.forEach((line, i) => {
    text(ctx, line, 156, 196 + i * 27, { font: FONT.body(17.5), color: '#f0e6d2' });
  });
  const oy = 196 + chapter.briefing.length * 27 + 22;
  text(ctx, 'OBJECTIVE', 156, oy, { font: FONT.smallBold(11), color: '#d8a45c' });
  ctx.font = FONT.body(16);
  wrapText(ctx, chapter.objectiveText, 560).forEach((line, i) => {
    text(ctx, line, 156, oy + 24 + i * 21, { font: FONT.body(16), color: '#ffe9b0' });
  });
  text(ctx, difficulty().name + ' difficulty'
    + (save.settings.permadeath ? ' · permadeath on' : '')
    + (SEED_PARAM ? ' · seed ' + SEED_PARAM : ''),
    156, oy + 84, { font: FONT.small(11.5), color: '#c9b896' });
  // The company, with a line from each.
  const heroes = HEROES.filter((h) => !save.heroes[h.id].dead);
  heroes.forEach((def, i) => {
    const x = 156 + i * 118, y = 478;
    drawPortrait(ctx, makeHero(def, i, 0), x, y, 62, 62);
    roundRectPath(ctx, x, y, 62, 62, 9);
    ctx.strokeStyle = 'rgba(120,190,240,0.7)'; ctx.lineWidth = 1.6; ctx.stroke();
    text(ctx, def.name.split(' ')[0], x + 31, y + 78, { font: FONT.smallBold(11), color: '#f0e6d2', align: 'center' });
    text(ctx, def.className, x + 31, y + 92, { font: FONT.small(9.5), color: '#c9b896', align: 'center' });
  });
  // Enemy roster panel.
  drawPanel(ctx, 812, 84, 348, 552, { accent: 'rgba(240,110,80,0.6)' });
  text(ctx, 'The Ashen Standard', 986, 132, { font: FONT.head(21), color: '#ffc4b0', align: 'center' });
  const counts = {};
  for (const [type] of chapter.enemies) counts[type] = (counts[type] || 0) + 1;
  Object.entries(counts).forEach(([type, n], i) => {
    const y = 158 + i * 86;
    const foe = makeEnemy(type, 0, 0);
    drawPortrait(ctx, foe, 842, y, 66, 66);
    roundRectPath(ctx, 842, y, 66, 66, 9);
    ctx.strokeStyle = 'rgba(240,110,80,0.7)'; ctx.lineWidth = 1.6; ctx.stroke();
    text(ctx, foe.name + (n > 1 ? ' ×' + n : ''), 924, y + 26, { font: FONT.head(16.5), color: '#f7e8c8' });
    text(ctx, 'HP ' + foe.maxHp + ' · ATK ' + foe.atk + ' · DEF ' + foe.def + ' · RNG ' + foe.range[0] + '–' + foe.range[1],
      924, y + 47, { font: FONT.small(11), color: '#d8c9a8' });
    if (foe.boss) text(ctx, 'Defeat him to win the chapter.', 924, y + 65, { font: FONT.small(11), color: '#ffb03a' });
  });
  if (chapter.waves.length) {
    text(ctx, 'Reinforcements will arrive mid-battle.', 986, 596,
      { font: FONT.body(13.5), color: '#ffb03a', align: 'center' });
  }
  registerButton(120, 652, 180, 46, 'Back', () => { screen = 'chapters'; sfx.select(); });
  registerButton(812, 652, 348, 52, 'Raise the Banner — Begin', () => {
    startAudio();
    startBattle(briefingChapter);
    sfx.turn();
  }, { primary: true, fontPx: 18 });
}

// ------------------------------------------------------------ overlays
function dimScreen(alpha = 0.62) {
  ctx.fillStyle = `rgba(10,8,10,${alpha})`;
  ctx.fillRect(0, 0, W, H);
}

function drawHowto() {
  dimScreen(0.72);
  drawPanel(ctx, 150, 52, 980, 616);
  text(ctx, 'How to Play', W / 2, 104, { font: FONT.title(34), color: '#f7e8c8', align: 'center' });
  const left = [
    ['Initiative turns', 'Everyone acts in speed order — the portrait ribbon at the top is the round. The gold frame is acting now; dimmed portraits have acted.'],
    ['Move, then act', 'Blue tiles are movement (terrain costs differ). Hover to preview the path and your attack reach from there. After moving you may attack, use an ability, defend, wait — or undo the move.'],
    ['Forecasts never lie', 'Hover a target while attacking to see exact damage, hit and crit chances, and the counterattack you would eat. Ranged units cannot counter or be countered at the wrong distance.'],
    ['Terrain is armour', 'Charwood +2 DEF/+15 avoid, ruins +3/+20, high ground +1 range for bows and spells. Rivers are slow and exposed; the ford is the sane crossing. Walls block shots.'],
    ['Energy & abilities', 'Acting and taking hits build energy. Each hero has two signature abilities on cooldowns — novas, snares, shields, heals, rallies.'],
    ['Danger zone', 'Press D to paint every tile the enemy can strike next turn. Standing in the red is a choice; make it a good one.'],
  ];
  let y = 146;
  for (const [head, body] of left) {
    text(ctx, head, 196, y, { font: FONT.head(16.5), color: '#ffd98a' });
    ctx.font = FONT.body(13.5);
    const lines = wrapText(ctx, body, 520);
    lines.forEach((line, i) => text(ctx, line, 196, y + 20 + i * 17, { font: FONT.body(13.5), color: '#f0e6d2' }));
    y += 30 + lines.length * 17 + 8;
  }
  // Controls table.
  const cx = 770;
  text(ctx, 'Controls', cx, 146, { font: FONT.head(16.5), color: '#ffd98a' });
  const controls = [
    ['Mouse', 'Hover to inspect, click to move / confirm'],
    ['Arrow keys', 'Move the gold cursor'],
    ['Enter', 'Confirm at the cursor'],
    ['Tab', 'Jump cursor to next hero'],
    ['Space', 'Wait (end this hero\u2019s turn)'],
    ['D', 'Toggle enemy danger zone'],
    ['M', 'Mute / unmute'],
    ['Esc', 'Cancel targeting, else pause menu'],
    ['?', 'This help'],
  ];
  controls.forEach(([keyName, what], i) => {
    const yy = 176 + i * 34;
    drawPanel(ctx, cx, yy - 17, 128, 25, { light: true });
    text(ctx, keyName, cx + 64, yy, { font: FONT.smallBold(11), color: '#ffe9b0', align: 'center' });
    text(ctx, what, cx + 140, yy, { font: FONT.body(13), color: '#f0e6d2' });
  });
  text(ctx, 'Win chapters to level the company and choose perks.', cx, 506,
    { font: FONT.body(13.5), color: '#e8cf9e' });
  text(ctx, 'Progress saves automatically in your browser.', cx, 528,
    { font: FONT.body(13.5), color: '#e8cf9e' });
  registerButton(W / 2 - 100, 600, 200, 46, 'Close', () => { showHowto = false; sfx.select(); }, { primary: true });
}

function drawPause() {
  dimScreen(0.66);
  drawPanel(ctx, W / 2 - 210, 170, 420, 380);
  text(ctx, 'Paused', W / 2, 232, { font: FONT.title(36), color: '#f7e8c8', align: 'center' });
  text(ctx, B ? B.chapter.name : '', W / 2, 262, { font: FONT.body(15), color: '#e8cf9e', align: 'center' });
  let y = 292;
  registerButton(W / 2 - 150, y, 300, 48, 'Resume', () => { paused = false; sfx.select(); }, { primary: true }); y += 60;
  registerButton(W / 2 - 150, y, 300, 48, 'Restart Chapter', () => {
    paused = false;
    startBattle(B.chapterIdx, B.seed);
  }); y += 60;
  registerButton(W / 2 - 150, y, 300, 48, 'How to Play', () => { showHowto = true; }); y += 60;
  registerButton(W / 2 - 150, y, 300, 48, 'Abandon to Title', () => {
    paused = false; screen = 'title'; B = null;
  });
}

function drawVictory(t) {
  if (B) drawBattle(t);
  dimScreen(0.58);
  drawPanel(ctx, 290, 76, 700, 568, { accent: 'rgba(255,217,138,0.85)' });
  drawEmblem(ctx, 'flame', W / 2, 128, 1.5, '#f2c14e');
  text(ctx, 'VICTORY', W / 2, 188, { font: FONT.title(48), color: '#f7e8c8', align: 'center' });
  const v = lastVictory;
  if (v) {
    text(ctx, v.reason, W / 2, 220, { font: FONT.body(16.5), color: '#e8cf9e', align: 'center' });
    text(ctx, 'Rounds ' + v.rounds + '   ·   Enemies slain ' + v.stats.kills
      + '   ·   Damage dealt ' + v.stats.damageDealt + '   ·   Healing ' + v.stats.heals,
      W / 2, 248, { font: FONT.smallBold(12), color: '#d8c9a8', align: 'center' });
    // Company results with XP bars.
    v.results.forEach((r, i) => {
      const x = 360 + i * 118, y = 282;
      ctx.save();
      if (!r.unit.alive) ctx.globalAlpha = 0.45;
      drawPortrait(ctx, r.unit, x, y, 84, 84);
      ctx.restore();
      roundRectPath(ctx, x, y, 84, 84, 10);
      ctx.strokeStyle = r.leveled ? '#ffd98a' : 'rgba(216,164,92,0.6)';
      ctx.lineWidth = r.leveled ? 2.6 : 1.5; ctx.stroke();
      text(ctx, r.unit.name.split(' ')[0], x + 42, y + 102, { font: FONT.smallBold(11.5), color: '#f0e6d2', align: 'center' });
      text(ctx, r.unit.alive ? 'Lv ' + r.level : (save.settings.permadeath ? 'Fallen †' : 'Recovering'),
        x + 42, y + 118, { font: FONT.small(10.5), color: r.leveled ? '#ffd98a' : '#c9b896', align: 'center' });
      drawBar(ctx, x + 4, y + 124, 76, 6, r.xp / 100, '#e8a83c');
      if (r.leveled) {
        text(ctx, 'LEVEL UP!', x + 42, y - 10, { font: FONT.smallBold(11.5), color: '#ffd98a', align: 'center' });
      }
    });
    const isLast = v.chapterIdx >= CHAPTERS.length - 1;
    if (isLast) {
      text(ctx, 'The ninth ford stands. The banner still flies.', W / 2, 478,
        { font: FONT.body(18), color: '#ffe9b0', align: 'center' });
      text(ctx, 'Thank you for playing Emberbanner.', W / 2, 506,
        { font: FONT.body(15), color: '#e8dcc2', align: 'center' });
    }
    let y = 540;
    if (pendingPerks.length) {
      registerButton(W / 2 - 190, y, 380, 52, 'Choose Perks (' + pendingPerks.length + ' level-ups)',
        () => { screen = 'perks'; sfx.levelup(); }, { primary: true, fontPx: 17 });
    } else if (!isLast) {
      registerButton(W / 2 - 190, y, 380, 52, 'Next Chapter', () => {
        briefingChapter = v.chapterIdx + 1;
        screen = 'briefing';
        sfx.select();
      }, { primary: true, fontPx: 17 });
    } else {
      registerButton(W / 2 - 190, y, 380, 52, 'Return to Title', () => { screen = 'title'; B = null; },
        { primary: true, fontPx: 17 });
    }
    registerButton(W / 2 - 110, y + 62, 220, 38, 'Chapter Select', () => { screen = 'chapters'; B = null; },
      { fontPx: 13.5 });
  }
}

function drawDefeat(t) {
  if (B) drawBattle(t);
  dimScreen(0.68);
  drawPanel(ctx, 340, 150, 600, 420, { accent: 'rgba(224,82,68,0.8)' });
  drawEmblem(ctx, 'standard', W / 2, 212, 1.5, '#e05244');
  text(ctx, 'THE BANNER FALLS', W / 2, 272, { font: FONT.title(40), color: '#f2d8cc', align: 'center' });
  text(ctx, 'Ash takes another crossing. But a banner can be raised again.',
    W / 2, 306, { font: FONT.body(16), color: '#e8cfc2', align: 'center' });
  if (B) {
    text(ctx, 'Survived ' + B.round + ' rounds · slew ' + B.stats.kills + ' of the Ashen Standard',
      W / 2, 338, { font: FONT.smallBold(12), color: '#d8b8a8', align: 'center' });
  }
  const allDead = HEROES.every((h) => save.heroes[h.id].dead);
  if (allDead) {
    text(ctx, 'The whole company is gone (permadeath). Reset the save from the title screen.',
      W / 2, 372, { font: FONT.body(14.5), color: '#ffb03a', align: 'center' });
  }
  registerButton(W / 2 - 170, 404, 340, 52, 'Retry Chapter', () => {
    if (B) { briefingChapter = B.chapterIdx; startBattle(B.chapterIdx); }
  }, { primary: true, fontPx: 17, disabled: allDead });
  registerButton(W / 2 - 170, 468, 340, 46, 'Return to Title', () => { screen = 'title'; B = null; });
}

function drawPerks(t) {
  drawSky(PALETTES.dawn, t);
  const pending = pendingPerks[0];
  if (!pending) { screen = 'victory'; return; }
  const def = HEROES.find((h) => h.id === pending.heroId);
  text(ctx, 'Level Up!', W / 2, 92, { font: FONT.title(42), color: '#f7e8c8', align: 'center' });
  const hero = makeHero(def, 0, 0);
  drawPortrait(ctx, hero, W / 2 - 52, 116, 104, 104);
  roundRectPath(ctx, W / 2 - 52, 116, 104, 104, 12);
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 2.6; ctx.stroke();
  text(ctx, def.name + ' reaches level ' + pending.level + ' — choose a perk',
    W / 2, 252, { font: FONT.head(21), color: '#ffe9b0', align: 'center' });
  text(ctx, '\u201C' + def.quote + '\u201D', W / 2, 282, { font: FONT.body(15.5), color: '#e8cf9e', align: 'center' });
  pending.choices.forEach((perk, i) => {
    const x = 212 + i * 300, y = 330, w = 272, h = 216;
    const hovered = mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
    drawPanel(ctx, x, y, w, h, { accent: hovered ? '#ffd98a' : 'rgba(216,164,92,0.6)', light: hovered });
    drawEmblem(ctx, ['flame', 'star', 'tower'][i], x + w / 2, y + 52, 1.7, '#f2c14e');
    text(ctx, perk.name, x + w / 2, y + 106, { font: FONT.head(21), color: '#f7e8c8', align: 'center' });
    ctx.font = FONT.body(14.5);
    wrapText(ctx, perk.desc, w - 44).forEach((line, li) => {
      text(ctx, line, x + w / 2, y + 136 + li * 20, { font: FONT.body(14.5), color: '#e8dcc2', align: 'center' });
    });
    buttons.push({
      x, y, w, h, disabled: false,
      action: () => {
        save.heroes[pending.heroId].perks.push(perk.id);
        persist();
        pendingPerks.shift();
        sfx.levelup();
        if (!pendingPerks.length) screen = 'victory';
      },
    });
  });
  if (pendingPerks.length > 1) {
    text(ctx, pendingPerks.length + ' level-ups to choose', W / 2, 596,
      { font: FONT.body(14.5), color: '#d8c9a8', align: 'center' });
  }
}

// ------------------------------------------------------------ update
function update(dt) {
  globalT += dt;
  if (!B) return;
  if (B.frozen) return;
  B.t += dt;
  if (B.shake > 0) B.shake = Math.max(0, B.shake - dt * 26);
  if (B.banner) {
    B.banner.t += dt;
    if (B.banner.t >= B.banner.dur) B.banner = null;
  }
  for (const u of B.units) {
    if (u.flash > 0) u.flash = Math.max(0, u.flash - dt * 3.2);
    if (!u.alive && u.alpha > 0) u.alpha = Math.max(0, u.alpha - dt * 0.55);
  }
  B.particles = B.particles.filter((p) => {
    p.t += dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy += (p.grav || 0) * dt;
    return p.t < p.dur;
  });
  B.floaters = B.floaters.filter((f) => (f.t += dt) < f.dur);
  const landed = [];
  B.projectiles = B.projectiles.filter((p) => {
    p.t += dt;
    if (p.t >= p.dur) { landed.push(p); return false; }
    return true;
  });
  for (const p of landed) p.done();
  if (paused || showHowto) return;
  if (B.anim) {
    const anim = B.anim;
    anim.t += dt;
    const k = Math.min(1, anim.t / anim.dur);
    anim.update(k);
    if (k >= 1) {
      B.anim = null;
      anim.done();
    }
    return;
  }
  if (B.afterWait) { // enemy think-time, stun pause, victory/defeat delay
    B.waitTimer -= dt;
    if (B.waitTimer <= 0) {
      const fn = B.afterWait;
      B.afterWait = null;
      fn();
    }
  }
}

// ------------------------------------------------------------ input
function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (W / rect.width),
    y: (event.clientY - rect.top) * (H / rect.height),
  };
}
canvas.addEventListener('mousemove', (event) => {
  mouse = { ...canvasPos(event), down: mouse.down };
  if (screen === 'battle' && B && !paused && !showHowto) {
    const tile = pickTile(mouse.x, mouse.y);
    B.hover = tile;
    if (tile) B.cursor = tile;
  }
});
canvas.addEventListener('mousedown', (event) => {
  startAudio();
  mouse = { ...canvasPos(event), down: true };
  if (event.button === 2) { // right-click cancels targeting
    if (B && (B.phase === 'target-attack' || B.phase === 'target-ability')) {
      B.phase = 'action'; B.selectedAbility = null;
    }
    return;
  }
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h) {
      if (!b.disabled) b.action();
      else sfx.error();
      return;
    }
  }
  if (screen === 'battle' && B && !paused && !showHowto) {
    const tile = pickTile(mouse.x, mouse.y);
    if (tile) { B.cursor = tile; handleBattleClick(tile); }
  }
});
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
window.addEventListener('mouseup', () => { mouse.down = false; });

window.addEventListener('keydown', (event) => {
  startAudio();
  const k = event.key;
  if (k === 'm' || k === 'M') {
    save.settings.muted = setMuted(!isMuted());
    persist();
    return;
  }
  if (k === '?') { showHowto = !showHowto; return; }
  if (showHowto) {
    if (k === 'Escape' || k === 'Enter') showHowto = false;
    return;
  }
  if (screen !== 'battle' || !B) {
    if (k === 'Enter' && screen === 'title') {
      briefingChapter = Math.min(save.unlocked, CHAPTERS.length) - 1;
      screen = 'briefing';
    }
    if (k === 'Escape' && (screen === 'chapters' || screen === 'briefing')) screen = 'title';
    return;
  }
  if (k === 'Escape') {
    if (paused) paused = false;
    else if (B.phase === 'target-attack' || B.phase === 'target-ability') {
      B.phase = 'action'; B.selectedAbility = null;
    } else paused = true;
    return;
  }
  if (paused) return;
  if (k === 'd' || k === 'D') { B.danger = !B.danger; sfx.select(); return; }
  const cursorMoves = {
    ArrowUp: [-1, -1], w: [-1, -1], W: [-1, -1],
    ArrowDown: [1, 1], s: [1, 1], S: [1, 1],
    ArrowLeft: [-1, 1], a: [-1, 1], A: [-1, 1],
    ArrowRight: [1, -1], d2: [1, -1],
  };
  if (k === 'ArrowRight') {
    B.cursor = clampTile(B.cursor.x + 1, B.cursor.y - 1);
    B.hover = B.cursor;
    event.preventDefault();
    return;
  }
  if (cursorMoves[k]) {
    const [dx, dy] = cursorMoves[k];
    B.cursor = clampTile(B.cursor.x + dx, B.cursor.y + dy);
    B.hover = B.cursor;
    event.preventDefault();
    return;
  }
  if (k === 'Tab') {
    event.preventDefault();
    const heroes = B.units.filter((u) => u.alive && u.side === 'hero');
    if (heroes.length) {
      const idx = heroes.findIndex((u) => u.x === B.cursor.x && u.y === B.cursor.y);
      const next = heroes[(idx + 1) % heroes.length];
      B.cursor = { x: next.x, y: next.y };
      B.hover = B.cursor;
      sfx.select();
    }
    return;
  }
  if (k === 'Enter' || k === ' ') {
    event.preventDefault();
    if (k === ' ' && B.active && B.active.side === 'hero'
        && (B.phase === 'move' || B.phase === 'action')) {
      playerWait(false);
      return;
    }
    if (B.cursor) handleBattleClick(B.cursor);
  }
});
function clampTile(x, y) {
  return {
    x: Math.max(0, Math.min(B.grid.w - 1, x)),
    y: Math.max(0, Math.min(B.grid.h - 1, y)),
  };
}

// ------------------------------------------------------------ screenshot staging
// ?shot=cover|title|ability|victory renders a deterministic staged scene
// (fixed seed, frozen timers) so screenshots are real renders of this code.
function stageShot(name) {
  if (name === 'title') {
    screen = 'title';
    return;
  }
  if (name === 'ability') {
    startBattle(1, 'shot-ability');
    B.frozen = true;
    B.banner = null;
    // Rain at the ford: Mirela lines up an Ember Nova on three raiders.
    const place = (id, x, y, hpFrac = 1, energy = 80) => {
      const u = B.units.find((uu) => uu.id === id || uu.typeId === id);
      if (u) { u.x = x; u.y = y; u.hp = Math.round(u.maxHp * hpFrac); u.energy = energy; }
      return u;
    };
    place('yara', 4, 6); place('tovin', 3, 3); place('bram', 5, 5, 0.82);
    place('odette', 3, 7);
    const mirela = place('mirela', 4, 4, 1, 90);
    const foes = B.units.filter((u) => u.side === 'enemy');
    const spots = [[7, 3, 0.9], [7, 4, 1], [8, 4, 0.64], [9, 6, 1], [11, 2, 1], [10, 8, 0.8], [8, 8, 1]];
    foes.forEach((foe, i) => {
      const [x, y, f] = spots[i % spots.length];
      foe.x = x; foe.y = y; foe.hp = Math.round(foe.maxHp * f);
    });
    B.round = 3;
    B.order = initiativeOrder(B.units);
    B.turnIdx = B.order.indexOf(mirela);
    B.active = mirela;
    B.moveTiles = moveRange(B.grid, B.units, mirela);
    B.selectedAbility = ABILITIES.emberNova;
    B.phase = 'target-ability';
    B.hover = { x: 7, y: 4 };
    B.cursor = { x: 7, y: 4 };
    B.danger = false;
    B.log = ['Rain hammers the ford.', 'Mirela Ash gathers the embers…'];
    seedFloaters();
    return;
  }
  if (name === 'victory') {
    startBattle(2, 'shot-victory');
    B.frozen = true;
    B.banner = null;
    const boss = B.units.find((u) => u.boss);
    if (boss) { boss.alive = false; boss.hp = 0; boss.alpha = 0; }
    for (const foe of B.units.filter((u) => u.side === 'enemy' && !u.boss)) {
      foe.alive = false; foe.hp = 0; foe.alpha = 0;
    }
    B.units.filter((u) => u.side === 'hero').forEach((hero, i) => {
      hero.xp = [118, 64, 132, 88, 104][i];
      hero.hp = Math.round(hero.maxHp * [0.72, 0.9, 0.58, 0.66, 1][i]);
      hero.x = 8 + (i % 3); hero.y = 3 + i;
    });
    B.round = 7;
    B.stats = { kills: 9, damageDealt: 214, damageTaken: 96, heals: 38 };
    B.over = false;
    winBattle('The Ashen Standard falls into the shallows.');
    B.frozen = true;
    screen = 'victory';
    return;
  }
  // cover: night battle at the ninth ford, Tovin sighting a crossbowman
  // with the forecast up, move range lit, Vane looming behind his line.
  startBattle(2, 'shot-cover');
  B.frozen = true;
  B.banner = null;
  const place = (id, x, y, hpFrac = 1, energy = 72) => {
    const u = B.units.find((uu) => uu.id === id || uu.typeId === id);
    if (u) { u.x = x; u.y = y; u.hp = Math.round(u.maxHp * hpFrac); u.energy = energy; }
    return u;
  };
  place('yara', 6, 6, 0.86, 64);
  place('mirela', 5, 4, 1, 88);
  place('bram', 7, 7, 0.74, 55);
  place('odette', 5, 8, 0.92, 70);
  const tovin = place('tovin', 6, 3, 1, 66);
  const foes = B.units.filter((u) => u.side === 'enemy');
  const foeSpots = {
    vane: [11, 5, 0.81], hexer: [10, 3, 1], brute: [9, 7, 0.68],
    crossbow: [9, 3, 1], raider: [8, 5, 0.9], hound: [8, 1, 1],
  };
  const raiders = foes.filter((u) => u.typeId === 'raider');
  foes.forEach((foe) => {
    let spot = foeSpots[foe.typeId];
    if (foe.typeId === 'raider' && foe === raiders[1]) spot = [9, 9, 1];
    if (spot) { foe.x = spot[0]; foe.y = spot[1]; foe.hp = Math.round(foe.maxHp * spot[2]); }
  });
  const crossbow = foes.find((u) => u.typeId === 'crossbow');
  B.round = 4;
  B.order = initiativeOrder(B.units);
  B.turnIdx = B.order.indexOf(tovin);
  B.active = tovin;
  B.moveTiles = moveRange(B.grid, B.units, tovin);
  B.phase = 'target-attack';
  B.hover = { x: crossbow.x, y: crossbow.y };
  B.cursor = { x: crossbow.x, y: crossbow.y };
  B.danger = false;
  const bram = B.units.find((u) => u.id === 'bram');
  if (bram) bram.shield = 9;
  const yara = B.units.find((u) => u.id === 'yara');
  if (yara) addBuff(yara, { hit: 15 }, 2, 'Rally');
  B.log = ['Marshal Vane holds the shallows.', 'Tovin Lark draws on the crossbowman…'];
  seedFloaters();
}

function seedFloaters() {
  // A few frozen sparks so staged scenes feel mid-action.
  for (let i = 0; i < 26; i++) {
    B.particles.push({
      x: 300 + tileHash(i, 41) * 680, y: 240 + tileHash(i, 42) * 300,
      vx: 0, vy: 0, t: 0.2, dur: 1, color: i % 3 ? '#ffb03a' : '#ffe2a0',
      size: 1.6 + tileHash(i, 43) * 2.2, grav: 0,
    });
  }
}

// ------------------------------------------------------------ main loop
let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(SHOT ? 0 : dt);
  buttons = [];
  const t = SHOT ? 12.34 : globalT;
  if (screen === 'title') drawTitle(t);
  else if (screen === 'chapters') drawChapters(t);
  else if (screen === 'briefing') drawBriefing(t);
  else if (screen === 'battle' && B) drawBattle(t);
  else if (screen === 'victory') drawVictory(t);
  else if (screen === 'defeat') drawDefeat(t);
  else if (screen === 'perks') drawPerks(t);
  if (paused && screen === 'battle') drawPause();
  if (showHowto) drawHowto();
  requestAnimationFrame(frame);
}

if (SHOT) stageShot(SHOT);
requestAnimationFrame(frame);

// A tiny read-only state hook for automated play-testing (no gameplay effect).
window.EMBERBANNER = {
  state: () => ({
    screen,
    phase: B ? B.phase : null,
    round: B ? B.round : null,
    active: B && B.active ? { name: B.active.name, side: B.active.side, x: B.active.x, y: B.active.y } : null,
    origin: B ? B.origin : null,
    heroesAlive: B ? B.units.filter((u) => u.alive && u.side === 'hero').length : null,
    enemiesAlive: B ? B.units.filter((u) => u.alive && u.side === 'enemy').length : null,
    enemies: B ? B.units.filter((u) => u.alive && u.side === 'enemy').map((u) => ({ x: u.x, y: u.y, name: u.name })) : [],
  }),
};
