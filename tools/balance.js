// Quick balance report: node tools/balance.js
// Wave clear rates for random "bot" loadouts, and per-item duel win rates.
const KK = require('../shared/sim.js');

const R = KK.rng(12345);
const hero = (items, perks) => ({ type: 'hero', name: 'T', items, perks });

console.log('Wave clear rate (random loadouts at that wave\'s budget, 1 perk per earlier wave):');
for (let w = 1; w <= 25; w++) {
  let wins = 0, ticks = 0;
  const N = 200;
  const monsters = KK.makeWave(w).map((m) => Object.assign({ type: 'monster' }, m));
  for (let i = 0; i < N; i++) {
    const perks = [];
    for (let p = 1; p < w; p++) perks.push(KK.rollPerks(R, 3)[Math.floor(R() * 3)]);
    const budget = KK.waveBudget(w) + KK.perkBudget(perks);
    const items = KK.botLoadout(R, budget);
    const res = KK.simulate({ seed: (R() * 1e9) | 0, teams: [[hero(items, perks)], monsters] });
    if (res.winner === 0) wins++;
    ticks += res.ticks;
  }
  const names = KK.makeWave(w).map((m) => m.kind).join(',');
  console.log(`  wave ${String(w).padStart(2)}: ${String(Math.round((wins / N) * 100)).padStart(3)}%  avg ${(ticks / N / KK.TPS).toFixed(1)}s  [${names}]`);
}

console.log('\nDuel item win rate (random loadouts, budget 18..40):');
const stat = {};
for (let i = 0; i < 6000; i++) {
  const budget = KK.duelBudget(1 + Math.floor(R() * 6));
  const a = KK.botLoadout(R, budget), b = KK.botLoadout(R, budget);
  const res = KK.simulate({ seed: (R() * 1e9) | 0, teams: [[hero(a)], [hero(b)]] });
  for (const [l, won] of [[a, res.winner === 0], [b, res.winner === 1]]) {
    for (const s of KK.SLOTS) {
      const k = l[s];
      stat[k] = stat[k] || [0, 0];
      stat[k][1]++;
      if (won) stat[k][0]++;
    }
  }
}
for (const s of KK.SLOTS) {
  console.log('  ' + s + ': ' + KK.ITEMS[s].map((it) => {
    const v = stat[it.id] || [0, 1];
    return `${it.id}(${it.cost}) ${Math.round((v[0] / v[1]) * 100)}%`;
  }).join('  '));
}
