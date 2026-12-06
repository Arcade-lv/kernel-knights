// Edit the endless leaderboard by hand (data/leaderboard.json). The running
// server notices the change on its next read, so no restart is needed.
//
//   node tools/leaderboard.js                 list every entry
//   node tools/leaderboard.js add "Name" 38   add a record (e.g. one set before the leaderboard existed)
//   node tools/leaderboard.js remove 3        remove the entry at that rank
//
// Set DATA_DIR if the server uses a different data folder.
'use strict';
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'leaderboard.json');

function load() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { return []; }
}
function save(list) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(list, null, 1));
  fs.renameSync(FILE + '.tmp', FILE);
}
const sorted = (list) => list.sort((a, b) => b.wave - a.wave || a.at - b.at);
function show(list) {
  if (!list.length) return console.log('(empty) ' + FILE);
  sorted(list).forEach((e, i) => console.log(String(i + 1).padStart(3) + '. ' + e.name.padEnd(22) + String(e.wave).padStart(4) +
    '  ' + new Date(e.at).toISOString().slice(0, 10) + (e.id.startsWith('manual:') ? '  (added by hand)' : '')));
}

const [cmd, a, b] = process.argv.slice(2);
const list = load();
if (!cmd || cmd === 'list') {
  show(list);
} else if (cmd === 'add') {
  const name = String(a || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20);
  const wave = Math.floor(Number(b));
  if (!name || !(wave > 0)) { console.error('usage: node tools/leaderboard.js add "Name" <waves cleared>'); process.exit(1); }
  list.push({ id: 'manual:' + Date.now().toString(36), name, wave, at: Date.now() });
  save(sorted(list));
  show(list);
} else if (cmd === 'remove') {
  const rank = Math.floor(Number(a));
  sorted(list);
  if (!(rank >= 1 && rank <= list.length)) { console.error('No entry at rank ' + a); process.exit(1); }
  const [gone] = list.splice(rank - 1, 1);
  save(list);
  console.log('Removed ' + gone.name + ' (' + gone.wave + ')');
  show(list);
} else {
  console.error('usage: node tools/leaderboard.js [list | add "Name" <waves> | remove <rank>]');
  process.exit(1);
}
