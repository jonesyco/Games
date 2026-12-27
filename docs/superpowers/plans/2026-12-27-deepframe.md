# DeepFrame Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A submarine game where you hunt by sound, and every ping gives you away.

**Architecture:** `deepframe.html` follows `seaframe.html`: a pure rules block (`<script id="core">`), then a module script for rendering, sound, input and HUD. The page only calls `newGame` and `step`, reads the game state, and drains `g.events`. `check-deepframe.mjs` extracts and tests the rules block.

**Tech Stack:** Plain JavaScript, three.js 0.160.0 from the CDN, Web Audio, Node for tests.

**Spec:** `docs/superpowers/specs/2026-12-27-deepframe-design.md`

## Global Constraints

- One HTML file. No new dependencies, no build step, no changes to the other games.
- Nothing in the rules block may touch the DOM, three.js or `Math.random` directly (use `g.rand`).
- `localStorage` keys start with `deepframe.` and access is wrapped in try/catch, as SeaFrame's `store` does.
- Coordinates as in SeaFrame: bow towards -z, surface at y = 0. The player is at `[0, g.depth, 0]`.
- Work on branch `deepframe`.

## Review Focus

1. Firing with no lock, an empty tube or no decoys: a clear message, never a wasted shot. (Task 2)
2. A contact directly overhead, where bearing is undefined: no NaN anywhere. (Task 1)
3. The last hostile staying silent and distant: it must keep closing in, so a wave can always end. (Task 3)
4. Playing muted or on a touchscreen: every contact can still be told apart and every control reached. (Task 4)
5. Losing focus mid-game: pauses, releases held keys, silences loops. (Task 4)

## Starting values

Tune only if Task 3's difficulty test fails, and update this table if so.

| Type | hostile | loud | speed | hp | r | pts | signature |
|---|---|---|---|---|---|---|---|
| patrol (Patrol boat) | yes | 1 | 40 | 1 | 14 | 150 | engine |
| destroyer (Destroyer) | yes | 1 | 28 | 2 | 30 | 600 | engine |
| mini (Mini sub) | yes | .7 | 50 | 1 | 10 | 250 | screw |
| hunter (Hunter sub) | yes | .3 | 20 | 1 | 17 | 500 | screw |
| mimic (Mimic drone) | yes | .8 | 24 | 1 | 22 | 1000 | song |
| torpedo (Torpedo) | yes | 1 | 56 | 1 | 10 | 0 | screw |
| charge (Depth charge) | yes | 1 | 14 | 1 | 10 | 0 | none |
| whale (Whale) | no | .8 | 22 | 1 | 22 | 0 | song |
| trawler (Trawler) | no | .9 | 18 | 1 | 14 | 0 | engine |
| hospital (Hospital ship) | no | 1 | 20 | 1 | 30 | 0 | engine |

- **Depth:** -40 (shallow) to -180 (deep), 14 units/s, start -90. Let `k` run from 0 at shallow to 1 at deep.
- **Driving:** 30 units/s ahead, 12 astern, gaining 8 a second; turns at .2 to .5 rad/s, faster with speed. Flat out halves hearing and adds 200 to the range at which you are noticed. A hostile left 1200 behind resumes its search 900 away. The player stays at the origin and the sea moves.
- **Surface:** ships seen to 900, reload doubled, hearing halved. Ships notice you at 1000 and fire within 650, every 7 s (destroyers 5 s). Shells fly 4 s to where you will be, blast 22, and miss anything deeper than 15.
- **Hearing:** `signal = loud * (1 - .4k) / (1 + (d / 450)^2)`, heard at .15 or more. Identifying at full signal takes 2.5 s, within 8° of bearing; three times faster while lit.
- **Ping:** range 1000, lights contacts for 4 s, 6 s cooldown, alerts every hostile in range. Hunters and mimics within 650 answer with a torpedo about 2 s later.
- **Being noticed:** within `380 - 170k` units. An alerted hostile gives up after 8 s with you below -110 and more than 250 away. Hostiles move at 1.25 times their speed once alerted, .7 while searching.
- **Torpedoes:** 4 tubes, start full, 7 s reload, speed 110, damage 1, life 10 s. Lock needs an identified hostile, heard or lit, within 25° and `750 - 300k` units.
- **Decoys:** start 2, maximum 3, one more per cleared wave, live 10 s, attract torpedoes within 500.
- **Enemy torpedoes:** follow your depth at only 6 units/s and never turn back, so changing depth early slips them. Hunters and mimics fire every 18 s; hunters circle at 400.
- **Depth charges:** set to your depth when dropped, blast 24. **Hull:** 5 sections. **Strikes:** 3, costing 500 points each.

---

### Task 1: Listening, pinging and depth

**Files:** Create `deepframe.html` (rules block in a minimal page), `check-deepframe.mjs`.

**Interfaces, produced:**
- `newGame(rand) -> g` with `{ depth, yaw, hull, strikes, tubes, decoys, wave, score, streak, pingCool, contacts, fish, lures, events, focus, seek, over, resting, rest, queue, stats }`
- `spawn(g, type, at?) -> c` with `{ id, type, T, pos, prev, vel, hp, known, scan, lit, alert, gone }`
- `step(g, dt, input)`, where input is `{ yaw, pitch, dive: -1|0|1, ping, fire, decoy }`; `dive: 1` goes deeper
- `signal(g, c) -> number`, `heard(g, c) -> boolean`, `offBearing(g, c, yaw) -> radians`
- Constants `TYPES`, `FISH`, `LURE`, `PING`, `SHALLOW`, `DEEP`. Events are `{ e: name, pos?, ... }`: here `ping`, `id`, `alert`.
- Vector helpers copied unchanged from SeaFrame's rules block.

- [ ] **Step 1: Write failing tests** in `check-deepframe.mjs`, reusing SeaFrame's loader, `rng` and `test` helpers:
  - `shallow hears further than deep`: the same destroyer at 700 has a higher `signal` at -40 than at -180.
  - `aiming at a sound identifies it silently`: a patrol boat at 400 becomes `known`; `alert` is still false.
  - `aiming away identifies nothing`: facing 90° off for 10 s leaves `scan === 0`.
  - `a hunter at 700 is silent until pinged`: `heard` is false; after a ping `lit > 0`, falling to 0 after 4 s.
  - `a ping alerts hostiles and turns them toward you`: `alert` is true, and distance has shrunk 5 s later.
  - `a ping never alerts friendlies`, and `a second ping inside 6 s does nothing`.
  - `hiding deep shakes them off`: at -180 with an alerted hostile held at 400, `alert` is false after 9 s.
  - `depth stays within limits`: 30 s of `dive` each way ends at exactly -180 and -40.
  - `a contact directly overhead is safe`: spawned at `[0, 0, 0]`, all state stays finite for 5 s.
- [ ] **Step 2:** Run `node check-deepframe.mjs`. Expected: fails, no rules block.
- [ ] **Step 3:** Implement the interface with the starting values. Hostiles not alerted patrol inward on a weaving course; friendlies pass at 190 to 350 units and leave.
- [ ] **Step 4:** Run again. Expected: every line `ok`.
- [ ] **Step 5:** Commit: `Add DeepFrame's sonar rules`.

### Task 2: Weapons and attacks

**Files:** Modify `deepframe.html` (rules block), `check-deepframe.mjs`.

**Interfaces:** consumes Task 1. Produces `lockFor(g, look) -> c | null`, also stored in `g.seek`, and events `fish`, `nolock`, `empty`, `loaded`, `decoy`, `nodecoy`, `launch { what }`, `hit`, `kill { friendly, name }`, `impact`.

Attacks: patrol boats and destroyers pass overhead and drop charges (1 and 3 at a time); the destroyer also pings every 10 s, which alerts all hostiles if you are above -110. Hunters circle at 450 and mimics at 350, firing torpedoes once alerted. Mini subs ram.

- [ ] **Step 1: Write failing tests:**
  - `a locked torpedo sinks a patrol boat`: `stats.kills === 1`.
  - `no lock on friendlies or unidentified contacts`: `g.seek === null` for each.
  - `firing without a lock keeps the torpedo`: `tubes` is unchanged, with event `nolock`.
  - `empty tubes and no decoys say so`: events `empty` and `nodecoy`; counts never go below 0.
  - `tubes reload to four and stop`.
  - `a decoy draws a torpedo away`: with a decoy the hull is intact after 20 s; without one, it is hit.
  - `changing depth dodges a depth charge`: diving from -90 as it drops saves the hull; staying put does not.
  - `a charge can be dodged even from the shallowest depth`: the same test, starting at -40.
  - `every hostile type can damage the hull`: each alerted type, 90 s undefended.
  - `a friendly caught by a torpedo is a strike, and three end the game`: a torpedo hits any vessel in its path, including a whale between you and the target.
- [ ] **Step 2:** Run. Expected: the new tests fail.
- [ ] **Step 3:** Implement. Keep SeaFrame's `solve`, `steer` and `segDist` for homing and hit tests.
- [ ] **Step 4:** Run. Expected: every line `ok`.
- [ ] **Step 5:** Commit: `Add DeepFrame's weapons and enemy attacks`.

### Task 3: Waves and difficulty

**Files:** Modify `deepframe.html` (rules block), `check-deepframe.mjs`.

**Interfaces:** produces `waveSpec(n, rand) -> { brief, queue: [{ type, at }] }` and events `wave`, `clear { bonus, repaired }`. Scoring, streak multiplier, 5 s break and hull repair work as in SeaFrame.

| Wave | Brief | Units |
|---|---|---|
| 1 | Engines ahead. Aim at a sound and hold still to identify it, then fire. | patrol 3 |
| 2 | Not every engine is an enemy. Listen before you shoot. | patrol 4, trawler 1 |
| 3 | Mini subs. They ram, so take them early. | mini 3, patrol 2, whale 1 |
| 4 | Something quiet is out there. You may have to ping. | hunter 1, patrol 3, whale 1 |
| 5 | Destroyer. When the charges drop, change depth. | destroyer 1, patrol 2, mini 2, hospital 1 |
| 6 | Hunter pack. Save your decoys for their torpedoes. | hunter 3, mini 2, trawler 1 |
| 7 | One of these whales is not a whale. | mimic 1, whale 2, mini 3, hunter 1 |
| 8 | They all know you are down here somewhere. | destroyer 2, hunter 2, mini 2, patrol 2, hospital 1, whale 1 |

From wave 9, spend a budget of `22 + (n - 8) * 4` at random: patrol 1.5, mini 2, hunter 3.5, mimic 3, destroyer 5.

- [ ] **Step 1: Write failing tests:**
  - `waves contain exactly what the table says`, for all eight.
  - `an ignored wave still ends the game`: idle play reaches `g.over` within 900 s.
  - `the last hostile always closes in`: each threat type alone gets within 500 units inside 90 s, unalerted.
  - Simulated captains, 30 games each, adapted from SeaFrame's `play`. Median wave: beginner 3 to 9, decent 5 to 16, expert 9 or more. No game is stuck.
  - `neither extreme wins`: for the decent captain, pinging when no hostile is heard reaches at least the median wave of both always pinging and never pinging.
- [ ] **Step 2:** Run. Expected: the new tests fail.
- [ ] **Step 3:** Implement waves and scoring, then tune the starting values until the bounds hold. Don't widen the bounds.
- [ ] **Step 4:** Run. Expected: every line `ok`, exit code 0.
- [ ] **Step 5:** Commit: `Add DeepFrame's waves and difficulty test`.

### Task 4: The playable page

**Files:** Modify `deepframe.html` (everything outside the rules block).

**Interfaces:** consumes the rules API above. `#debug` in the URL exposes `window.debug` as SeaFrame does.

- [ ] **Step 1: Scene.** Near-black water with drifting specks, a faint surface overhead and SeaFrame's wireframe model style. A contact is drawn only while `lit > 0` or within 120 units, fading as `lit` runs out. A dark viewport frame suggests the hull. A ping is an expanding ring of light.
- [ ] **Step 2: HUD.** A ring around the sights with ahead at the top. Each heard contact is a mark at its relative bearing: brighter when louder, amber when unknown, red hostile, blue friendly. The focused contact shows its waveform (engine: steady pulses; screw: fast ripple; song: slow curve) and scan progress. Mark the locked target. Show a depth gauge, hull, tubes, decoys, ping cooldown, strikes, score and wave, with a warning when any hostile is alerted. No radar, since it would give away what you should hear.
- [ ] **Step 3: Controls.**

| Action | Mouse and keyboard | Touch |
|---|---|---|
| Aim | drag or captured mouse, left/right/up/down arrows | drag |
| Torpedo | Space, or click when captured | TORPEDO |
| Ping | right-click or E | PING |
| Decoy | F | DECOY |
| Drive | W ahead, S astern, A and D steer (the view turns too) | AHEAD, ASTERN, LEFT, RIGHT (held) |
| Depth | Q up, Z down, Q again at 40 to surface | RISE, DIVE (held), RISE again to surface |
| Pause | P | loses focus |

- [ ] **Step 4: Sound.** Reuse `makeKit`. Loops for the loudest four contacts by signature, panned by bearing and louder when aimed at; a hull hum; one-shots for every event. All loops go silent when paused or muted.
- [ ] **Step 5: Menu.** Title, premise, controls, and a recognition chart giving each contact's name, picture and signature.
- [ ] **Step 6: Check in a real browser**, with a screenshot of each: menu, listening, ping, attack, game over. Play wave 1 with real input. Confirm that there are no console errors, Alt-Tab pauses with no key stuck, wave 2 is playable muted, and the touch buttons work at 390 x 844.
- [ ] **Step 7:** Run `node check-deepframe.mjs` and `node check-seaframe.mjs`. Expected: all `ok`.
- [ ] **Step 8:** Commit: `Add DeepFrame`.
