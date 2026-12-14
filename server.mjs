import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { DEFAULT_CONFIG, FORMATS, MAP_NAMES, TIMINGS, vetoSteps, remainingMaps } from './public/model.mjs';

const project = fileURLToPath(new URL('.', import.meta.url));
const assetRoot = resolve(project, 'public');
const dataDir = process.env.VETO_DATA_DIR || resolve(project, 'data');
const stateFile = resolve(dataDir, 'match.json');
const host = process.env.VETO_LAN === '1' ? '0.0.0.0' : '127.0.0.1';
const port = Number(process.env.VETO_PORT || 8788);
const subscribers = new Set();
const assets = new Map();
const pages = new Map([
  ['/', { file: '/index.html', admin: true }],
  ['/index.html', { file: '/index.html', admin: true }],
  ['/mapban', { file: '/mapban.html', admin: true }],
  ['/mapban/', { file: '/mapban.html', admin: true }],
  ['/mapban.html', { file: '/mapban.html', admin: true }],
  ['/overlay', { file: '/overlay.html' }],
  ['/overlay.html', { file: '/overlay.html' }],
  ['/demo', { file: '/overlay.html' }],
]);
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
};

function blankProgram() {
  return { mode: 'hidden', count: 0, cue: randomUUID(), effect: null };
}

function isMatchNumber(value) {
  return Number.isInteger(value) && value >= 1 && value <= 999;
}

function load() {
  try {
    const saved = JSON.parse(readFileSync(stateFile, 'utf8'));
    if (saved.version !== 1) throw new Error('この保存データのバージョンには対応していません。');
    const { round, ...config } = saved.config;
    const oldLabel = /^\s*DAY\s*(\d+)\s+MATCH\s*(\d+)\s*$/i.exec(round ?? '');
    const day = isMatchNumber(config.day) ? config.day : Number(oldLabel?.[1]);
    const match = isMatchNumber(config.match) ? config.match : Number(oldLabel?.[2]);
    config.day = isMatchNumber(day) ? day : DEFAULT_CONFIG.day;
    config.match = isMatchNumber(match) ? match : DEFAULT_CONFIG.match;
    return { ...saved, config, auto: false, nextAt: 0 };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { version: 1, rev: 0, config: DEFAULT_CONFIG, entries: [], program: blankProgram(), auto: false, nextAt: 0 };
  }
}

let state = load();
let timer;
let autoError = '';

function fail(message, code = 400) {
  throw Object.assign(new Error(message), { status: code });
}

function save(data) {
  mkdirSync(dataDir, { recursive: true });
  const temp = stateFile + '.' + process.pid + '.tmp';
  try {
    writeFileSync(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
    renameSync(temp, stateFile);
  } finally {
    rmSync(temp, { force: true });
  }
}

function expose() {
  const { config, entries, program } = state;
  if (program.mode === 'hidden') return { mode: 'hidden', cue: program.cue, effect: null };
  return { ...program, config, entries: entries.slice(0, program.count) };
}

function packet(value) {
  return 'data: ' + JSON.stringify(value) + '\n\n';
}

function adminState() {
  return { ...state, lan: host === '0.0.0.0', port: server.address().port, now: Date.now(), autoError };
}

function commit(next) {
  const changedProgram = next.program.cue !== state.program.cue
    || (next.program.mode !== 'hidden' && next.config.event !== state.config.event);
  next.rev = state.rev + 1;
  save(next);
  state = next;
  for (const client of subscribers) {
    if (client.admin || changedProgram) client.res.write(packet(client.admin ? adminState() : expose()));
  }
}

function validatedLabel(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /[\r\n\t]/.test(value)) {
    fail('設定の名前を入力し直してください。');
  }
  return value.trim();
}

function validatedConfig(input) {
  if (!input || !Object.hasOwn(FORMATS, input.format) || !['A', 'B'].includes(input.first)) fail('試合形式と先攻を選択してください。');
  if (!isMatchNumber(input.day) || !isMatchNumber(input.match)) fail('DAY番号とMATCH番号は1から999の整数を入力してください。');
  if (!Array.isArray(input.pool) || input.pool.length !== 7 || new Set(input.pool).size !== 7 || input.pool.some((map) => !MAP_NAMES.includes(map))) {
    fail('マッププールは異なる7マップを選んでください。');
  }
  return {
    event: validatedLabel(input.event, 40), day: input.day, match: input.match,
    teams: { A: validatedLabel(input.teams?.A, 24), B: validatedLabel(input.teams?.B, 24) },
    first: input.first, format: input.format, pool: input.pool,
  };
}

function validatedSide(input, required) {
  if (!input) {
    if (required) fail('DECIDERのチームと開始サイドを選択してください。');
    return null;
  }
  if (!['A', 'B'].includes(input.team) || !['ATK', 'DEF'].includes(input.role)) fail('開始サイドを確認してください。');
  return { team: input.team, role: input.role };
}

function publish(next, mode, count, effect) {
  next.program = { mode, count, cue: randomUUID(), effect };
  next.nextAt = effect === 'reveal' || effect === 'summary' ? Date.now() + TIMINGS.reveal : 0;
}

function reveal(next) {
  if (next.program.count >= next.entries.length) fail('送出できる確定マップがありません。');
  publish(next, 'board', next.program.count + 1, 'reveal');
}

function summary(next) {
  if (next.program.count !== 7) fail('すべてのマップを送出してから結果を表示してください。');
  publish(next, 'summary', 7, 'summary');
  next.auto = false;
}

function schedule() {
  clearTimeout(timer);
  if (!state.auto) return;
  timer = setTimeout(() => {
    const next = structuredClone(state);
    try {
      if (next.program.count < 7) reveal(next);
      else summary(next);
      commit(next);
      schedule();
    } catch (error) {
      console.error(error);
      state = { ...state, auto: false };
      autoError = '連続送出を停止しました。データの保存先を確認してから再開してください。';
      for (const client of subscribers) if (client.admin) client.res.write(packet(adminState()));
    }
  }, TIMINGS.auto);
}

function action(input) {
  if (!input || input.rev !== state.rev) fail('別の画面で更新されました。最新の状態を確認してください。', 409);
  const autoSafeActions = ['stop', 'hide', 'rename-event'];
  const liveActions = ['show', 'send', 'summary', 'auto'];
  if (state.auto && !autoSafeActions.includes(input.action)) fail('連続送出を停止してから操作してください。', 409);
  if (liveActions.includes(input.action) && Date.now() < state.nextAt) fail('演出が終わってから次を送出してください。', 409);

  const next = structuredClone(state);
  const step = vetoSteps(next.config)[next.entries.length];
  switch (input.action) {
    case 'setup':
      if (next.entries.length || next.program.mode !== 'hidden') fail('試合の設定変更には新しい試合を開始してください。');
      next.config = validatedConfig(input.config);
      break;
    case 'rename-event':
      next.config.event = validatedLabel(input.event, 40);
      break;
    case 'reset':
      if (next.program.mode !== 'hidden') fail('OBSの画面を消してから新しい試合を始めてください。');
      next.config = validatedConfig(input.config);
      next.entries = [];
      next.program = blankProgram();
      next.nextAt = 0;
      break;
    case 'draft': {
      if (!step || !remainingMaps(next.config, next.entries).includes(input.map)) fail('このマップは選択できません。');
      if (step.kind === 'DECIDER' && remainingMaps(next.config, next.entries).length !== 1) fail('最後の1マップを確認してください。');
      const side = step.kind === 'BAN' ? null : validatedSide(input.side, step.kind === 'DECIDER');
      next.entries.push({ ...step, map: input.map, side });
      break;
    }
    case 'side': {
      const index = input.index;
      if (!Number.isInteger(index) || index < next.program.count || !next.entries[index]?.order) fail('未送出のPICK / DECIDERを選んでください。');
      const entry = next.entries[index];
      entry.side = validatedSide(input.side, entry.kind === 'DECIDER');
      break;
    }
    case 'undo':
      if (next.entries.length <= next.program.count) fail('送出前のマップだけ取り消せます。');
      next.entries.pop();
      break;
    case 'show':
      if (next.program.mode === 'board') fail('一覧を表示しています。');
      publish(next, 'board', next.program.count, 'open');
      break;
    case 'send':
      reveal(next);
      break;
    case 'summary':
      summary(next);
      break;
    case 'auto':
      if (next.entries.length !== 7 || next.program.mode === 'summary') fail('7マップ確定後に連続送出できます。');
      next.auto = true;
      if (next.program.count < 7) reveal(next);
      else summary(next);
      break;
    case 'stop':
      next.auto = false;
      break;
    case 'hide':
      next.auto = false;
      publish(next, 'hidden', next.program.count, null);
      break;
    case 'replay':
      if (next.program.mode !== 'hidden' || next.program.count === 0) fail('OBSの画面を消してから送出を巻き戻してください。');
      next.program = blankProgram();
      next.nextAt = 0;
      break;
    default:
      fail('不明な操作です。');
  }
  autoError = '';
  const autoChanged = next.auto !== state.auto;
  commit(next);
  if (autoChanged) schedule();
  return adminState();
}

function localAdmin(req) {
  const remote = req.socket.remoteAddress;
  const loopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  return loopback && /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(req.headers.host || '');
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function eventStream(req, res, admin) {
  const perFeed = [...subscribers].filter((client) => client.admin === admin).length;
  if (perFeed >= 32) fail('接続数が上限に達しました。', 503);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
    Connection: 'keep-alive',
  });
  res.write(packet(admin ? adminState() : expose()));
  const client = { admin, res };
  subscribers.add(client);
  res.on('close', () => subscribers.delete(client));
}

async function readInput(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail('JSONを送信してください。', 415);
  const crossSite = req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin';
  if (crossSite || (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)) fail('運営画面から操作してください。', 403);
  req.setEncoding('utf8');
  let input = '';
  for await (const chunk of req) {
    input += chunk;
    if (input.length > 16_384) fail('データが大きすぎます。', 413);
  }
  try { return JSON.parse(input); } catch { fail('JSONを読み込めません。'); }
}

function sendAsset(res, pathname) {
  const page = pages.get(pathname);
  const file = resolve(assetRoot, '.' + (page?.file || pathname));
  const ext = extname(file);
  if (!file.startsWith(assetRoot + sep) || !Object.hasOwn(mime, ext)) fail('ページが見つかりません。', 404);
  if (ext === '.html' && !page) fail('ページが見つかりません。', 404);
  if (!assets.has(file)) {
    try { assets.set(file, readFileSync(file)); }
    catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') fail('ページが見つかりません。', 404);
      throw error;
    }
  }
  res.writeHead(200, {
    'Content-Type': mime[ext],
    'Cache-Control': pathname.startsWith('/maps/') || pathname.startsWith('/fonts/') ? 'public, max-age=3600' : 'no-cache',
  });
  res.end(assets.get(file));
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const admin = pages.get(pathname)?.admin || pathname.startsWith('/api/admin');
    if (admin && !localAdmin(req)) fail('運営画面は起動したPCの 127.0.0.1 から開いてください。', 403);
    if (req.method === 'GET') {
      if (pathname === '/api/admin/events') return eventStream(req, res, true);
      if (pathname === '/api/program/events') return eventStream(req, res, false);
      if (pathname === '/api/health') return json(res, 200, { app: 'egk-map-veto' });
      return sendAsset(res, pathname);
    }
    if (req.method === 'POST' && pathname === '/api/admin/action') return json(res, 200, action(await readInput(req)));
    fail('ページが見つかりません。', 404);
  } catch (error) {
    if (!error.status) console.error(error);
    if (!res.headersSent) json(res, error.status || 500, { error: error.status ? error.message : '保存に失敗しました。データフォルダーを確認してください。' });
  }
});

setInterval(() => {
  for (const client of subscribers) client.res.write(': keep-alive\n\n');
}, 15000).unref();

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? 'ポート ' + port + ' は使用中です。起動済みか確認してください。' : error);
  process.exitCode = 1;
});
server.listen(port, host, () => {
  const local = 'http://127.0.0.1:' + server.address().port;
  console.log('V-SYSTEM  ' + local);
  console.log('MAPBAN    ' + local + '/mapban');
  console.log('OBS出力   ' + local + '/overlay');
  if (process.platform === 'win32' && process.env.VETO_OPEN_BROWSER === '1') {
    const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', local], { detached: true, stdio: 'ignore', windowsHide: true });
    browser.on('error', () => console.log('ブラウザで ' + local + ' を開いてください。'));
    browser.unref();
  }
  if (host === '0.0.0.0') {
    let addresses = [];
    try {
      addresses = Object.values(networkInterfaces()).flat().filter((net) => net.family === 'IPv4' && !net.internal);
    } catch {
      console.log('別PC用のURLには運営PCのIPv4アドレスを指定してください。');
    }
    for (const net of addresses) console.log('別PC用    http://' + net.address + ':' + server.address().port + '/overlay');
  }
});
