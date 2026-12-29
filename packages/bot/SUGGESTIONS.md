# Suggestions communautaires

## Activation

Le tableau est facultatif. Il utilise la même application GitHub et la même instance du bot que les tickets. Charger l’environnement habituel avec `GITHUB_SYNC_ENABLED=true` et vérifier que `BOT_DATABASE_URL` cible `dinorpg_bot`. Sauvegarder la base puis exécuter depuis la racine du dépôt avant de redémarrer le service.

```sh
pnpm --filter @dinorpg/bot build
pnpm --filter @dinorpg/bot test:unit
pnpm --filter @dinorpg/bot db:deploy
```

1. Choisir un salon texte dédié, par exemple 💡・suggestions. Réserver la publication dans le salon au bot et au staff. Les membres doivent pouvoir lire le salon et écrire dans les fils publics.
2. Autoriser le bot à voir le salon, lire l’historique, envoyer des messages, intégrer des liens, créer des fils publics et écrire dans ces fils.
3. Vérifier les titres des issues existantes. Lancer `/suggestions setup` dans le salon choisi. La commande enregistre son identifiant et reprend les suggestions publiques déjà liées par le staff. Renommer ce salon conserve la configuration.
4. Si aucune carte n’apparaît, vérifier le nombre d’issues éligibles, le lien GitHub du ticket, les permissions et les événements `suggestions.refresh_failed` et `github.sync_retry`.

Le tableau regroupe les tickets de type SUGGESTION par issue GitHub. Seuls les tickets publics à la création, associés par le staff au dépôt du projet, sont éligibles. La carte affiche le titre GitHub cliquable, le statut, les votes et la réponse officielle éventuelle. Elle ne recopie ni le contenu du ticket, ni ses images, ni les identifiants des votants.

## Participation

Les boutons utilisent le même contrôle d’acceptation du règlement que la progression. Le délai de sept jours des membres déjà présents est conservé. Chaque clic reçoit une réponse visible uniquement par son auteur.

- **Pour et Contre** enregistrent un seul choix par compte Discord. Cliquer sur l’autre bouton change le vote. Répéter son choix le retire. Le pourcentage correspond aux votes favorables divisés par les suffrages exprimés.
- **Suivre / Ne plus suivre** active ou coupe les messages privés sur les changements de statut, indépendamment du vote. Les messages dépendent des paramètres Discord. Si plusieurs changements se succèdent avant l’envoi, le dernier est retenu.
- **Discuter** crée ou retrouve un fil public associé à la carte.
- **Classement** affiche les dix premières cartes visibles par nombre de votes pour. Les égalités sont départagées par le plus petit nombre de votes contre, puis par le numéro croissant de l’issue.

Les cartes suivent la langue `BOT_PUBLIC_LOCALE`. Les confirmations et notifications suivent la langue Discord du membre. Les titres GitHub et réponses du staff conservent leur texte original.

## Administration

| Commande               | Effet                                                              |
| ---------------------- | ------------------------------------------------------------------ |
| `/suggestions setup`   | Active le tableau dans le salon courant                            |
| `/suggestions sync`    | Redemande les informations GitHub des issues liées                 |
| `/suggestions rebuild` | Vérifie et restaure les messages manquants                         |
| `/suggestions top`     | Consulte le classement                                             |
| `/suggestions status`  | Choisit le statut d’une issue ouverte avec une réponse facultative |
| `/suggestions reply`   | Publie ou remplace la réponse officielle, limitée à 900 caractères |
| `/suggestions clear`   | Retire la réponse officielle                                       |
| `/suggestions hide`    | Retire la carte en conservant les votes et le fil                  |
| `/suggestions publish` | Réaffiche une suggestion liée                                      |

Utiliser le numéro de l’issue GitHub pour les commandes ciblées. Les commandes exigent la permission Administrateur. Le statut Discord est local au tableau et ne modifie pas les labels GitHub.

Chaque nouvelle suggestion liée à une issue ouverte commence avec les votes ouverts. Les phases À l’étude, Acceptée, En développement, Reportée et Refusée suspendent les votes et conservent le résultat. Le staff peut rouvrir le scrutin. Une fermeture GitHub prévaut sur la phase locale. Une issue terminée reste en attente de déploiement jusqu’à la confirmation avec `/ticket deploye` sur un ticket résolu éligible. Une réouverture rétablit la phase locale.

L’actualisation se fait toutes les 15 secondes. Le bot vérifie les messages toutes les 30 minutes et relance la synchronisation GitHub quotidiennement. Le contrôle de visibilité du dépôt est mis en cache cinq minutes. Masquer une carte ne supprime pas le fil public associé.

## Essai après déploiement

Avec une suggestion de test, vérifier la création d’une seule carte pour deux tickets liés, le remplacement et le retrait d’un vote, le classement, le fil, puis l’abonnement depuis un compte membre. Passer la carte à l’étude et vérifier le verrouillage des votes. Tester ensuite la restauration d’un message supprimé et la notification de déploiement.
