// Headless test knight.
//   node tools/testclient.js CODE            join a keep and play every round
//   node tools/testclient.js --host N        create a keep, start once N knights are seated
// Env ROUNDS=n / DUEL=n make the host pick a brawl length / duel target before starting.
// Env WS=ws://host/ws to point elsewhere (default ws://localhost:3410/ws).
const KK = require('../shared/sim.js');
const args = process.argv.slice(2);
const hostAt = args[0] === '--host' ? Number(args[1]) || 2 : 0;
const code = hostAt ? null : args[0];
const name = process.env.NAME || 'TestBot' + Math.floor(Math.random() * 100);
const ws = new WebSocket(process.env.WS || 'ws://localhost:3410/ws');
const send = (m) => ws.send(JSON.stringify(m));
let lastRound = 0, started = false;

ws.onopen = () => send({ t: 'hello', name, token: 'test-' + name + '-' + Date.now() });
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.t === 'welcome') {
    if (code) send({ t: 'join', code });
    else send({ t: 'create', name: 'Test keep', public: true, max: 6 });
  } else if (m.t === 'room') {
    const r = m.room;
    console.log(`[${name} ${r.code}] ${r.state} round=${r.round} you=${r.you} len=${r.settings ? r.settings.duelTarget + '/' + r.settings.ffaRounds : '-'} ` +
      r.seats.map((s) => `${s.name}:${s.score}${s.ready ? '*' : ''}`).join(' '));
    if (hostAt && r.state === 'waiting' && r.seats.length >= hostAt && !started) {
      started = true;
      if (process.env.ROUNDS || process.env.DUEL) send({ t: 'settings', ffaRounds: Number(process.env.ROUNDS), duelTarget: Number(process.env.DUEL) });
      send({ t: 'start' });
    }
    if (r.state === 'pick' && r.you >= 0 && !r.seats[r.you].ready && lastRound !== r.round) {
      lastRound = r.round;
      const perk = r.offers.length ? r.offers[0] : null;
      const budget = r.budget + (perk ? KK.perkBudget([perk]) : 0);
      setTimeout(() => send({ t: 'ready', items: KK.botLoadout(Math.random, budget), perk }), 300 + Math.random() * 700);
    }
    if (r.state === 'over' && r.format) console.log(`[${name}] format ${JSON.stringify(r.format)} settings ${JSON.stringify(r.settings)}`);
    if (r.state === 'over') { console.log(`[${name}] OVER champions=${r.champions.map((i) => r.seats[i].name)}`); if (process.env.EXIT_ON_OVER) process.exit(0); }
  } else if (m.t === 'battle') {
    // Our replay must match the server's verdict.
    const local = KK.simulate(m.cfg);
    const ok = local.winner === m.winner && local.placing.join() === m.placing.join();
    console.log(`[${name}] battle round ${m.round} teams=${m.cfg.teams.length} you=${m.you} placing=${m.placing} ${ok ? 'sync-ok' : '!! DESYNC'}`);
    setTimeout(() => send({ t: 'battleDone' }), 500);
  } else if (m.t === 'error') {
    console.log(`[${name}] error: ${m.msg}`);
  }
};
ws.onclose = () => { console.log(`[${name}] closed`); process.exit(0); };
