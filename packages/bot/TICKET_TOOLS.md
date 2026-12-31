# Outils de modération des tickets

Les nouveaux contrôles apparaissent sous les boutons de gestion du ticket. Les boutons sont visibles dans le salon, mais le bot vérifie les droits à chaque clic et à la validation du formulaire. L’auteur du ticket ne peut pas utiliser ces outils, même s’il fait partie de l’équipe.

## Rechercher un ticket

- `/tickets search numero:42` retrouve le ticket 42.
- `/tickets search joueur:@Joueur` liste les tickets de cet utilisateur Discord, du plus récent au plus ancien. Ajouter `page:2` pour voir les dix suivants.
- Combiner les deux filtres pour vérifier qu’un ticket appartient à ce joueur.

Les résultats sont privés et limités aux catégories autorisées, comme pour [les statistiques](TICKET_STATS.md). La recherche inclut les tickets archivés. Elle donne le numéro, la catégorie sous forme d’icône, le statut, la date et le lien vers le salon s’il existe. Elle ne contient ni le titre, ni la description, ni les notes.

## Intervenir dans le salon

Si le ticket est attribué, seuls son responsable et les administrateurs peuvent transférer, répondre avec un modèle ou reclasser le ticket. Un ticket résolu ou fermé permet uniquement de consulter les notes parmi ces nouveaux outils.

- **Transférer** ouvre un sélecteur de membres. Choisir un autre membre de l’équipe de la catégorie ou un administrateur qui peut lire l’historique et écrire dans le salon. Un ticket ouvert passe en prise en charge. Les autres statuts et les délais de relance en cours sont conservés.
- **Ajouter une note** enregistre jusqu’à 1 000 caractères en base. Tous les membres autorisés de la catégorie peuvent contribuer sans reprendre le ticket.
- **Notes internes** fournit un fichier texte dans une réponse éphémère. Le contenu ne figure ni dans le salon, ni dans l’historique général, ni dans GitHub. Les notes sont attachées à leur catégorie d’origine. Elles redeviennent accessibles si le ticket revient dans cette catégorie. Ne pas y copier de mots de passe ou de secrets.
- **Réponse rapide** propose quatre messages dans la langue du ticket. Vérifier le texte avant de valider. Le bot envoie le modèle dans le salon et mentionne uniquement l’auteur. Cette réponse compte dans la mesure du délai de première réponse. Elle ne change pas le statut. Utiliser le bouton d’attente pour démarrer les relances.
- **Reclasser** déplace et renomme le salon en conservant son numéro. Le ticket revient à l’état ouvert, sans attribution ni relances actives. Les transferts et reclassements sont consignés dans l’historique.

## Confidentialité du reclassement

Le reclassement exige des droits sur les deux catégories et une destination active de même visibilité. Le nouveau rôle du staff accède à **tout l’historique du salon**, pièces jointes comprises. Vérifier avant validation que cette équipe est habilitée à lire la conversation. Le bot remplace le rôle de l’ancienne équipe dans les permissions du salon, sans synchroniser les permissions de la catégorie Discord.

Le bot refuse de modifier un salon dont les permissions ont été personnalisées, un ticket lié à une issue GitHub ou en cours d’association, ou un ticket déjà associé à une carte de suggestion. En cas d’échec, contrôler le statut, le nom du salon et ses permissions avant de réessayer.

## Déploiement

Avec l’environnement de la base du bot chargé, arrêter le service puis exécuter depuis la racine du dépôt les commandes suivantes.

```sh
pnpm --filter @dinorpg/bot db:deploy
pnpm --filter @dinorpg/bot build
```

Redémarrer le service. Pour un ancien ticket, un administrateur peut publier les nouveaux boutons avec `/ticket controles` dans le salon concerné. Le bot doit pouvoir gérer les salons et leurs permissions pour les reclasser.
