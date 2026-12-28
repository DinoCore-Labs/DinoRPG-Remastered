# Cartes publiques des bugs

## Installation

Le bot utilise la base dédiée `dinorpg_bot`, le webhook GitHub existant et `GITHUB_SYNC_ENABLED=true`. Une seule instance du bot doit tourner. La langue des cartes suit `BOT_PUBLIC_LOCALE`. Les réponses privées suivent la langue Discord de chaque membre.

Avec les variables du bot chargées, depuis la racine du dépôt, avant le redémarrage du service, exécuter les commandes suivantes.

```sh
pnpm --filter @dinorpg/bot build
pnpm --filter @dinorpg/bot test:unit
pnpm --filter @dinorpg/bot db:deploy
```

Après redémarrage, utiliser **/bugs setup dans le salon texte public choisi**, par exemple 📋・bugs-connus. Réserver l’écriture au bot et au staff. Le bot doit pouvoir voir le salon, lire l’historique, envoyer des messages et intégrer des liens. Un seul salon est configuré par serveur. Le renommer conserve son identifiant.

## Ce qui sera publié

Le lancement reprend les bugs publics déjà reliés à GitHub par le staff. Vérifier leurs titres avant activation. Plusieurs tickets de bug liés à une même issue partagent une carte. Un ticket privé nouvellement créé, une suggestion ou une issue sans ticket de bug public lié ne suffit pas. Le bot vérifie que le dépôt est public et ne lit pour la carte ni conversations, ni captures, ni identités des auteurs. Le titre GitHub et le lien sont publics.

Le nombre retourné par la configuration ou la synchronisation correspond aux issues éligibles, y compris les cartes masquées ou archivées. La file GitHub traite les issues progressivement. Le tableau est actualisé toutes les 15 secondes, vérifié toutes les 30 minutes et resynchronisé quotidiennement.

| Commande administrateur | Effet                                                                      |
| ----------------------- | -------------------------------------------------------------------------- |
| /bugs setup             | Active les cartes dans le salon courant                                    |
| /bugs sync              | Relance la récupération des issues éligibles                               |
| /bugs rebuild           | Vérifie les messages et restaure les cartes manquantes au prochain passage |
| /bugs hide issue:42     | Masque durablement une carte                                               |
| /bugs publish issue:42  | Réaffiche un bug lié encore admissible                                     |
| /bugs config jours:7    | Retire les cartes déployées après 1 à 365 jours, 7 par défaut              |
| /bugs stats             | Compte les cartes visibles, abonnements et signalements                    |

La fermeture GitHub avec le motif completed laisse la carte en attente de déploiement. Utiliser la commande existante `/ticket deploye` avec le numéro de l’issue, la version et la confirmation. Elle nécessite un ticket résolu encore lié avec un salon. Le retrait supprime uniquement le message Discord et conserve les données pour une réouverture.

Les boutons activent ou annulent séparément un signalement et un abonnement. Le compteur reflète les clics des membres distincts. Les abonnés reçoivent le dernier changement important en message privé si Discord l’autorise. En cas de problème, consulter les événements `bugs.refresh_failed`, `bugs.dm_failed` et `github.sync_retry`.

## Vérification après installation

1. Vérifier qu’un bug existant a une seule carte, puis relancer la synchronisation.
2. Tester les deux boutons depuis un compte membre et recliquer pour annuler.
3. Supprimer une carte de test et lancer la reconstruction.
4. Sur une issue de test liée, vérifier la fermeture, la confirmation du déploiement puis la réouverture.
