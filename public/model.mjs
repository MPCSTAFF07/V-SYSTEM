export const MAP_NAMES = [
  'Abyss', 'Ascent', 'Bind', 'Breeze', 'Corrode', 'Fracture', 'Haven',
  'Icebox', 'Lotus', 'Pearl', 'Split', 'Summit', 'Sunset',
];

export const DEFAULT_POOL = ['Abyss', 'Bind', 'Corrode', 'Haven', 'Lotus', 'Summit', 'Sunset'];
export const TIMINGS = { reveal: 2300, auto: 3400 };

export const FORMATS = {
  BO1: ['BAN A', 'BAN B', 'BAN A', 'BAN B', 'BAN A', 'BAN B', 'DECIDER'],
  BO3: ['BAN A', 'BAN B', 'PICK A', 'PICK B', 'BAN A', 'BAN B', 'DECIDER'],
  BO5: ['BAN A', 'BAN B', 'PICK A', 'PICK B', 'PICK A', 'PICK B', 'DECIDER'],
};

export const DEFAULT_CONFIG = {
  event: 'MASTER PRIME CUP',
  day: 1,
  match: 1,
  teams: { A: 'TEAM ALPHA', B: 'TEAM BRAVO' },
  first: 'A',
  format: 'BO3',
  pool: DEFAULT_POOL,
};

export function matchLabel(config) {
  return 'DAY' + config.day + ' MATCH' + config.match;
}

export function vetoSteps(config) {
  const second = config.first === 'A' ? 'B' : 'A';
  let order = 0;
  return FORMATS[config.format].map((item) => {
    const [kind, slot] = item.split(' ');
    const team = slot === 'A' ? config.first : slot === 'B' ? second : null;
    return { kind, team, order: kind === 'BAN' ? null : ++order };
  });
}

export function remainingMaps(config, entries) {
  return config.pool.filter((name) => !entries.some((entry) => entry.map === name));
}

export function mapImage(name) {
  return '/maps/' + name.toLowerCase() + '.webp';
}

export function mapSide(entry, config) {
  return entry.side ? config.teams[entry.side.team] + ' / ' + entry.side.role : '';
}

export function initials(name) {
  return Array.from(name.trim().split(/\s+/).map((part) => Array.from(part)[0]).slice(0, 2).join('')).join('').toUpperCase();
}
