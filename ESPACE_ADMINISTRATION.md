# Espace Administration intégré (novembre 2026)

Tout ce qui se faisait dans l'admin Django se fait maintenant dans l'application,
à l'adresse **/administration** (lien « Administration » dans le menu du compte).

## Qui peut y accéder
- Les comptes dont le rôle est **Admin** ou **Super Admin**, ainsi que les comptes Django « staff » ou « superuser ».
- Les membres et visiteurs voient « Accès réservé » ; l'API répond 403.
- Seul un **super administrateur** peut nommer un administrateur, donner les droits « superuser »
  ou modifier/supprimer un compte super administrateur. Personne ne peut supprimer ni désactiver son propre compte.

## Ce qu'on y trouve (19 sections, comme dans l'admin Django)
- Contenus : enseignements, mots-clés, audios, émissions, documents, catégories (avec sous-catégories).
- Questions / Réponses : questions (filtre « visiteurs en attente »), réponses audio directement dans la fiche de la question.
- Utilisateurs : comptes, préférences, favoris, collections, activités, badges, badges attribués.
- Abonnements et dons : formules, abonnements, paiements, contributions.
- Tableau de bord (chiffres, questions en attente, fréquentation) et Journal des actions.

Pour chaque section : recherche, filtres, tri, pagination, ajout, modification, suppression,
envoi de fichiers (avec barre de progression), actions groupées (publier, dépublier, archiver,
mettre en vedette, rejeter, activer, désactiver, déconnecter de tous les appareils...).

## Automatismes
- Durée d'un audio ou d'une réponse calculée toute seule à partir du fichier (bibliothèque `mutagen`).
- Taille des fichiers, auteur et date de publication remplis automatiquement.
- Miniature YouTube régénérée quand le lien change.
- Question publiée avec au moins une réponse : statut « Répondue » et email au demandeur.
- Chaque action est inscrite dans le journal (même journal que l'admin Django).

## Ajouter un nouveau modèle plus tard
Déclarer une `Resource` dans `backend/apps/backoffice/resources.py` : l'écran apparaît
automatiquement dans l'application, sans toucher au frontend.

## L'admin Django reste disponible en secours
Il reste à l'adresse définie par `ADMIN_URL` sur Render, pour dépanner si besoin.
