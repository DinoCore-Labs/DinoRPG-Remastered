---
'@dinorpg/server': patch
---

Fix equipment consumption and introduce experience rewards in Devourer battles.

- Prevent Golden Napodinos and Bamboo Friends from being consumed during battles.
- Award PvP experience to victorious attackers and defenders.
- Apply existing experience bonuses and level restrictions.
- Prevent experience rewards from uncontested captures.
- Fix duplicate attack point consumption when all defenders are defeated.
- Prevent players from attacking their own defending team.
- Ensure battle results, equipment consumption and rewards are committed atomically.
