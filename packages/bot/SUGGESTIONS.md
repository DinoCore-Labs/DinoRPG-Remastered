# Suggestions communautaires

## Activation

Le tableau est facultatif. Il utilise la même application GitHub et la même instance du bot que les tickets. La création des cartes et les votes fonctionnent sans GitHub. Activer `GITHUB_SYNC_ENABLED=true` pour synchroniser les issues après acceptation. Charger l’environnement habituel et vérifier que `BOT_DATABASE_URL` cible `dinorpg_bot`. Sauvegarder la base puis exécuter depuis la racine du dépôt avant de redémarrer le service.

```sh
pnpm --filter @dinorpg/bot build
pnpm --filter @dinorpg/bot test:unit
pnpm --filter @dinorpg/bot db:deploy
```

1. Choisir un salon texte dédié, par exemple 💡・suggestions. Réserver la publication dans le salon au bot et au staff. Les membres doivent pouvoir lire le salon et écrire dans les fils publics.
2. Autoriser le bot à voir le salon, lire l’historique, envoyer des messages, intégrer des liens, créer des fils publics et écrire dans ces fils.
3. Vérifier les titres des tickets publics ouverts et des issues existantes. Lancer `/suggestions setup` dans le salon choisi. La commande enregistre son identifiant et reprend les suggestions publiques ouvertes avec un salon ainsi que les suggestions déjà liées à GitHub. Si le tableau était déjà configuré, la reprise est automatique au redémarrage. Renommer ce salon conserve la configuration.
4. Si aucune carte n’apparaît, vérifier le nombre d’issues éligibles, la visibilité du ticket et son salon, les permissions et les événements `suggestions.refresh_failed` et `github.sync_retry`.

## Du ticket au développement

1. Un joueur choisit **Suggestion** dans le panneau habituel. Dès que le salon du ticket public est créé, le bot publie une carte avec le titre et un lien vers ce salon. Les votes sont ouverts. Le tableau ne recopie ni le texte du formulaire, ni les images, ni les identifiants des votants.
2. Le staff peut étudier ou refuser la proposition sans créer d’issue. Pour la retenir, utiliser **Accepter la suggestion** dans le ticket. Un administrateur peut aussi choisir le statut **Acceptée** via `/suggestions status` en indiquant le numéro du ticket. Cette commande fonctionne aussi avec les anciens tickets dont le résumé ne comporte pas le bouton.
3. L’acceptation ferme le scrutin. Elle ne publie rien sur GitHub. Dans le ticket, choisir ensuite **Créer une issue GitHub** ou **Associer une issue** et confirmer. Ces actions nécessitent une carte acceptée et non masquée.
4. Après synchronisation, le même message pointe vers GitHub. Les votes, le fil, les abonnements et la réponse sont conservés. Si une carte existe déjà pour cette issue, elle reste la référence. Le bot y fusionne les abonnements et les votes. Pour un membre ayant voté deux fois, le vote de la carte de référence prévaut. La carte en double est retirée, son fil reste dans Discord.

Fermer ou résoudre un ticket non lié retire sa carte du salon. La réouverture permet de retrouver les votes enregistrés. Pour laisser un refus visible, utiliser le statut **Refusée** sans clôturer le ticket.

## Participation

Les boutons utilisent le même contrôle d’acceptation du règlement que la progression. Le délai de sept jours des membres déjà présents est conservé. Chaque clic reçoit une réponse visible uniquement par son auteur.

- **Pour et Contre** enregistrent un seul choix par compte Discord. Cliquer sur l’autre bouton change le vote. Répéter son choix le retire. Le pourcentage correspond aux votes favorables divisés par les suffrages exprimés.
- **Suivre / Ne plus suivre** active ou coupe les messages privés sur les changements de statut, indépendamment du vote. Les messages dépendent des paramètres Discord. Si plusieurs changements se succèdent avant l’envoi, le dernier est retenu.
- **Discuter** crée ou retrouve un fil public associé à la carte.
- **Classement** affiche les dix premières cartes visibles par nombre de votes pour. Les égalités sont départagées par le plus petit nombre de votes contre, puis par l’identifiant croissant de la carte.

Les cartes suivent la langue `BOT_PUBLIC_LOCALE`. Les confirmations et notifications suivent la langue Discord du membre. Les titres GitHub et réponses du staff conservent leur texte original.

## Administration

| Commande               | Effet                                                              |
| ---------------------- | ------------------------------------------------------------------ |
| `/suggestions setup`   | Active le tableau dans le salon courant                            |
| `/suggestions sync`    | Compte les tickets ouverts et actualise les issues liées           |
| `/suggestions rebuild` | Vérifie et restaure les messages manquants                         |
| `/suggestions top`     | Consulte le classement                                             |
| `/suggestions status`  | Choisit le statut d’une suggestion avec une réponse facultative    |
| `/suggestions reply`   | Publie ou remplace la réponse officielle, limitée à 900 caractères |
| `/suggestions clear`   | Retire la réponse officielle                                       |
| `/suggestions hide`    | Retire la carte en conservant les votes et le fil                  |
| `/suggestions publish` | Réaffiche une suggestion masquée                                   |

Pour cibler une carte, renseigner un seul paramètre, `ticket` pour le numéro Discord ou `issue` pour le numéro GitHub après association. Les commandes exigent la permission Administrateur. Le statut Discord est local au tableau et ne modifie pas les labels GitHub.

Le statut En développement nécessite une issue liée. Les phases À l’étude, Acceptée, En développement, Reportée et Refusée suspendent les votes et conservent le résultat. Le staff peut rouvrir le scrutin. Une fermeture GitHub prévaut sur la phase locale. Une issue terminée reste en attente de déploiement jusqu’à la confirmation avec `/ticket deploye` sur un ticket résolu éligible. Une réouverture rétablit la phase locale.

La création du ticket déclenche une actualisation immédiate. Un contrôle toutes les 15 secondes rattrape les créations interrompues. Le bot vérifie les messages toutes les 30 minutes et relance la synchronisation GitHub quotidiennement. Le contrôle de visibilité du dépôt est mis en cache cinq minutes. Masquer une carte ne supprime pas le fil public associé.

## Essai après déploiement

Avec une suggestion de test sans issue, vérifier la création automatique de la carte, le remplacement et le retrait d’un vote, le classement, le fil, puis l’abonnement depuis un compte membre. Passer la carte à l’étude et vérifier le verrouillage des votes. Accepter, lier à GitHub et vérifier la conservation du message et des votes. Tester ensuite la restauration d’un message supprimé et la notification de déploiement.
