import { MAP_NAMES, vetoSteps, remainingMaps, mapImage, mapSide, initials, matchLabel } from './model.mjs';

const $ = (id) => document.getElementById(id);
const node = (tag, className, value) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
};
const text = (id, value) => { $(id).textContent = value; };
const disable = (id, value) => { $(id).disabled = value; };

let state;
let selected;
let pending = false;
let connected = false;
let busyUntil = 0;
let busyTimer;
let noticeTimer;
let editIndex;

function notice(message) {
  text('notice', message);
  $('notice').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 5500);
}

function kindChip(kind) {
  return node('span', 'kind ' + kind.toLowerCase(), kind);
}

function currentStep() {
  return vetoSteps(state.config)[state.entries.length];
}

function sideData(select) {
  const [team, role] = select.value.split(':');
  return team ? { team, role } : null;
}

function sideOptions(select, side, step) {
  const other = step?.team === 'A' ? 'B' : 'A';
  const teams = step?.team ? [other, step.team] : ['A', 'B'];
  const options = [new Option('指定なし', '')];
  for (const team of teams) {
    options.push(new Option(state.config.teams[team] + ' / ATK', team + ':ATK'));
    options.push(new Option(state.config.teams[team] + ' / DEF', team + ':DEF'));
  }
  select.replaceChildren(...options);
  select.value = side ? side.team + ':' + side.role : '';
}

function deciderControls(id) {
  const panel = $(id);
  panel.append($('decider-controls').content.cloneNode(true));
  const team = panel.querySelector('[data-decider-team]');
  const roles = [...panel.querySelectorAll('input[type=radio]')];
  for (const role of roles) role.name = id + '-role';
  return {
    set(teams, side) {
      team.replaceChildren(new Option('チームを選択', ''), new Option('A / ' + teams.A, 'A'), new Option('B / ' + teams.B, 'B'));
      team.value = side?.team ?? '';
      for (const role of roles) role.checked = role.value === side?.role;
    },
    get() {
      const role = roles.find((input) => input.checked)?.value;
      return team.value && role ? { team: team.value, role } : null;
    },
  };
}

const draftDecider = deciderControls('draft-decider');
const editDecider = deciderControls('edit-decider');

function draftSelection() {
  if (!state || !connected || pending || state.auto || !selected) return null;
  const step = currentStep();
  if (!step) return null;
  const isDecider = step.kind === 'DECIDER';
  const side = isDecider ? draftDecider.get() : sideData($('draft-side'));
  if (isDecider && !side) return null;
  return { map: selected, side };
}

function renderPool() {
  const { config, entries } = state;
  const remaining = remainingMaps(config, entries);
  const step = currentStep();
  if (!remaining.includes(selected)) selected = null;
  if (step?.kind === 'DECIDER') selected = remaining[0];

  const focused = document.activeElement?.dataset.map;
  $('maps').replaceChildren(...config.pool.map((name) => {
    const entry = entries.find((item) => item.map === name);
    const card = node('button', 'map-card');
    card.type = 'button';
    card.dataset.map = name;
    card.disabled = !!entry || !connected || pending || state.auto;
    card.setAttribute('aria-pressed', String(selected === name));
    if (selected === name) card.classList.add('selected');
    if (entry) card.classList.add(entry.kind.toLowerCase());
    const img = node('img');
    img.src = mapImage(name);
    img.alt = '';
    const caption = entry ? entry.kind + (entry.order ? ' / MAP ' + entry.order : '') : selected === name ? '選択中' : '未選択';
    card.append(img, node('strong', '', name), node('span', 'map-tag', caption));
    return card;
  }));
  if (focused) {
    const card = [...$('maps').children].find((button) => button.dataset.map === focused);
    if (card && !card.disabled) card.focus({ preventScroll: true });
  }
  text('pool-count', remaining.length + ' / 7 残り');
  const badge = $('step-kind');
  badge.textContent = step?.kind || 'LOCKED';
  badge.className = 'kind' + (step ? ' ' + step.kind.toLowerCase() : '');
  text('step-team', step?.team ? config.teams[step.team] : step ? '残った1マップ' : '全マップ確定');
  const isDecider = step?.kind === 'DECIDER';
  text('step-instruction', isDecider ? 'チームと開始サイドを選んで確定してください' : step ? 'マップを選んで確定してください' : '配信送出から進行できます');
  $('draft-form').classList.toggle('decider-step', isDecider);
  $('draft-side-wrap').hidden = step?.kind !== 'PICK';
  $('draft-decider').hidden = !isDecider;
  text('confirm-map', selected ? selected + 'を確定' : '確定');
}

function renderEntries() {
  const { config, entries, program } = state;
  $('entries').replaceChildren(...vetoSteps(config).map((step, index) => {
    const entry = entries[index];
    const aired = index < program.count;
    const row = node('li', 'entry' + (!entry ? ' future' : '') + (entries.length === index ? ' current' : ''));
    const team = node('span', 'entry-team', step.team ? config.teams[step.team] : '最終マップ');
    if (entry?.side) team.append(node('span', 'entry-side', mapSide(entry, config)));
    const status = node('div', 'entry-status', aired ? '送出済' : entry ? '未送出' : '—');
    if (entry?.order && !aired) {
      const edit = node('button', 'text-button', 'サイド編集');
      edit.type = 'button';
      edit.dataset.sideIndex = index;
      edit.disabled = state.auto || !connected;
      status.append(document.createElement('br'), edit);
    }
    row.append(node('span', 'count', String(index + 1).padStart(2, '0')), kindChip(step.kind), node('span', 'entry-map', entry?.map || '—'), team, status);
    return row;
  }));
}

function renderControls() {
  if (!state) return;
  const { entries, program, auto } = state;
  const off = !connected || pending;
  const liveBusy = Date.now() < busyUntil;
  disable('confirm-map', !draftSelection());
  disable('setup-button', off);
  disable('edit-event', off);
  disable('save-event', off);
  disable('undo', off || auto || entries.length <= program.count);
  disable('send', off || auto || liveBusy || entries.length <= program.count);
  disable('show', off || auto || liveBusy || program.mode === 'board');
  disable('summary', off || auto || liveBusy || program.count !== 7 || program.mode === 'summary');
  disable('auto', off || (!auto && (liveBusy || entries.length !== 7 || program.mode === 'summary')));
  disable('hide', off || program.mode === 'hidden');
  $('replay').hidden = program.mode !== 'hidden' || program.count === 0;
  disable('replay', off);
}

function renderProgram() {
  const { config, entries, program, auto } = state;
  const live = program.mode !== 'hidden';
  const indicator = $('live-indicator');
  indicator.textContent = live ? '送出中' : '非表示';
  indicator.classList.toggle('live', live);
  $('monitor-empty').hidden = live;
  text('program-count', program.count + ' / 7');
  const cue = entries[program.count];
  $('next-cue').replaceChildren(...(cue
    ? [kindChip(cue.kind), node('strong', '', cue.map), node('span', 'queue-team', cue.team ? config.teams[cue.team] : '最終マップ')]
    : [node('span', '', program.mode === 'summary' ? '結果を表示中' : program.count === 7 ? '全マップ送出済' : '確定待ち')]));
  text('auto', auto ? '連続送出を停止' : '連続送出');
  text('show', program.mode === 'summary' ? '一覧に戻す' : '一覧を表示');
  text('program-help', state.autoError || (auto ? '結果画面まで自動で進行中です。' : '全マップ確定後は、連続送出で結果画面まで進みます。'));
}

function render() {
  const { config } = state;
  text('event-name', config.event);
  text('match-label', matchLabel(config));
  text('format', config.format);
  for (const team of ['A', 'B']) {
    const key = 'team-' + team.toLowerCase();
    text(key, config.teams[team]);
    text(key + '-mark', initials(config.teams[team]));
    text(key + '-label', 'TEAM ' + team + (config.first === team ? ' / 先攻' : ''));
  }
  renderPool();
  renderEntries();
  renderProgram();
  renderControls();
}

function accept(next) {
  if (state && next.rev < state.rev) return;
  const previous = state;
  state = next;
  const vetoChanged = !previous || ['format', 'first', 'teams', 'pool'].some(
    (key) => JSON.stringify(next.config[key]) !== JSON.stringify(previous.config[key]),
  );
  if (vetoChanged || next.entries.length !== previous.entries.length) {
    selected = null;
    const step = currentStep();
    sideOptions($('draft-side'), null, step);
    if (step?.kind === 'DECIDER') draftDecider.set(next.config.teams, null);
  }
  busyUntil = Date.now() + Math.max(0, next.nextAt - next.now);
  clearTimeout(busyTimer);
  if (busyUntil > Date.now()) busyTimer = setTimeout(renderControls, busyUntil - Date.now() + 45);
  render();
}

async function command(action, data = {}) {
  if (!connected || pending || !state) return false;
  pending = true;
  renderControls();
  try {
    const response = await fetch('/api/admin/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rev: state.rev, action, ...data }),
    });
    const next = await response.json();
    if (!response.ok) throw new Error(next.error || '操作に失敗しました。');
    accept(next);
    return true;
  } catch (error) {
    notice(error.message);
    return false;
  } finally {
    pending = false;
    render();
  }
}

const events = new EventSource('/api/admin/events');
events.onmessage = ({ data }) => {
  connected = true;
  text('connection', '接続済み');
  $('connection').classList.add('ready');
  accept(JSON.parse(data));
};
events.onerror = () => {
  connected = false;
  text('connection', '再接続中');
  $('connection').classList.remove('ready');
  if (state) render();
};

$('maps').addEventListener('click', (event) => {
  const map = event.target.closest('[data-map]');
  if (!map || map.disabled) return;
  selected = map.dataset.map;
  renderPool();
  renderControls();
});
$('draft-decider').addEventListener('change', renderControls);
$('confirm-map').addEventListener('click', () => {
  const selection = draftSelection();
  if (selection) command('draft', selection);
});
$('undo').addEventListener('click', () => command('undo'));
for (const name of ['show', 'send', 'summary', 'hide']) $(name).addEventListener('click', () => command(name));
$('auto').addEventListener('click', () => command(state.auto ? 'stop' : 'auto'));
$('replay').addEventListener('click', () => {
  if (window.confirm('送出を最初のマップからやり直しますか？ 確定した内容は保持されます。')) command('replay');
});
$('entries').addEventListener('click', (event) => {
  const edit = event.target.closest('[data-side-index]');
  if (!edit) return;
  editIndex = Number(edit.dataset.sideIndex);
  const entry = state.entries[editIndex];
  text('side-title', entry.map + 'の開始サイド');
  const isDecider = entry.kind === 'DECIDER';
  $('edit-side-wrap').hidden = isDecider;
  $('edit-decider').hidden = !isDecider;
  if (isDecider) editDecider.set(state.config.teams, entry.side);
  else sideOptions($('edit-side'), entry.side, entry);
  disable('save-side', isDecider && !editDecider.get());
  $('side-dialog').showModal();
});
$('edit-decider').addEventListener('change', () => disable('save-side', !editDecider.get()));
$('side-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const side = $('edit-decider').hidden ? sideData($('edit-side')) : editDecider.get();
  if (await command('side', { index: editIndex, side })) $('side-dialog').close();
});

for (const button of document.querySelectorAll('[data-close]')) button.addEventListener('click', () => button.closest('dialog').close());

$('edit-event').addEventListener('click', () => {
  $('event-input').value = state.config.event;
  $('event-dialog').showModal();
  $('event-input').select();
});
$('event-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (await command('rename-event', { event: $('event-input').value })) $('event-dialog').close();
});

const setupForm = $('setup-form');
const fields = setupForm.elements;
function draftConfig() {
  return {
    event: fields.event.value,
    day: fields.day.valueAsNumber,
    match: fields.match.valueAsNumber,
    teams: { A: fields.teamA.value, B: fields.teamB.value },
    first: fields.first.value,
    format: fields.format.value,
    pool: [...$('pool-options').querySelectorAll('input:checked')].map((input) => input.value),
  };
}
function setupButtons() {
  const count = draftConfig().pool.length;
  const locked = state.entries.length > 0 || state.program.mode !== 'hidden';
  const live = state.program.mode !== 'hidden';
  text('setup-count', count + ' / 7');
  text('setup-help', live ? '新しい試合を始めるには、先にOBSの画面を消してください。' : locked ? '新しい試合を開始すると、現在の確定内容が消えます。' : '7マップを選択してください。');
  $('save-match').hidden = locked;
  $('reset-match').hidden = !locked;
  disable('save-match', count !== 7);
  disable('reset-match', live || count !== 7);
}
$('setup-button').addEventListener('click', () => {
  const { config } = state;
  fields.event.value = config.event;
  fields.day.value = config.day;
  fields.match.value = config.match;
  fields.teamA.value = config.teams.A;
  fields.teamB.value = config.teams.B;
  fields.first.value = config.first;
  fields.format.value = config.format;
  $('pool-options').replaceChildren(...MAP_NAMES.map((map) => {
    const label = node('label');
    const input = node('input');
    input.type = 'checkbox';
    input.value = map;
    input.checked = config.pool.includes(map);
    label.append(input, document.createTextNode(map));
    return label;
  }));
  setupButtons();
  $('setup-dialog').showModal();
});
$('pool-options').addEventListener('change', setupButtons);
setupForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (await command('setup', { config: draftConfig() })) $('setup-dialog').close();
});
$('reset-match').addEventListener('click', async () => {
  if (!setupForm.reportValidity() || !window.confirm('現在の確定内容を消して、新しい試合を開始しますか？')) return;
  if (await command('reset', { config: draftConfig() })) $('setup-dialog').close();
});

function obsUrl() {
  const url = new URL('/overlay', location.origin);
  if ($('sound-toggle').checked) url.searchParams.set('sound', '1');
  $('obs-url').value = url.href;
  text('copy-status', '');
}
$('sound-toggle').addEventListener('change', obsUrl);
$('obs-button').addEventListener('click', () => {
  obsUrl();
  if (state?.lan) text('lan-help', '別PCのOBSでは、起動ウィンドウに表示された「別PC用」のURLを使います。効果音を使う場合は末尾に ?sound=1 を追加します。');
  $('obs-dialog').showModal();
});
$('copy-url').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('obs-url').value);
    text('copy-status', 'コピーしました');
  } catch {
    $('obs-url').select();
    text('copy-status', 'Ctrl+Cでコピーできます');
  }
});
