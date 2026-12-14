import { emblem } from "./emblem.mjs";
import { DEFAULT_CONFIG, MAP_NAMES, TIMINGS, mapImage, mapSide, vetoSteps, matchLabel } from './model.mjs';

const stage = document.getElementById('stage');
const demoStart = document.getElementById('demo-start');
const params = new URLSearchParams(location.search);
const demo = location.pathname === '/demo';
const monitor = params.has('monitor');
const themeColors = { ban: '#ff7064', pick: '#80ecc6', decider: '#ffdc00', summary: '#ffdc00', open: '#ffdc00' };
let lastCue;
let welcome = true;
let animation;
let audio;
let demoTimer;

const sounds = ['ban', 'pick', 'decider', 'summary'].reduce((result, key) => {
  if (params.get('sound') === '1' || demo) {
    const effect = new Audio('/audio/' + key + '.wav');
    effect.preload = 'auto';
    effect.volume = .52;
    result[key] = effect;
  }
  return result;
}, {});

function resize() {
  stage.style.setProperty('--scale', Math.min(innerWidth / 1920, innerHeight / 1080));
}
window.addEventListener('resize', resize);
resize();

for (const name of MAP_NAMES) {
  const image = new Image();
  image.src = mapImage(name);
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function addImage(node, name) {
  const img = element('img', 'map-art');
  img.src = mapImage(name);
  img.alt = '';
  node.append(img);
}

function indexLabel(number) {
  return String(number).padStart(2, '0');
}

function eventBar(config) {
  const bar = element('header', 'event-bar');
  const brand = element('div', 'event-brand');
  brand.append(element('span', 'event-stripes'), element('strong', '', config.event));
  bar.append(brand, element('span', 'event-match', matchLabel(config)), element('span', 'series', config.format));
  return bar;
}

function matchup(config) {
  const section = element('div', 'teams');
  section.append(element('strong', 'alpha', config.teams.A), element('span', 'versus', 'VS'), element('strong', 'bravo', config.teams.B));
  return section;
}

function footer(config, entries) {
  const progress = element('div', 'progress');
  for (const [index, step] of vetoSteps(config).entries()) {
    const cell = element('div', 'progress-step');
    if (entries[index]) cell.classList.add(step.kind.toLowerCase());
    if (step.team) {
      cell.classList.add('team-' + step.team.toLowerCase());
      cell.append(element('b', 'progress-team', config.teams[step.team]));
    }
    cell.append(element('span', 'progress-kind', step.kind));
    progress.append(cell);
  }
  return progress;
}

function boardCard(name, entry, index) {
  const card = element('div', 'board-card' + (entry ? ' ' + entry.kind.toLowerCase() : ''));
  card.style.setProperty('--card-delay', index * 110 + 'ms');
  addImage(card, name);
  if (entry?.order) card.append(element('div', 'map-slot', 'MAP ' + indexLabel(entry.order)));
  const label = element('div', 'board-label');
  label.append(element('strong', '', name), element('span', '', entry?.kind || 'AVAILABLE'));
  card.append(label);
  return card;
}

function latestDecision(config, entry) {
  const latest = element('div', 'latest');
  if (!entry) {
    latest.append(element('span', 'latest-kind', 'MAP POOL'), element('strong', '', '7 MAPS'));
  } else {
    latest.classList.add(entry.kind.toLowerCase());
    latest.append(element('span', 'latest-kind', entry.kind), element('strong', '', entry.map), element('span', 'latest-team', entry.team ? config.teams[entry.team] : 'FINAL MAP'));
    if (entry.side) latest.append(element('span', 'latest-side', 'START: ' + mapSide(entry, config)));
  }
  return latest;
}

function renderBoard(config, entries) {
  const screen = element('section', 'screen board-screen');
  screen.append(eventBar(config));
  const intro = element('div', 'screen-heading');
  intro.append(element('h1', '', 'MAP BAN'), matchup(config));
  screen.append(intro);
  const cards = element('div', 'board');
  for (const [index, map] of config.pool.entries()) {
    cards.append(boardCard(map, entries.find((entry) => entry.map === map), index));
  }
  screen.append(cards, latestDecision(config, entries.at(-1)), footer(config, entries));
  return screen;
}

function summaryCard(entry, config, index) {
  const card = element('article', 'summary-card ' + entry.kind.toLowerCase());
  card.style.setProperty('--card-delay', index * 105 + 'ms');
  addImage(card, entry.map);
  const bo1 = config.format === 'BO1';
  card.append(element('span', 'summary-slot', bo1 ? 'DECIDER' : 'MAP ' + indexLabel(entry.order)));
  const caption = element('div', 'summary-caption');
  if (!bo1) caption.append(element('div', 'summary-kind', entry.kind));
  caption.append(element('strong', '', entry.map));
  if (entry.team) caption.append(element('span', 'summary-team', config.teams[entry.team] + ' PICK'));
  if (entry.side) caption.append(element('span', 'summary-side', 'START: ' + mapSide(entry, config)));
  card.append(caption);
  return card;
}

function summaryBans(team, entries, config, index) {
  const card = element('article', 'summary-card summary-ban');
  card.style.setProperty('--card-delay', index * 105 + 'ms');
  const heading = element('header', 'summary-ban-heading');
  heading.append(element('strong', 'summary-ban-team', config.teams[team]), element('span', 'summary-slot', 'BAN'));
  const maps = element('ol', 'summary-ban-maps');
  for (const entry of entries) {
    const tile = element('li', 'summary-ban-map');
    addImage(tile, entry.map);
    tile.append(element('strong', '', entry.map));
    maps.append(tile);
  }
  card.append(heading, maps);
  return card;
}

function renderSummary(config, entries, animate) {
  const screen = element('section', 'screen summary-screen' + (animate ? ' summary-enter' : ''));
  screen.append(eventBar(config));
  const intro = element('div', 'screen-heading');
  intro.append(element('h1', '', 'MAP ORDER'), matchup(config));
  const maps = entries.filter((entry) => entry.order);
  const bo1 = config.format === 'BO1';
  const lineup = element('div', bo1 ? 'lineup bo1-lineup' : 'lineup count-' + maps.length);
  if (bo1) {
    const bans = entries.filter((entry) => entry.kind === 'BAN');
    const teams = config.first === 'A' ? ['A', 'B'] : ['B', 'A'];
    teams.forEach((team, index) => lineup.append(summaryBans(team, bans.filter((entry) => entry.team === team), config, index)));
  }
  for (const entry of maps) lineup.append(summaryCard(entry, config, lineup.children.length));
  screen.append(intro, lineup, footer(config, entries));
  return screen;
}

function renderHero(config, entry) {
  const key = entry.kind.toLowerCase();
  const hero = element('aside', 'hero ' + key);
  hero.style.setProperty('--effect', themeColors[key]);
  addImage(hero, entry.map);
  hero.append(element('div', 'hero-tone'), element('div', 'hero-lines'), element('div', 'hero-sweep'));
  const caption = element('div', 'hero-caption');
  const kind = entry.kind === 'BAN' ? 'MAP BANNED' : entry.kind === 'PICK' ? 'MAP PICKED' : 'DECIDER';
  caption.append(element('div', 'hero-kind', kind), element('h2', '', entry.map), element('div', 'hero-team', entry.team ? config.teams[entry.team] : 'FINAL MAP'));
  if (entry.order || entry.side) {
    caption.append(element('div', 'hero-detail', 'MAP ' + indexLabel(entry.order) + (entry.side ? '  /  START: ' + mapSide(entry, config) : '')));
  }
  hero.append(element('div', 'hero-rule'), caption);
  if (entry.kind !== 'BAN') {
    const sparks = element('div', 'hero-sparks');
    for (let index = 0; index < 18; index += 1) {
      const particle = element('i');
      particle.style.setProperty('--x', (index * 83) % 1060 + 90 + 'px');
      particle.style.setProperty('--y', (index * 67) % 390 + 100 + 'px');
      particle.style.setProperty('--travel', 180 + (index * 29) % 660 + 'px');
      particle.style.setProperty('--delay', index % 5 * 32 + 'ms');
      sparks.append(particle);
    }
    hero.append(sparks);
  }
  return hero;
}

function playSound(kind) {
  audio?.pause();
  audio = sounds[kind];
  if (!audio) return;
  audio.currentTime = 0;
  audio.play().catch(() => {});
}

function receive(program, allowAnimation = true) {
  const animate = allowAnimation && !welcome;
  welcome = false;
  if (lastCue === program.cue) {
    const eventName = stage.querySelector('.event-brand strong');
    if (eventName && program.config) eventName.textContent = program.config.event;
    return;
  }
  lastCue = program.cue;
  clearTimeout(animation);
  if (program.mode === 'hidden') {
    stage.hidden = true;
    stage.replaceChildren();
    audio?.pause();
    return;
  }
  const { config, entries, effect } = program;
  const screen = program.mode === 'summary'
    ? renderSummary(config, entries, animate && effect === 'summary')
    : renderBoard(config, entries);
  stage.replaceChildren(screen);
  stage.hidden = false;

  if (effect === 'open' && animate) screen.classList.add('board-enter');
  if (effect === 'summary' && animate && !monitor) playSound('summary');
  if (effect === 'reveal' && animate && entries.length) {
    const entry = entries.at(-1);
    const hero = renderHero(config, entry);
    stage.append(hero);
    emblem(hero, entry.kind.toLowerCase(), themeColors[entry.kind.toLowerCase()], TIMINGS.reveal, monitor);
    screen.querySelectorAll(".board-card")[config.pool.indexOf(entry.map)]?.classList.add("landed");
    animation = setTimeout(() => hero.remove(), TIMINGS.reveal);
    if (!monitor) playSound(entry.kind.toLowerCase());
  }
}

function startDemo() {
  clearTimeout(demoTimer);
  demoStart.textContent = '最初から再生';
  const config = DEFAULT_CONFIG;
  const order = ['Abyss', 'Bind', 'Haven', 'Lotus', 'Summit', 'Corrode', 'Sunset'];
  const entries = vetoSteps(config).map((step, index) => ({
    ...step, map: order[index], side: step.order ? { team: index === 2 ? 'B' : 'A', role: index === 3 ? 'DEF' : 'ATK' } : null,
  }));
  const runId = Date.now();
  const cue = (count) => {
    receive({ mode: 'board', cue: runId + '-' + count, config, entries: entries.slice(0, count), effect: count ? 'reveal' : 'open' });
    demoTimer = setTimeout(() => {
      if (count < 7) cue(count + 1);
      else receive({ mode: 'summary', cue: runId + '-result', config, entries, effect: 'summary' });
    }, count ? TIMINGS.auto : 1450);
  };
  cue(0);
}

if (demo) {
  document.body.classList.add('demo');
  demoStart.hidden = false;
  demoStart.addEventListener('click', startDemo);
  receive({ mode: 'board', cue: 'demo-ready', config: DEFAULT_CONFIG, entries: [], effect: null });
} else {
  const events = new EventSource('/api/program/events');
  events.onmessage = ({ data }) => receive(JSON.parse(data));
  events.onerror = () => { welcome = true; };
}
