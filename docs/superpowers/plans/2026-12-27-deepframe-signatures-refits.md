# DeepFrame Signatures and Refits Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every vessel its own sound and drawn waveform, and offer one of three refits after each wave.

**Architecture:** The rules block (`<script id="core">` in `deepframe.html`) gains per-game boat figures, refits, a tube-flooding stage and one pure `shape` function per vessel. The page turns `shape` into audio loops and drawn waveforms, and shows a refit screen whenever `g.offer` is set.

**Tech Stack:** Plain JavaScript, three.js 0.160.0 from the CDN, Web Audio, Node for tests.

**Spec:** `docs/superpowers/specs/2026-12-27-deepframe-signatures-refits-design.md`

## Global Constraints

- One HTML file. No new dependencies, no build step, no recordings, no changes to the other games.
- Nothing in the rules block may touch the DOM, three.js or `Math.random` directly (use `g.rand`).
- With nothing fitted, every boat figure equals today's.
- Everything a sound tells you is also drawn. The game must work muted and on touch.
- Commit after each task on branch `deepframe`. Do not merge or push.
- Rules tests: `node check-deepframe.mjs rules`. Run the slow captain parts side by side, at most 8 at a time.

## Review Focus

1. Several loud refits together: hearing must never go to zero or below. (Task 1)
2. A key or button held as a wave ends: must not pick a card, and must not stay held afterwards. (Task 6)
3. A hunter sunk or shaken off while flooding a tube: no torpedo follows. (Task 2)
4. Captured mouse: opening the refit screen must not pause the game, and choosing must capture the mouse again. (Task 6)
5. A vessel speeding up mid-sound: no click, and no jump in its drawn waveform. (Task 5)

---

### Task 1: Boat figures and refits

**Files:** Modify `deepframe.html` (rules block); Test `check-deepframe.mjs` (add new names to `API`)

**Interfaces:**
- Produces: `g.boat`, `g.fitted: string[]`, `g.offer: string[] | null`; `BOAT`; `REFITS: { [id]: { name, gain, cost, apply(boat, g) } }`; `fit(g, id): void`; `choose(g, index?): void` (no index skips; does nothing without an offer).

`BOAT = { ahead: 30, noise: 1, turn: .5, hear: 1, scan: 1, cone: 8 * DEG, tubes: 4, reload: 7, fish: 110, reach: 1, hull: 5, dive: 14, answer: 650, light: 4, lures: 3, cool: 6 }`. `newGame` copies it. All rules read these from `g.boat`; the matching fixed constants stay only as its starting values.

| id | apply |
|---|---|
| `quiet` | noise × .6, ahead × .8 |
| `racing` | ahead × 4/3, noise × 1.3 |
| `array` | hear × 1.25, turn × .7 |
| `ear` | scan ÷ .7, cone × .75 |
| `tube` | tubes + 1, reload × 8.5/7; the new tube starts loaded |
| `loaders` | reload × 5.5/7, tubes - 1; `g.tubes` cut to the new limit |
| `hot` | fish × 14/11, reach × .8 |
| `seekers` | reach × 1.25, fish × 9/11 |
| `hull` | hull + 1 and `g.hull` + 1, ahead × .85 |
| `tanks` | dive × 18/14, noise × 1.2 |
| `soft` | answer × 450/650, light × 2.5/4 |
| `rack` | lures + 2 and `g.decoys` + 2, cool × 1.5 |

`noise(g)` becomes `|speed| / 30 * boat.noise`. Steering uses the plain speed fraction `|speed| / boat.ahead`, not noise. Hearing lost to noise is capped at 90%. A traced hunter or mimic fires from `max(boat.answer, its normal firing range)`.

- [ ] **Step 1: Write failing tests**
  - `an unmodified boat has today's figures`: `assert.deepEqual(D.newGame(rng(1)).boat, D.BOAT)`, plus the literal values above.
  - `each refit gives what it says and costs what it says`: for each id, compare `g.boat` with the table to 1e-9.
  - `refits change play, not just numbers`: `array` raises `signal`; `ear` identifies in 70% of the time; `quiet` flat out is noticed from closer than an unmodified boat; `racing` reaches speed 40; `tanks` covers 36 m in 2 s; `tube` refills to 5; `loaders` refills to 3; `rack` holds 5; `hot` torpedoes travel at 140; a `soft` ping leaves contacts lit 2.5 s.
  - `the loudest boat can still hear`: fit `racing` and `tanks`, speed 40: `signal > 0` for a patrol boat at 100.
  - `clearing a wave offers three different refits and the sea waits`: `new Set(g.offer).size === 3`; 5 s of `step` leaves `clock`, `rest`, contact positions and depth unchanged.
  - `choosing fits one, skipping fits none, and neither is offered twice`: a fitted refit never reappears; after 10 are fitted the offer has 2; after 12 `g.offer` is null and the next wave starts by itself.
  - `the same seed gives the same offers`.
- [ ] **Step 2: Run** `node check-deepframe.mjs rules`. Expected: FAIL, `newGame(...).boat` undefined.
- [ ] **Step 3: Implement.** The offer is made in the `clear` branch of `step`; `step` returns at once while `g.offer` is set. The test helper `run` and the captains' `play` skip any offer for now, so old tests still flow. Update tests that read `MOVE.ahead` or `FISH.max` only if the name moved. Point the page's `HULL`, `FISH.max`, `LURE.max`, `PING.cool` and `LISTEN.cone` in `drawHud`/`drawPanels` at `g.boat`, and cap the speed bar at full width.
- [ ] **Step 4: Run** the rules tests. Expected: all pass, old and new.
- [ ] **Step 5: Commit** `Add refit rules to DeepFrame`

### Task 2: Flooding a tube

**Files:** Modify `deepframe.html` (rules block: `spawn`, `alarm`, `relocate`, `think`, ping); Test `check-deepframe.mjs`

**Interfaces:**
- Produces: `FLOOD = 1.5`; `c.flood: number` (seconds left, 0 when idle); event `{ e: 'flood', pos }`.

When a hunter or mimic would launch, it starts flooding instead, and launches when that ends. A ping sets its timer to at most .5 rather than 2, so the answer still comes about 2 s later. Losing you, relocating or sinking cancels it. An unidentified mimic sends no `alert` event, which would give it away.

- [ ] **Step 1: Write failing tests**
  - `every torpedo is preceded by a flood`: over 120 s with a hunter, then a mimic, each `launch` of a torpedo follows a `flood` by 1.5 s ± .05.
  - `a ping is answered in about two seconds`: a hunter at 600 launches between 1.8 and 2.2 s after the ping.
  - `a hunter sunk or shaken off while flooding does not fire`: covers sinking, `alert` becoming false, and relocation.
  - `an unidentified mimic does not give itself away`: no `alert` event unless `known`; `c.alert` still true.
- [ ] **Step 2: Run** the rules tests. Expected: FAIL, no `flood` event.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the rules tests. Expected: all pass, including the existing torpedo-dodging tests.
- [ ] **Step 5: Commit** `Make enemy submarines flood a tube before firing`

### Task 3: The shape of each sound

**Files:** Modify `deepframe.html` (rules block); Test `check-deepframe.mjs`

**Interfaces:**
- Produces: `SIGNS: { [type]: { loop: seconds, beats?: [at, height][], width?, notes?: [at, length, pitch, bend][] } }` for the 8 vessels and `torpedo`; `beat(type, t): 0..1` (strength at time t); `shape(type, t): -1..1` (the drawn curve). Both repeat every `loop` seconds.

| Type | loop | Rhythm |
|---|---|---|
| patrol | .125 | one sharp beat |
| destroyer | 1.1 | beats at 0 and .22, then a gap |
| trawler | 1.32 | beats at 0, .33, .66; the one at .99 is missing |
| hospital | .7 | smooth swell, never below .5 |
| mini | .07 | smooth flutter |
| hunter | 1.25 | one wide, soft pulse |
| torpedo | .042 | smooth whine |
| whale | 24 | 12 notes, no two alike in length and pitch |
| mimic | 4 | the whale's first 3 notes |

- [ ] **Step 1: Write failing tests**
  - `every vessel has its own rhythm`: sample `beat` at 200 Hz for 5 s; for every pair, mean absolute difference > .1.
  - `drawn sounds differ too`: the same check on `shape` over the 1.6 s that the display shows.
  - `a mimic repeats itself and a whale does not`: `shape('mimic', t) === shape('mimic', t + 4)` to 1e-9; no shift from 2 to 20 s maps the whale's first 4 s onto itself with mean difference below .1.
  - `sounds join up where they repeat`: `shape` just before and at `loop` differ by < .05 for smooth types and songs.
- [ ] **Step 2: Run** the rules tests. Expected: FAIL, `shape` undefined.
- [ ] **Step 3: Implement.** For beats, use fast-decaying pulses; for songs, a slow curve whose frequency follows the note's pitch.
- [ ] **Step 4: Run** the rules tests. Expected: all pass.
- [ ] **Step 5: Commit** `Give each DeepFrame vessel its own rhythm`

### Task 4: Difficulty and balance

**Files:** Modify `check-deepframe.mjs` (captains); `deepframe.html` (tuning only)

**Interfaces:**
- Consumes: `choose`, `fit`, `REFITS`.
- Produces: `play(seed, skill, pinging, refits = 'random')`, where `refits` is `'random'`, `'none'` or an id fitted at the start with later offers skipped; test part `balance:<id>`.

- [ ] **Step 1:** Captains choose at random, using a generator separate from the game's. `balance:<id>` plays 60 games with that refit and 60 with none, on the same seeds, and passes if the mean waves differ by at most 1.5.
- [ ] **Step 2: Run** every existing part, then all 12 balance parts. Record the results. Expected: beginner 3 to 9, decent 5 to 16, expert 9 or more, 0 stuck, and no extreme style beats the baseline.
- [ ] **Step 3: Tune if needed.** Overall too easy: raise the endless budget growth (`22 + (n - 8) * 4`). One refit out of line: move its cost first, then its gain. Update the spec's table and Task 1's test with any new number.
- [ ] **Step 4: Run** all parts again. Expected: all pass.
- [ ] **Step 5: Commit** `Balance DeepFrame's refits with simulated captains`

The captains stay still most of the time, so they say little about `quiet`, `racing` and `array`'s turning cost. Report that; don't claim those are balanced.

### Task 5: Hearing and seeing the signatures

**Files:** Modify `deepframe.html` (module script: `WAVE`, `drawWave`, `drawGuide`, `makeKit`, `ambience`, `handle`, `drawHud`)

**Interfaces:**
- Consumes: `SIGNS`, `beat`, `shape`, `c.flood`, event `flood`.
- Produces: `kit.loops[type]: AudioBuffer`; `kit.sample(type)` plays one for 4 s; `phase(c): seconds`, used by every drawn waveform.

- [ ] **Step 1: Write failing browser checks** in the scratchpad's `drive.mjs`: 9 loops exist; their RMS levels are within 10% of each other; an alerted patrol boat's playback rate settles at 1.25 and returns to 1; an alerted mimic's stays at 1; clicking a chart cell starts a sample; `flood` marks the ring while muted.
- [ ] **Step 2: Run** them. Expected: FAIL, `kit.loops` undefined.
- [ ] **Step 3: Implement.**
  - Build each loop once from `beat` and a tone or noise suited to the vessel, then level it. Songs glide a sine through their notes.
  - Each of the 4 voices plays its contact's loop, swapping only while silent. Speed glides over about a second.
  - `phase(c)` advances by `dt * rate`, so drawn waves speed up without jumping. Replace `WAVE` and `T.sig` with `shape`; the swimming motion in `sync` checks for whale and mimic instead.
  - Add `flood` (gurgle) and `splash` sounds. Charges use `splash`. `flood` says `Tube flooding. Torpedo coming!` and marks its bearing on the ring.
  - Chart cells become buttons labelled `Hear <name>`. They work from the keyboard. When sound is off, one says `Sound is off.`
- [ ] **Step 4: Run** the browser checks. Expected: all pass, no console errors. Look at a menu and a play screenshot: all 8 waveforms are clearly different.
- [ ] **Step 5: Commit** `Give each DeepFrame vessel its own sound`

### Task 6: The refit screen

**Files:** Modify `deepframe.html` (HTML, CSS, `menu`, `pause`, `resume`, `gameOver`, key handling, `frame`)

**Interfaces:**
- Consumes: `g.offer`, `g.fitted`, `REFITS`, `choose`.
- Produces: `mode === 'refit'`; elements `#refit`, `#refit .card` (up to 3), `#skip`.

- [ ] **Step 1: Write failing browser checks**: clearing a wave opens the screen with 3 cards; keys 1, 2 and 3, a click and a tap each fit the right card and resume; skip fits none; a click within .5 s does nothing; Space held through the opening neither picks nor fires afterwards; with a captured mouse the game goes to `refit`, not `paused`, and captures again after choosing; P does nothing there; at 390 x 844 and 844 x 390 all cards and skip can be reached and text is at least 12 px.
- [ ] **Step 2: Run** them. Expected: FAIL, `#refit` missing.
- [ ] **Step 3: Implement.** Set `mode = 'refit'` before letting go of the mouse. Title `WAVE <n> CLEAR`, with the bonus and any repair beneath, since the usual message is covered. Each card shows its number, name, gain and cost, with gain and cost told apart by words as well as colour. Skip reads `Keep the boat as it is`. Pause and game over list `Fitted: ...` when there is anything to list.
- [ ] **Step 4: Run** the browser checks. Expected: all pass. Look at desktop, portrait and landscape screenshots.
- [ ] **Step 5: Commit** `Add DeepFrame's refit screen`

## Final checks

- [ ] All rules tests, captain parts and balance parts pass on the final code.
- [ ] Every browser check passes, including those not re-run since surfacing was added: wave 2 muted, tablet layout, overlaps, tab-switch sound, decoys, game over and driving.
- [ ] `node check-seaframe.mjs` passes and `git diff main -- seaframe.html` is empty.
- [ ] Report plainly that nobody has judged the sounds by ear yet, and ask Jon to try naming vessels with their names hidden.
