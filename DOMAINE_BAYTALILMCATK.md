# Nom de domaine : baytalilmcatk.com (décembre 2026)

Acheté chez Cloudflare Registrar (renouvellement automatique, expire le 7 décembre 2027).

## Adresses
| Adresse | Service |
|---|---|
| https://baytalilmcatk.com | Site (Netlify), domaine principal |
| https://www.baytalilmcatk.com | Redirige vers le domaine principal |
| https://api.baytalilmcatk.com | API Django (Render) |
| https://baytalilm-catk.netlify.app | Ancienne adresse du site, redirige vers le domaine |
| https://maktaba-catk.onrender.com | Adresse technique Render, continue de fonctionner |

## DNS chez Cloudflare (tous en « DNS only », nuage gris)
| Type | Nom | Cible |
|---|---|---|
| CNAME | @ | baytalilm-catk.netlify.app |
| CNAME | www | baytalilm-catk.netlify.app |
| CNAME | api | maktaba-catk.onrender.com |

## Variables Render
- `ALLOWED_HOSTS=.onrender.com,api.baytalilmcatk.com`
- `CORS_ALLOWED_ORIGINS=https://baytalilmcatk.com,https://www.baytalilmcatk.com,https://baytalilm-catk.netlify.app`
- `CSRF_TRUSTED_ORIGINS=https://baytalilmcatk.com,https://www.baytalilmcatk.com,https://api.baytalilmcatk.com,https://maktaba-catk.onrender.com`
- `FRONTEND_URL=https://baytalilmcatk.com`

## Code
- `frontend/.env.production` : `VITE_API_URL=https://api.baytalilmcatk.com/api/v1`
- `mobile/lib/core/constants/api_constants.dart` : API sur `api.baytalilmcatk.com`
