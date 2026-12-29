# Acceptation du règlement Discord

Le bot utilise une seule instance et le serveur défini par `GUILD_ID`. Avant la première publication, la progression fonctionne comme auparavant. Après publication, la version la plus récente est proposée aux nouveaux membres. La première publication fixe la date de démarrage du contrôle.

## Préparer le serveur

- Laisser `@everyone` consulter BIENVENUE, notamment le salon du règlement et son historique. Garder les salons communautaires réservés aux rangs. Vérifier les permissions cumulées des rôles de langue et de contribution.
- Le bot doit pouvoir lire le salon du règlement, consulter son historique, écrire, intégrer des liens et gérer les rôles. Placer son rôle au-dessus des dix rangs configurés par `ROLE_LVL0` à `ROLE_LVL9`.
- Utiliser un salon textuel ou d’annonces. Le panneau reprend l’icône du serveur. Le choix de langue du panneau concerne uniquement la lecture du règlement.
- Sauvegarder la base du bot. Dans l’environnement habituel de déploiement, vérifier que `BOT_DATABASE_URL` cible `dinorpg_bot`. Depuis la racine du dépôt, après installation des dépendances, exécuter les commandes suivantes puis redémarrer l’unique service du bot.

```sh
pnpm --filter @dinorpg/bot build
pnpm --filter @dinorpg/bot test:unit
pnpm --filter @dinorpg/bot db:deploy
```

## Activer dans le salon du règlement

Les cinq commandes exigent la permission Administrateur. Les réponses aux commandes sont privées.

1. Lancer `/rules setup` pour prévisualiser le panneau sans activation. Vérifier le salon avant publication, car le bot conservera son identifiant.
2. Lancer `/rules publish` dans ce salon. Une nouvelle publication identique réutilise la version et le message. Modifier les textes dans `src/rules/content.ts`, reconstruire et redémarrer le bot puis publier pour créer une nouvelle version.
3. Vérifier `/rules status` pour la version et le nombre de signataires distincts de cette version. Utiliser `/rules check joueur` pour la dernière acceptation historique, même si le membre a quitté puis rejoint le serveur.
4. Si le message a été supprimé, utiliser `/rules refresh` dans le même salon. Si le texte a changé, utiliser `/rules publish`.

## Vérifier avant la bascule

Tester avec un compte qui rejoint après publication, de préférence sur un serveur de test. Conserver le filtrage natif pendant les essais. Il peut demander une validation supplémentaire avant les boutons. Vérifier que le compte ne reçoit aucun rang ni XP avant le clic, même après une synchronisation. Choisir la langue, vérifier le texte privé puis accepter. Contrôler le rang et la commande de vérification. Vérifier que les tickets privés restent invisibles.

Pour une seule acceptation, passer sur invitation uniquement et désactiver les règles natives après les essais. Le bot contrôle les rangs et l’XP. Il ne reproduit pas les restrictions Discord sur les messages privés ou les réactions. Vérifier à nouveau le parcours avec un nouveau membre. Si le bot est indisponible, les nouveaux membres restent sans rang. En cas de retour à l’ancien bot, réactiver d’abord le filtrage natif et contrôler les membres en attente.

## Historique et retours

Les membres présents avant la première publication ont sept jours (168 heures) pour accepter. Si la version 1 existait avant la migration de transition, le délai commence à la migration. Les nouveaux arrivants doivent accepter immédiatement.

Le bot tente un seul MP multilingue par membre humain concerné, avec la date limite et le lien du panneau. Un MP fermé ou une interruption pendant l’envoi peut empêcher la réception. Vérifier les MP non confirmés avec `/rules status` et annoncer aussi la date dans le serveur. Cette commande compte les signatures de la version actuelle et ne mesure pas le nombre de membres encore bloqués.

Le bot contrôle l’échéance au démarrage puis toutes les minutes. À l’échéance les membres sans accord ne gagnent plus d’XP. Le bot vérifie le panneau et retire uniquement les rôles `ROLE_LVL0` à `ROLE_LVL9` des anciens non-signataires. Les autres rôles et les données de progression restent intacts. En cas de panne, le traitement reprend au redémarrage. Si le panneau manque, restaurer le message avec `/rules refresh` pour permettre la reprise. Vérifier les erreurs `rules.transition_failed` et la hiérarchie des rôles si un retrait échoue.

Une nouvelle version ne révoque pas les accès acquis. Le bot conserve le texte publié, la langue, la date d’adhésion et celle du clic. Un départ suivi d’un retour exige un nouvel accord et restaure le rang selon l’XP enregistrée. En cas d’échec Discord après enregistrement, recliquer ou utiliser `/syncroles` après correction des permissions.
