---
'@dinorpg/bot': major
'@dinorpg/client': minor
'@dinorpg/core': minor
'@dinorpg/server': minor
---

Release the DinoRPG Discord bot 1.0.0 with persistent support tickets and XP tracking.

- Store tickets, member progression and ticket history in a dedicated PostgreSQL database managed by Prisma.
- Let players submit bugs, suggestions and translation reports in public channels while keeping account requests, player reports, security reports and other requests private.
- Allow staff to assign, prioritize, close and reopen tickets, publish approved public reports to GitHub or link them to existing issues.
- Synchronize issue status and priority, notify players of changes and announce deployments after administrator confirmation.
- Add XP rankings, role synchronization, French, English, Spanish and German translations, and structured logging.

Migration required before starting the new bot. Configure the dedicated bot database, apply its migrations and import the latest xp.json after stopping the previous instance. Configure the GitHub App and signed webhook to enable issue synchronization.
