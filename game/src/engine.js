// engine.js — the rules of Emberbanner, kept free of drawing and input.
//
// Movement is Dijkstra over terrain costs (forests and rivers are slow,
// walls are impassable, enemies block, allies can be passed but not stood
// on). Combat forecasts are pure functions so the UI, the AI and the
// screenshot staging all read the same numbers the resolver will use.

import { TERRAIN, ABILITIES } from './data.js';

export const key = (x, y) => x + ',' + y;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const inBounds = (grid, x, y) => x >= 0 && y >= 0 && x < grid.w && y < grid.h;
export const terrainAt = (grid, x, y) => TERRAIN[grid.rows[y][x]] || TERRAIN['.'];
export const unitAt = (units, x, y) => units.find((u) => u.alive && u.x === x && u.y === y) || null;

/** Build a grid object from a chapter's ASCII map. */
export function makeGrid(chapter) {
  return { w: chapter.map[0].length, h: chapter.map.length, rows: chapter.map };
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * Every tile `unit` can reach this turn: Map key -> {x, y, cost, path}.
 * Enemy-occupied tiles block; ally-occupied tiles may be crossed (at cost)
 * but are not legal stopping tiles and are flagged `occupied`.
 */
export function moveRange(grid, units, unit) {
  const start = key(unit.x, unit.y);
  const best = new Map([[start, { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] }]]);
  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    const curNode = best.get(key(cur.x, cur.y));
    if (!curNode || cur.cost > curNode.cost) continue;
    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(grid, nx, ny)) continue;
      const terr = terrainAt(grid, nx, ny);
      if (!terr.passable) continue;
      const occupant = unitAt(units, nx, ny);
      if (occupant && occupant.side !== unit.side) continue; // enemies block
      const cost = cur.cost + terr.move;
      if (cost > unit.move) continue;
      const k = key(nx, ny);
      const prev = best.get(k);
      if (!prev || cost < prev.cost) {
        best.set(k, {
          x: nx, y: ny, cost,
          path: [...curNode.path, { x: nx, y: ny }],
          occupied: !!(occupant && occupant !== unit),
        });
        frontier.push({ x: nx, y: ny, cost });
      }
    }
  }
  return best;
}

/** Effective [min, max] attack range, including high-ground bonus. */
export function effectiveRange(grid, unit, from = unit, ability = null) {
  const base = ability ? ability.range : unit.range;
  let max = base[1];
  if (max >= 2 && terrainAt(grid, from.x, from.y).rangeBonus) max += terrainAt(grid, from.x, from.y).rangeBonus;
  return [base[0], max];
}

/** Bresenham line of sight: standing walls block ranged shots. */
export function hasLineOfSight(grid, a, b) {
  let x = a.x, y = a.y;
  const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
  const sx = a.x < b.x ? 1 : -1, sy = a.y < b.y ? 1 : -1;
  let err = dx - dy;
  for (let guard = 0; guard < 64; guard++) {
    if (x === b.x && y === b.y) return true;
    if (!(x === a.x && y === a.y) && terrainAt(grid, x, y).key === 'wall') return false;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
  return true;
}

/** Can `unit` (standing at `from`) strike `target` with a basic attack? */
export function canAttack(grid, unit, target, from = unit, ability = null) {
  if (!target.alive) return false;
  const [min, max] = effectiveRange(grid, unit, from, ability);
  const d = manhattan(from, target);
  if (d < min || d > max) return false;
  if (max >= 2 && !hasLineOfSight(grid, from, target)) return false;
  return true;
}

/** All tiles a unit could strike from `from` (for red range overlays). */
export function attackTiles(grid, unit, from = unit, ability = null) {
  const [min, max] = effectiveRange(grid, unit, from, ability);
  const tiles = [];
  for (let y = 0; y < grid.h; y++) {
    for (let x = 0; x < grid.w; x++) {
      const d = Math.abs(x - from.x) + Math.abs(y - from.y);
      if (d < min || d > max) continue;
      if (max >= 2 && !hasLineOfSight(grid, from, { x, y })) continue;
      tiles.push({ x, y });
    }
  }
  return tiles;
}

/**
 * The full forecast for one strike: hit chance, damage, crit chance, and
 * whether the defender can counter. Terrain, buffs and height all count.
 */
export function forecast(grid, attacker, defender, opts = {}) {
  const ability = opts.ability || null;
  const from = opts.from || attacker;
  const terr = terrainAt(grid, defender.x, defender.y);
  const atkTerr = terrainAt(grid, from.x, from.y);
  let hit = attacker.hit + (attacker.buffs.hit || 0) - terr.avoid - (defender.buffs.avoid || 0);
  if (atkTerr.key === 'hill' && defender && terrainAt(grid, defender.x, defender.y).key !== 'hill') hit += 8;
  if (manhattan(from, defender) > 1 && terr.key === 'forest') hit -= 5; // branches eat arrows
  hit = Math.max(5, Math.min(100, Math.round(hit)));
  const power = ability ? (ability.power || 1) : 1;
  const terrainDef = ability && ability.pierce ? 0 : terr.def;
  const raw = attacker.atk * power - defender.def - (defender.buffs.def || 0) - terrainDef;
  const damage = Math.max(1, Math.round(raw));
  const crit = Math.max(0, Math.min(60, attacker.crit + (attacker.buffs.crit || 0)));
  const counter = !opts.noCounter && canAttack(grid, defender, attacker, defender, null)
    ? forecast(grid, defender, attacker, { noCounter: true })
    : null;
  return { hit, damage, crit, counter, lethal: damage >= defender.hp + (defender.shield || 0) };
}

/** Tiles threatened by every living enemy next turn (the D danger zone). */
export function dangerZone(grid, units) {
  const zone = new Set();
  for (const enemy of units) {
    if (!enemy.alive || enemy.side !== 'enemy') continue;
    const reach = moveRange(grid, units, enemy);
    for (const node of reach.values()) {
      if (node.occupied) continue;
      for (const t of attackTiles(grid, enemy, node)) zone.add(key(t.x, t.y));
    }
  }
  return zone;
}

// ------------------------------------------------------------------- AI
// The Ashen Standard fights like it means it: it prices every reachable
// tile and every legal strike, prefers kills and wounded or valuable
// targets (medics and mages first), values cover, keeps ranged units at
// range, and walks toward the nearest hero when nothing is in reach.
// Difficulty scales stats, never the brain.

function targetValue(unit) {
  let v = 1;
  if (unit.className.includes('Medic')) v += 0.9;
  if (unit.className.includes('Mage')) v += 0.7;
  if (unit.className.includes('Scout')) v += 0.35;
  v += (1 - unit.hp / unit.maxHp) * 1.1; // finish the wounded
  return v;
}

/**
 * Plan one enemy activation. Returns {dest, path, action} where action is
 * {type:'attack'|'ability'|'wait', target?, ability?, tile?}.
 */
export function planEnemy(grid, units, enemy, rng, traps = []) {
  const heroes = units.filter((u) => u.alive && u.side === 'hero');
  if (!heroes.length) return { dest: { x: enemy.x, y: enemy.y }, path: [{ x: enemy.x, y: enemy.y }], action: { type: 'wait' } };
  const reach = moveRange(grid, units, enemy);
  const trapTiles = new Set(traps.map((t) => key(t.x, t.y)));
  let best = null;

  const consider = (score, node, action) => {
    score += rng.next() * 0.6; // a little unpredictability between equals
    if (!best || score > best.score) best = { score, dest: { x: node.x, y: node.y }, path: node.path, action };
  };

  for (const node of reach.values()) {
    if (node.occupied) continue;
    const terr = terrainAt(grid, node.x, node.y);
    const cover = terr.def * 1.6 + terr.avoid * 0.06;
    const trapPenalty = trapTiles.has(key(node.x, node.y)) ? 26 : 0;
    const nearest = Math.min(...heroes.map((h) => manhattan(node, h)));

    // Basic attacks and offensive abilities from this tile.
    const options = [{ ability: null }];
    for (const id of enemy.abilities || []) {
      const ab = ABILITIES[id];
      if (ab && enemy.energy >= ab.energy && (enemy.cooldowns[id] || 0) <= 0) options.push({ ability: ab });
    }
    for (const { ability } of options) {
      if (ability && ability.kind === 'aoe') {
        // Price the blast by every hero it would catch.
        for (const tile of attackTiles(grid, enemy, node, ability)) {
          const caught = heroes.filter((h) => manhattan(h, tile) <= ability.radius);
          if (!caught.length) continue;
          let score = cover - trapPenalty;
          for (const h of caught) {
            const f = forecast(grid, enemy, h, { from: node, ability, noCounter: true });
            score += (f.damage * f.hit / 100) * targetValue(h) * 2.2 + (f.lethal ? 40 : 0);
          }
          consider(score, node, { type: 'ability', ability, tile });
        }
        continue;
      }
      for (const hero of heroes) {
        if (!canAttack(grid, enemy, hero, node, ability)) continue;
        const f = forecast(grid, enemy, hero, { from: node, ability });
        let score = cover - trapPenalty;
        score += (f.damage * f.hit / 100) * targetValue(hero) * 2.4;
        if (f.lethal && f.hit >= 55) score += 46;
        if (ability && ability.burn) score += 5;
        if (f.counter) score -= (f.counter.damage * f.counter.hit / 100) * 1.5;
        // Ranged units dislike standing next to angry knights.
        if (enemy.range[1] >= 2 && nearest <= 1) score -= 7;
        consider(score, node, ability
          ? { type: 'ability', ability, target: hero }
          : { type: 'attack', target: hero });
      }
    }

    // No strike from here: advance (or hold good ground if already close).
    const advance = -nearest * 2.1 + cover - trapPenalty - node.cost * 0.15;
    consider(advance, node, { type: 'wait' });
  }
  return best;
}

/** Initiative order for a round: speed desc, heroes win ties, stable. */
export function initiativeOrder(units) {
  return units
    .filter((u) => u.alive)
    .slice()
    .sort((a, b) => (b.spd + (b.buffs.spd || 0)) - (a.spd + (a.buffs.spd || 0))
      || (a.side === b.side ? a.uid - b.uid : a.side === 'hero' ? -1 : 1));
}
