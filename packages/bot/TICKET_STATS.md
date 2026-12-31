# Statistiques des tickets Discord

Utiliser `/tickets stats` pour ouvrir un tableau de bord privé. La commande administrative `/ticket` reste indépendante. La vue initiale couvre 30 jours. Les boutons permettent de choisir 7, 30 ou 90 jours glissants, de consulter l’activité de l’équipe et d’actualiser les chiffres.

Les administrateurs voient toutes les catégories du serveur. Les autres membres doivent posséder le rôle du staff configuré pour au moins une catégorie. Chaque clic revérifie les droits et limite les résultats aux catégories autorisées. Le rôle de tout le serveur ne donne aucun accès. La commande peut apparaître dans les suggestions de Discord même si le membre ne peut consulter aucune donnée.

## Lire les chiffres

- **Tickets actifs maintenant** regroupe les tickets ouverts, pris en charge, en traitement ou en attente du joueur, quelle que soit leur ancienneté. Les tickets sans attribution font partie de ce total.
- **Tickets créés** regroupe les tickets ouverts pendant la période sélectionnée. L’état et la priorité sont ceux du jour de consultation. Les tickets résolus puis archivés apparaissent comme fermés.
- **Première réponse** mesure le temps entre la création et le premier message observé dans le salon, envoyé par un administrateur ou un membre du staff de la catégorie. Une réponse rapide envoyée par le staff compte aussi. Une prise en charge par bouton ne compte pas. L’auteur du ticket, les bots, les événements système et les webhooks sont exclus.
- **Première résolution** mesure le temps entre la création et le premier passage au statut résolu, y compris via GitHub. Les réouvertures ne remettent pas ce compteur à zéro. Une fermeture seule ne constitue pas une résolution.
- **Équipe** compte les actions manuelles effectuées pendant la période, même sur des tickets plus anciens. Chaque ligne affiche dans l’ordre les prises en charge, les résolutions et les fermetures. Les actions automatiques sont exclues. Dix personnes sont affichées par page.

Les moyennes portent sur les tickets créés pendant la période et disposant de la mesure. Le nombre de mesures figure entre parenthèses. Un tiret indique une absence de données.

## Mise en service

Appliquer la migration sur la base du bot puis reconstruire le bot avant de redémarrer son service.

```sh
pnpm --filter @dinorpg/bot db:deploy
pnpm --filter @dinorpg/bot build
```

La commande est enregistrée au démarrage. Aucun nouveau paramètre d’environnement n’est nécessaire.

Le suivi de la première réponse commence avec les tickets créés après la migration. Seul l’horodatage du premier message admissible est enregistré pour cette mesure. Aucun contenu de message n’est collecté. Un message manqué pendant une indisponibilité du bot peut allonger le délai mesuré. Les erreurs d’enregistrement produisent l’événement `ticket.reply_tracking_failed`.
