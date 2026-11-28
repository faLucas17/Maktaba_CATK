# Renommage : Maktaba CATK devient Bayt Al-Ilm CATK (novembre 2026)

## Ce qui a changé dans le code
- Nom affiché partout : **Bayt Al-Ilm CATK** (en arabe : بيت العلم).
- Site web : en-tête, pied de page, titres d'onglet, page de connexion, lecteur audio, manifest (nom court « Bayt Al-Ilm »), balises de partage WhatsApp/Facebook.
- Nouveau logo : favicon, icônes iPhone/Android, icônes de l'application installable, image de partage (`og-image.jpg`).
- Backend : sujets et contenus des emails, administration Django, documentation de l'API.
- Application mobile Flutter : nom, icônes Android et iOS, écran de démarrage avec le nouvel emblème, identifiant `sn.catk.baytalilm` (remplace `com.example.maktaba_catk`, refusé par les stores).
- Docker, CI, scripts et documentation.

## Ce qui ne change PAS (volontairement)
- L'adresse de l'API Render `maktaba-catk.onrender.com` : Render ne permet pas de changer le sous-domaine d'un service. Elle reste invisible pour les visiteurs.
- Les noms des dépôts GitHub `Maktaba_CATK` (les renommer casserait les liaisons Render et Netlify).
- Le bucket Cloudflare R2 s'il est déjà créé (son nom n'est jamais visible).
- Les clés de stockage du navigateur (`catk-...`) : les utilisateurs restent connectés.

## Étapes manuelles après la fusion
1. **Netlify** : Site configuration > Change site name > `baytalilm-catk`.
   Nouvelle adresse : https://baytalilm-catk.netlify.app (l'ancienne adresse cesse de fonctionner, Netlify ne redirige pas).
2. **Render** > Environment, remplacer l'ancienne adresse Netlify par la nouvelle :
   - `CORS_ALLOWED_ORIGINS=https://baytalilm-catk.netlify.app`
   - `CSRF_TRUSTED_ORIGINS=https://baytalilm-catk.netlify.app,https://maktaba-catk.onrender.com`
   - `FRONTEND_URL=https://baytalilm-catk.netlify.app`
   - `DEFAULT_FROM_EMAIL=Bayt Al-Ilm CATK <adresse validée dans Brevo>`
3. Docker en local : les noms de base ont changé (`bayt_al_ilm_catk`). Faire `docker compose down -v` puis `docker compose up` (efface la base locale de développement uniquement).
