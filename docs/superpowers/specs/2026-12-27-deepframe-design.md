# DeepFrame

**Why:** SeaFrame, SkyFrame and StarFrame share one loop: see it, identify it, lead it, shoot it.
DeepFrame keeps the engine and changes the loop. You hear before you see, and looking has a price.

**Goals:** a tense, quiet submarine game in one `deepframe.html`, with eight designed waves and then endless ones.

**Approved design**

- **View:** a dark sea from inside the sub. Contacts are sound bearings on a ring around the sights.
- **Listening:** hold your aim on a sound to identify it, slowly and silently. Engines, whale song and propellers sound different.
- **Pinging:** lights up everything for a few seconds, then every hostile that heard it turns toward you.
- **Weapons:** a few slow-loading homing torpedoes, plus decoys that pull enemy torpedoes away.
- **Depth:** deep to hide, shallow to hear and shoot better. Destroyers drop depth charges.
- **Friendlies:** whales and civilian ships, three strikes.
- **Driving** (added at Jon's request during the build): ahead, astern and steering. Speed is loud: it
  drowns out faint sounds and lets enemies notice you from further away, so you stop to listen.
- **Seeing** (added at Jon's request): an identified vessel stays visible, fainter while you can't hear it.
- **Surfacing** (added at Jon's request): see ships by eye and reload twice as fast, but every ship in sight
  spots you and shoots. A second press at 40 m surfaces; diving escapes. No stopping in between.

**Details filled in by Claude (open to change)**

- You dodge depth charges by changing depth or course.
- Hostiles that haven't heard you patrol inward and can still notice you up close. Staying deep loses them again.
- Quiet hunter subs can barely be heard at range, so sometimes you have to ping.
- A mimic drone sings like a whale until identified, taking the rogue whale's place.
- Each sound also has a drawn waveform, so the game works with the sound off.

**Non-goals:** a map or places to go, changes to the other games, shared code files, saved games beyond best score.

**Anti-goals:** pinging constantly, or never pinging, being the best way to play. Losing to something you had no chance to notice.

**Constraints:** one HTML file, with three.js 0.160.0 from the CDN as the only dependency. Rules sit in a
`<script id="core">` block with no rendering, so `check-deepframe.mjs` can test them.

**Approaches**

- Copy SeaFrame's structure and write new rules (chosen: matches the sibling games and leaves them untouched).
- Move shared code into a common file (less repetition, but the games stop being single files).
- Add a submarine mode to SeaFrame (least code, but two rule sets tangled in one game).

**Left to the builder:** models, colours, exact sounds, and tuning within the difficulty test's bounds.
