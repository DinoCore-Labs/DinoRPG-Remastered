# Journaux du bot Discord

Le bot écrit un objet JSON par ligne. Les événements de niveau debug et info vont sur la sortie standard, les avertissements et erreurs sur la sortie d’erreur. Le bot ne crée aucun fichier de journal et n’ajoute aucune table.

La variable optionnelle `BOT_LOG_LEVEL` dans le fichier `.env` du bot fixe le niveau minimal au démarrage. Utiliser `info` par défaut, `debug` pour examiner une synchronisation, `warn` pour les incidents et `error` pour les erreurs seules. Une valeur inconnue revient à `info`.

## Lecture sur le VPS

Avec une unité systemd dont les deux sorties vont dans le journal, remplacer la valeur de SERVICE par son nom réel. Les filtres JSON utilisent jq. Les lignes qui ne sont pas du JSON sont ignorées.

```bash
SERVICE=dinorpg-bot.service
sudo journalctl -u "$SERVICE" -n 50 -f -o cat
```

Pour isoler les incidents depuis une heure, filtrer le champ JSON level. La priorité systemd peut différer du niveau applicatif.

```bash
sudo journalctl -u "$SERVICE" --since '1 hour ago' -o cat --no-pager |
  jq -Rc 'fromjson? | select(.service=="dinorpg-bot" and (.level=="warn" or .level=="error"))'
```

Pour retrouver le ticket 42 ou les traitements de son issue 1600, adapter les deux numéros.

```bash
sudo journalctl -u "$SERVICE" --since today -o cat --no-pager |
  jq -Rc 'fromjson? | select(.service=="dinorpg-bot" and (.ticketId==42 or .issueNumber==1600))'
```

## Interprétation

| Événement                                   | Action                                                                                                                                                           |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| bot.start_failed                            | Vérifier les derniers jalons db.ready, github.webhook_ready si activé, bot.commands et bot.ready. Vérifier la configuration localement sans envoyer les secrets. |
| bot.exception ou bot.rejection              | Le processus sort avec le code 1. Vérifier la politique de redémarrage du service.                                                                               |
| github.publish_failed ou github.link_failed | Avant de republier, vérifier si l’issue existe déjà et utiliser le bouton d’association si nécessaire.                                                           |
| github.sync_retry ou github.notice_retry    | Vérifier si le numéro de tentative augmente, puis inspecter les droits et la disponibilité du service concerné.                                                  |
| ticket.controls_failed                      | Après vérification des permissions, utiliser /ticket controles dans le salon concerné.                                                                           |
| xp.role_missing ou xp.role_unconfigured     | Vérifier ROLE_LVL suivi du niveau indiqué et la hiérarchie des rôles Discord.                                                                                    |

## Confidentialité

Le journal applicatif conserve uniquement les événements connus, les numéros techniques autorisés et certains codes d’erreur. Il exclut les noms, identifiants Discord, saisies, en-têtes HTTP, messages d’exception et traces de pile. Un numéro de ticket peut permettre un rapprochement avec la base, donc limiter l’accès aux journaux. Les sorties de Node, de systemd et des outils de maintenance sont distinctes et ne passent pas par ce filtre.
