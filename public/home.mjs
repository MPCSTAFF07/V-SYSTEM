import { emblem } from "./emblem.mjs";
import { matchLabel, mapImage } from './model.mjs';

const $ = id => document.getElementById(id);
const text = (id, value) => { $(id).textContent = value; };

function connection(ready) {
  $('connection').classList.toggle('ready', ready);
  text('connection', ready ? '接続済み' : '再接続中');
}

emblem(document.querySelector(".home-teams b"), "versus", "#ffdc00", 1900, true);
let poolKey;
const events = new EventSource('/api/admin/events');
events.onmessage = ({ data }) => {
  const state = JSON.parse(data);
  const { config, entries, program } = state;
  connection(true);
  renderPool(config, entries);
  text('home-event', config.event);
  text('home-match', matchLabel(config));
  text('home-format', config.format);
  text('home-team-a', config.teams.A);
  text('home-team-b', config.teams.B);
  text('home-locked-count', entries.length + ' / 7');
  text('home-sent-count', program.count + ' / 7');
  $('home-locked-progress').value = entries.length;
  $('home-sent-progress').value = program.count;
  const live = program.mode !== 'hidden';
  const mode = program.mode === 'summary' ? '結果表示中' : live ? '送出中' : '非表示';
  text('home-program-mode', state.auto ? '連続送出中' : mode);
  $('home-program-mode').classList.toggle('live', live);
};

events.onerror = () => connection(false);

function renderPool(config, entries) {
  const key = JSON.stringify([config.pool, entries]);
  if (poolKey === key) return;
  const first = !poolKey;
  poolKey = key;
  $('home-pool').replaceChildren(...config.pool.map((name,index) => {
    const entry = entries.find(item => item.map === name);
    const tile = document.createElement('li');
    if (first) {
      tile.classList.add("dealing");
      tile.style.setProperty("--deal", index * 75 + "ms");
    }
    const image = new Image();
    image.src = mapImage(name);
    image.alt = '';
    const title = document.createElement('strong');
    title.textContent = name;
    tile.append(image, title);
    if (entry) {
      tile.classList.add(entry.kind.toLowerCase());
      const status = document.createElement('span');
      status.textContent = entry.team ? entry.team + ' / ' + entry.kind : entry.kind;
      tile.append(status);
    }
    return tile;
  }));
}
