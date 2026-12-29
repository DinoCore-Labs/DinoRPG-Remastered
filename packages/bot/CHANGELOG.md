# @dinorpg/bot

## 1.4.0

### Minor Changes

- 939c14b: Open voting automatically for public Discord suggestion tickets. Let staff accept proposals before creating or linking GitHub issues while preserving votes, discussions and subscriptions.

## 1.3.0

### Minor Changes

- 403a55a: Add a multilingual Discord rules panel and require new members to accept the rules before earning XP or receiving a rank.

  Give existing members seven days to accept the rules, notify them once and restore their XP rank on acceptance.

## 1.2.0

### Minor Changes

- 27ee090: Add a localized Discord board for staff-linked GitHub bugs with persistent cards, affected-player counts, optional direct notifications and configurable cleanup after deployment.
- 7016287: Allow up to five optional images in every Discord ticket category. Private attachments stay in their ticket channel.

## 1.1.0

### Minor Changes

- 47f0e71: Allow players to attach up to five optional screenshots to public Discord bug reports. Link the original Discord message in the GitHub issue preview when screenshots are present.

## 1.0.0

### Major Changes

- 2ff6fe5: Release the DinoRPG Discord bot 1.0.0 with persistent support tickets and XP tracking.

  - Store tickets, member progression and ticket history in a dedicated PostgreSQL database managed by Prisma.
  - Let players submit bugs, suggestions and translation reports in public channels while keeping account requests, player reports, security reports and other requests private.
  - Allow staff to assign, prioritize, close and reopen tickets, publish approved public reports to GitHub or link them to existing issues.
  - Synchronize issue status and priority, notify players of changes and announce deployments after administrator confirmation.
  - Add XP rankings, role synchronization, French, English, Spanish and German translations, and structured logging.

  Migration required before starting the new bot. Configure the dedicated bot database, apply its migrations and import the latest xp.json after stopping the previous instance. Configure the GitHub App and signed webhook to enable issue synchronization.

## 0.3.0

### Minor Changes

- b495791: enable bot on server

## 0.2.5

### Patch Changes

- eb40dca: feat atlanteGuard and joveboze dialogs

## 0.2.4

### Patch Changes

- f848067: some fixes

## 0.2.3

### Patch Changes

- 19e315b: chore: update dependencies and dev dependencies

## 0.2.2

### Patch Changes

- ac3fd27: chore: update dependencies

## 0.2.1

### Patch Changes

- 4319096: fix: remove console log

## 0.2.0

### Minor Changes

- 98da614: chore: update dependencies and dev dependencies

## 0.1.1

### Patch Changes

- 449be3b: chore: update dependencies

## 0.1.0

### Minor Changes

- [ab4441c](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/ab4441c): configure bot discord
