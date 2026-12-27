# DeepFrame: vessel signatures and refits

**Status:** waiting for Jon's approval. Nothing here is built yet.

**Why:** DeepFrame is about listening, but its 8 vessels share 3 sounds, so a player can't get better at
listening. Every game also plays with the same boat, so there is little reason to go again.

**Goals**

- A practised player can tell what a vessel is before the game names it, by ear or by its drawn waveform.
- You can hear a vessel change its mind: it speeds up when it notices you, and floods a tube before it fires.
- After each wave you make one quick, interesting choice about your boat.

**Non-goals:** new vessels, new wave goals, sea conditions, music, front/back 3D sound, a logbook, upgrades that
carry over between games.

**Anti-goals:** a sound you must be able to hear to play; one refit that is always right; a choice screen that
takes longer to read than to decide.

## Part 1: Signatures

| Vessel | Sound | Drawn waveform |
|---|---|---|
| Patrol boat | fast, high buzz | tight, even spikes |
| Destroyer | slow, heavy double thump | tall pairs with a gap |
| Trawler | uneven chug that skips a beat | spikes with one missing |
| Hospital ship | smooth, low hum | gentle, even wave |
| Mini sub | quick, bright flutter | fine, fast ripple |
| Hunter sub | slow, soft swish | faint, wide pulses |
| Whale | wandering song that doesn't repeat for over 20 seconds | long, changing curves |
| Mimic drone | the same kind of song, but one 4-second phrase over and over | the same curve repeating |

- Enemy torpedoes keep their fast whine.
- All signatures are equally loud at the source, before each vessel's own loudness applies. Volume stays a clue to distance.
- **What recognising a vessel gets you:** knowing which sound to aim at first. Torpedoes still need the game's own
  identification, so a good ear saves time but never replaces it.
- **Speeding up:** when a hostile notices you, its engine rises about 25% in pitch and tempo over a second. That is the
  speed increase it already has. It settles again when it loses you.
  Friendlies never do this, so a ping can also show who is hostile. The mimic doesn't change its song.
- **Flooding a tube:** hunters and mimics gurgle for 1.5 seconds before each torpedo. It can always be heard, whatever
  the range, and marks its direction on the ring. The answer to a ping still takes about 2 seconds in total.
- **Depth charges** splash as they enter the water, replacing the current launch sound.
- **Learning them:** click or tap a vessel on the menu's recognition chart to hear it.

## Part 2: Refits

When a wave is cleared the game stops and shows three cards, picked at random from those you haven't fitted. Choose
with 1, 2 or 3, a click or a tap, or skip. Then the usual 5-second break runs and the next wave starts.

| Refit | You gain | It costs |
|---|---|---|
| Quiet propeller | 40% less noise when moving | top speed 30 to 24 |
| Racing screws | top speed 30 to 40 | 30% more noise |
| Towed array | hear 25% better | turn 30% slower |
| Trained ear | identify 30% faster | listening beam 8 to 6 degrees |
| Fifth tube | one more torpedo tube | reload 7 to 8.5 s |
| Fast loaders | reload 7 to 5.5 s | one fewer tube |
| Hot torpedoes | torpedo speed 110 to 140 | lock range down 20% |
| Long-range seekers | lock range up 25% | torpedo speed 110 to 90 |
| Thick hull | one more hull section, fitted intact | top speed down 15% |
| Fast tanks | dive and rise at 18, not 14 | 20% more noise |
| Soft ping | enemies answer a ping from 450, not 650 | contacts stay lit 2.5 s, not 4 |
| Decoy rack | carry 5 decoys, not 3, with 2 more now | ping recharge 6 to 9 s |

- Each refit can be fitted once per game. Effects on the same thing multiply. A cost shown as "7 to 8.5" is that ratio.
- With fewer than three left, the screen shows those. With none left, it is not shown.
- The pause and game over screens list what is fitted.
- Clicks are ignored for the first half second, so a shot fired as the wave ends can't pick a card.
- The numbers are starting points. The difficulty test decides the final ones.

## Approaches

**Making the sounds**

- **Build each signature once, as a loop, when sound starts (chosen).** Every vessel can sound truly different, a loop
  played faster sounds like an engine speeding up, and the drawn waveform comes from the same rhythm.
- Add settings to today's live sound generators: less change, but vessels would remain variations on three sounds.
- Use recordings: most realistic, but adds files and licences, and the game stops being a single file.

**Choosing refits**

- **Three random cards after each wave (chosen).** Quick to read, and every game differs.
- A shop that spends score: more control, but slower, and it encourages buying the same things every time.
- An upgrade tree kept between games: a longer pull, but needs saved progress and makes scores hard to compare.

## How it fits the existing game

- Still one HTML file. Refit rules and flooding go in the `core` block, so they can be tested without a browser.
- Boat figures that are fixed today become part of each game's state. With nothing fitted, they equal today's figures.
- The game waits in the rules, not only on the screen, while a choice is open. Offers use the game's own randomness.
- The refit screen is a state of its own, so releasing a captured mouse there does not pause the game.
- Best scores carry on from the current ones.

## How we'll know it works

- **Rules tests:** each refit changes what it says, for better and worse; three different offers; no repeats; nothing moves
  while choosing; skipping works; every torpedo is preceded by a flood warning, and dodging still works.
- **Signature tests:** no two vessels share a rhythm; the mimic's phrase repeats and the whale's doesn't within 20 seconds.
- **Simulated captains** pick refits at random. All current limits still hold: beginner wave 3 to 9, decent 5 to 16,
  expert 9 or more. If refits make the game too easy, later waves grow faster.
- **Balance:** a decent captain who starts with any one refit averages within 1.5 waves of one who starts with none.
- **Browser checks:** choosing by keyboard, mouse, captured mouse and touch; cards readable on a phone; no console errors.
- **By ear, which only a person can do:** play each vessel from the menu chart, then try to name them with the names
  hidden. If two are often confused, change those two.

## Left to the builder

Exact tones, card layout, wording, and tuning within the limits above.
