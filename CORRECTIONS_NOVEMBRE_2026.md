# Bayt Al-Ilm CATK — Corrections suite aux retours des testeurs (novembre 2026)

## 1. Retours des testeurs → correction

| # | Problème signalé | Cause trouvée | Correction |
|---|---|---|---|
| 1 | **Inscription : « Server Error (500) »**, mais le compte est quand même créé | Le cache Django pointait vers un Redis qui n'existe pas sur Render. Le compte était enregistré, puis `cache.set()` (email de vérification) plantait. | Cache en base de données si `REDIS_URL` est vide (`createcachetable` dans `start.sh`). L'email et le cache ne peuvent plus faire échouer l'inscription. |
| 2 | Message **« Utilisateur with this email already exists »** (mélange FR/EN) | Message brut de Django | Message clair et traduit en FR/EN/AR + liens « Se connecter » / « Mot de passe oublié ». L'email est insensible à la casse. |
| 3 | **Icône** du site / écran d'accueil mobile | `logo.png` de 924 Ko utilisé comme favicon, fond transparent (noir sur iPhone) | favicon.ico, apple-touch-icon (fond blanc), icônes Android 192/512, manifest. Logo optimisé (924 Ko → 31 Ko). |
| 4 | **Onglet qui devient vert mais il faut retoucher** pour changer de page | Pages chargées à la demande au 1er clic + effets « survol » collants sur écran tactile + serveur Render endormi | Préchargement de toutes les pages en arrière-plan, `hoverOnlyWhenSupported`, `touch-action: manipulation`, ping de réveil du serveur et bandeau « le serveur se réveille ». |
| 5 | **Favoris lents** | Chaque carte faisait sa propre requête (`getFavorites`) puis attendait le serveur | Une seule requête pour toute la page + mise à jour instantanée (optimiste). Favoris étendus aux audios, émissions et questions. |
| 6 | **« Regarder » ouvre la vidéo en bas de page** | La position de défilement était conservée entre les pages | Remontée automatique en haut à chaque changement de page ; la vidéo est en haut de sa page. |
| 7 | **Déconnexion sans confirmation** | — | Fenêtre « Se déconnecter ? » + le token est invalidé côté serveur (blacklist). |
| 8 | **Les visiteurs ne peuvent pas poser de questions** | Seul l'admin créait les questions | Bouton « Poser une question » (visiteur ou membre). La question arrive **non publiée** dans l'admin (filtre « Questions de visiteurs en attente »). Une fois répondue et publiée, le demandeur est prévenu par email. Anti-spam : 5 questions/heure + champ piège. |
| 9 | **Téléchargements introuvables sur iPhone** | L'attribut `download` est ignoré entre domaines : l'audio s'ouvrait dans un onglet | Le serveur renvoie le fichier en pièce jointe → l'iPhone l'enregistre dans **Fichiers › Téléchargements**. Fenêtre d'aide « Où trouver mes fichiers ? » (iPhone/Android/ordinateur). Les vidéos YouTube ne sont pas téléchargeables (conditions YouTube). |
| 10 | **Textes de l'accueil non traduits** (EN/AR) | Textes écrits en dur dans le code | Tout le site est traduit (FR/EN/AR, sens droite-à-gauche pour l'arabe), traductions intégrées au code (plus de flash au chargement). |
| 11 | **« Ascenseur caché » / adaptation à l'écran** | Débordements horizontaux, barre de défilement de 6 px | `overflow-x: clip`, barre visible sur ordinateur, filtres défilables, champs en 16 px (plus de zoom iPhone), zones sûres iPhone (encoche). Testé en 390 px. |
| 12 | **Catégoriser les vidéos YouTube par thème** | — | Nouveau champ « Thème » (lié aux Catégories) + filtres par type d'émission et par thème, recherche. |
| 13 | **« Infinity:NaN »** dans le lecteur | Serveur sans requêtes « Range » + fichiers OGG sans durée | Service des médias avec Range (HTTP 206), durée de secours, affichage protégé, barre de progression déplaçable, ±15 s, vitesse, contrôles écran verrouillé. |
| 14 | « Questions/Réponses » déborde de la case (mobile) | Mot trop long | Retour à la ligne + libellé « Questions / Réponses », « Q/R » dans la barre du bas. |
| 15 | Emoji 🎓 / 📍 📧 dans le profil du Professeur | — | Logo de l'entreprise dans le cercle, vraies icônes, email/téléphone cliquables (+221 77 513 69 26). |

## 2. Sécurité (vérifiée)

- **Abonnements** : un utilisateur pouvait se créer lui-même un abonnement Premium « actif » via l'API → désormais en lecture seule.
- **Création de comptes** via `POST /users/` ouverte aux anonymes → réservée aux admins.
- **Limitation des tentatives** : connexion/inscription 10/min, questions 5/h, compteurs 120/min (anti brute-force et anti-spam).
- **Déconnexion réelle** : refresh token blacklisté ; rotation des tokens.
- **En-têtes HTTP** : CSP, HSTS, X-Frame-Options, Referrer-Policy, Permissions-Policy (Netlify) ; COOP/Referrer/X-Frame (Django).
- **Médias** : protection contre `../` (path traversal) testée.
- **Données** : une session expirée ne vide plus tout le `localStorage` (langue/thème conservés).
- `SECRET_KEY` absente → erreur explicite.

## 3. Ce que vous devez faire

1. Copier les fichiers du zip dans le dépôt (même arborescence). **Supprimer** `frontend/src/components/layout/Sidebar.tsx` (inutilisé).
2. Commit + push sur **les deux** dépôts (Render déploie depuis `peindafall/Maktaba_CATK`, Netlify depuis `faLucas17/Maktaba_CATK`) :
   ```bash
   git checkout -b fix/feedbacks-testeurs
   git add -A && git commit -m "fix: retours testeurs (inscription 500, favoris, questions visiteurs, i18n, lecteur audio, sécurité)"
   git push origin fix/feedbacks-testeurs     # puis PR -> main
   git push peinda fix/feedbacks-testeurs     # puis PR -> main
   ```
   Les migrations (`questions 0002`, `videos 0002`, `token_blacklist`) et la table de cache se créent toutes seules au démarrage (`start.sh`).
3. Sur **Render › Environment**, ajouter :
   - `FRONTEND_URL` = `https://baytalilm-catk.netlify.app` (liens dans les emails)
   - (recommandé) `ADMIN_URL` = un chemin secret, ex. `gestion-catk-2026/` → l'admin ne sera plus sur `/admin/`
   - (optionnel) `QUESTIONS_NOTIFY_EMAIL` + `EMAIL_HOST_USER` / `EMAIL_HOST_PASSWORD` (mot de passe d'application Gmail) pour recevoir/envoyer les emails
   - (optionnel) `ENABLE_API_DOCS=False` pour masquer Swagger au public
4. **⚠️ Fichiers médias perdus** : le disque d'un service Render **gratuit est effacé** à chaque redéploiement/mise en veille. C'est pourquoi `couverture_serigne_abdou.png`, `cover.png`… renvoient 404. Tant que ce n'est pas réglé, tout fichier envoyé depuis l'admin disparaîtra. Solution déjà prête dans le code : créer un bucket S3 compatible (Cloudflare R2 gratuit 10 Go, Supabase Storage, Backblaze B2…) puis ajouter sur Render `AWS_STORAGE_BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_ENDPOINT_URL`, `AWS_S3_CUSTOM_DOMAIN` (domaine public du bucket), puis ré-uploader les fichiers dans l'admin.
5. **Audios** : préférez le **MP3** ou **M4A** — Safari (iPhone/iPad) lit mal l'OGG.
6. Changer le mot de passe du superuser s'il est simple (il apparaît en commentaire dans `backend/.env`, à retirer).

## 4. Tests

```bash
cd backend && python manage.py test apps.core     # 9 tests de non-régression (inscription, favoris, questions, Range, sécurité)
cd frontend && npm run build                        # build TypeScript OK
```
