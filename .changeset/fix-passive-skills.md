---
'@dinorpg/client': patch
---

Improve battle animation pacing by displaying passive skill announcements only once per Dinoz per battle.

- Prevent repeated announcements of passive skills such as Self Control and Stinky Aura.
- Preserve all skill effects, damage, status changes and energy updates.
- Keep active skill and invocation announcements unchanged.
