// data.js — every name, number and map in Emberbanner: Ashes of the Ninth Ford.
//
// The Ashen Standard has burned eight river crossings. The ninth still
// stands, and a five-soul banner-company has been paid — barely — to hold
// it. All characters, places and text here are original to this game.

// ---------------------------------------------------------------- terrain
// move: movement points to enter. def: damage soaked. avoid: hit% removed.
// rangeBonus: extra maximum attack range for ranged units standing here.
// passable:false tiles block movement and ranged lines of sight.
export const TERRAIN = {
  '.': { key: 'plain', name: 'Ashen Plain', move: 1, def: 0, avoid: 0, passable: true,
         blurb: 'Open ground. No cover, no mercy.' },
  ',': { key: 'road', name: 'Old Road', move: 1, def: 0, avoid: 0, passable: true,
         blurb: 'Wagon-rutted stone. Fast feet, clear shots.' },
  'F': { key: 'forest', name: 'Charwood', move: 2, def: 2, avoid: 15, passable: true,
         blurb: 'Burned pines. +2 DEF, +15 avoid, slow to cross.' },
  'H': { key: 'hill', name: 'High Ground', move: 2, def: 1, avoid: 10, rangeBonus: 1, passable: true,
         blurb: 'A commanding rise. +1 DEF, +10 avoid, +1 range for bows & spells.' },
  '~': { key: 'river', name: 'River Sarn', move: 3, def: 0, avoid: -10, passable: true,
         blurb: 'Cold, fast water. Very slow, and you are easy to hit in it.' },
  '=': { key: 'ford', name: 'The Ford', move: 2, def: 0, avoid: 0, passable: true,
         blurb: 'Shallow stones. The only sane way across.' },
  'R': { key: 'ruins', name: 'Ruined Tollhouse', move: 2, def: 3, avoid: 20, passable: true,
         blurb: 'Broken walls. +3 DEF, +20 avoid — a fortress of rubble.' },
  '#': { key: 'wall', name: 'Standing Wall', move: 99, def: 0, avoid: 0, passable: false,
         blurb: 'Impassable. Blocks movement and ranged shots.' },
  'S': { key: 'shrine', name: 'Banner Shrine', move: 1, def: 2, avoid: 10, passable: true,
         blurb: 'Plant the banner here. +2 DEF, +10 avoid.' },
  'a': { key: 'ash', name: 'Ash Drift', move: 2, def: 0, avoid: 5, passable: true,
         blurb: 'Knee-deep ash. Slow going, soft landings.' },
};

// ---------------------------------------------------------------- abilities
// kind: strike | aoe | heal | mend-area | buff | trap
//   strike    single enemy in range, power = damage multiplier
//   aoe       target a tile in range; every enemy within `radius` is hit
//   heal      single ally in range
//   mend-area allies within radius of the caster
//   buff      self + adjacent allies gain `buff` for `turns` rounds
//   trap      place a snare on an empty tile in range
export const ABILITIES = {
  bannerCharge: {
    id: 'bannerCharge', name: 'Banner Charge', icon: 'lance', kind: 'strike',
    energy: 30, cooldown: 3, range: [1, 1], power: 1.7, knockback: true,
    desc: 'A couched-lance charge: 170% damage and knock the target back a tile.',
  },
  rally: {
    id: 'rally', name: 'Rally the Banner', icon: 'banner', kind: 'buff',
    energy: 25, cooldown: 4, range: [0, 0], radius: 1, turns: 2,
    buff: { hit: 15, energy: 15 }, desc: 'Allies beside Yara gain +15 hit and +15 energy for 2 rounds.',
  },
  piercingShot: {
    id: 'piercingShot', name: 'Piercing Shot', icon: 'arrow', kind: 'strike',
    energy: 25, cooldown: 3, range: [2, 4], power: 1.35, pierce: true,
    desc: 'Range 2–4. 135% damage, ignoring terrain defence.',
  },
  snare: {
    id: 'snare', name: 'Caltrop Snare', icon: 'trap', kind: 'trap',
    energy: 20, cooldown: 2, range: [1, 2], power: 8,
    desc: 'Seed a tile with caltrops: first enemy to enter takes 8 damage and stops.',
  },
  emberNova: {
    id: 'emberNova', name: 'Ember Nova', icon: 'flame', kind: 'aoe',
    energy: 40, cooldown: 3, range: [2, 3], radius: 1, power: 1.15, burn: true,
    desc: 'A blossom of fire: 115% damage to every enemy in the blast, and they burn.',
  },
  cinderWard: {
    id: 'cinderWard', name: 'Cinder Ward', icon: 'ward', kind: 'heal',
    energy: 25, cooldown: 3, range: [0, 3], shield: 14,
    desc: 'Wrap an ally in cooling ash: a 14-point shield that soaks damage first.',
  },
  shieldSlam: {
    id: 'shieldSlam', name: 'Shield Slam', icon: 'shield', kind: 'strike',
    energy: 25, cooldown: 3, range: [1, 1], power: 1.25, stun: 0.65,
    desc: '125% damage and a 65% chance to stun: the target loses its next turn.',
  },
  bulwark: {
    id: 'bulwark', name: 'Bulwark', icon: 'wall', kind: 'buff',
    energy: 25, cooldown: 4, range: [0, 0], radius: 1, turns: 2,
    buff: { def: 4 }, desc: 'Bram and adjacent allies gain +4 DEF for 2 rounds.',
  },
  mend: {
    id: 'mend', name: 'Field Mend', icon: 'cross', kind: 'heal',
    energy: 20, cooldown: 1, range: [0, 2], heal: 16,
    desc: 'Restore 16 HP to an ally within 2 tiles. Quick hands, quicker stitches.',
  },
  dawnLantern: {
    id: 'dawnLantern', name: 'Lantern of Dawn', icon: 'lantern', kind: 'mend-area',
    energy: 45, cooldown: 4, range: [0, 0], radius: 2, heal: 10,
    desc: 'Warm light for everyone near: allies within 2 tiles heal 10 HP and shed burn/stun.',
  },
  // Enemy-only signatures.
  ashenSlam: {
    id: 'ashenSlam', name: 'Ashen Slam', icon: 'flame', kind: 'aoe',
    energy: 50, cooldown: 3, range: [1, 1], radius: 1, power: 1.1,
    desc: 'The Marshal slams the standard down: fire in every direction.',
  },
  hexBolt: {
    id: 'hexBolt', name: 'Hex Bolt', icon: 'hex', kind: 'strike',
    energy: 30, cooldown: 2, range: [2, 3], power: 1.3, burn: true,
    desc: 'A cinder curse: 130% damage and the target burns.',
  },
};

// ---------------------------------------------------------------- heroes
// Five souls, one banner. `look` drives the canvas figure painter: armour
// and cloth colours, hair, skin, weapon, and the emblem on the shield.
export const HEROES = [
  {
    id: 'yara', name: 'Yara Voss', title: 'Banner-Captain', className: 'Lance-Knight',
    hp: 34, atk: 11, def: 5, spd: 9, move: 5, range: [1, 1], hit: 88, crit: 10,
    abilities: ['bannerCharge', 'rally'],
    growth: { hp: 4, atk: 2, def: 1, spd: 0 },
    look: { armor: '#b8452e', cloth: '#7e2a1c', trim: '#f2c14e', hair: '#2e1c12', skin: '#c98a5e',
            weapon: 'lance', cape: '#93331f', emblem: 'flame', hairStyle: 'braid' },
    quote: 'Eight fords burned. Not this one.',
  },
  {
    id: 'tovin', name: 'Tovin Lark', title: 'Ford-Scout', className: 'Bow-Scout',
    hp: 24, atk: 10, def: 3, spd: 13, move: 6, range: [2, 3], hit: 92, crit: 18,
    abilities: ['piercingShot', 'snare'],
    growth: { hp: 3, atk: 2, def: 0, spd: 1 },
    look: { armor: '#3f6b4f', cloth: '#2c4a37', trim: '#d9c27a', hair: '#14100c', skin: '#8a5a3b',
            weapon: 'bow', cape: '#33573f', emblem: 'leaf', hairStyle: 'hood' },
    quote: 'I can hear a boot in wet ash at forty paces.',
  },
  {
    id: 'mirela', name: 'Mirela Ash', title: 'Ember-Adept', className: 'Ember-Mage',
    hp: 22, atk: 13, def: 2, spd: 8, move: 4, range: [2, 3], hit: 90, crit: 12,
    abilities: ['emberNova', 'cinderWard'],
    growth: { hp: 3, atk: 3, def: 0, spd: 0 },
    look: { armor: '#5b3a8e', cloth: '#3d2766', trim: '#ff9a3c', hair: '#e8e2d4', skin: '#e0b48f',
            weapon: 'staff', cape: '#4a2f78', emblem: 'star', hairStyle: 'long' },
    quote: 'Fire remembers. I just remind it where.',
  },
  {
    id: 'bram', name: 'Bram Holt', title: 'The Tollgate', className: 'Shield-Warden',
    hp: 42, atk: 9, def: 8, spd: 6, move: 4, range: [1, 1], hit: 85, crit: 5,
    abilities: ['shieldSlam', 'bulwark'],
    growth: { hp: 6, atk: 1, def: 2, spd: 0 },
    look: { armor: '#4a5a6b', cloth: '#33404d', trim: '#c8d2dc', hair: '#5a4632', skin: '#d9a06b',
            weapon: 'shield', cape: '#3d4c5c', emblem: 'tower', hairStyle: 'beard' },
    quote: 'Stand behind me. That is the whole plan.',
  },
  {
    id: 'odette', name: 'Odette Fen', title: 'Field-Medic', className: 'Lantern-Medic',
    hp: 26, atk: 8, def: 3, spd: 11, move: 5, range: [1, 2], hit: 90, crit: 8,
    abilities: ['mend', 'dawnLantern'],
    growth: { hp: 3, atk: 1, def: 1, spd: 1 },
    look: { armor: '#d8cfc0', cloth: '#8e8574', trim: '#c23b2e', hair: '#7a4a21', skin: '#f0c8a0',
            weapon: 'lantern', cape: '#b8ae9a', emblem: 'cross', hairStyle: 'bun' },
    quote: 'Nobody dies on my watch. Paperwork, you see.',
  },
];

// ---------------------------------------------------------------- enemies
export const ENEMY_TYPES = {
  raider: {
    id: 'raider', name: 'Ash Raider', className: 'Raider',
    hp: 22, atk: 9, def: 3, spd: 8, move: 5, range: [1, 1], hit: 82, crit: 8, xp: 34,
    abilities: [],
    look: { armor: '#5c4a3a', cloth: '#40342a', trim: '#a33b2a', hair: '#1c140e', skin: '#b57e52',
            weapon: 'axe', cape: '#4a3b2e', emblem: 'skull', hairStyle: 'mohawk' },
  },
  hound: {
    id: 'hound', name: 'Cinder Hound', className: 'War-Hound',
    hp: 16, atk: 8, def: 1, spd: 15, move: 7, range: [1, 1], hit: 86, crit: 14, xp: 30,
    abilities: [],
    look: { armor: '#3a3230', cloth: '#2a2422', trim: '#ff7a2e', hair: '#241d1a', skin: '#4a3d36',
            weapon: 'hound', cape: '#332b28', emblem: 'fang', hairStyle: 'none' },
  },
  crossbow: {
    id: 'crossbow', name: 'Standard Crossbow', className: 'Crossbow',
    hp: 19, atk: 10, def: 2, spd: 7, move: 4, range: [2, 3], hit: 84, crit: 10, xp: 38,
    abilities: [],
    look: { armor: '#6b5636', cloth: '#4d3e28', trim: '#d8d2c4', hair: '#33241a', skin: '#c98a5e',
            weapon: 'crossbow', cape: '#58452c', emblem: 'bolt', hairStyle: 'cap' },
  },
  brute: {
    id: 'brute', name: 'Toll-Brute', className: 'Brute',
    hp: 40, atk: 12, def: 6, spd: 5, move: 4, range: [1, 1], hit: 78, crit: 6, xp: 55,
    abilities: [],
    look: { armor: '#54423a', cloth: '#3c2f2a', trim: '#8e2f22', hair: '#120d0a', skin: '#a06a42',
            weapon: 'maul', cape: '#46362f', emblem: 'fist', hairStyle: 'bald' },
  },
  hexer: {
    id: 'hexer', name: 'Ash Hexer', className: 'Hexer',
    hp: 20, atk: 12, def: 2, spd: 9, move: 4, range: [2, 3], hit: 88, crit: 10, xp: 48,
    abilities: ['hexBolt'],
    look: { armor: '#3d2b4d', cloth: '#2b1e38', trim: '#ff8a3c', hair: '#0f0c12', skin: '#cbb49a',
            weapon: 'hexstaff', cape: '#332344', emblem: 'eye', hairStyle: 'hood' },
  },
  vane: {
    id: 'vane', name: 'Marshal Vane', title: 'the Ashen Standard', className: 'Warlord',
    hp: 68, atk: 14, def: 7, spd: 10, move: 5, range: [1, 1], hit: 90, crit: 15, xp: 160, boss: true,
    abilities: ['ashenSlam'],
    look: { armor: '#2e2a33', cloth: '#1e1b24', trim: '#ff6a2a', hair: '#d8d2c8', skin: '#d9b48f',
            weapon: 'greatsword', cape: '#571f14', emblem: 'standard', hairStyle: 'horns' },
  },
};

// ---------------------------------------------------------------- perks
// Offered three at a time when a hero levels between chapters.
export const PERKS = [
  { id: 'vitality', name: 'Hardened', desc: '+6 max HP, and heal 6 now.', apply: { hp: 6 } },
  { id: 'might', name: 'Heavy Hands', desc: '+2 ATK on every strike.', apply: { atk: 2 } },
  { id: 'plate', name: 'Thick Plate', desc: '+2 DEF. Arrows become weather.', apply: { def: 2 } },
  { id: 'swift', name: 'Quick Step', desc: '+1 SPD — act earlier every round.', apply: { spd: 1 } },
  { id: 'stride', name: 'Long Stride', desc: '+1 movement every turn.', apply: { move: 1 } },
  { id: 'deadeye', name: 'Deadeye', desc: '+8 hit and +6 crit.', apply: { hit: 8, crit: 6 } },
  { id: 'emberheart', name: 'Ember Heart', desc: 'Start each battle with +30 energy.', apply: { energy: 30 } },
  { id: 'secondwind', name: 'Second Wind', desc: 'Heal 4 HP at the start of your turn.', apply: { regen: 4 } },
];

// ---------------------------------------------------------------- chapters
// Maps are ASCII: one character per tile, legend in TERRAIN above.
// spawns: heroes deploy left-to-right in roster order; enemies list types
// with coordinates; waves arrive at the start of the named round.
export const CHAPTERS = [
  {
    id: 1, name: 'Chapter I — Smoke on the Road', short: 'Smoke on the Road',
    objective: 'rout', objectiveText: 'Rout the raiding party — defeat every enemy.',
    palette: 'dawn', weather: 'pollen',
    briefing: [
      'Dawn. Smoke where the toll-road bends, and cinder hounds',
      'running ahead of the raiders like sparks before a fire.',
      'Drive them off the road. The ford is two days behind us —',
      'if they pass here, they reach it by nightfall.',
    ],
    map: [
      '....FF....H..',
      '..F....,,....',
      '.....F,,..F..',
      '.H...F,,.....',
      '......,,..R..',
      '..FF..,R.....',
      '......,,..F..',
      '.F....,,.....',
      '....H.,,...F.',
      '.....F,,.....',
    ],
    heroes: [[1, 4], [1, 6], [0, 5], [2, 5], [0, 7]],
    enemies: [
      ['hound', 8, 3], ['hound', 9, 6], ['raider', 10, 4], ['raider', 11, 6],
      ['crossbow', 12, 2], ['raider', 9, 8], ['crossbow', 12, 8],
    ],
    waves: [],
  },
  {
    id: 2, name: 'Chapter II — The Ford in the Rain', short: 'The Ford in the Rain',
    objective: 'seize', objectiveText: 'Seize the Banner Shrine across the river (end a hero\u2019s turn on it).',
    palette: 'rain', weather: 'rain',
    briefing: [
      'Rain, and the Sarn running brown and fast. The shrine on',
      'the far bank is where the banner must stand before dark,',
      'or the crossing is theirs. Cross at the ford, hold the',
      'ruins, and do not linger in the water — their crossbows',
      'are already sighted on it.',
    ],
    map: [
      '....F~~..F...',
      '..H...~~..R..',
      '......~~..F..',
      '.F....==.....',
      '......==..H..',
      '..R...~~.....',
      '......~~..S..',
      '.F....~~.F...',
      '....H.~~.....',
      '......~~..F..',
      '..F...~~.....',
    ],
    heroes: [[1, 4], [1, 6], [0, 5], [2, 5], [0, 7]],
    enemies: [
      ['raider', 9, 3], ['crossbow', 11, 2], ['brute', 10, 6], ['raider', 8, 7],
      ['hexer', 12, 5], ['crossbow', 12, 9], ['hound', 9, 9],
    ],
    waves: [
      { round: 4, units: [['hound', 12, 0], ['raider', 12, 10]] },
    ],
  },
  {
    id: 3, name: 'Chapter III — Ashes of the Ninth Ford', short: 'Ashes of the Ninth Ford',
    objective: 'boss', objectiveText: 'Defeat Marshal Vane, the Ashen Standard. Reinforcements will come.',
    palette: 'night', weather: 'embers',
    briefing: [
      'Night, and the ninth ford lit by its own burning tollhouse.',
      'Marshal Vane has planted the Ashen Standard in the shallows',
      'and dares the river itself to move him. Break the standard,',
      'and eight burned crossings are answered. Fall here, and',
      'there is no tenth ford. There is only ash.',
    ],
    map: [
      '..a..F....a...',
      '.F....R....F..',
      '....aa....H...',
      '..H....==.....',
      '...F..~~==.R..',
      '......~~...#..',
      '.R....~~..##..',
      '...a..==......',
      '..F...~~..F...',
      '....H.~~..a...',
      '.a....~~......',
    ],
    heroes: [[1, 4], [1, 6], [0, 5], [2, 5], [0, 7]],
    enemies: [
      ['vane', 11, 5], ['hexer', 12, 3], ['brute', 10, 7], ['crossbow', 13, 2],
      ['raider', 9, 4], ['raider', 9, 8], ['hound', 8, 1],
    ],
    waves: [
      { round: 3, units: [['hound', 13, 0], ['hound', 13, 10]] },
      { round: 6, units: [['raider', 13, 5], ['hexer', 12, 9]] },
    ],
  },
];

export const DIFFICULTIES = [
  { id: 'story', name: 'Story', enemyHp: 0.8, enemyAtk: 0.8, blurb: 'For the tale. Enemies hit softer.' },
  { id: 'standard', name: 'Standard', enemyHp: 1, enemyAtk: 1, blurb: 'The intended fight.' },
  { id: 'brutal', name: 'Brutal', enemyHp: 1.25, enemyAtk: 1.2, blurb: 'The ash bites back. +25% enemy HP.' },
];

export const GAME_TITLE = 'EMBERBANNER';
export const GAME_SUBTITLE = 'Ashes of the Ninth Ford';
