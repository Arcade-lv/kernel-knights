// Kernel Knights client: menus, armoury, solo modes and online rooms.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const t = I18n.t;
  const store = {
    get(k, d) { try { const v = localStorage.getItem('kk.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('kk.' + k, JSON.stringify(v)); } catch (e) {} },
  };
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const MAX_NAME = 20;
  // Name pools follow the language toggle; a name already given out stays as it is.
  const knightNames = () => I18n.list('names.knights');
  const botNames = () => I18n.list('names.bots');
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const randSeed = () => Math.floor(Math.random() * 2147483646) + 1;
  const joinNames = (names) => names.join(t('and'));

  const S = {
    name: store.get('name', null) || pick(knightNames()),
    items: KK.sanitizeLoadout(store.get('items', KK.DEFAULT_LOADOUT)),
    tab: 'weapon',
    speed: store.get('speed', 1),
    solo: (function () {
      const v = store.get('solo', {});
      return { duel: KK.DUEL_TARGETS.includes(v.duel) ? v.duel : KK.MATCH_WINS,
        ffa: KK.FFA_ROUND_OPTIONS.includes(v.ffa) ? v.ffa : KK.FFA_ROUNDS };
    })(),
    mode: null,
    room: null,
    arm: null,
    screen: 'menu',
    playing: false,
    afterBattle: false,
    joinCode: null,
    lobbies: null,
    resultFn: null,
    hudTitle: null,
  };

  // ------------------------------------------------------------ utilities
  let toastTimer = null;
  function toast(msg) {
    const tt = $('toast');
    tt.textContent = msg;
    tt.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => tt.classList.remove('show'), 2600);
  }

  function show(id) {
    for (const s of document.querySelectorAll('.screen')) s.classList.remove('active');
    $('scr-' + id).classList.add('active');
    S.screen = id;
    document.body.dataset.screen = id;
    if (id === 'menu') startDemo(); else menuArena.stop();
    if (id !== 'battle') battleArena.stop();
    if (id === 'armory') startPreview(); else previewOn = false;
    updateChatVisibility();
    window.scrollTo(0, 0);
  }

  function heroSpec(name, items, perks, color) {
    return { type: 'hero', name, items, perks: perks.slice(), color: color || '#3d7bff' };
  }

  // ------------------------------------------------------------- menu demo
  const menuArena = new Arena($('menu-arena'));
  const battleArena = new Arena($('arena'));
  function startDemo() {
    const R = KK.rng(randSeed());
    let teams;
    const NAMES = knightNames();
    const roll = R();
    if (roll < 0.3) {
      const n = 4 + Math.floor(R() * 3), b = KK.duelBudget(1 + Math.floor(R() * 5));
      teams = [];
      for (let i = 0; i < n; i++) teams.push([heroSpec(NAMES[(i * 3 + Math.floor(R() * 3)) % NAMES.length], KK.botLoadout(R, b), [], KK.TEAM_COLORS[i])]);
    } else if (roll < 0.65) {
      const b = KK.duelBudget(1 + Math.floor(R() * 6));
      teams = [[heroSpec(pick(NAMES), KK.botLoadout(R, b), [], '#3d7bff')], [heroSpec(pick(NAMES), KK.botLoadout(R, b), [], '#ff4d5e')]];
    } else {
      const w = 2 + Math.floor(R() * 12);
      teams = [[heroSpec(pick(NAMES), KK.botLoadout(R, KK.waveBudget(w)), ['vigor', 'sharp', 'kernel'])],
        KK.makeWave(w).map((m) => Object.assign({ type: 'monster' }, m))];
    }
    menuArena.speed = 1.5;
    menuArena.start({ seed: randSeed(), teams }, {
      mute: true, quiet: true, you: -1,
      onEnd: () => setTimeout(() => { if (S.screen === 'menu') startDemo(); }, 900),
    });
  }

  function renderBests() {
    const b = store.get('best', {});
    const parts = [];
    if (b.w10) parts.push(t('best.w10', { v: b.w10 >= 10 ? t('best.cleared') : b.w10 + '/10' }));
    if (b.w20) parts.push(t('best.w20', { v: b.w20 >= 20 ? t('best.cleared') : b.w20 + '/20' }));
    if (b.endless) parts.push(t('best.endless', { n: b.endless }));
    if (b.duels) parts.push(t('best.duels', { n: b.duels }));
    if (b.brawls) parts.push(t('best.brawls', { n: b.brawls }));
    $('bests').textContent = parts.length ? t('best.prefix') + parts.join(' · ') : t('best.none');
  }

  const MEDALS = ['🥇', '🥈', '🥉'];
  function renderBoard() {
    const ol = $('board');
    ol.textContent = '';
    const b = S.board;
    if (!b) { ol.append(el('li', 'note', t(Net.ok ? 'menu.connecting' : 'board.offline'))); return; }
    if (!b.top.length) { ol.append(el('li', 'note', t('board.empty'))); return; }
    b.top.forEach((e, i) => {
      const li = el('li', (i < 3 ? 'top' : '') + (b.me && b.me.rank === i + 1 ? ' me' : ''));
      li.append(el('span', 'pos', MEDALS[i] || i + 1 + '.'), el('span', 'nm', e.name), el('span', 'wv', t('board.waves', { n: e.wave })));
      ol.append(li);
    });
    if (b.me && b.me.rank > b.top.length) {
      ol.append(el('li', 'note', t('board.you', { r: b.me.rank, w: t('board.waves', { n: b.me.wave }) })));
    }
  }

  function toMenu() {
    S.mode = null;
    S.arm = null;
    S.playing = false;
    S.afterBattle = false;
    S.resultFn = null;
    if (location.search) history.replaceState(null, '', location.pathname);
    renderBests();
    show('menu');
  }

  // --------------------------------------------------------------- armoury
  // S.arm: { title, sub, baseBudget, offers, perks, picked, locked, readyLabel, oppStatus, oppReady, intel(el), ready(), quit(), key }
  function armBudget() {
    const a = S.arm;
    return a.baseBudget + (a.picked && KK.PERK[a.picked].budget ? KK.PERK[a.picked].budget : 0);
  }
  function fitItems() {
    if (KK.loadoutCost(S.items) > armBudget()) S.items = Object.assign({}, KK.DEFAULT_LOADOUT);
  }

  function openArmory(arm) {
    const keep = S.arm && arm.key && S.arm.key === arm.key ? S.arm : null;
    if (keep) arm.picked = keep.picked;
    S.arm = arm;
    fitItems();
    renderArmory();
    if (S.screen !== 'armory') show('armory');
  }

  function renderArmory() {
    const a = S.arm;
    if (!a) return;
    $('arm-title').textContent = a.title;
    $('arm-sub').textContent = a.sub || '';
    const budget = armBudget(), cost = KK.loadoutCost(S.items);
    $('gold-left').textContent = budget - cost;
    $('gold-total').textContent = budget;

    // blessings
    const pp = $('perk-pick'), pc = $('perk-cards');
    pp.classList.toggle('show', a.offers.length > 0);
    pc.textContent = '';
    for (const id of a.offers) {
      const b = el('button', 'perk' + (a.picked === id ? ' sel' : ''));
      b.append(el('b', null, I18n.perk(id)), document.createTextNode(I18n.perkDesc(id)));
      b.onclick = () => {
        Sfx.play('click');
        a.picked = id;
        if (a.locked && a.unready) a.unready();
        fitItems();
        renderArmory();
      };
      pc.append(b);
    }

    // slot tabs
    const tabs = $('slot-tabs');
    tabs.textContent = '';
    for (const slot of KK.SLOTS) {
      const tb = el('button', 'tab' + (S.tab === slot ? ' active' : ''));
      tb.setAttribute('role', 'tab');
      tb.append(el('span', 't', I18n.slot(slot)), el('span', 'v', I18n.item(S.items[slot])));
      tb.onclick = () => { S.tab = slot; Sfx.play('click'); renderArmory(); };
      tabs.append(tb);
    }

    // item cards for the active slot
    const cards = $('item-cards');
    cards.textContent = '';
    const left = budget - cost;
    for (const it of KK.ITEMS[S.tab]) {
      const cur = KK.ITEM[S.items[S.tab]];
      const sel = cur.id === it.id;
      const affordable = sel || it.cost - cur.cost <= left;
      const c = el('button', 'card' + (sel ? ' sel' : '') + (affordable ? '' : ' poor'));
      const cv = el('canvas');
      cv.width = 40; cv.height = 40;
      Art.drawIcon(cv, it, 0);
      c.append(cv, el('span', 'nm', I18n.item(it.id)), el('span', 'ds', I18n.itemDesc(it.id)),
        el('span', 'cost' + (it.cost ? '' : ' free'), it.cost ? it.cost + 'g' : t('cost.free')));
      c.onclick = () => {
        if (!affordable) { toast(t('toast.poor')); return; }
        if (sel) return;
        S.items[S.tab] = it.id;
        store.set('items', S.items);
        Sfx.play('buy');
        if (a.locked && a.unready) a.unready();
        renderArmory();
      };
      cards.append(c);
    }

    // stat sheet
    const perks = a.perks.concat(a.picked ? [a.picked] : []);
    const sh = KK.heroSheet({ items: S.items, perks });
    const pct = (v) => Math.round(v * 100) + '%';
    const rows = [
      ['hp', sh.hp], ['dps', I18n.num(sh.dps)], ['armor', sh.armor + ' (-' + Math.round((sh.armor / (100 + sh.armor)) * 100) + '%)'],
      ['dodge', pct(sh.dodge)], ['block', pct(sh.block)], ['crit', pct(Math.min(1, sh.crit)) + ' x' + I18n.num(sh.critMult.toFixed(1))],
      ['regen', (sh.regen > 0 ? '+' : '') + I18n.num(sh.regen) + '/s'], ['ls', pct(sh.lifesteal)], ['thorns', pct(sh.thorns)],
      ['range', t(sh.range > 100 ? 'range.ranged' : sh.range > 40 ? 'range.reach' : 'range.melee')], ['speed', sh.move],
    ];
    const tbl = $('stats');
    tbl.textContent = '';
    for (const [k, v] of rows) {
      if ((v === '0%' || v === '0/s') && k !== 'dodge') continue;
      const tr = el('tr');
      tr.append(el('td', null, t('st.' + k)), el('td', null, String(v)));
      tbl.append(tr);
    }
    const mp = $('my-perks');
    mp.textContent = '';
    for (const id of a.perks) mp.append(el('span', 'chip', I18n.perk(id)));
    if (a.picked) mp.append(el('span', 'chip new', '+ ' + I18n.perk(a.picked)));

    // intel panel
    const intel = $('intel');
    intel.textContent = '';
    if (a.intel) a.intel(intel);
    intel.style.display = intel.childNodes.length ? '' : 'none';

    const os = $('opp-status');
    os.textContent = a.oppStatus || '';
    os.classList.toggle('ready', !!a.oppReady);
    const rb = $('btn-ready');
    const needPerk = a.offers.length > 0 && !a.picked;
    rb.disabled = needPerk || !!a.locked;
    rb.textContent = a.locked ? t('ready.wait') : needPerk ? t('ready.pick') : (a.readyLabel || t('ready.battle'));
  }

  $('btn-ready').onclick = () => { if (S.arm && !S.arm.locked) { Sfx.play('click'); S.arm.ready(); } };
  $('btn-quit').onclick = () => { if (S.arm) S.arm.quit(); };

  // animated hero preview
  let previewOn = false;
  function startPreview() {
    if (previewOn) return;
    previewOn = true;
    const cv = $('preview'), c = cv.getContext('2d');
    c.imageSmoothingEnabled = false;
    const t0 = performance.now();
    (function frame(now) {
      if (!previewOn) return;
      const tm = (now - t0) / 1000;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, cv.width, cv.height);
      c.setTransform(2, 0, 0, 2, 0, 0);
      const cyc = tm % 2.4;
      const swing = cyc > 1.8 ? (cyc - 1.8) / 0.4 : -1;
      c.globalAlpha = 0.35; c.fillStyle = '#000';
      c.beginPath(); c.ellipse(30, 50, 10, 2.5, 0, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
      Art.drawAura(c, S.items.aura, tm, 30, 50, 1);
      c.translate(30, 50);
      Art.drawHero(c, { items: S.items, color: '#3d7bff' }, { t: tm, swing: swing > 1 ? -1 : swing, swingKind: S.items.offhand === 'tome' && Math.floor(tm / 2.4) % 3 === 2 ? 'spell' : 'main' });
      requestAnimationFrame(frame);
    })(t0);
  }

  function foeCanvas(kind) {
    const cv = el('canvas');
    cv.width = 40; cv.height = 40;
    const c = cv.getContext('2d');
    c.imageSmoothingEnabled = false;
    const h = Art.HEIGHT[kind] || 30;
    const s = Math.min(1, 34 / (h + (kind === 'dragon' ? 20 : 4)));
    c.setTransform(s, 0, 0, s, kind === 'dragon' ? 24 : 20, 37);
    Art.drawMonster(c, kind, { t: 0.3 });
    return cv;
  }

  function loadoutIntel(box, name, items, perks) {
    box.append(el('h3', null, t('intel.lastGear', { name })));
    if (!items) { box.append(el('p', 'dim', t('intel.unknown'))); return; }
    const ul = el('ul', 'intel-items');
    for (const s of KK.SLOTS) {
      const li = el('li', null, I18n.item(items[s]));
      li.append(el('span', null, I18n.slot(s)));
      ul.append(li);
    }
    box.append(ul);
    if (perks && perks.length) {
      const d = el('div', 'my-perks');
      for (const id of perks) d.append(el('span', 'chip', I18n.perk(id)));
      box.append(d);
    }
  }

  // ----------------------------------------------------------------- battle
  let battleCont = null;
  let ffaBars = null;
  // o.title is a function so the heading follows a language switch mid-fight.
  function playBattle(cfg, o) {
    show('battle');
    const ffa = cfg.teams.length > 2;
    document.querySelector('.hud').classList.toggle('ffa', ffa);
    const fb = $('hud-ffa');
    fb.classList.toggle('show', ffa);
    fb.textContent = '';
    ffaBars = !ffa ? null : cfg.teams.map((tm, i) => {
      const k = el('div', 'k' + (i === o.you ? ' you' : ''));
      const nm = el('b', null, tm[0].name);
      nm.style.color = tm[0].color;
      const bar = el('div', 'bar'), fill = el('i');
      fill.style.background = tm[0].color;
      bar.append(fill);
      k.append(nm, bar);
      fb.append(k);
      return { k, fill };
    });
    S.hudNames = o.names;
    $('hud-b0').style.background = o.colors ? o.colors[0] : 'var(--blue)';
    $('hud-b1').style.background = o.colors ? o.colors[1] : 'var(--red)';
    $('battle-over').classList.remove('show');
    $('btn-skip').disabled = false;
    setSpeed(S.speed);
    S.playing = true;
    S.hudTitle = o.title;
    renderHudText();
    battleArena.start(cfg, {
      you: o.you, title: () => o.title().toUpperCase(), names: o.names,
      onHud: hud,
      onEnd: (w) => {
        $('btn-skip').disabled = true;
        $('battle-over-text').textContent = o.endText ? o.endText(w) : '';
        $('battle-over-text').style.display = o.endText && o.endText(w) ? '' : 'none';
        $('battle-over').classList.add('show');
        const placing = battleArena.battle.placing;
        battleCont = () => o.onDone(w, placing);
        if (o.onEnd) o.onEnd(w);
      },
    });
  }
  function renderHudText() {
    const n = S.hudNames || [];
    $('hud-n0').textContent = typeof n[0] === 'function' ? n[0]() : n[0] || '';
    $('hud-n1').textContent = typeof n[1] === 'function' ? n[1]() : n[1] || '';
    $('hud-title').textContent = S.hudTitle ? S.hudTitle() : '';
  }
  function hud(ar) {
    const hp = [], max = [];
    for (let i = 0; i < ar.battle.teamCount; i++) { hp.push(0); max.push(0); }
    for (const f of ar.battle.fighters) { hp[f.team] += Math.max(0, f.hp); max[f.team] += f.maxHp; }
    if (ffaBars) {
      ffaBars.forEach((b, i) => {
        b.fill.style.width = (100 * hp[i] / max[i]).toFixed(1) + '%';
        b.k.classList.toggle('dead', hp[i] <= 0);
      });
    } else {
      $('hud-b0').style.width = (100 * hp[0] / max[0]).toFixed(1) + '%';
      $('hud-b1').style.width = (100 * hp[1] / max[1]).toFixed(1) + '%';
    }
    const sec = I18n.num((ar.battle.tick / KK.TPS).toFixed(1));
    const hot = ar.battle.tick / KK.TPS >= 40;
    const tm = $('hud-time');
    tm.textContent = hot ? t('hud.overheat') + ' ' + sec + 's' : sec + 's';
    tm.classList.toggle('hot', hot);
  }
  function setSpeed(v) {
    S.speed = v;
    store.set('speed', v);
    battleArena.speed = v;
    for (const b of document.querySelectorAll('#speed .btn')) b.classList.toggle('on', Number(b.dataset.speed) === v);
  }
  for (const b of document.querySelectorAll('#speed .btn')) b.onclick = () => { Sfx.play('click'); setSpeed(Number(b.dataset.speed)); };
  $('btn-skip').onclick = () => battleArena.skip();
  $('btn-continue').onclick = () => {
    Sfx.play('click');
    const f = battleCont;
    battleCont = null;
    if (f) f();
  };

  // Result screens are rebuilt from scratch on a language switch, so callers
  // hand over a function that produces the showResult arguments.
  function result(fn) {
    S.resultFn = fn;
    showResult(...fn());
  }
  function showResult(title, sub, win, buttons, table) {
    const h = $('res-title');
    h.textContent = title;
    h.classList.toggle('lose', !win);
    $('res-sub').textContent = sub;
    const tb = $('res-table');
    tb.textContent = '';
    if (table) {
      const hr = el('tr');
      for (const c of table.head) hr.append(el('th', null, c));
      tb.append(hr);
      for (const row of table.rows) {
        const tr = el('tr', row.me ? 'me' : null);
        row.cells.forEach((c, i) => {
          const td = el('td', i >= 2 ? 'n' : null, c);
          if (i === 1 && row.color) td.style.color = row.color;
          tr.append(td);
        });
        tb.append(tr);
      }
    }
    const box = $('res-buttons');
    box.textContent = '';
    for (const b of buttons) {
      const btn = el('button', 'btn ' + (b.cls || ''), b.label);
      btn.disabled = !!b.disabled;
      btn.onclick = () => { Sfx.play('click'); b.fn(); };
      box.append(btn);
    }
    if (S.screen !== 'result') show('result');
  }

  // --------------------------------------------------------------- bot duel
  function startBot() {
    S.mode = { kind: 'bot', target: S.solo.duel, rand: KK.rng(randSeed()), round: 1, wins: [0, 0], perks: [[], []], bonus: [0, 0], offers: [], botName: pick(botNames()), last: null };
    botArmory();
  }
  function botArmory() {
    const m = S.mode;
    openArmory({
      key: 'bot' + m.round,
      title: t('round', { n: m.round }),
      sub: t('sub.duel', { a: S.name, wa: m.wins[0], wb: m.wins[1], b: m.botName, t: m.target }),
      baseBudget: KK.duelBudget(m.round) + m.bonus[0] + KK.perkBudget(m.perks[0]),
      offers: m.offers, perks: m.perks[0], picked: null, readyLabel: t('ready.fight'),
      intel: (box) => loadoutIntel(box, m.botName, m.last && m.last[1], m.perks[1]),
      ready: botFight,
      quit: toMenu,
    });
  }
  function botFight() {
    const m = S.mode;
    if (S.arm.picked) m.perks[0].push(S.arm.picked);
    if (m.round > 1) { const o = KK.rollPerks(m.rand, 3); m.perks[1].push(o[Math.floor(m.rand() * 3)]); }
    const botItems = KK.botLoadout(m.rand, KK.duelBudget(m.round) + m.bonus[1] + KK.perkBudget(m.perks[1]));
    m.last = [Object.assign({}, S.items), botItems];
    const cfg = { seed: randSeed(), teams: [[heroSpec(S.name, S.items, m.perks[0], '#3d7bff')], [heroSpec(m.botName, botItems, m.perks[1], '#ff4d5e')]] };
    const round = m.round;
    playBattle(cfg, {
      you: 0, names: [S.name, m.botName], title: () => t('round', { n: round }),
      onDone: (w) => {
        if (w >= 0) { m.wins[w]++; m.bonus[1 - w] += 3; }
        if (m.wins[0] >= m.target || m.wins[1] >= m.target) {
          const won = m.wins[0] >= m.target;
          if (won) { const b = store.get('best', {}); b.duels = (b.duels || 0) + 1; store.set('best', b); }
          result(() => [won ? t('res.champion') : t('res.defeated'), S.name + ' ' + m.wins[0] + ' - ' + m.wins[1] + ' ' + m.botName, won, [
            { label: t('res.playAgain'), cls: 'gold', fn: startBot }, { label: t('res.menu'), fn: toMenu },
          ]]);
        } else {
          m.round++;
          m.offers = KK.rollPerks(Math.random, 3);
          botArmory();
        }
      },
    });
  }

  // ------------------------------------------------------------------ brawl
  // Solo free-for-all against five bots, scored like an online brawl.
  function startBrawl() {
    const bots = botNames().slice().sort(() => Math.random() - 0.5).slice(0, 5);
    const names = [S.name].concat(bots);
    S.mode = { kind: 'brawl', rounds: S.solo.ffa, rand: KK.rng(randSeed()), round: 1, names, score: names.map(() => 0), wins: names.map(() => 0),
      perks: names.map(() => []), bonus: names.map(() => 0), offers: [], last: null };
    brawlArmory();
  }
  function brawlArmory() {
    const m = S.mode;
    let lead = 0;
    m.score.forEach((v, i) => { if (v > m.score[lead]) lead = i; });
    openArmory({
      key: 'brawl' + m.round,
      title: t('brawl.title', { n: m.round, m: m.rounds }),
      sub: m.round === 1 ? t('sub.brawl1') : t('sub.brawl', { s: m.score[0], name: m.names[lead], ls: m.score[lead] }),
      baseBudget: KK.duelBudget(m.round) + m.bonus[0] + KK.perkBudget(m.perks[0]),
      offers: m.offers, perks: m.perks[0], picked: null, readyLabel: t('ready.fight'),
      intel: (box) => resultsIntel(box, m.last),
      ready: brawlFight,
      quit: () => { if (m.round === 1 || confirm(t('confirm.brawl'))) toMenu(); },
    });
  }
  function brawlFight() {
    const m = S.mode;
    if (S.arm.picked) m.perks[0].push(S.arm.picked);
    const loadouts = m.names.map((n, i) => {
      if (i === 0) return Object.assign({}, S.items);
      if (m.round > 1) { const o = KK.rollPerks(m.rand, 3); m.perks[i].push(o[Math.floor(m.rand() * 3)]); }
      return KK.botLoadout(m.rand, KK.duelBudget(m.round) + m.bonus[i] + KK.perkBudget(m.perks[i]));
    });
    const colors = KK.TEAM_COLORS.slice(0, m.names.length);
    const cfg = { seed: randSeed(), teams: m.names.map((n, i) => [heroSpec(n, loadouts[i], m.perks[i], colors[i])]) };
    const round = m.round;
    playBattle(cfg, {
      you: 0, names: m.names, colors, title: () => t('round', { n: round }),
      onDone: (w, placing) => {
        m.last = m.names.map((n, i) => ({ name: n, color: colors[i], items: loadouts[i], place: placing.indexOf(i) + 1, points: KK.placePoints(placing, i) }));
        m.names.forEach((n, i) => {
          m.score[i] += KK.placePoints(placing, i);
          if (i === w) m.wins[i]++;
          else if (w >= 0) m.bonus[i] += 2;
        });
        if (m.round >= m.rounds) {
          const rows = m.names.map((n, i) => ({ name: n, color: colors[i], score: m.score[i], wins: m.wins[i], me: i === 0 }));
          const won = standingsTable(rows, true).rows[0].me;
          if (won) { const b = store.get('best', {}); b.brawls = (b.brawls || 0) + 1; store.set('best', b); }
          result(() => {
            const table = standingsTable(rows, true);
            const place = table.rows.findIndex((r) => r.me) + 1;
            return [won ? t('res.champion') : t('res.place', { n: place }), t('res.brawlSub', { n: m.rounds }), won, [
              { label: t('res.brawlAgain'), cls: 'gold', fn: startBrawl }, { label: t('res.menu'), fn: toMenu },
            ], table];
          });
        } else {
          m.round++;
          m.offers = KK.rollPerks(Math.random, 3);
          brawlArmory();
        }
      },
    });
  }

  // ------------------------------------------------------------------ waves
  const WAVE_KEY = { 10: 'w10', 20: 'w20', 0: 'endless' };
  // A run's battle seeds and blessing offers come from one seed, and every wave
  // fought is logged, so the server can replay an endless run for the leaderboard.
  function startWaves(target) {
    const seed = randSeed();
    S.mode = { kind: 'waves', target, wave: 1, perks: [], offers: KK.waveOffers(seed, 1), seed, log: [] };
    waveArmory();
  }
  // Kept in localStorage until the server answers, so a run finished offline
  // (or a tab closed mid-run) still gets checked on the next connection.
  function saveRun(m) {
    if (!m || m.kind !== 'waves' || m.target || !m.log.length) return;
    const old = store.get('pendingRun', null);
    if (old && old.run.seed !== m.seed && old.run.waves.length > m.log.length) return;
    store.set('pendingRun', { name: S.name, run: { seed: m.seed, waves: m.log } });
  }
  function sendRun() {
    const p = store.get('pendingRun', null);
    if (p) Net.send({ t: 'run', name: p.name, run: p.run });
  }
  function waveArmory() {
    const m = S.mode;
    const wave = KK.makeWave(m.wave);
    const boss = wave.find((x) => KK.MONSTERS[x.kind].boss);
    openArmory({
      key: 'wave' + m.wave,
      title: m.target ? t('wave.title', { n: m.wave, t: m.target }) : t('wave.endless', { n: m.wave }),
      sub: boss ? t('wave.boss', { name: I18n.monster(boss.kind) }) : m.wave === 1 ? t('wave.first') : t('wave.heal'),
      baseBudget: KK.waveBudget(m.wave) + KK.perkBudget(m.perks),
      offers: m.offers, perks: m.perks, picked: null, readyLabel: t('ready.wave'),
      intel: (box) => {
        box.append(el('h3', null, t('wave.incoming', { n: m.wave })));
        const counts = {};
        for (const x of wave) counts[x.kind] = (counts[x.kind] || 0) + 1;
        const ul = el('ul', 'foes');
        for (const k of Object.keys(counts)) {
          const li = el('li');
          const nm = el('span', KK.MONSTERS[k].boss ? 'boss' : null, (counts[k] > 1 ? counts[k] + 'x ' : '') + I18n.monster(k));
          li.append(foeCanvas(k), nm);
          ul.append(li);
        }
        box.append(ul);
        const nb = KK.makeWave(m.wave + 1).find((x) => KK.MONSTERS[x.kind].boss);
        if (nb && (!m.target || m.wave < m.target)) box.append(el('p', 'dim', t('wave.nextBoss')));
      },
      ready: waveFight,
      quit: () => { if (m.wave === 1 || confirm(t('confirm.run'))) { sendRun(); toMenu(); } },
    });
  }
  function waveFight() {
    const m = S.mode;
    if (S.arm.picked) m.perks.push(S.arm.picked);
    m.log.push({ i: Object.assign({}, S.items), p: S.arm.picked || null });
    const foes = KK.makeWave(m.wave).map((x) => Object.assign({ type: 'monster' }, x));
    const cfg = { seed: KK.waveSeed(m.seed, m.wave), teams: [[heroSpec(S.name, S.items, m.perks)], foes] };
    const wv = m.wave;
    playBattle(cfg, {
      you: 0, names: [S.name, () => t('wave.hud', { n: wv, f: foes.length })], title: () => t('wave.short', { n: wv }),
      onDone: (w) => {
        const key = WAVE_KEY[m.target];
        const best = store.get('best', {});
        const cleared = w === 0 ? m.wave : m.wave - 1;
        if (cleared > (best[key] || 0)) { best[key] = cleared; store.set('best', best); }
        saveRun(m);
        if (w !== 0) sendRun();
        if (w === 0 && m.target && m.wave >= m.target) {
          result(() => [t('res.defended'), t('res.allWaves', { n: m.target, b: m.perks.length }), true, [
            { label: t(m.target === 10 ? 'res.try20' : 'res.tryEndless'), cls: 'gold', fn: () => startWaves(m.target === 10 ? 20 : 0) },
            { label: t('res.menu'), fn: toMenu },
          ]]);
        } else if (w === 0) {
          m.wave++;
          m.offers = KK.waveOffers(m.seed, m.wave);
          waveArmory();
        } else {
          result(() => {
            const label = m.target ? t('res.cleared', { c: cleared, t: m.target }) : t('res.heldOut', { n: cleared });
            return [t('res.fallen'), label + ' ' + t('res.best', { n: store.get('best', {})[key] || 0 }), false, [
              { label: t('res.tryAgain'), cls: 'gold', fn: () => startWaves(m.target) }, { label: t('res.menu'), fn: toMenu },
            ]];
          });
        }
      },
    });
  }

  for (const b of document.querySelectorAll('[data-mode]')) {
    b.onclick = () => {
      Sfx.play('click');
      const md = b.dataset.mode;
      if (md === 'bot') startBot();
      else if (md === 'brawl') startBrawl();
      else startWaves(md === 'w10' ? 10 : md === 'w20' ? 20 : 0);
    };
  }

  // ---------------------------------------------------------------- network
  const token = store.get('token', null) || (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());
  store.set('token', token);
  const Net = {
    ws: null, ok: false, retry: 1000, file: location.protocol === 'file:',
    connect() {
      if (this.file) { setNet(false); return; }
      const url = new URL('ws', location.href);
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      url.search = '';
      let ws;
      try { ws = new WebSocket(url.href); } catch (e) { return this.later(); }
      this.ws = ws;
      ws.onopen = () => {
        this.ok = true; this.retry = 1000;
        this.send({ t: 'hello', name: S.name, token });
        setNet(true);
      };
      ws.onmessage = (e) => {
        let m;
        try { m = JSON.parse(e.data); } catch (err) { return; }
        const h = handlers[m.t];
        if (h) h(m);
      };
      ws.onclose = () => {
        const was = this.ok;
        this.ok = false;
        setNet(false);
        if (was && S.mode && S.mode.kind === 'online') toast(t('net.lost'));
        this.later();
      };
    },
    later() { setTimeout(() => this.connect(), this.retry); this.retry = Math.min(8000, this.retry * 1.6); },
    send(m) { if (this.ok) this.ws.send(JSON.stringify(m)); },
  };
  function setNet(on) {
    const n = $('net-status');
    n.classList.toggle('on', on);
    renderNetCount();
    $('mp-on').style.display = on ? '' : 'none';
    $('mp-off').style.display = on ? 'none' : '';
    $('mp-off').textContent = t(Net.file ? 'net.file' : 'menu.connecting');
    if (!on) S.board = null;
    renderBoard();
  }

  const handlers = {
    welcome() {
      if (S.joinCode) { Net.send({ t: 'join', code: S.joinCode }); S.joinCode = null; }
      sendRun();
    },
    board(m) { S.board = m; renderBoard(); },
    runResult(m) {
      const p = store.get('pendingRun', null);
      const live = S.mode && S.mode.kind === 'waves' && !S.mode.target && S.screen !== 'result' && p && p.run.seed === S.mode.seed;
      if (!live) store.set('pendingRun', null);
      if (m.ok && m.improved && m.rank) toast(t('board.saved', { r: m.rank, n: m.wave }));
    },
    lobbies(m) { S.lobbies = m; renderLobbies(); },
    room(m) { onRoom(m.room); },
    battle(m) { onBattle(m); },
    chat(m) {
      if (!S.room) return;
      S.room.chat.push(m.line);
      renderChat();
      if ($('chat').classList.contains('collapsed') || S.screen === 'battle') {
        const b = $('chat-badge');
        b.textContent = String((Number(b.textContent) || 0) + 1);
        b.classList.add('show');
      }
    },
    left() { if (S.mode && S.mode.kind === 'online') { S.room = null; toMenu(); } },
    error(m) {
      toast(m.key ? t('err.' + m.key) : m.msg);
      if (S.arm && S.arm.locked) { S.arm.locked = false; renderArmory(); }
    },
  };

  // Top bar pill: how many knights are connected, once the server has said.
  function renderNetCount() {
    const n = S.lobbies && S.lobbies.online;
    $('net-status').querySelector('b').textContent = !Net.ok ? t('net.offline') : n ? t('net.count', { n }) : t('net.online');
  }

  function renderLobbies() {
    const m = S.lobbies;
    if (!m) return;
    renderNetCount();
    $('online-count').textContent = m.online ? t('lobby.online', { n: m.online }) : '';
    const ul = $('lobby-list');
    ul.textContent = '';
    if (!m.rooms.length) { ul.append(el('li', 'empty', t('lobby.empty'))); return; }
    for (const r of m.rooms) {
      const li = el('li');
      const info = el('div', 'info');
      info.append(el('span', 'nm', r.name));
      const st = t('state.' + (r.state === 'waiting' ? 'waiting' : r.state === 'battle' ? 'fighting' : r.state === 'over' ? 'between' : 'gearing'));
      info.append(el('span', 'meta', t('lobby.meta', { p: r.players.length, m: r.max, st }) + (r.spectators ? t('lobby.watching', { n: r.spectators }) : '')));
      info.title = r.players.join(', ');
      const open = (r.state === 'waiting' || r.state === 'over') && r.players.length < r.max;
      const b = el('button', 'btn sm' + (open ? ' gold' : ''), t(open ? 'lobby.join' : 'lobby.watch'));
      b.onclick = () => { Sfx.play('click'); Net.send({ t: 'join', code: r.code }); };
      li.append(info, b);
      ul.append(li);
    }
  }

  $('btn-create').onclick = () => {
    Sfx.play('click');
    Net.send({ t: 'create', name: $('keep-name').value.trim() || t('keep.default', { name: S.name }), public: $('keep-public').checked, max: Number($('keep-max').value) });
  };
  function joinByCode() {
    const code = $('join-code').value.trim().toUpperCase();
    if (code.length !== 4) { toast(t('toast.code')); return; }
    Sfx.play('click');
    Net.send({ t: 'join', code });
  }
  $('btn-join').onclick = joinByCode;
  $('join-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinByCode(); });
  $('btn-leave').onclick = leaveRoom;
  $('btn-start').onclick = () => { Sfx.play('click'); Net.send({ t: 'start' }); };
  const sendSettings = () => Net.send({ t: 'settings', duelTarget: Number($('room-duel').value), ffaRounds: Number($('room-ffa').value) });
  $('room-duel').onchange = sendSettings;
  $('room-ffa').onchange = sendSettings;
  $('btn-copy').onclick = () => {
    if (!S.room) return;
    const link = location.origin + location.pathname + '?r=' + S.room.code;
    const done = () => toast(t('toast.copied', { link }));
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(link).then(done, () => toast(link));
    else toast(link);
  };

  function leaveRoom() {
    Net.send({ t: 'leave' });
    S.room = null;
    toMenu();
  }

  // ------------------------------------------------------------ online flow
  function onRoom(view) {
    const fresh = !S.room || S.room.code !== view.code;
    S.room = view;
    if (!S.mode || S.mode.kind !== 'online') S.mode = { kind: 'online' };
    if (location.search !== '?r=' + view.code) history.replaceState(null, '', '?r=' + view.code);
    if (fresh) { $('chat-badge').classList.remove('show'); $('chat-badge').textContent = ''; }
    renderChat();
    if (S.playing) {
      // The others finished watching while we were still on the end banner.
      if (view.state !== 'battle' && $('battle-over').classList.contains('show')) $('battle-over-text').style.display = 'none';
      return;
    }
    if (S.afterBattle) {
      if (view.state === 'battle') return;
      S.afterBattle = false;
    }
    applyRoom();
  }

  const ordinal = (n) => t('ordinal', { n });

  // rows: [{ name, color, score, wins, me }]
  function standingsTable(rows, ffa) {
    const sorted = rows.slice().sort((a, b) => b.score - a.score || b.wins - a.wins);
    return {
      head: ['#', t('th.knight'), t(ffa ? 'th.points' : 'th.wins'), ffa ? t('th.roundWins') : ''],
      rows: sorted.map((r, i) => ({ me: r.me, color: r.color, cells: [ordinal(i + 1), r.name, String(ffa ? r.score : r.wins), ffa ? String(r.wins) : ''] })),
    };
  }

  // Last round, best placing first. results: [{ name, color, items, place, points }]
  function resultsIntel(box, results) {
    box.append(el('h3', null, t('intel.lastRound')));
    if (!results) { box.append(el('p', 'dim', t('intel.ffaFirst'))); return; }
    const ul = el('ul', 'results');
    for (const r of results.slice().sort((a, b) => a.place - b.place)) {
      const li = el('li');
      const nm = el('span', null, r.name);
      nm.style.color = r.color;
      nm.append(el('small', null, I18n.item(r.items.weapon) + ' · ' + I18n.item(r.items.armor)));
      li.append(el('span', 'pl', ordinal(r.place)), nm, el('span', 'pt', '+' + r.points));
      ul.append(li);
    }
    box.append(ul);
  }

  function applyRoom() {
    const r = S.room;
    if (!r) return;
    const me = r.you >= 0 ? r.seats[r.you] : null;
    const ffa = r.format ? r.format.kind === 'ffa' : r.seats.length > 2;
    if (r.state === 'battle') {
      // The battle message follows right after; keep what's on screen until then.
      if (S.arm && S.screen === 'armory') { S.arm.locked = true; S.arm.oppStatus = t('arm.starting'); renderArmory(); }
      return;
    }
    if (r.state === 'over' && S.screen !== 'room') {
      result(() => {
        const champs = r.champions.map((i) => r.seats[i]).filter(Boolean);
        const names = joinNames(champs.map((s) => s.name));
        const won = r.champions.indexOf(r.you) >= 0;
        const title = me ? (won ? t('res.champion') : t('res.matchOver')) : t('res.wins', { names: names || t('res.nobody') });
        const sub = me && !won && champs.length ? t('res.crown', { names }) : '';
        const table = standingsTable(r.seats.map((s, i) => ({ name: s.name, color: s.color, score: s.score, wins: s.wins, me: i === r.you })), ffa);
        return [title, sub, won || !me, [
          r.you === 0 ? { label: t('res.playAgain'), cls: 'gold', disabled: r.seats.length < 2, fn: () => Net.send({ t: 'start' }) }
            : { label: t('res.backKeep'), cls: 'gold', fn: () => { renderRoom(); show('room'); } },
          { label: t('res.leaveKeep'), fn: leaveRoom },
        ], table];
      });
      return;
    }
    if (r.state === 'pick' && me) {
      const others = r.seats.filter((s, i) => i !== r.you);
      const opp = !ffa ? others[0] : null;
      const readyN = r.seats.filter((s) => s.ready).length;
      const lastFor = (name) => r.last && r.last.results.find((x) => x.name === name);
      let sub, oppStatus, oppReady = false;
      if (ffa) {
        const lead = r.seats.slice().sort((a, b) => b.score - a.score)[0];
        sub = t('sub.ffa', { s: me.score, name: lead.name, ls: lead.score, k: r.seats.length });
        const off = others.filter((s) => !s.online).length;
        oppStatus = t('opp.ready', { k: readyN, n: r.seats.length }) + (off ? t('opp.off', { n: off }) : '');
        oppReady = others.every((s) => s.ready || !s.online);
      } else {
        sub = t('sub.duel', { a: me.name, wa: me.wins, wb: opp.wins, b: opp.name, t: r.format.target });
        oppStatus = t(!opp.online ? 'opp.dc' : opp.ready ? 'opp.isReady' : 'opp.gearing', { name: opp.name });
        oppReady = opp.ready;
      }
      openArmory({
        key: 'online' + r.code + ':' + r.round + ':' + r.seats.map((s) => s.score).join(','),
        title: ffa ? t('roundOf', { n: r.round, m: r.format.rounds }) : t('round', { n: r.round }),
        sub, oppStatus, oppReady,
        baseBudget: r.budget, offers: r.offers || [], perks: me.perks, picked: null, locked: me.ready, readyLabel: t('ready.ready'),
        intel: (box) => {
          if (ffa) resultsIntel(box, r.last && r.last.results);
          else { const l = lastFor(opp.name); loadoutIntel(box, opp.name, l && l.items, opp.perks); }
        },
        ready: () => {
          Net.send({ t: 'ready', items: S.items, perk: S.arm.picked });
          S.arm.locked = true;
          renderArmory();
        },
        unready: () => { Net.send({ t: 'unready' }); S.arm.locked = false; },
        quit: () => { if (confirm(t('confirm.forfeit'))) leaveRoom(); },
      });
      return;
    }
    renderRoom();
    if (S.screen !== 'room') show('room');
  }

  function renderRoom() {
    const r = S.room;
    $('room-name').textContent = r.name;
    $('room-code').textContent = r.code;
    const box = $('room-seats');
    box.textContent = '';
    box.classList.toggle('two', r.maxSeats === 2);
    for (let i = 0; i < r.maxSeats; i++) {
      const s = r.seats[i];
      const d = el('div', 'seat' + (s ? '' : ' empty'));
      if (s) {
        const who = el('div', 'who', s.name + (i === r.you ? t('seat.you') : ''));
        who.style.color = s.color;
        let st = t(!s.online ? 'seat.reconnecting' : r.state === 'pick' ? (s.ready ? 'seat.ready' : 'seat.gearing') : r.state === 'battle' ? 'seat.fighting' : 'seat.inKeep');
        if (r.state !== 'waiting' && r.format) st += ' · ' + (r.format.kind === 'ffa' ? t('seat.pts', { n: s.score }) : t('seat.wins', { n: s.wins }));
        d.append(who, el('div', 'state', st));
        if (i === 0) d.append(el('span', 'host', t('seat.host')));
      } else d.append(el('div', 'who', t('seat.empty')), el('div', 'state', t('seat.waiting')));
      box.append(d);
    }
    const n = r.seats.length;
    const host = r.you === 0;
    const idle = r.state === 'waiting' || r.state === 'over';
    const sb = $('btn-start');
    sb.style.display = host && idle ? '' : 'none';
    sb.disabled = n < 2;
    sb.textContent = n > 2 ? t('start.brawl', { n }) : t('start.duel');
    // Match length: only the host can change it, and only between matches.
    const set = r.settings;
    for (const [id, val] of [['room-duel', set.duelTarget], ['room-ffa', set.ffaRounds]]) {
      const sel = $(id);
      sel.disabled = !(host && idle);
      if (document.activeElement !== sel) sel.value = String(val);
    }
    $('room-duel-box').classList.toggle('now', n === 2);
    $('room-ffa-box').classList.toggle('now', n > 2);
    let hint;
    if (r.you < 0) hint = idle ? t('hint.watchIdle') : t('hint.watchRound', { n: r.round });
    else if (!idle) hint = t('hint.inProgress', { n: r.round });
    else if (n < 2) hint = t('hint.waiting');
    else if (host) hint = n === 2 ? t('hint.hostDuel', { t: set.duelTarget }) : t('hint.hostFfa', { n, r: set.ffaRounds });
    else hint = t('hint.waitHost', { name: r.seats[0].name });
    if (r.spectators) hint += t('hint.watching', { n: r.spectators });
    $('room-hint').textContent = hint;
  }

  function onBattle(m) {
    const r = S.room;
    if (!r) return;
    const names = m.cfg.teams.map((tm) => tm[0].name);
    const colors = m.cfg.teams.map((tm) => tm[0].color);
    playBattle(m.cfg, {
      you: m.you, names, colors, title: () => t('round', { n: m.round }),
      onEnd: () => { if (m.you >= 0) Net.send({ t: 'battleDone' }); },
      endText: () => {
        const nx = S.room;
        if (!nx || nx.state === 'battle') return m.you >= 0 ? t('battle.waitOthers') : '';
        return '';
      },
      onDone: () => {
        S.playing = false;
        if (S.room && S.room.state === 'battle') {
          S.afterBattle = true;
          $('battle-over-text').textContent = t('battle.waitKnights');
          $('battle-over-text').style.display = '';
          $('battle-over').classList.add('show');
          battleCont = null;
          return;
        }
        applyRoom();
      },
    });
  }

  // ------------------------------------------------------------------- chat
  function updateChatVisibility() {
    const on = !!(S.mode && S.mode.kind === 'online' && S.room);
    $('chat').classList.toggle('show', on && S.screen !== 'menu');
    if (on && S.screen === 'battle' && !$('chat').classList.contains('collapsed')) $('chat').classList.add('collapsed');
  }
  // Server notices arrive as a key + values and are worded on this side.
  function sysText(line) {
    if (!line.key) return line.text || '';
    const p = Object.assign({}, line.params);
    if (Array.isArray(p.names)) p.names = joinNames(p.names);
    return t('sys.' + line.key, p);
  }
  function renderChat() {
    const ul = $('chat-lines');
    ul.textContent = '';
    for (const line of (S.room && S.room.chat) || []) {
      const li = el('li', line.seat === -2 ? 'sys' : null);
      if (line.seat !== -2) {
        const b = el('b', null, line.from + ': ');
        if (line.color) b.style.color = line.color;
        li.append(b, document.createTextNode(line.text));
      } else li.textContent = sysText(line);
      ul.append(li);
    }
    ul.scrollTop = ul.scrollHeight;
    updateChatVisibility();
  }
  $('chat-toggle').onclick = () => {
    $('chat').classList.toggle('collapsed');
    $('chat-badge').classList.remove('show');
    $('chat-badge').textContent = '';
  };
  $('chat-form').onsubmit = (e) => {
    e.preventDefault();
    const v = $('chat-input').value.trim();
    if (!v) return;
    Net.send({ t: 'chat', text: v });
    $('chat-input').value = '';
  };

  // --------------------------------------------------------------- language
  function relabel() {
    renderBests();
    renderBoard();
    renderSoloLengths();
    setNet(Net.ok);
    renderLobbies();
    $('keep-name').placeholder = t('keep.default', { name: S.name });
    if (S.room) renderChat();
    if (S.screen === 'armory' && S.mode) {
      if (S.mode.kind === 'bot') botArmory();
      else if (S.mode.kind === 'brawl') brawlArmory();
      else if (S.mode.kind === 'waves') waveArmory();
      else applyRoom();
    }
    if (S.screen === 'room' && S.room) renderRoom();
    if (S.screen === 'result' && S.resultFn) showResult(...S.resultFn());
    if (S.screen === 'battle') renderHudText();
  }
  for (const b of document.querySelectorAll('[data-lang]')) {
    b.onclick = () => { Sfx.play('click'); I18n.set(b.dataset.lang); };
  }
  I18n.onChange(relabel);

  // ------------------------------------------------------------------- boot
  function fillOptions(sel, values) {
    for (const v of values) sel.append(new Option(String(v), String(v)));
  }
  fillOptions($('room-duel'), KK.DUEL_TARGETS);
  fillOptions($('room-ffa'), KK.FFA_ROUND_OPTIONS);
  fillOptions($('solo-duel'), KK.DUEL_TARGETS);
  fillOptions($('solo-ffa'), KK.FFA_ROUND_OPTIONS);
  function renderSoloLengths() {
    $('solo-duel').value = String(S.solo.duel);
    $('solo-ffa').value = String(S.solo.ffa);
    $('bot-len').textContent = t('solo.botLen', { n: S.solo.duel });
    $('brawl-len').textContent = t('solo.brawlLen', { n: S.solo.ffa });
  }
  $('solo-duel').onchange = () => { S.solo.duel = Number($('solo-duel').value); store.set('solo', S.solo); renderSoloLengths(); };
  $('solo-ffa').onchange = () => { S.solo.ffa = Number($('solo-ffa').value); store.set('solo', S.solo); renderSoloLengths(); };

  // Keep the random starting name, so a reload doesn't rename you mid-match.
  store.set('name', S.name);
  const nameInput = $('name-input');
  nameInput.value = S.name;
  nameInput.addEventListener('change', () => {
    S.name = nameInput.value.trim().slice(0, MAX_NAME) || pick(knightNames());
    nameInput.value = S.name;
    store.set('name', S.name);
    $('keep-name').placeholder = t('keep.default', { name: S.name });
    Net.send({ t: 'name', name: S.name });
  });
  for (const a of document.querySelectorAll('#topnav a')) {
    a.onclick = (e) => {
      e.preventDefault();
      const target = document.querySelector(a.getAttribute('href'));
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }
  $('logo').onclick = (e) => {
    e.preventDefault();
    if (S.mode && S.mode.kind === 'online') { if (confirm(t('confirm.leave'))) leaveRoom(); }
    else if (S.screen !== 'menu') toMenu();
  };
  const mb = $('btn-mute');
  mb.classList.toggle('muted', Sfx.muted);
  mb.onclick = () => { mb.classList.toggle('muted', Sfx.toggle()); Sfx.play('click'); };
  window.addEventListener('pointerdown', () => Sfx.init(), { once: true });
  window.addEventListener('keydown', () => Sfx.init(), { once: true });

  const q = new URLSearchParams(location.search).get('r');
  if (q) S.joinCode = q.toUpperCase().slice(0, 4);
  I18n.apply();
  relabel();
  show('menu');
  // Canvas text doesn't pull in the Latvian-letter subset of the pixel fonts by
  // itself, so ask for it up front; then redraw anything that drew too early.
  if (document.fonts) {
    const sample = 'āčēģīķļņšūžĀČĒĢĪĶĻŅŠŪŽ';
    Promise.all([
      document.fonts.load('8px "Press Start 2P"', sample),
      document.fonts.load('16px "VT323"', sample),
    ]).catch(() => {}).then(() => document.fonts.ready).then(() => { if (S.screen === 'armory') renderArmory(); });
  }
  Net.connect();
})();
