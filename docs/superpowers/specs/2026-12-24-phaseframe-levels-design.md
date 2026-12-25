# PhaseFrame levels 11-15

**Why:** the ten existing levels run out quickly. Continue the climb after level 10.

**Goals:** five levels appended after "Phaseframe", using the existing rules and controls.

| Level | Idea |
|---|---|
| 11. Afterimage | A breather: two relays, where charging order matters |
| 12. Blind Spot | The final pulse only works with nothing aligned |
| 13. Crossfire | Three pairs aligned from one spot, so distance matters |
| 14. Detour | The obvious first relay leaves you a pulse short |
| 15. Last Light | Finale: four pairs, three relays, four pulses |

**Non-goals:** new mechanics, changes to levels 1-10, reordering (progress is saved by level number).

**Anti-goal:** difficulty from pixel-hunting. No solution view may be smaller than level 5's.

**Constraints:** `check-levels.mjs` must prove each level solvable in exactly its pulse limit.
Each level's stated idea must also be proven, not assumed. Then play all five in the real game.

**Approaches:** append harder levels (chosen: keeps saves valid and the difficulty rising);
insert medium levels (breaks saved progress); generate levels at random (no teaching idea per level).

**Left to the builder:** coordinates, hints, link layout.
