---
'@dinorpg/server': patch
---

Fix dungeon progression being incorrectly tied to individual Dinoz party leaders.

- Share permanent dungeon discoveries across all Dinoz belonging to the same player account.
- Preserve collected keys, opened doors, defeated guardians, claimed treasures and explored areas when changing party leaders.
- Merge existing dungeon progression records without losing previously discovered content.
- Prevent multiple simultaneous explorations of the same dungeon by a single account.
- Preserve dungeon progression when a Dinoz is deleted.
