# Relances et archivage des tickets

Le bot vérifie les échéances chaque minute. Seuls les tickets dotés d’un salon et d’un message de contrôle sont concernés. Les messages utilisent la langue du ticket.

## En attente du joueur

Quand le staff passe un ticket en `WAITING_USER`, le bot mentionne uniquement son auteur après 48 h. À 5 jours, il indique la date relative de fermeture. À 7 jours, il passe le salon en lecture seule et inscrit la fermeture dans l’historique. Après une panne, le bot conserve les intervalles entre les envois réussis et la fermeture.

Une réponse de l’auteur dans le salon, même une image seule, interrompt les relances. Le ticket revient en cours de traitement ou redevient ouvert si personne ne le gère. Les messages du staff, des autres joueurs, des bots et des webhooks ne comptent pas. Avant chaque action, le bot consulte aussi l’historique pour retrouver les réponses reçues pendant un arrêt.

## Tickets résolus

Un ticket résolu passe en lecture seule au bout de 72 h. Pour une issue GitHub liée, le délai commence au plus tôt à l’envoi de la notification de déploiement si elle est terminée, ou de fermeture dans les autres cas. Sans notification de la révision courante, le ticket reste consultable et modifiable.

Une réponse de l’auteur après résolution suspend l’archivage. Le staff devra alors fermer le ticket manuellement. Le bot ne rouvre pas l’issue GitHub. Les salons archivés peuvent être rouverts avec les contrôles habituels.

## Configuration

| Variable              | Valeur par défaut                |
| --------------------- | -------------------------------- |
| TICKET_FOLLOWUP_TYPES | BUG,SUGGESTION,TRANSLATION,OTHER |
| TICKET_REMINDER_HOURS | 48                               |
| TICKET_WARNING_HOURS  | 120                              |
| TICKET_CLOSE_HOURS    | 168                              |
| TICKET_ARCHIVE_HOURS  | 72                               |

Les trois premiers délais sont comptés depuis le début de l’attente et doivent être strictement croissants. Chaque durée doit être un nombre entier de 1 à 8 760 heures. Une configuration invalide désactive le suivi et produit un événement `ticket.followup_disabled`.

Compte, signalement et sécurité sont exclus par défaut. Pour désactiver le suivi, définir `TICKET_FOLLOWUP_TYPES=`. Les délais continuent de courir pour les catégories désactivées. Au redémarrage, le bot applique la configuration aux tickets existants.

## Déploiement

Arrêter le service du bot et vérifier que sa connexion pointe vers sa propre base. Depuis la racine du dépôt, exécuter les commandes suivantes avec l’environnement du bot chargé.

```sh
pnpm --filter @dinorpg/bot db:deploy
pnpm --filter @dinorpg/bot build
```

La migration accorde aux tickets déjà en attente ou résolus le délai complet à partir de son exécution. Vérifier que le bot peut voir les salons, lire leur historique, écrire et gérer les permissions. Redémarrer une seule instance du service. En cas d’échec, consulter les événements `ticket.followup_failed`.
