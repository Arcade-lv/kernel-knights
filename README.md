# Kernel Knights

A small medieval-meets-IT auto battler for arcade.lv. Gear up your knight, press ready and watch the fight play
itself. Play a bot, waves of monsters, or friends in a shared keep (up to 6 knights).

Zero npm dependencies. The server is plain Node (`http` + a hand-rolled WebSocket) and holds everything in memory.
It uses about 45 MB of RAM.

## Run it locally

```
node server.js
```

Open http://localhost:3410. Needs Node 18 or newer.

`PORT` and `HOST` env vars override the defaults (`3410`, `127.0.0.1`). Outside production the server re-reads
`public/` whenever the page is loaded, so a browser refresh picks up front-end edits. Changes to `server.js` or
`shared/sim.js` need a restart.

The endless-mode leaderboard lives in `data/leaderboard.json` (set `DATA_DIR` to keep it elsewhere). Runs are
replayed on the server from their seed and loadouts before they count. `GET /leaderboard.json` returns the top 10.

## Modes

| Mode | What happens |
|---|---|
| Duel a bot | First to 3 round wins (or 2 / 5). |
| Brawl vs 5 bots | 6-knight free-for-all over 5 rounds (or 3 / 7 / 10). |
| 10 / 20 waves, Endless | Monster waves with a boss every 5th wave. Best runs are saved in the browser. |
| Keeps (online) | Create a keep, share the link (`/?r=CODE`) or let people join from the open keeps list. The host starts the match. 2 knights play a duel (first to 3). 3-6 knights play a free-for-all over 5 rounds. The host can change both lengths between matches. Late arrivals watch and get a seat next match. |

**Who wins a free-for-all:** the last knight standing wins the round. Every round you score one point for each
knight you outlasted, so the round winner gets n-1 points and the first knight out gets 0. After the last round, most
points wins the match, and round wins break ties. In a free-for-all each knight hunts the next surviving knight
around the ring, so nobody gets ganged up on because of where they spawned.

Every round you spend gold on four slots: **weapon, off-hand, armour, aura**. The gold budget grows each round.
After round 1 you also pick one of 3 **blessings** (perks). Knights who lose a round get a little extra gold. After 40
seconds the "server room overheats" and everyone takes growing damage, so fights always end.

## Languages

The LV / EN buttons in the top bar switch everything, including item names, battle text and keep chat notices. The
choice is remembered (same `arcadelv_lang` key as arcade.lv). First-time visitors get Latvian if their browser lists
Latvian, otherwise English. All text lives in `public/js/i18n.js`. English item and monster names come from
`shared/sim.js`, and Latvian ones are in the `LV` table. The server sends chat notices and errors as keys, so each
player reads them in their own language.

## How it fits together

```
server.js         static files, WebSocket, keeps/rooms, match flow
shared/sim.js     items, perks, monsters and the battle simulation (used by server AND browser)
public/js/art.js  all sprites, drawn in code (no image files)
public/js/arena.js  battle playback, effects, sound (WebAudio, synthesized)
public/js/app.js  menus, armoury, solo modes, online client
public/js/i18n.js  English + Latvian text, LV/EN toggle
tools/balance.js  balance report: wave clear rates and item win rates
tools/testclient.js  headless knight for testing keeps
tools/make-banner.js  draws public/kernel-88x31.gif, the 88x31 arcade.lv button (no dependencies)
tools/leaderboard.js  list, add or remove leaderboard entries by hand
```

The sim is deterministic: same seed + same loadouts = same fight on every engine (it only uses `+ - * /`, `sqrt` and
`floor`). For online matches the server picks a seed, simulates the fight to know the result, and sends only the seed
and loadouts. Each browser replays the same fight locally, so very little goes over the wire and the server does
almost no work.

Changing numbers in `shared/sim.js` changes balance. Run `npm run balance` before and after to compare.

### Testing keeps without friends

```
node tools/testclient.js ABCD          # a bot knight joins keep ABCD and plays every round
node tools/testclient.js --host 4      # bot creates a keep and starts once 4 knights are seated
ROUNDS=3 node tools/testclient.js --host 3   # same, but the host sets a 3-round brawl (DUEL=n for duels)
```

Each test knight re-simulates every battle and prints `sync-ok` or `!! DESYNC`.

## Deploy (droplet)

Same setup as the other arcade.lv apps: systemd + nginx + certbot. The example uses `knights.arcade.lv`. Change
`server_name` in the nginx file if you pick another subdomain.

1. Add a DNS A record for `knights.arcade.lv` pointing at the droplet.
2. On the droplet:

```
sudo git clone https://github.com/arcade-lv/kernel-knights.git /srv/kernel-knights
sudo chown -R www-data:www-data /srv/kernel-knights
sudo cp /srv/kernel-knights/deploy/kernel-knights.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now kernel-knights
sudo cp /srv/kernel-knights/deploy/nginx-kernel-knights.conf /etc/nginx/sites-available/kernel-knights
sudo ln -s /etc/nginx/sites-available/kernel-knights /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d knights.arcade.lv
```

3. Check it: `curl -s http://127.0.0.1:3410/health` should print `{"ok":true,...}`.

To update later, run `./deploy/deploy.sh` from `/srv/kernel-knights`. It runs `git pull` and restarts the service,
with no install step. A restart drops matches in progress.

If port 3410 is taken on the droplet, change `PORT` in the service file and `proxy_pass` in the nginx file.
