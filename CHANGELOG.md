# 📦 Global CHANGELOG

## 🔹 Core

## 0.51.1

### Patch Changes

- b3a5030: Credit newly earned Demon Tickets directly to player wallets.

  - Update Monster Hunt milestone and ranking rewards.
  - Support legacy reward configurations.
  - Update reward notifications and refresh wallet balances after battles.
  - Preserve existing Demon Ticket inventory items pending migration.

- c2284f0: Rebalance dungeon gold distribution to ensure fair rewards for all players.

  - Guarantee a permanent base reward for each gold pile.
  - Introduce a variable bonus based on the remaining shared gold reserve.
  - Prevent early explorers from disproportionately depleting dungeon reserves.
  - Preserve meaningful rewards even when the shared reserve is exhausted.

- 7f236d9: Fix an identifier conflict that caused some Dinoz to incorrectly display the TID Champion status due to legacy swamp status records.
- 2912f6e: Remove the legacy Demon Ticket inventory item and its obsolete translations following the migration to wallet currency.

## 0.51.0

### Minor Changes

- 806c69a: Add Santa's elves to Dinoland from December 1 to 25. Each day, players can find a hidden elf and claim one gift per account. Dialogues are available in French, English, Spanish, and German.

## 0.50.0

### Minor Changes

- 2ff6fe5: Release the DinoRPG Discord bot 1.0.0 with persistent support tickets and XP tracking.

  - Store tickets, member progression and ticket history in a dedicated PostgreSQL database managed by Prisma.
  - Let players submit bugs, suggestions and translation reports in public channels while keeping account requests, player reports, security reports and other requests private.
  - Allow staff to assign, prioritize, close and reopen tickets, publish approved public reports to GitHub or link them to existing issues.
  - Synchronize issue status and priority, notify players of changes and announce deployments after administrator confirmation.
  - Add XP rankings, role synchronization, French, English, Spanish and German translations, and structured logging.

  Migration required before starting the new bot. Configure the dedicated bot database, apply its migrations and import the latest xp.json after stopping the previous instance. Configure the GitHub App and signed webhook to enable issue synchronization.

## 0.49.0

### Minor Changes

- 64e1307: - Added the Demon Shop, Demon Dinoz and Demon Tickets.
  - Unlocked the Katatombs and the Demon Scroll.
  - Added a Resources menu.
  - Improved dungeon navigation, keyboard controls and daily action management.
  - Enabled Dinoz level-ups during dungeon exploration.
  - Fixed various UI issues and updated FR, EN, ES and DE translations.

## 0.48.0

### Minor Changes

- 765ad64: Add clan treasure ingredient requests with permission-based approval, secure inventory transfers, and accepted or refused requests recorded in the clan history.

## 0.47.0

### Minor Changes

- d9776a0: ### Account Security & Password Recovery

  - Added optional email association, verification, modification and removal for all account roles.
  - Implemented secure password recovery with single-use, time-limited and hashed tokens.
  - Added a dedicated account security modal to the account settings.
  - Implemented multilingual transactional emails and security notifications.
  - Strengthened password requirements and automatic session invalidation.
  - Added rate limiting, abuse prevention and automatic cleanup of expired security tokens.
  - Updated multilingual legal notices to reflect GDPR requirements and email processing.
  - Extended automated test coverage for account security and password recovery.

## 0.46.0

### Minor Changes

- 4a118c9: Add the Dinoland Clinic scenario and collaborative clan actions system.

  ### Highlights
  - Introduce collaborative clan construction projects, with shared progress, action contributions, and completion tracking.
  - Add the Dinoland Clinic construction project, requiring 600 clan actions to unlock its services.
  - Implement Anna Tomie's storyline, dialogues, and seven clinic missions.
  - Add free Dinoz healing with a one-hour treatment duration and a 20-hour cooldown per player.
  - Introduce cosmetic surgery with randomized visual changes, a one-hour duration, and a 30-day cooldown per Dinoz.
  - Persist clinic treatments, surgeries, and clan construction progress using Prisma.
  - Add clinic countdowns, interface improvements, and translations in French, English, Spanish, and German.
  - Improve Dinoz group handling, gameplay protections, and concurrent action safety.
  - Add unit and integration tests covering clinic services, missions, clan contributions, and progression.

## 0.45.1

### Patch Changes

- f9f4991: Restore `utime()` as a player-specific hourly roll for dialog availability.

  Yakuzi appearances and Kabuki egg offers now use these hourly windows rather than accumulated presence days.

  Existing `time()` gates remain unchanged.

## 0.45.0

### Minor Changes

- 44abb79: ### Added

  - Implemented the complete **Kabuki Aura questline**, faithfully based on the original Motion Twin scenario.
  - Added Yakuzi and Professor Igor's dialogues, quests, ingredient deliveries, and progression requirements.
  - Introduced scripted encounters, including Yakuzi's Kabuki reinforcements and Igor's final battle on Totem Island.
  - Added the Kabuki Aura collection reward and Kabuki Egg acquisition system.
  - Restored original character abilities, combat reinforcements, and multilingual dialogue support.

  ### Fixed
  - Fixed grouped Dinoz participation in scripted battles.
  - Fixed reinforcement and Yakuzi clone synchronization during combat animations.
  - Fixed Dinoz state refresh after getting lost on the way to Totem Island.
  - Prevented duplicate rewards and unintended scenario progression.

  ### Tests
  - Added integration tests covering quest progression, ingredient requirements, dialogue interactions, combat outcomes, rewards, and retry scenarios.

## 0.44.0

### Minor Changes

- 1451729: ### Motion Twin Dungeons

  - Introduced all 6 original Motion Twin dungeons and their 11 maps.
  - Implemented the dungeon exploration engine with movement, stairs, fog of war, and original environment rendering.
  - Added support for doors, keys, guardians, treasures, and scenario events.
  - Integrated dungeon encounters with the existing combat engine.
  - Implemented Irma's Potions, healing zones, and party defeat handling.
  - Added persistent dungeon progression, including discovered areas, collected items, opened doors, and stage transitions.
  - Introduced the dungeon interface with support for French, English, Spanish, and German.
  - Expanded automated test coverage for dungeon exploration, interactions, persistence, and combat lifecycle.

## 0.43.0

### Minor Changes

- 033fce5: Add the Monster Hunt event system with configurable editions, Dark World monster invasions, scoring and personal rewards, final ranking rewards, live rankings, lifecycle news, and admin management.

## 0.42.0

### Minor Changes

- 1f2b1dd: Add the new game event system with dynamic event scheduling, event editions, rankings archives, Easter event support, and event-specific themes.

## 0.41.0

### Minor Changes

- f2bf7f0: Forum V2

  - Added message quoting.
  - Added read and unread topic tracking with navigation to the first unread message.
  - Added topic subscriptions and notifications for new replies.
  - Added a notification indicator to the top bar.
  - Added forum message reporting.
  - Added soft deletion for forum messages.
  - Added restoration of messages deleted by moderators.
  - Added moderation action history.
  - Added tracking for topic pinning, unpinning, closing, and reopening.
  - Improved permissions and safeguards around deleted messages.

## 0.40.0

### Minor Changes

- 2311934: Add the forum system with topics, messages, moderation, favorites, search, multilingual support, pagination, staff badges and forum rules.

## 0.39.0

### Minor Changes

- 10f926e: Add the complete onboarding flow for new Dinoz Masters.

  - Add a persistent tutorial system made of multiple objectives introducing new players to the main DinoRPG mechanics.
  - Add server-side validation and rewards for each tutorial step.
  - Add contextual movement restrictions during the first tutorial objectives to guide players through the intended path.
  - Add contextual helper bubbles in the interface to highlight important actions.
  - Add automatic tutorial refresh after movement, dialogs, missions, purchases, healing, and selected page visits.
  - Add the **Taurus the Magnificent** introduction scenario with Bao Bob.
  - Add the scripted introduction flow through Port of Prayer, Waikiki Island, Sticky Swamp, and Mutant Falls.
  - Add Dark Moueffe, Dark Pigmou, and Dark Winks encounters, as well as the Taurus boss fight.
  - Add Bao Bob as an ally during introduction fights.
  - Add Taurus to the player's collection after completing the final encounter.
  - Extend the dialog engine to support grouped fights with allies.
  - Improve post-fight dialog continuation so scenario progression can be saved immediately without allowing fights to be replayed.
  - Add dialog effects for group movement and tutorial state refresh.
  - Restore the full Guide Michel dialog tree and progression advice.
  - Add the three Guide Michel tutorial missions:
    - **Bucolic Discovery**
    - **Dangerous Battle**
    - **Reaching New Heights**
  - Add the original objectives, requirements, and rewards for these missions.
  - Add access to Guide Michel missions directly from his dialog.
  - Add and update the French localization required for the tutorial, introduction scenario, Guide Michel, and his tutorial missions.

## 0.38.0

### Minor Changes

- 0cedaed: Add dynamic multilingual roadmap management.

  - Store roadmap titles and items in the database for FR, EN, ES and DE.
  - Add public and admin roadmap API endpoints.
  - Add a roadmap management page to the admin panel.
  - Allow administrators to edit and reorder roadmap entries and items.
  - Add automatic support for all available `small_*` roadmap icons.
  - Replace static roadmap translations with database-managed content.
  - Improve the roadmap admin interface with reusable DinoRPG UI components.

## 0.37.0

### Minor Changes

- 85774a8: Introduce the Dojo and Inter-Dojo Tournament (TID) system.

  ### Dojo
  - Add the new Dojo interface and related player actions.
  - Add Dojo challenges, rankings and fight history.
  - Add Dinoz selection and team management.
  - Add fight recap, replay and sharing features.

  ### Inter-Dojo Tournament
  - Add the complete TID tournament lifecycle with qualification, pool and final phases.
  - Add tournament team registration and selection.
  - Add configurable tournament rules, including level limits and item restrictions.
  - Add tournament brackets, match scheduling and history.
  - Add qualification and tournament reward distribution.
  - Add tournament announcements and player notifications.
  - Add automatic scheduling for tournament progression and Dojo challenge resets.

## 0.36.0

### Minor Changes

- 19a55de: Add the Rocky Request Office NPC and its new desert mission chain.

## 0.35.0

### Minor Changes

- 36bb1dc: Add Jerome K and his Warp Street trading storyline, including the Bamboo Friend exchange and Treasure Ticket reward.

## 0.34.0

### Minor Changes

- 56e0270: Implement the complete Magnetite scenario, including its dialogs, scripted battles, progression, rewards, and special movement events.

  Add the Dark Goupignon ambush, the final Citadel battle with Team-W reinforcements, the lethal unprotected Syphon crossing, the Negative Magnetite Shard reward, and the Strange Ranger epilogue.

## 0.33.0

### Minor Changes

- c8ee30b: Add the Devourer system with PvP encounters, contextual actions, control transfer, and scheduled daily rewards.

## 0.32.0

### Minor Changes

- 4024eb2: Add a complete moderation system for players, Dinoz, and clans.

  - Allow players to report users, Dinoz, and clans.
  - Add a moderation dashboard for reviewing and resolving reports.
  - Add temporary and permanent user sanctions with ban and mute reasons.
  - Prevent muted users from sending private messages.
  - Add clan moderation tools for editing clans, removing members, and deleting clans.
  - Separate moderator privileges from administrator-only tools.
  - Add audit logs for moderation and clan management actions.

## 0.31.0

### Minor Changes

- 5930641: Add the Dinoz concentration system and access to the Dark World.

  Dinoz can now speak with Bao Bob to start concentrating. Seven eligible Dinoz belonging to the same player or members of the same clan are required to open the portal.

  Concentration can be cancelled before the portal opens. Once all seven Dinoz are concentrated, they can individually enter the portal and travel to the Dark World.

  Dinoz possessing the Sylvenoire Key cannot participate in a new concentration.

## 0.30.0

### Minor Changes

- 81d6967: Add a maintenance mode with a Vue maintenance page, admin toggle, API blocking, and Caddy fallback support during deployments.

## 0.29.0

### Minor Changes

- 54f5cd6: Add the game rules system and mandatory acceptance flow.

  - Add a dedicated page displaying the full game rules with section-based navigation.
  - Add the complete game rules content to the i18n translation files.
  - Add a link to the game rules in the footer.
  - Require players to accept the game rules when creating an account.
  - Store the accepted rules version and acceptance date in the database.
  - Require players to accept the rules again when a new version is published.
  - Restrict access to game features until the current rules version has been accepted.
  - Add an API endpoint for accepting the current game rules version.
  - Add the shared types and constants required to manage game rules versions.

## 0.28.0

### Minor Changes

- e064715: Add new clan management and forum features.

  - Add clan forum pages, routes, services, validation, and shared types.
  - Allow clan leaders to rename their clan and transfer leadership from the clan settings page.
  - Improve clan permission management and prevent members from modifying their own rights.
  - Add the required clan translations and improve clan list pagination.
  - Fix line breaks in private messages.

## 0.27.0

### Minor Changes

- d7322ee: Add the clan system to the project.

  This introduces the first version of clans, including shared clan models, server-side clan management, and client pages for creating, editing and displaying clan content. The feature also adds clan page management, public/private page handling, improved clan creation UI, and the related translations.

## 0.26.0

### Minor Changes

- d4e5e74: Add the Dinoland Bank savings feature.

  Players can now deposit gold into savings plans with different durations and interest rates. Savings are locked for 7, 14, 21, or 30 days, then can be claimed once available to recover the initial deposit plus interest.

  The feature includes shared savings constants and response types, backend validation and API endpoints, gold wallet updates, savings creation and claiming logic, and a new savings tab in the Bank of Dinoland UI.

  Savings deposits are capped at 1,000,000 gold per deposit.

## 0.25.0

### Minor Changes

- f176621: Add the Dinoland Bank treasury ticket exchange feature.

  The bank now exposes a daily exchange rate for converting treasury tickets into gold. The exchange rate is randomly generated between 0.9 and 1.2, stored server-side, and refreshed daily through the scheduler.

  Players can access the Bank of Dinoland from the side menus, view the current exchange rate, choose how many treasury tickets to convert, preview the gold reward, and complete the conversion. The player wallet is updated immediately after a successful exchange.

## 0.24.0

### Minor Changes

- c6e5d18: Add discovered skills progression and PAC epic reward unlock.

  Players now progressively discover skills when a Dinoz learns a new skill during level up, or when they claim a market Dinoz that already owns skills. The discovered skills are stored on the user profile and exposed through the user session payload.

  The PAC epic reward and scenario are now unlocked automatically when the first skill is discovered. PAC grants access to the new skills page, where discovered skills are displayed as elemental skill trees with unknown skills hidden until discovered.

  Also sync discovered skills and PAC reward state on the client after level up and market claim actions.

## 0.23.0

### Minor Changes

- 91b2e99: add elmaster dialog and missions

## 0.22.0

### Minor Changes

- 0a3de64: Add complete game log tracking, admin log management, and log analytics charts.

  ### Backend
  - Added missing logs for gameplay events, missions, market actions, and admin actions.
  - Added audit logs for sensitive actions performed from the admin panel.
  - Added dedicated admin logs for updates on users, Dinoz, missions, scenarios, inventories, currencies, rewards, statuses, and skills.
  - Added support for hourly and daily log aggregations.
  - Added aggregated values for logs such as gold won/lost, XP earned, and HP lost.

  ### Frontend
  - Added a dedicated Admin logs page.
  - Added filters by type, retention, user, Dinoz, admin actor, and period.
  - Added detailed metadata display for logs.
  - Added charts to visualize logs by day or by hour depending on the selected period.
  - Added min/max value highlighting in log charts.
  - Reused existing UI components: `DZTable`, `DZInput`, `DZButton`, and `DZSelect`.

  ### Core
  - Added shared types required to read and display admin logs on the client.

## 0.21.0

### Minor Changes

- ab866ae: add madame X (dialogs and missions) + double skills

## 0.20.0

### Minor Changes

- b055010: Add the Forcebrut tournament system.
  - Add shared Forcebrut tournament types and opponent data.
  - Add the tournament organizer dialog to unlock tournament access.
  - Add backend routes and services for Forcebrut opponents and fights.
  - Add admin tools to create and manage tournament opponents.
  - Add Prisma seed support for Forcebrut tournament opponents.
  - Add the Forcebrut tournament frontend page and combat flow.
  - Consume an Irma potion when launching a tournament fight.
  - Show the last defeated opponent when all available tournament opponents are completed.
  - Add translated Forcebrut tournament error messages.

## 0.19.0

### Minor Changes

- 9553d7a: Add the Breeder Market system.

  This update introduces the first version of the Breeder Market, allowing players to create, browse, bid on, cancel, and claim market offers.

  ### Backend
  - Added market offer database models for offers, offer items, bids, and offer statuses.
  - Added market API routes for listing, creating, bidding, cancelling, and claiming offers.
  - Added scheduled market offer expiration using the existing server job system.
  - Added inventory, Dinoz ownership, capacity, wallet, and ranking safeguards.
  - Added support for selling Dinoz, items, and ingredients through market offers.
  - Added automatic gold transfer to sellers when an offer ends with a winning bid.

  ### Frontend
  - Added the Breeder Market page.
  - Added offer listing, transaction, selling, and history views.
  - Added offer details with Dinoz stats, skills, statuses, items, ingredients, seller, timer, and bid information.
  - Added Treasure Ticket bidding support.
  - Added silent market refresh to avoid global loading flicker while keeping offer timers updated.
  - Added Dinoz selling state handling and disclaimer in Dinoz actions.

  ### Core
  - Added shared market types and utilities used by the frontend and backend.

## 0.18.1

### Patch Changes

- a36a9ac: Refactor frontend HTTP layer by adding typed API helpers and migrating services to use direct response unwrapping.

  This simplifies service calls, improves response typing, removes repeated Axios `.then/.catch` boilerplate, and supports silent background requests for endpoints such as version checks.

## 0.18.0

### Minor Changes

- 67f00da: Add player scenario progression support and introduce the first Starquest scenario.

  This update adds the foundations for scenario-driven gameplay, including player scenario progression, scenario conditions in dialogs and actions, and quest-specific scenario rewards.

  It also introduces the first playable scenario, Starquest, with dedicated dialogs, item-based triggers, dig/resurrection progression steps, localized scenario texts, and frontend feedback for scenario rewards.

## 0.17.0

### Minor Changes

- a51a2f0: Add PDA-based Dinoz order management.

  Implemented the Manage Dinoz page unlocked by the PDA epic reward, allowing players to reorder their Dinoz from the side menus.

  Added core return types and improved Dinoz ordering so active and frozen Dinoz keep their own sorted order while preserving follower placement after leaders.

  Added PDA-protected server endpoints to fetch manageable Dinoz and update their order safely.

  Added client service methods, route registration, PDA access checks through the user store, and updated Dinoz lists to reflect the custom order across the account and active Dinoz navigation.

## 0.16.1

### Patch Changes

- 3c8c010: add Merguez seller

## 0.16.0

### Minor Changes

- 5de4019: Add Skully dialog and mission flow.

  Implemented Skully content with its mission chain, mission-specific actions, fight interactions, money/item usage steps, and localized mission/dialog texts.

  Improved mission interaction handling so Dinoz actions can correctly start and complete Skully mission goals, including `FIGHT_ACTION`, `USE_ITEM`, and `USE_MONEY` steps.

  Also hardened mission action resolution to avoid replaying already-consumed mission interactions after combat or when the player leaves the interaction flow.

## 0.15.4

### Patch Changes

- 060577c: add forest Guardian dialog and missions

## 0.15.3

### Patch Changes

- e154d8a: add Nicolas Mulot

## 0.15.2

### Patch Changes

- 978f32c: add Dian Korgsey

## 0.15.1

### Patch Changes

- b06fe72: add Bao Bob dialog and missions

## 0.15.0

### Minor Changes

- d0548a7: Add Fosselave Training Center

  Added the Fosselave Training Center feature with CEF programs, dedicated backend routes and services, frontend training page, available action integration, fight animation flow, and localized training center content.

  Also added shared loading utilities with Loader, Spinner, and loadingStore, improved the training center page, fixed CEF fight animation locale handling, and ensured CEF fight results are displayed after the animation ends.

## 0.14.3

### Patch Changes

- aeb70fe: Update the roadmap and add the related EN/ES/DE translations.

  This release fixes several missing or incorrect i18n keys, improves the egg acquisition toast display before redirecting, and adjusts fight result handling by determining the winner from the caller with better tie management.

  It also includes several dependency updates, including Prisma, PixiJS, dotenv, Swagger UI, `@prisma/client-runtime-utils`, and the pnpm lockfile.

## 0.14.2

### Patch Changes

- c14b8e1: add venerable and injured soldier

## 0.14.1

### Patch Changes

- 2178350: Add admin support for Dinoz mission management, including mission editing, replay reset, and improved owner navigation between admin Dinoz and user pages.

## 0.14.0

### Minor Changes

- a901d79: Improve Dinoz actions, fight resolution, and user data synchronization.

  Added confirmation popups for inventory item usage and Dinoz actions such as digging, freezing, unfreezing, reincarnating, and unlocking new skills.

  Improved fight stability by fixing timeout handling, death dialog resolution, critical hit bonus naming, special stat energy defaults, attacker defeat rules, and time reference mutation issues during fights.

  Updated Dinoz user data handling by synchronizing sidebar data after the initial user load and making the Dinoz ordering utility safer to use from the backend.

## 0.13.3

### Patch Changes

- 92fcbf6: Fix mission dialog handling, translation keys, and swamp special rules configuration.
  - fix mission dialog NPC name resolution
  - fix current/completed mission checks in dialog conditions
  - fix incorrect rodeur translation keys
  - remove unused mission dialog params
  - add config toggles for swamp movement and fight restrictions

## 0.13.2

### Patch Changes

- 1a7f794: add Rodeur dialogs and missions

## 0.13.1

### Patch Changes

- e0d67f4: add shaman mou dialogs and missions

## 0.13.0

### Minor Changes

- 7304d10: feat: implement private messaging, rich text editor, and messaging access flow

## 0.12.0

### Minor Changes

- bc9e852: Implement the full mission system across Prisma, core, backend, and frontend, and add the Papy Joe mission chain.

  ### Added
  - Prisma models and persistence for dinoz missions and progression
  - shared mission definitions, goals, rewards, and interaction types in core
  - backend mission progression, validation, rewards, and action handling
  - frontend mission HUD, mission actions, validation flow, and reward modal
  - Papy Joe missions with movement, talk, kill, action, and validation goals

  ### Improved
  - mission progression handling for grouped dinoz in movement and fights
  - mission monster encounter weighting for kill objectives
  - mission reward synchronization with frontend state

## 0.11.1

### Patch Changes

- 4f8b9ba: add strange dinoz dialogs

## 0.11.0

### Minor Changes

- aefc4ba: Add the Speleleologue NPC, freeze/unfreeze actions, and automatic unfreeze completion after 24 hours

## 0.10.6

### Patch Changes

- f7503f9: Add weird man dialog

## 0.10.5

### Patch Changes

- c141871: add Archisage dialog

## 0.10.4

### Patch Changes

- b421908: Adds Hydargol and Padamoine dialogs, collection reward handling, and the Pearl daily healing scheduler

## 0.10.3

### Patch Changes

- eb40dca: feat atlanteGuard and joveboze dialogs

## 0.10.2

### Patch Changes

- 69c3dd9: feat coral miner

## 0.10.1

### Patch Changes

- bd58005: feat professor eugene

## 0.10.0

### Minor Changes

- a32f88d: feat dialog

## 0.9.0

### Minor Changes

- 9fa33cb: refactor conditions

## 0.8.5

### Patch Changes

- 4549e80: feat news

## 0.8.4

### Patch Changes

- 21f55ea: feat: admin dinoz panel

## 0.8.3

### Patch Changes

- c41aa3d: admin secrets panel

## 0.8.2

### Patch Changes

- a534c39: admin user panel

## 0.8.1

### Patch Changes

- abeb4b5: alpha 0.1.0

## 0.8.0

### Minor Changes

- f7a4874: refactor fight

## 0.7.1

### Patch Changes

- f848067: some fixes

## 0.7.0

### Minor Changes

- 4686734: feat shop

## 0.6.0

### Minor Changes

- 3f8f525: feat: dinoz actions

## 0.5.3

### Patch Changes

- 7d5974f: feat: dinoz state

## 0.5.2

### Patch Changes

- 19e315b: chore: update dependencies and dev dependencies

## 0.5.1

### Patch Changes

- f85d657: user unique skills

## 0.5.0

### Minor Changes

- db8c871: feat: items

## 0.4.0

### Minor Changes

- 33c02ca: feat: level up

## 0.3.1

### Patch Changes

- ac3fd27: chore: update dependencies

## 0.3.0

### Minor Changes

- c2a2b6b: feat: gather
- b39d3bb: feat: completion and completion ranking

## 0.2.0

### Minor Changes

- 98da614: chore: update dependencies and dev dependencies

## 0.1.0

### Minor Changes

- 4893ac4: feat: fight
- babb181: feat: buy dinoz

### Patch Changes

- d12f917: feat: dinoz shop

## 0.0.5

### Patch Changes

- 449be3b: chore: update dependencies

## 0.0.4

### Patch Changes

- 370e56a: add user profile, user items, user ingredients

## 0.0.3

### Patch Changes

- [2a84f0d](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/2a84f0d): feat dinorpg_animations
  - [40e1dca](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/40e1dca): feat user wallet
  - [bb0ad18](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/bb0ad18): feat rankings

## 0.0.2

### Patch Changes

- [d2c5d3d](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/d2c5d3d): feat: create interface router, userStore, UserRole

## 0.0.1

### Patch Changes

- [4c54f8c](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/4c54f8c): configure core packages and eslint/prettier setup for Typescript .mts files

## 🔹 Bot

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

## 🔹 Server

## 0.54.1

### Patch Changes

- c271d4f: Fix equipment consumption and introduce experience rewards in Devourer battles.

  - Prevent Golden Napodinos and Bamboo Friends from being consumed during battles.
  - Award PvP experience to victorious attackers and defenders.
  - Apply existing experience bonuses and level restrictions.
  - Prevent experience rewards from uncontested captures.
  - Fix duplicate attack point consumption when all defenders are defeated.
  - Prevent players from attacking their own defending team.
  - Ensure battle results, equipment consumption and rewards are committed atomically.

- b3a5030: Credit newly earned Demon Tickets directly to player wallets.

  - Update Monster Hunt milestone and ranking rewards.
  - Support legacy reward configurations.
  - Update reward notifications and refresh wallet balances after battles.
  - Preserve existing Demon Ticket inventory items pending migration.

- c2284f0: Rebalance dungeon gold distribution to ensure fair rewards for all players.

  - Guarantee a permanent base reward for each gold pile.
  - Introduce a variable bonus based on the remaining shared gold reserve.
  - Prevent early explorers from disproportionately depleting dungeon reserves.
  - Preserve meaningful rewards even when the shared reserve is exhausted.

- 2912f6e: Remove the legacy Demon Ticket inventory item and its obsolete translations following the migration to wallet currency.
- 843843c: Fix dungeon progression being incorrectly tied to individual Dinoz party leaders.

  - Share permanent dungeon discoveries across all Dinoz belonging to the same player account.
  - Preserve collected keys, opened doors, defeated guardians, claimed treasures and explored areas when changing party leaders.
  - Merge existing dungeon progression records without losing previously discovered content.
  - Prevent multiple simultaneous explorations of the same dungeon by a single account.
  - Preserve dungeon progression when a Dinoz is deleted.

- Updated dependencies [b3a5030]
- Updated dependencies [c2284f0]
- Updated dependencies [7f236d9]
- Updated dependencies [2912f6e]
  - @dinorpg/core@0.51.1

## 0.54.0

### Minor Changes

- 806c69a: Add Santa's elves to Dinoland from December 1 to 25. Each day, players can find a hidden elf and claim one gift per account. Dialogues are available in French, English, Spanish, and German.

### Patch Changes

- Updated dependencies [806c69a]
  - @dinorpg/core@0.51.0

## 0.53.0

### Minor Changes

- 2ff6fe5: Release the DinoRPG Discord bot 1.0.0 with persistent support tickets and XP tracking.

  - Store tickets, member progression and ticket history in a dedicated PostgreSQL database managed by Prisma.
  - Let players submit bugs, suggestions and translation reports in public channels while keeping account requests, player reports, security reports and other requests private.
  - Allow staff to assign, prioritize, close and reopen tickets, publish approved public reports to GitHub or link them to existing issues.
  - Synchronize issue status and priority, notify players of changes and announce deployments after administrator confirmation.
  - Add XP rankings, role synchronization, French, English, Spanish and German translations, and structured logging.

  Migration required before starting the new bot. Configure the dedicated bot database, apply its migrations and import the latest xp.json after stopping the previous instance. Configure the GitHub App and signed webhook to enable issue synchronization.

### Patch Changes

- Updated dependencies [2ff6fe5]
  - @dinorpg/core@0.50.0

## 0.52.0

### Minor Changes

- 64e1307: - Added the Demon Shop, Demon Dinoz and Demon Tickets.
  - Unlocked the Katatombs and the Demon Scroll.
  - Added a Resources menu.
  - Improved dungeon navigation, keyboard controls and daily action management.
  - Enabled Dinoz level-ups during dungeon exploration.
  - Fixed various UI issues and updated FR, EN, ES and DE translations.

### Patch Changes

- Updated dependencies [64e1307]
  - @dinorpg/core@0.49.0

## 0.51.0

### Minor Changes

- 765ad64: Add clan treasure ingredient requests with permission-based approval, secure inventory transfers, and accepted or refused requests recorded in the clan history.

### Patch Changes

- Updated dependencies [765ad64]
  - @dinorpg/core@0.48.0

## 0.50.0

### Minor Changes

- d9776a0: ### Account Security & Password Recovery

  - Added optional email association, verification, modification and removal for all account roles.
  - Implemented secure password recovery with single-use, time-limited and hashed tokens.
  - Added a dedicated account security modal to the account settings.
  - Implemented multilingual transactional emails and security notifications.
  - Strengthened password requirements and automatic session invalidation.
  - Added rate limiting, abuse prevention and automatic cleanup of expired security tokens.
  - Updated multilingual legal notices to reflect GDPR requirements and email processing.
  - Extended automated test coverage for account security and password recovery.

### Patch Changes

- Updated dependencies [d9776a0]
  - @dinorpg/core@0.47.0

## 0.49.0

### Minor Changes

- 4a118c9: Add the Dinoland Clinic scenario and collaborative clan actions system.

  ### Highlights
  - Introduce collaborative clan construction projects, with shared progress, action contributions, and completion tracking.
  - Add the Dinoland Clinic construction project, requiring 600 clan actions to unlock its services.
  - Implement Anna Tomie's storyline, dialogues, and seven clinic missions.
  - Add free Dinoz healing with a one-hour treatment duration and a 20-hour cooldown per player.
  - Introduce cosmetic surgery with randomized visual changes, a one-hour duration, and a 30-day cooldown per Dinoz.
  - Persist clinic treatments, surgeries, and clan construction progress using Prisma.
  - Add clinic countdowns, interface improvements, and translations in French, English, Spanish, and German.
  - Improve Dinoz group handling, gameplay protections, and concurrent action safety.
  - Add unit and integration tests covering clinic services, missions, clan contributions, and progression.

### Patch Changes

- Updated dependencies [4a118c9]
  - @dinorpg/core@0.46.0

## 0.48.1

### Patch Changes

- f9f4991: Restore `utime()` as a player-specific hourly roll for dialog availability.

  Yakuzi appearances and Kabuki egg offers now use these hourly windows rather than accumulated presence days.

  Existing `time()` gates remain unchanged.

- Updated dependencies [f9f4991]
  - @dinorpg/core@0.45.1

## 0.48.0

### Minor Changes

- 44abb79: ### Added

  - Implemented the complete **Kabuki Aura questline**, faithfully based on the original Motion Twin scenario.
  - Added Yakuzi and Professor Igor's dialogues, quests, ingredient deliveries, and progression requirements.
  - Introduced scripted encounters, including Yakuzi's Kabuki reinforcements and Igor's final battle on Totem Island.
  - Added the Kabuki Aura collection reward and Kabuki Egg acquisition system.
  - Restored original character abilities, combat reinforcements, and multilingual dialogue support.

  ### Fixed
  - Fixed grouped Dinoz participation in scripted battles.
  - Fixed reinforcement and Yakuzi clone synchronization during combat animations.
  - Fixed Dinoz state refresh after getting lost on the way to Totem Island.
  - Prevented duplicate rewards and unintended scenario progression.

  ### Tests
  - Added integration tests covering quest progression, ingredient requirements, dialogue interactions, combat outcomes, rewards, and retry scenarios.

### Patch Changes

- Updated dependencies [44abb79]
  - @dinorpg/core@0.45.0

## 0.47.0

### Minor Changes

- 1451729: ### Motion Twin Dungeons

  - Introduced all 6 original Motion Twin dungeons and their 11 maps.
  - Implemented the dungeon exploration engine with movement, stairs, fog of war, and original environment rendering.
  - Added support for doors, keys, guardians, treasures, and scenario events.
  - Integrated dungeon encounters with the existing combat engine.
  - Implemented Irma's Potions, healing zones, and party defeat handling.
  - Added persistent dungeon progression, including discovered areas, collected items, opened doors, and stage transitions.
  - Introduced the dungeon interface with support for French, English, Spanish, and German.
  - Expanded automated test coverage for dungeon exploration, interactions, persistence, and combat lifecycle.

### Patch Changes

- Updated dependencies [1451729]
  - @dinorpg/core@0.44.0

## 0.46.0

### Minor Changes

- 033fce5: Add the Monster Hunt event system with configurable editions, Dark World monster invasions, scoring and personal rewards, final ranking rewards, live rankings, lifecycle news, and admin management.

### Patch Changes

- Updated dependencies [033fce5]
  - @dinorpg/core@0.43.0

## 0.45.0

### Minor Changes

- 1f2b1dd: Add the new game event system with dynamic event scheduling, event editions, rankings archives, Easter event support, and event-specific themes.

### Patch Changes

- Updated dependencies [1f2b1dd]
  - @dinorpg/core@0.42.0

## 0.44.0

### Minor Changes

- d8eb157: Improve shop reliability and introduce automated testing infrastructure.

  - Make Gold, Magic Shop, Filou and Dinoz purchases atomic and concurrency-safe.
  - Prevent double spending, duplicated purchases and partial inventory mutations.
  - Secure inventory limits and ShopKeeper purchase limits.
  - Improve Dinoz shop generation, refresh behavior and race eligibility handling.
  - Add unit, integration and E2E testing infrastructure with Vitest and Playwright.
  - Add automated coverage for authentication, economy, inventory and shop workflows.

## 0.43.0

### Minor Changes

- f2bf7f0: Forum V2

  - Added message quoting.
  - Added read and unread topic tracking with navigation to the first unread message.
  - Added topic subscriptions and notifications for new replies.
  - Added a notification indicator to the top bar.
  - Added forum message reporting.
  - Added soft deletion for forum messages.
  - Added restoration of messages deleted by moderators.
  - Added moderation action history.
  - Added tracking for topic pinning, unpinning, closing, and reopening.
  - Improved permissions and safeguards around deleted messages.

### Patch Changes

- Updated dependencies [f2bf7f0]
  - @dinorpg/core@0.41.0

## 0.42.0

### Minor Changes

- 2311934: Add the forum system with topics, messages, moderation, favorites, search, multilingual support, pagination, staff badges and forum rules.

### Patch Changes

- Updated dependencies [2311934]
  - @dinorpg/core@0.40.0

## 0.41.0

### Minor Changes

- 10f926e: Add the complete onboarding flow for new Dinoz Masters.

  - Add a persistent tutorial system made of multiple objectives introducing new players to the main DinoRPG mechanics.
  - Add server-side validation and rewards for each tutorial step.
  - Add contextual movement restrictions during the first tutorial objectives to guide players through the intended path.
  - Add contextual helper bubbles in the interface to highlight important actions.
  - Add automatic tutorial refresh after movement, dialogs, missions, purchases, healing, and selected page visits.
  - Add the **Taurus the Magnificent** introduction scenario with Bao Bob.
  - Add the scripted introduction flow through Port of Prayer, Waikiki Island, Sticky Swamp, and Mutant Falls.
  - Add Dark Moueffe, Dark Pigmou, and Dark Winks encounters, as well as the Taurus boss fight.
  - Add Bao Bob as an ally during introduction fights.
  - Add Taurus to the player's collection after completing the final encounter.
  - Extend the dialog engine to support grouped fights with allies.
  - Improve post-fight dialog continuation so scenario progression can be saved immediately without allowing fights to be replayed.
  - Add dialog effects for group movement and tutorial state refresh.
  - Restore the full Guide Michel dialog tree and progression advice.
  - Add the three Guide Michel tutorial missions:
    - **Bucolic Discovery**
    - **Dangerous Battle**
    - **Reaching New Heights**
  - Add the original objectives, requirements, and rewards for these missions.
  - Add access to Guide Michel missions directly from his dialog.
  - Add and update the French localization required for the tutorial, introduction scenario, Guide Michel, and his tutorial missions.

### Patch Changes

- Updated dependencies [10f926e]
  - @dinorpg/core@0.39.0

## 0.40.0

### Minor Changes

- 0cedaed: Add dynamic multilingual roadmap management.

  - Store roadmap titles and items in the database for FR, EN, ES and DE.
  - Add public and admin roadmap API endpoints.
  - Add a roadmap management page to the admin panel.
  - Allow administrators to edit and reorder roadmap entries and items.
  - Add automatic support for all available `small_*` roadmap icons.
  - Replace static roadmap translations with database-managed content.
  - Improve the roadmap admin interface with reusable DinoRPG UI components.

### Patch Changes

- Updated dependencies [0cedaed]
  - @dinorpg/core@0.38.0

## 0.39.0

### Minor Changes

- 85774a8: Introduce the Dojo and Inter-Dojo Tournament (TID) system.

  ### Dojo
  - Add the new Dojo interface and related player actions.
  - Add Dojo challenges, rankings and fight history.
  - Add Dinoz selection and team management.
  - Add fight recap, replay and sharing features.

  ### Inter-Dojo Tournament
  - Add the complete TID tournament lifecycle with qualification, pool and final phases.
  - Add tournament team registration and selection.
  - Add configurable tournament rules, including level limits and item restrictions.
  - Add tournament brackets, match scheduling and history.
  - Add qualification and tournament reward distribution.
  - Add tournament announcements and player notifications.
  - Add automatic scheduling for tournament progression and Dojo challenge resets.

### Patch Changes

- Updated dependencies [85774a8]
  - @dinorpg/core@0.37.0

## 0.38.0

### Minor Changes

- 19a55de: Add the Rocky Request Office NPC and its new desert mission chain.

### Patch Changes

- Updated dependencies [19a55de]
  - @dinorpg/core@0.36.0

## 0.37.0

### Minor Changes

- 36bb1dc: Add Jerome K and his Warp Street trading storyline, including the Bamboo Friend exchange and Treasure Ticket reward.

### Patch Changes

- Updated dependencies [36bb1dc]
  - @dinorpg/core@0.35.0

## 0.36.0

### Minor Changes

- 56e0270: Implement the complete Magnetite scenario, including its dialogs, scripted battles, progression, rewards, and special movement events.

  Add the Dark Goupignon ambush, the final Citadel battle with Team-W reinforcements, the lethal unprotected Syphon crossing, the Negative Magnetite Shard reward, and the Strange Ranger epilogue.

### Patch Changes

- Updated dependencies [56e0270]
  - @dinorpg/core@0.34.0

## 0.35.0

### Minor Changes

- c8ee30b: Add the Devourer system with PvP encounters, contextual actions, control transfer, and scheduled daily rewards.

### Patch Changes

- Updated dependencies [c8ee30b]
  - @dinorpg/core@0.33.0

## 0.34.0

### Minor Changes

- 4024eb2: Add a complete moderation system for players, Dinoz, and clans.

  - Allow players to report users, Dinoz, and clans.
  - Add a moderation dashboard for reviewing and resolving reports.
  - Add temporary and permanent user sanctions with ban and mute reasons.
  - Prevent muted users from sending private messages.
  - Add clan moderation tools for editing clans, removing members, and deleting clans.
  - Separate moderator privileges from administrator-only tools.
  - Add audit logs for moderation and clan management actions.

### Patch Changes

- Updated dependencies [4024eb2]
  - @dinorpg/core@0.32.0

## 0.33.0

### Minor Changes

- 5930641: Add the Dinoz concentration system and access to the Dark World.

  Dinoz can now speak with Bao Bob to start concentrating. Seven eligible Dinoz belonging to the same player or members of the same clan are required to open the portal.

  Concentration can be cancelled before the portal opens. Once all seven Dinoz are concentrated, they can individually enter the portal and travel to the Dark World.

  Dinoz possessing the Sylvenoire Key cannot participate in a new concentration.

### Patch Changes

- Updated dependencies [5930641]
  - @dinorpg/core@0.31.0

## 0.32.0

### Minor Changes

- 81d6967: Add a maintenance mode with a Vue maintenance page, admin toggle, API blocking, and Caddy fallback support during deployments.

### Patch Changes

- Updated dependencies [81d6967]
  - @dinorpg/core@0.30.0

## 0.31.0

### Minor Changes

- 54f5cd6: Add the game rules system and mandatory acceptance flow.

  - Add a dedicated page displaying the full game rules with section-based navigation.
  - Add the complete game rules content to the i18n translation files.
  - Add a link to the game rules in the footer.
  - Require players to accept the game rules when creating an account.
  - Store the accepted rules version and acceptance date in the database.
  - Require players to accept the rules again when a new version is published.
  - Restrict access to game features until the current rules version has been accepted.
  - Add an API endpoint for accepting the current game rules version.
  - Add the shared types and constants required to manage game rules versions.

### Patch Changes

- Updated dependencies [54f5cd6]
  - @dinorpg/core@0.29.0

## 0.30.0

### Minor Changes

- e064715: Add new clan management and forum features.

  - Add clan forum pages, routes, services, validation, and shared types.
  - Allow clan leaders to rename their clan and transfer leadership from the clan settings page.
  - Improve clan permission management and prevent members from modifying their own rights.
  - Add the required clan translations and improve clan list pagination.
  - Fix line breaks in private messages.

### Patch Changes

- Updated dependencies [e064715]
  - @dinorpg/core@0.28.0

## 0.29.1

### Patch Changes

- 4668a25: Stop tracking the generated Prisma client and generate it automatically before building the server.

## 0.29.0

### Minor Changes

- d7322ee: Add the clan system to the project.

  This introduces the first version of clans, including shared clan models, server-side clan management, and client pages for creating, editing and displaying clan content. The feature also adds clan page management, public/private page handling, improved clan creation UI, and the related translations.

### Patch Changes

- Updated dependencies [d7322ee]
  - @dinorpg/core@0.27.0

## 0.28.0

### Minor Changes

- d4e5e74: Add the Dinoland Bank savings feature.

  Players can now deposit gold into savings plans with different durations and interest rates. Savings are locked for 7, 14, 21, or 30 days, then can be claimed once available to recover the initial deposit plus interest.

  The feature includes shared savings constants and response types, backend validation and API endpoints, gold wallet updates, savings creation and claiming logic, and a new savings tab in the Bank of Dinoland UI.

  Savings deposits are capped at 1,000,000 gold per deposit.

### Patch Changes

- Updated dependencies [d4e5e74]
  - @dinorpg/core@0.26.0

## 0.27.1

### Patch Changes

- 1e344e4: bug fixes and seo

## 0.27.0

### Minor Changes

- f176621: Add the Dinoland Bank treasury ticket exchange feature.

  The bank now exposes a daily exchange rate for converting treasury tickets into gold. The exchange rate is randomly generated between 0.9 and 1.2, stored server-side, and refreshed daily through the scheduler.

  Players can access the Bank of Dinoland from the side menus, view the current exchange rate, choose how many treasury tickets to convert, preview the gold reward, and complete the conversion. The player wallet is updated immediately after a successful exchange.

### Patch Changes

- Updated dependencies [f176621]
  - @dinorpg/core@0.25.0

## 0.26.0

### Minor Changes

- c6e5d18: Add discovered skills progression and PAC epic reward unlock.

  Players now progressively discover skills when a Dinoz learns a new skill during level up, or when they claim a market Dinoz that already owns skills. The discovered skills are stored on the user profile and exposed through the user session payload.

  The PAC epic reward and scenario are now unlocked automatically when the first skill is discovered. PAC grants access to the new skills page, where discovered skills are displayed as elemental skill trees with unknown skills hidden until discovered.

  Also sync discovered skills and PAC reward state on the client after level up and market claim actions.

### Patch Changes

- Updated dependencies [c6e5d18]
  - @dinorpg/core@0.24.0

## 0.25.0

### Minor Changes

- 91b2e99: add elmaster dialog and missions

### Patch Changes

- Updated dependencies [91b2e99]
  - @dinorpg/core@0.23.0

## 0.24.0

### Minor Changes

- 0a3de64: Add complete game log tracking, admin log management, and log analytics charts.

  ### Backend
  - Added missing logs for gameplay events, missions, market actions, and admin actions.
  - Added audit logs for sensitive actions performed from the admin panel.
  - Added dedicated admin logs for updates on users, Dinoz, missions, scenarios, inventories, currencies, rewards, statuses, and skills.
  - Added support for hourly and daily log aggregations.
  - Added aggregated values for logs such as gold won/lost, XP earned, and HP lost.

  ### Frontend
  - Added a dedicated Admin logs page.
  - Added filters by type, retention, user, Dinoz, admin actor, and period.
  - Added detailed metadata display for logs.
  - Added charts to visualize logs by day or by hour depending on the selected period.
  - Added min/max value highlighting in log charts.
  - Reused existing UI components: `DZTable`, `DZInput`, `DZButton`, and `DZSelect`.

  ### Core
  - Added shared types required to read and display admin logs on the client.

### Patch Changes

- Updated dependencies [0a3de64]
  - @dinorpg/core@0.22.0

## 0.23.0

### Minor Changes

- ab866ae: add madame X (dialogs and missions) + double skills

### Patch Changes

- Updated dependencies [ab866ae]
  - @dinorpg/core@0.21.0

## 0.22.0

### Minor Changes

- b055010: Add the Forcebrut tournament system.
  - Add shared Forcebrut tournament types and opponent data.
  - Add the tournament organizer dialog to unlock tournament access.
  - Add backend routes and services for Forcebrut opponents and fights.
  - Add admin tools to create and manage tournament opponents.
  - Add Prisma seed support for Forcebrut tournament opponents.
  - Add the Forcebrut tournament frontend page and combat flow.
  - Consume an Irma potion when launching a tournament fight.
  - Show the last defeated opponent when all available tournament opponents are completed.
  - Add translated Forcebrut tournament error messages.

### Patch Changes

- Updated dependencies [b055010]
  - @dinorpg/core@0.20.0

## 0.21.0

### Minor Changes

- 539f93f: Add Discord-based server logging for unhandled errors, service failures, scheduler executions, and server lifecycle events.

## 0.20.0

### Minor Changes

- 9553d7a: Add the Breeder Market system.

  This update introduces the first version of the Breeder Market, allowing players to create, browse, bid on, cancel, and claim market offers.

  ### Backend
  - Added market offer database models for offers, offer items, bids, and offer statuses.
  - Added market API routes for listing, creating, bidding, cancelling, and claiming offers.
  - Added scheduled market offer expiration using the existing server job system.
  - Added inventory, Dinoz ownership, capacity, wallet, and ranking safeguards.
  - Added support for selling Dinoz, items, and ingredients through market offers.
  - Added automatic gold transfer to sellers when an offer ends with a winning bid.

  ### Frontend
  - Added the Breeder Market page.
  - Added offer listing, transaction, selling, and history views.
  - Added offer details with Dinoz stats, skills, statuses, items, ingredients, seller, timer, and bid information.
  - Added Treasure Ticket bidding support.
  - Added silent market refresh to avoid global loading flicker while keeping offer timers updated.
  - Added Dinoz selling state handling and disclaimer in Dinoz actions.

  ### Core
  - Added shared market types and utilities used by the frontend and backend.

### Patch Changes

- Updated dependencies [9553d7a]
  - @dinorpg/core@0.19.0

## 0.19.1

### Patch Changes

- a36a9ac: Refactor frontend HTTP layer by adding typed API helpers and migrating services to use direct response unwrapping.

  This simplifies service calls, improves response typing, removes repeated Axios `.then/.catch` boilerplate, and supports silent background requests for endpoints such as version checks.

- Updated dependencies [a36a9ac]
  - @dinorpg/core@0.18.1

## 0.19.0

### Minor Changes

- 67f00da: Add player scenario progression support and introduce the first Starquest scenario.

  This update adds the foundations for scenario-driven gameplay, including player scenario progression, scenario conditions in dialogs and actions, and quest-specific scenario rewards.

  It also introduces the first playable scenario, Starquest, with dedicated dialogs, item-based triggers, dig/resurrection progression steps, localized scenario texts, and frontend feedback for scenario rewards.

### Patch Changes

- Updated dependencies [67f00da]
  - @dinorpg/core@0.18.0

## 0.18.0

### Minor Changes

- a51a2f0: Add PDA-based Dinoz order management.

  Implemented the Manage Dinoz page unlocked by the PDA epic reward, allowing players to reorder their Dinoz from the side menus.

  Added core return types and improved Dinoz ordering so active and frozen Dinoz keep their own sorted order while preserving follower placement after leaders.

  Added PDA-protected server endpoints to fetch manageable Dinoz and update their order safely.

  Added client service methods, route registration, PDA access checks through the user store, and updated Dinoz lists to reflect the custom order across the account and active Dinoz navigation.

### Patch Changes

- Updated dependencies [a51a2f0]
  - @dinorpg/core@0.17.0

## 0.17.1

### Patch Changes

- 3c8c010: add Merguez seller
- Updated dependencies [3c8c010]
  - @dinorpg/core@0.16.1

## 0.17.0

### Minor Changes

- 5de4019: Add Skully dialog and mission flow.

  Implemented Skully content with its mission chain, mission-specific actions, fight interactions, money/item usage steps, and localized mission/dialog texts.

  Improved mission interaction handling so Dinoz actions can correctly start and complete Skully mission goals, including `FIGHT_ACTION`, `USE_ITEM`, and `USE_MONEY` steps.

  Also hardened mission action resolution to avoid replaying already-consumed mission interactions after combat or when the player leaves the interaction flow.

### Patch Changes

- Updated dependencies [5de4019]
  - @dinorpg/core@0.16.0

## 0.16.2

### Patch Changes

- e154d8a: add Nicolas Mulot
- Updated dependencies [e154d8a]
  - @dinorpg/core@0.15.3

## 0.16.1

### Patch Changes

- b06fe72: add Bao Bob dialog and missions
- Updated dependencies [b06fe72]
  - @dinorpg/core@0.15.1

## 0.16.0

### Minor Changes

- d0548a7: Add Fosselave Training Center

  Added the Fosselave Training Center feature with CEF programs, dedicated backend routes and services, frontend training page, available action integration, fight animation flow, and localized training center content.

  Also added shared loading utilities with Loader, Spinner, and loadingStore, improved the training center page, fixed CEF fight animation locale handling, and ensured CEF fight results are displayed after the animation ends.

### Patch Changes

- Updated dependencies [d0548a7]
  - @dinorpg/core@0.15.0

## 0.15.3

### Patch Changes

- aeb70fe: Update the roadmap and add the related EN/ES/DE translations.

  This release fixes several missing or incorrect i18n keys, improves the egg acquisition toast display before redirecting, and adjusts fight result handling by determining the winner from the caller with better tie management.

  It also includes several dependency updates, including Prisma, PixiJS, dotenv, Swagger UI, `@prisma/client-runtime-utils`, and the pnpm lockfile.

- Updated dependencies [aeb70fe]
  - @dinorpg/core@0.14.3

## 0.15.2

### Patch Changes

- c14b8e1: add venerable and injured soldier
- Updated dependencies [c14b8e1]
  - @dinorpg/core@0.14.2

## 0.15.1

### Patch Changes

- 2178350: Add admin support for Dinoz mission management, including mission editing, replay reset, and improved owner navigation between admin Dinoz and user pages.
- Updated dependencies [2178350]
  - @dinorpg/core@0.14.1

## 0.15.0

### Minor Changes

- a901d79: Improve Dinoz actions, fight resolution, and user data synchronization.

  Added confirmation popups for inventory item usage and Dinoz actions such as digging, freezing, unfreezing, reincarnating, and unlocking new skills.

  Improved fight stability by fixing timeout handling, death dialog resolution, critical hit bonus naming, special stat energy defaults, attacker defeat rules, and time reference mutation issues during fights.

  Updated Dinoz user data handling by synchronizing sidebar data after the initial user load and making the Dinoz ordering utility safer to use from the backend.

### Patch Changes

- Updated dependencies [a901d79]
  - @dinorpg/core@0.14.0

## 0.14.4

### Patch Changes

- 92fcbf6: Fix mission dialog handling, translation keys, and swamp special rules configuration.
  - fix mission dialog NPC name resolution
  - fix current/completed mission checks in dialog conditions
  - fix incorrect rodeur translation keys
  - remove unused mission dialog params
  - add config toggles for swamp movement and fight restrictions

- Updated dependencies [92fcbf6]
  - @dinorpg/core@0.13.3

## 0.14.3

### Patch Changes

- 1a7f794: add Rodeur dialogs and missions
- Updated dependencies [1a7f794]
  - @dinorpg/core@0.13.2

## 0.14.2

### Patch Changes

- e0d67f4: add shaman mou dialogs and missions
- Updated dependencies [e0d67f4]
  - @dinorpg/core@0.13.1

## 0.14.1

### Patch Changes

- 50b38bb: feat add locale switcher

## 0.14.0

### Minor Changes

- 7304d10: feat: implement private messaging, rich text editor, and messaging access flow

### Patch Changes

- Updated dependencies [7304d10]
  - @dinorpg/core@0.13.0

## 0.13.0

### Minor Changes

- bc9e852: Implement the full mission system across Prisma, core, backend, and frontend, and add the Papy Joe mission chain.

  ### Added
  - Prisma models and persistence for dinoz missions and progression
  - shared mission definitions, goals, rewards, and interaction types in core
  - backend mission progression, validation, rewards, and action handling
  - frontend mission HUD, mission actions, validation flow, and reward modal
  - Papy Joe missions with movement, talk, kill, action, and validation goals

  ### Improved
  - mission progression handling for grouped dinoz in movement and fights
  - mission monster encounter weighting for kill objectives
  - mission reward synchronization with frontend state

### Patch Changes

- Updated dependencies [bc9e852]
  - @dinorpg/core@0.12.0

## 0.12.1

### Patch Changes

- 4f8b9ba: add strange dinoz dialogs
- Updated dependencies [4f8b9ba]
  - @dinorpg/core@0.11.1

## 0.12.0

### Minor Changes

- aefc4ba: Add the Speleleologue NPC, freeze/unfreeze actions, and automatic unfreeze completion after 24 hours

### Patch Changes

- Updated dependencies [aefc4ba]
  - @dinorpg/core@0.11.0

## 0.11.6

### Patch Changes

- f7503f9: Add weird man dialog
- Updated dependencies [f7503f9]
  - @dinorpg/core@0.10.6

## 0.11.5

### Patch Changes

- c141871: add Archisage dialog
- Updated dependencies [c141871]
  - @dinorpg/core@0.10.5

## 0.11.4

### Patch Changes

- b421908: Adds Hydargol and Padamoine dialogs, collection reward handling, and the Pearl daily healing scheduler
- Updated dependencies [b421908]
  - @dinorpg/core@0.10.4

## 0.11.3

### Patch Changes

- eb40dca: feat atlanteGuard and joveboze dialogs
- Updated dependencies [eb40dca]
  - @dinorpg/core@0.10.3

## 0.11.2

### Patch Changes

- 69c3dd9: feat coral miner
- Updated dependencies [69c3dd9]
  - @dinorpg/core@0.10.2

## 0.11.1

### Patch Changes

- bd58005: feat professor eugene
- Updated dependencies [bd58005]
  - @dinorpg/core@0.10.1

## 0.11.0

### Minor Changes

- a32f88d: feat dialog

### Patch Changes

- Updated dependencies [a32f88d]
  - @dinorpg/core@0.10.0

## 0.10.0

### Minor Changes

- 9fa33cb: refactor conditions

### Patch Changes

- Updated dependencies [9fa33cb]
  - @dinorpg/core@0.9.0

## 0.9.6

### Patch Changes

- 4549e80: feat news
- Updated dependencies [4549e80]
  - @dinorpg/core@0.8.5

## 0.9.5

### Patch Changes

- 21f55ea: feat: admin dinoz panel
- Updated dependencies [21f55ea]
  - @dinorpg/core@0.8.4

## 0.9.4

### Patch Changes

- c41aa3d: admin secrets panel
- Updated dependencies [c41aa3d]
  - @dinorpg/core@0.8.3

## 0.9.3

### Patch Changes

- a534c39: admin user panel
- Updated dependencies [a534c39]
  - @dinorpg/core@0.8.2

## 0.9.2

### Patch Changes

- b8a7bac: refactor(server): migrate API validation to Zod v4 and add Swagger tags

## 0.9.1

### Patch Changes

- abeb4b5: alpha 0.1.0
- Updated dependencies [abeb4b5]
  - @dinorpg/core@0.8.1

## 0.9.0

### Minor Changes

- f7a4874: refactor fight

### Patch Changes

- Updated dependencies [f7a4874]
  - @dinorpg/core@0.8.0

## 0.8.1

### Patch Changes

- f848067: some fixes
- Updated dependencies [f848067]
  - @dinorpg/core@0.7.1

## 0.8.0

### Minor Changes

- 4686734: feat shop

### Patch Changes

- Updated dependencies [4686734]
  - @dinorpg/core@0.7.0

## 0.7.0

### Minor Changes

- 3f8f525: feat: dinoz actions

### Patch Changes

- Updated dependencies [3f8f525]
  - @dinorpg/core@0.6.0

## 0.6.3

### Patch Changes

- 7d5974f: feat: dinoz state
- Updated dependencies [7d5974f]
  - @dinorpg/core@0.5.3

## 0.6.2

### Patch Changes

- 19e315b: chore: update dependencies and dev dependencies
- Updated dependencies [19e315b]
  - @dinorpg/core@0.5.2

## 0.6.1

### Patch Changes

- f85d657: user unique skills
- Updated dependencies [f85d657]
  - @dinorpg/core@0.5.1

## 0.6.0

### Minor Changes

- db8c871: feat: items

### Patch Changes

- Updated dependencies [db8c871]
  - @dinorpg/core@0.5.0

## 0.5.1

### Patch Changes

- c9de971: some fixes

## 0.5.0

### Minor Changes

- 33c02ca: feat: level up

### Patch Changes

- Updated dependencies [33c02ca]
  - @dinorpg/core@0.4.0

## 0.4.1

### Patch Changes

- ac3fd27: chore: update dependencies
- Updated dependencies [ac3fd27]
  - @dinorpg/core@0.3.1

## 0.4.0

### Minor Changes

- c2a2b6b: feat: gather
- b39d3bb: feat: completion and completion ranking

### Patch Changes

- Updated dependencies [c2a2b6b]
- Updated dependencies [b39d3bb]
  - @dinorpg/core@0.3.0

## 0.3.0

### Minor Changes

- 98da614: chore: update dependencies and dev dependencies

### Patch Changes

- Updated dependencies [98da614]
  - @dinorpg/core@0.2.0

## 0.2.0

### Minor Changes

- 4893ac4: feat: fight
- babb181: feat: buy dinoz

### Patch Changes

- d12f917: feat: dinoz shop
- ff359da: feat: model dinoz shop
- ac47736: chore: update prisma dependencies
- ac47736: feat: model dinoz
- Updated dependencies [d12f917]
- Updated dependencies [4893ac4]
- Updated dependencies [babb181]
  - @dinorpg/core@0.1.0

## 0.1.3

### Patch Changes

- 449be3b: chore: update dependencies
- Updated dependencies [449be3b]
  - @dinorpg/core@0.0.5

## 0.1.2

### Patch Changes

- 370e56a: add user profile, user items, user ingredients
- 370e56a: add device and network limits on account signup
- Updated dependencies [370e56a]
  - @dinorpg/core@0.0.4

## 0.1.1

### Patch Changes

- [bb0ad18](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/bb0ad18): feat rankings
- Updated dependencies [6858444]
  - @dinorpg/core@0.0.3

## 0.1.0

### Minor Changes

- [cf61cf7](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/cf61cf7): chore configure @fastify-swagger
- [0885b20](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/0885b20): feat user controller
- [508d7f3](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/508d7f3): feat user routes, user schemas & init prisma

## 0.0.1

### Patch Changes

- [26f9f95](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/26f9f95): initialize server package with Fastify, TypeScript, tsc-watch, and dev/start scripts

## 🔹 Client

## 0.52.1

### Patch Changes

- b3a5030: Credit newly earned Demon Tickets directly to player wallets.

  - Update Monster Hunt milestone and ranking rewards.
  - Support legacy reward configurations.
  - Update reward notifications and refresh wallet balances after battles.
  - Preserve existing Demon Ticket inventory items pending migration.

- b3db375: Improve battle animation pacing by displaying passive skill announcements only once per Dinoz per battle.

  - Prevent repeated announcements of passive skills such as Self Control and Stinky Aura.
  - Preserve all skill effects, damage, status changes and energy updates.
  - Keep active skill and invocation announcements unchanged.

- 7f236d9: Fix an identifier conflict that caused some Dinoz to incorrectly display the TID Champion status due to legacy swamp status records.
- 2912f6e: Remove the legacy Demon Ticket inventory item and its obsolete translations following the migration to wallet currency.

## 0.52.0

### Minor Changes

- 806c69a: Add Santa's elves to Dinoland from December 1 to 25. Each day, players can find a hidden elf and claim one gift per account. Dialogues are available in French, English, Spanish, and German.

## 0.51.0

### Minor Changes

- 2ff6fe5: Release the DinoRPG Discord bot 1.0.0 with persistent support tickets and XP tracking.

  - Store tickets, member progression and ticket history in a dedicated PostgreSQL database managed by Prisma.
  - Let players submit bugs, suggestions and translation reports in public channels while keeping account requests, player reports, security reports and other requests private.
  - Allow staff to assign, prioritize, close and reopen tickets, publish approved public reports to GitHub or link them to existing issues.
  - Synchronize issue status and priority, notify players of changes and announce deployments after administrator confirmation.
  - Add XP rankings, role synchronization, French, English, Spanish and German translations, and structured logging.

  Migration required before starting the new bot. Configure the dedicated bot database, apply its migrations and import the latest xp.json after stopping the previous instance. Configure the GitHub App and signed webhook to enable issue synchronization.

## 0.50.0

### Minor Changes

- 64e1307: - Added the Demon Shop, Demon Dinoz and Demon Tickets.
  - Unlocked the Katatombs and the Demon Scroll.
  - Added a Resources menu.
  - Improved dungeon navigation, keyboard controls and daily action management.
  - Enabled Dinoz level-ups during dungeon exploration.
  - Fixed various UI issues and updated FR, EN, ES and DE translations.

## 0.49.0

### Minor Changes

- 765ad64: Add clan treasure ingredient requests with permission-based approval, secure inventory transfers, and accepted or refused requests recorded in the clan history.

## 0.48.0

### Minor Changes

- d9776a0: ### Account Security & Password Recovery

  - Added optional email association, verification, modification and removal for all account roles.
  - Implemented secure password recovery with single-use, time-limited and hashed tokens.
  - Added a dedicated account security modal to the account settings.
  - Implemented multilingual transactional emails and security notifications.
  - Strengthened password requirements and automatic session invalidation.
  - Added rate limiting, abuse prevention and automatic cleanup of expired security tokens.
  - Updated multilingual legal notices to reflect GDPR requirements and email processing.
  - Extended automated test coverage for account security and password recovery.

## 0.47.0

### Minor Changes

- 4a118c9: Add the Dinoland Clinic scenario and collaborative clan actions system.

  ### Highlights
  - Introduce collaborative clan construction projects, with shared progress, action contributions, and completion tracking.
  - Add the Dinoland Clinic construction project, requiring 600 clan actions to unlock its services.
  - Implement Anna Tomie's storyline, dialogues, and seven clinic missions.
  - Add free Dinoz healing with a one-hour treatment duration and a 20-hour cooldown per player.
  - Introduce cosmetic surgery with randomized visual changes, a one-hour duration, and a 30-day cooldown per Dinoz.
  - Persist clinic treatments, surgeries, and clan construction progress using Prisma.
  - Add clinic countdowns, interface improvements, and translations in French, English, Spanish, and German.
  - Improve Dinoz group handling, gameplay protections, and concurrent action safety.
  - Add unit and integration tests covering clinic services, missions, clan contributions, and progression.

## 0.46.0

### Minor Changes

- 44abb79: ### Added

  - Implemented the complete **Kabuki Aura questline**, faithfully based on the original Motion Twin scenario.
  - Added Yakuzi and Professor Igor's dialogues, quests, ingredient deliveries, and progression requirements.
  - Introduced scripted encounters, including Yakuzi's Kabuki reinforcements and Igor's final battle on Totem Island.
  - Added the Kabuki Aura collection reward and Kabuki Egg acquisition system.
  - Restored original character abilities, combat reinforcements, and multilingual dialogue support.

  ### Fixed
  - Fixed grouped Dinoz participation in scripted battles.
  - Fixed reinforcement and Yakuzi clone synchronization during combat animations.
  - Fixed Dinoz state refresh after getting lost on the way to Totem Island.
  - Prevented duplicate rewards and unintended scenario progression.

  ### Tests
  - Added integration tests covering quest progression, ingredient requirements, dialogue interactions, combat outcomes, rewards, and retry scenarios.

## 0.45.0

### Minor Changes

- 1451729: ### Motion Twin Dungeons

  - Introduced all 6 original Motion Twin dungeons and their 11 maps.
  - Implemented the dungeon exploration engine with movement, stairs, fog of war, and original environment rendering.
  - Added support for doors, keys, guardians, treasures, and scenario events.
  - Integrated dungeon encounters with the existing combat engine.
  - Implemented Irma's Potions, healing zones, and party defeat handling.
  - Added persistent dungeon progression, including discovered areas, collected items, opened doors, and stage transitions.
  - Introduced the dungeon interface with support for French, English, Spanish, and German.
  - Expanded automated test coverage for dungeon exploration, interactions, persistence, and combat lifecycle.

## 0.44.0

### Minor Changes

- 033fce5: Add the Monster Hunt event system with configurable editions, Dark World monster invasions, scoring and personal rewards, final ranking rewards, live rankings, lifecycle news, and admin management.

## 0.43.0

### Minor Changes

- 1f2b1dd: Add the new game event system with dynamic event scheduling, event editions, rankings archives, Easter event support, and event-specific themes.

## 0.42.0

### Minor Changes

- f2bf7f0: Forum V2

  - Added message quoting.
  - Added read and unread topic tracking with navigation to the first unread message.
  - Added topic subscriptions and notifications for new replies.
  - Added a notification indicator to the top bar.
  - Added forum message reporting.
  - Added soft deletion for forum messages.
  - Added restoration of messages deleted by moderators.
  - Added moderation action history.
  - Added tracking for topic pinning, unpinning, closing, and reopening.
  - Improved permissions and safeguards around deleted messages.

## 0.41.0

### Minor Changes

- 2311934: Add the forum system with topics, messages, moderation, favorites, search, multilingual support, pagination, staff badges and forum rules.

## 0.40.0

### Minor Changes

- 10f926e: Add the complete onboarding flow for new Dinoz Masters.

  - Add a persistent tutorial system made of multiple objectives introducing new players to the main DinoRPG mechanics.
  - Add server-side validation and rewards for each tutorial step.
  - Add contextual movement restrictions during the first tutorial objectives to guide players through the intended path.
  - Add contextual helper bubbles in the interface to highlight important actions.
  - Add automatic tutorial refresh after movement, dialogs, missions, purchases, healing, and selected page visits.
  - Add the **Taurus the Magnificent** introduction scenario with Bao Bob.
  - Add the scripted introduction flow through Port of Prayer, Waikiki Island, Sticky Swamp, and Mutant Falls.
  - Add Dark Moueffe, Dark Pigmou, and Dark Winks encounters, as well as the Taurus boss fight.
  - Add Bao Bob as an ally during introduction fights.
  - Add Taurus to the player's collection after completing the final encounter.
  - Extend the dialog engine to support grouped fights with allies.
  - Improve post-fight dialog continuation so scenario progression can be saved immediately without allowing fights to be replayed.
  - Add dialog effects for group movement and tutorial state refresh.
  - Restore the full Guide Michel dialog tree and progression advice.
  - Add the three Guide Michel tutorial missions:
    - **Bucolic Discovery**
    - **Dangerous Battle**
    - **Reaching New Heights**
  - Add the original objectives, requirements, and rewards for these missions.
  - Add access to Guide Michel missions directly from his dialog.
  - Add and update the French localization required for the tutorial, introduction scenario, Guide Michel, and his tutorial missions.

## 0.39.0

### Minor Changes

- 0cedaed: Add dynamic multilingual roadmap management.

  - Store roadmap titles and items in the database for FR, EN, ES and DE.
  - Add public and admin roadmap API endpoints.
  - Add a roadmap management page to the admin panel.
  - Allow administrators to edit and reorder roadmap entries and items.
  - Add automatic support for all available `small_*` roadmap icons.
  - Replace static roadmap translations with database-managed content.
  - Improve the roadmap admin interface with reusable DinoRPG UI components.

## 0.38.0

### Minor Changes

- 85774a8: Introduce the Dojo and Inter-Dojo Tournament (TID) system.

  ### Dojo
  - Add the new Dojo interface and related player actions.
  - Add Dojo challenges, rankings and fight history.
  - Add Dinoz selection and team management.
  - Add fight recap, replay and sharing features.

  ### Inter-Dojo Tournament
  - Add the complete TID tournament lifecycle with qualification, pool and final phases.
  - Add tournament team registration and selection.
  - Add configurable tournament rules, including level limits and item restrictions.
  - Add tournament brackets, match scheduling and history.
  - Add qualification and tournament reward distribution.
  - Add tournament announcements and player notifications.
  - Add automatic scheduling for tournament progression and Dojo challenge resets.

## 0.37.0

### Minor Changes

- 19a55de: Add the Rocky Request Office NPC and its new desert mission chain.

## 0.36.0

### Minor Changes

- 36bb1dc: Add Jerome K and his Warp Street trading storyline, including the Bamboo Friend exchange and Treasure Ticket reward.

## 0.35.0

### Minor Changes

- 56e0270: Implement the complete Magnetite scenario, including its dialogs, scripted battles, progression, rewards, and special movement events.

  Add the Dark Goupignon ambush, the final Citadel battle with Team-W reinforcements, the lethal unprotected Syphon crossing, the Negative Magnetite Shard reward, and the Strange Ranger epilogue.

## 0.34.0

### Minor Changes

- c8ee30b: Add the Devourer system with PvP encounters, contextual actions, control transfer, and scheduled daily rewards.

## 0.33.0

### Minor Changes

- 4024eb2: Add a complete moderation system for players, Dinoz, and clans.

  - Allow players to report users, Dinoz, and clans.
  - Add a moderation dashboard for reviewing and resolving reports.
  - Add temporary and permanent user sanctions with ban and mute reasons.
  - Prevent muted users from sending private messages.
  - Add clan moderation tools for editing clans, removing members, and deleting clans.
  - Separate moderator privileges from administrator-only tools.
  - Add audit logs for moderation and clan management actions.

## 0.32.0

### Minor Changes

- 5930641: Add the Dinoz concentration system and access to the Dark World.

  Dinoz can now speak with Bao Bob to start concentrating. Seven eligible Dinoz belonging to the same player or members of the same clan are required to open the portal.

  Concentration can be cancelled before the portal opens. Once all seven Dinoz are concentrated, they can individually enter the portal and travel to the Dark World.

  Dinoz possessing the Sylvenoire Key cannot participate in a new concentration.

## 0.31.0

### Minor Changes

- 81d6967: Add a maintenance mode with a Vue maintenance page, admin toggle, API blocking, and Caddy fallback support during deployments.

## 0.30.1

### Patch Changes

- eaa2272: Added the legal notices page.

  The page presents the project's legal information, the IONOS hosting provider, the non-commercial nature of DinoRPG Remastered, intellectual property details, as well as information about personal data, necessary cookies, and contact methods.

## 0.30.0

### Minor Changes

- 54f5cd6: Add the game rules system and mandatory acceptance flow.

  - Add a dedicated page displaying the full game rules with section-based navigation.
  - Add the complete game rules content to the i18n translation files.
  - Add a link to the game rules in the footer.
  - Require players to accept the game rules when creating an account.
  - Store the accepted rules version and acceptance date in the database.
  - Require players to accept the rules again when a new version is published.
  - Restrict access to game features until the current rules version has been accepted.
  - Add an API endpoint for accepting the current game rules version.
  - Add the shared types and constants required to manage game rules versions.

## 0.29.0

### Minor Changes

- e064715: Add new clan management and forum features.

  - Add clan forum pages, routes, services, validation, and shared types.
  - Allow clan leaders to rename their clan and transfer leadership from the clan settings page.
  - Improve clan permission management and prevent members from modifying their own rights.
  - Add the required clan translations and improve clan list pagination.
  - Fix line breaks in private messages.

## 0.28.0

### Minor Changes

- d7322ee: Add the clan system to the project.

  This introduces the first version of clans, including shared clan models, server-side clan management, and client pages for creating, editing and displaying clan content. The feature also adds clan page management, public/private page handling, improved clan creation UI, and the related translations.

## 0.27.0

### Minor Changes

- d4e5e74: Add the Dinoland Bank savings feature.

  Players can now deposit gold into savings plans with different durations and interest rates. Savings are locked for 7, 14, 21, or 30 days, then can be claimed once available to recover the initial deposit plus interest.

  The feature includes shared savings constants and response types, backend validation and API endpoints, gold wallet updates, savings creation and claiming logic, and a new savings tab in the Bank of Dinoland UI.

  Savings deposits are capped at 1,000,000 gold per deposit.

## 0.26.1

### Patch Changes

- 1e344e4: bug fixes and seo

## 0.26.0

### Minor Changes

- f176621: Add the Dinoland Bank treasury ticket exchange feature.

  The bank now exposes a daily exchange rate for converting treasury tickets into gold. The exchange rate is randomly generated between 0.9 and 1.2, stored server-side, and refreshed daily through the scheduler.

  Players can access the Bank of Dinoland from the side menus, view the current exchange rate, choose how many treasury tickets to convert, preview the gold reward, and complete the conversion. The player wallet is updated immediately after a successful exchange.

## 0.25.0

### Minor Changes

- c6e5d18: Add discovered skills progression and PAC epic reward unlock.

  Players now progressively discover skills when a Dinoz learns a new skill during level up, or when they claim a market Dinoz that already owns skills. The discovered skills are stored on the user profile and exposed through the user session payload.

  The PAC epic reward and scenario are now unlocked automatically when the first skill is discovered. PAC grants access to the new skills page, where discovered skills are displayed as elemental skill trees with unknown skills hidden until discovered.

  Also sync discovered skills and PAC reward state on the client after level up and market claim actions.

## 0.24.0

### Minor Changes

- 91b2e99: add elmaster dialog and missions

## 0.23.0

### Minor Changes

- 0a3de64: Add complete game log tracking, admin log management, and log analytics charts.

  ### Backend
  - Added missing logs for gameplay events, missions, market actions, and admin actions.
  - Added audit logs for sensitive actions performed from the admin panel.
  - Added dedicated admin logs for updates on users, Dinoz, missions, scenarios, inventories, currencies, rewards, statuses, and skills.
  - Added support for hourly and daily log aggregations.
  - Added aggregated values for logs such as gold won/lost, XP earned, and HP lost.

  ### Frontend
  - Added a dedicated Admin logs page.
  - Added filters by type, retention, user, Dinoz, admin actor, and period.
  - Added detailed metadata display for logs.
  - Added charts to visualize logs by day or by hour depending on the selected period.
  - Added min/max value highlighting in log charts.
  - Reused existing UI components: `DZTable`, `DZInput`, `DZButton`, and `DZSelect`.

  ### Core
  - Added shared types required to read and display admin logs on the client.

## 0.22.0

### Minor Changes

- ab866ae: add madame X (dialogs and missions) + double skills

## 0.21.0

### Minor Changes

- b055010: Add the Forcebrut tournament system.
  - Add shared Forcebrut tournament types and opponent data.
  - Add the tournament organizer dialog to unlock tournament access.
  - Add backend routes and services for Forcebrut opponents and fights.
  - Add admin tools to create and manage tournament opponents.
  - Add Prisma seed support for Forcebrut tournament opponents.
  - Add the Forcebrut tournament frontend page and combat flow.
  - Consume an Irma potion when launching a tournament fight.
  - Show the last defeated opponent when all available tournament opponents are completed.
  - Add translated Forcebrut tournament error messages.

## 0.20.0

### Minor Changes

- 9553d7a: Add the Breeder Market system.

  This update introduces the first version of the Breeder Market, allowing players to create, browse, bid on, cancel, and claim market offers.

  ### Backend
  - Added market offer database models for offers, offer items, bids, and offer statuses.
  - Added market API routes for listing, creating, bidding, cancelling, and claiming offers.
  - Added scheduled market offer expiration using the existing server job system.
  - Added inventory, Dinoz ownership, capacity, wallet, and ranking safeguards.
  - Added support for selling Dinoz, items, and ingredients through market offers.
  - Added automatic gold transfer to sellers when an offer ends with a winning bid.

  ### Frontend
  - Added the Breeder Market page.
  - Added offer listing, transaction, selling, and history views.
  - Added offer details with Dinoz stats, skills, statuses, items, ingredients, seller, timer, and bid information.
  - Added Treasure Ticket bidding support.
  - Added silent market refresh to avoid global loading flicker while keeping offer timers updated.
  - Added Dinoz selling state handling and disclaimer in Dinoz actions.

  ### Core
  - Added shared market types and utilities used by the frontend and backend.

## 0.19.1

### Patch Changes

- a36a9ac: Refactor frontend HTTP layer by adding typed API helpers and migrating services to use direct response unwrapping.

  This simplifies service calls, improves response typing, removes repeated Axios `.then/.catch` boilerplate, and supports silent background requests for endpoints such as version checks.

## 0.19.0

### Minor Changes

- 67f00da: Add player scenario progression support and introduce the first Starquest scenario.

  This update adds the foundations for scenario-driven gameplay, including player scenario progression, scenario conditions in dialogs and actions, and quest-specific scenario rewards.

  It also introduces the first playable scenario, Starquest, with dedicated dialogs, item-based triggers, dig/resurrection progression steps, localized scenario texts, and frontend feedback for scenario rewards.

## 0.18.0

### Minor Changes

- a51a2f0: Add PDA-based Dinoz order management.

  Implemented the Manage Dinoz page unlocked by the PDA epic reward, allowing players to reorder their Dinoz from the side menus.

  Added core return types and improved Dinoz ordering so active and frozen Dinoz keep their own sorted order while preserving follower placement after leaders.

  Added PDA-protected server endpoints to fetch manageable Dinoz and update their order safely.

  Added client service methods, route registration, PDA access checks through the user store, and updated Dinoz lists to reflect the custom order across the account and active Dinoz navigation.

## 0.17.1

### Patch Changes

- 3c8c010: add Merguez seller

## 0.17.0

### Minor Changes

- 5de4019: Add Skully dialog and mission flow.

  Implemented Skully content with its mission chain, mission-specific actions, fight interactions, money/item usage steps, and localized mission/dialog texts.

  Improved mission interaction handling so Dinoz actions can correctly start and complete Skully mission goals, including `FIGHT_ACTION`, `USE_ITEM`, and `USE_MONEY` steps.

  Also hardened mission action resolution to avoid replaying already-consumed mission interactions after combat or when the player leaves the interaction flow.

## 0.16.4

### Patch Changes

- 060577c: add forest Guardian dialog and missions

## 0.16.3

### Patch Changes

- e154d8a: add Nicolas Mulot

## 0.16.2

### Patch Changes

- 978f32c: add Dian Korgsey

## 0.16.1

### Patch Changes

- b06fe72: add Bao Bob dialog and missions

## 0.16.0

### Minor Changes

- d0548a7: Add Fosselave Training Center

  Added the Fosselave Training Center feature with CEF programs, dedicated backend routes and services, frontend training page, available action integration, fight animation flow, and localized training center content.

  Also added shared loading utilities with Loader, Spinner, and loadingStore, improved the training center page, fixed CEF fight animation locale handling, and ensured CEF fight results are displayed after the animation ends.

## 0.15.3

### Patch Changes

- aeb70fe: Update the roadmap and add the related EN/ES/DE translations.

  This release fixes several missing or incorrect i18n keys, improves the egg acquisition toast display before redirecting, and adjusts fight result handling by determining the winner from the caller with better tie management.

  It also includes several dependency updates, including Prisma, PixiJS, dotenv, Swagger UI, `@prisma/client-runtime-utils`, and the pnpm lockfile.

## 0.15.2

### Patch Changes

- c14b8e1: add venerable and injured soldier

## 0.15.1

### Patch Changes

- 2178350: Add admin support for Dinoz mission management, including mission editing, replay reset, and improved owner navigation between admin Dinoz and user pages.

## 0.15.0

### Minor Changes

- a901d79: Improve Dinoz actions, fight resolution, and user data synchronization.

  Added confirmation popups for inventory item usage and Dinoz actions such as digging, freezing, unfreezing, reincarnating, and unlocking new skills.

  Improved fight stability by fixing timeout handling, death dialog resolution, critical hit bonus naming, special stat energy defaults, attacker defeat rules, and time reference mutation issues during fights.

  Updated Dinoz user data handling by synchronizing sidebar data after the initial user load and making the Dinoz ordering utility safer to use from the backend.

## 0.14.5

### Patch Changes

- 92fcbf6: Fix mission dialog handling, translation keys, and swamp special rules configuration.
  - fix mission dialog NPC name resolution
  - fix current/completed mission checks in dialog conditions
  - fix incorrect rodeur translation keys
  - remove unused mission dialog params
  - add config toggles for swamp movement and fight restrictions

## 0.14.4

### Patch Changes

- 1a7f794: add Rodeur dialogs and missions

## 0.14.3

### Patch Changes

- e0d67f4: add shaman mou dialogs and missions

## 0.14.2

### Patch Changes

- 51518dd: i18n: add English translations

## 0.14.1

### Patch Changes

- 50b38bb: feat add locale switcher

## 0.14.0

### Minor Changes

- 7304d10: feat: implement private messaging, rich text editor, and messaging access flow

## 0.13.0

### Minor Changes

- bc9e852: Implement the full mission system across Prisma, core, backend, and frontend, and add the Papy Joe mission chain.

  ### Added
  - Prisma models and persistence for dinoz missions and progression
  - shared mission definitions, goals, rewards, and interaction types in core
  - backend mission progression, validation, rewards, and action handling
  - frontend mission HUD, mission actions, validation flow, and reward modal
  - Papy Joe missions with movement, talk, kill, action, and validation goals

  ### Improved
  - mission progression handling for grouped dinoz in movement and fights
  - mission monster encounter weighting for kill objectives
  - mission reward synchronization with frontend state

## 0.12.1

### Patch Changes

- 4f8b9ba: add strange dinoz dialogs

## 0.12.0

### Minor Changes

- aefc4ba: Add the Speleleologue NPC, freeze/unfreeze actions, and automatic unfreeze completion after 24 hours

## 0.11.6

### Patch Changes

- f7503f9: Add weird man dialog

## 0.11.5

### Patch Changes

- c141871: add Archisage dialog

## 0.11.4

### Patch Changes

- b421908: Adds Hydargol and Padamoine dialogs, collection reward handling, and the Pearl daily healing scheduler

## 0.11.3

### Patch Changes

- eb40dca: feat atlanteGuard and joveboze dialogs

## 0.11.2

### Patch Changes

- 69c3dd9: feat coral miner

## 0.11.1

### Patch Changes

- bd58005: feat professor eugene

## 0.11.0

### Minor Changes

- a32f88d: feat dialog

## 0.10.0

### Minor Changes

- 9fa33cb: refactor conditions

## 0.9.6

### Patch Changes

- 4549e80: feat news

## 0.9.5

### Patch Changes

- 21f55ea: feat: admin dinoz panel

## 0.9.4

### Patch Changes

- c41aa3d: admin secrets panel

## 0.9.3

### Patch Changes

- a534c39: admin user panel

## 0.9.2

### Patch Changes

- abeb4b5: alpha 0.1.0

## 0.9.1

### Patch Changes

- c12bfc7: feat roadmap

## 0.9.0

### Minor Changes

- f7a4874: refactor fight

## 0.8.1

### Patch Changes

- f848067: some fixes

## 0.8.0

### Minor Changes

- 4686734: feat shop

## 0.7.0

### Minor Changes

- 3f8f525: feat: dinoz actions

## 0.6.3

### Patch Changes

- 7d5974f: feat: dinoz state

## 0.6.2

### Patch Changes

- 19e315b: chore: update dependencies and dev dependencies

## 0.6.1

### Patch Changes

- f85d657: user unique skills

## 0.6.0

### Minor Changes

- db8c871: feat: items

## 0.5.1

### Patch Changes

- c9de971: some fixes

## 0.5.0

### Minor Changes

- 33c02ca: feat: level up

## 0.4.1

### Patch Changes

- ac3fd27: chore: update dependencies

## 0.4.0

### Minor Changes

- c2a2b6b: feat: gather
- b39d3bb: feat: completion and completion ranking

## 0.3.0

### Minor Changes

- 98da614: chore: update dependencies and dev dependencies

## 0.2.0

### Minor Changes

- 4893ac4: feat: fight
- babb181: feat: buy dinoz

### Patch Changes

- d12f917: feat: dinoz shop

## 0.1.4

### Patch Changes

- 449be3b: chore: update dependencies

## 0.1.3

### Patch Changes

- 22a9b7c: refactor: add DZTable component
- efb8bc3: feat: user left menu
- 37e834f: feat: faq page
- 1c28126: feat: help page

## 0.1.2

### Patch Changes

- 370e56a: add user profile, user items, user ingredients
- 370e56a: chore: vue-tippy

## 0.1.1

### Patch Changes

- [bb0ad18](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/bb0ad18): feat rankings

## 0.1.0

### Minor Changes

- [d2c5d3d](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/d2c5d3d): feat add frontend auth integration (register/login, userStore, router auth & roles)
- [288cb3a](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/288cb3a): chore configure pinia
- [c6ba44a](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/c6ba44a): feat authMenu

## 0.0.2

### Patch Changes

- [fb68309](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/fb68309): feat mainpage & leftpanel
- [3757c33](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/3757c33): feat beautifulNumber utility
- [97a0e70](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/97a0e70): feat topbar
- [96b8e3f](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/96b8e3f): feat footer

## 0.0.1

### Patch Changes

- [3effdb3](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/3effdb3): setup VueDevTools
- [ea6c230](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/ea6c230): feat HomePage
- [139ebff](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/139ebff): fix correct dev script to properly launch client
- [da7cc2c](https://github.com/DinoCore-Labs/DinoRPG-Remastered/commit/da7cc2c): setup Vue 3 + Vite setup with TypeScript, ESLint and Prettier
