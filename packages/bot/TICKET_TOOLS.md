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

Redémarrer le service. Pour un ancien ticket, un administrateur peut actualiser le panneau avec `/ticket controles` dans le salon concerné. Le bot modifie le message existant en conservant le résumé et les captures. Si le message manque, il recrée uniquement les contrôles. Les boutons d’un ancien panneau remplacé ne sont plus utilisables. Le bot doit pouvoir gérer les salons et leurs permissions pour les reclasser.

## Vérifications avant la mise en production

Utiliser un serveur et un jeton de test séparés. Vérifier les scénarios suivants avec un compte joueur et un compte du staff.

1. Joindre une image à un bug, puis actualiser deux fois les contrôles. Vérifier que le résumé et la capture restent sur un seul message et que l’aperçu GitHub contient le lien vers ce message. Annuler la publication.
2. Restreindre l’accès à un salon auparavant public. Vérifier que son titre ne figure plus dans les propositions de doublons du joueur.
3. Transférer un ticket pendant qu’un autre modérateur remplit un formulaire. Vérifier que le formulaire périmé est refusé. Si la publication GitHub reste incertaine, vérifier le dépôt puis associer l’issue existante ou suivre la procédure de déblocage avant de résoudre ou de fermer.
4. Répondre à un ticket en attente avant sa fermeture. Vérifier les droits d’écriture et le retour en traitement. Sur un autre ticket résolu, contrôler l’archivage puis la réouverture.
5. Envoyer un avis en tant qu’auteur. Vérifier que la confirmation est privée, qu’un deuxième envoi est refusé, que les statistiques sont limitées aux catégories autorisées et que seul un administrateur peut lire le commentaire.
