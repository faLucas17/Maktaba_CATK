import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/globals.css';
import './styles/components.css';

// Appliquer le thème AVANT le rendu React
try {
  const stored = localStorage.getItem('catk-ui-storage');
  // Si l'utilisateur a déjà choisi → on respecte son choix
  // Sinon (nouveau visiteur) → mode sombre par défaut
  const isDark = stored ? JSON.parse(stored)?.state?.isDarkMode ?? true : true;

  if (isDark) {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
} catch {
  // En cas d'erreur, on applique le mode sombre par défaut
  document.documentElement.classList.add('dark');
}

// Après un nouveau déploiement Netlify, les anciens fichiers JS (avec hash) n'existent plus.
// Un onglet resté ouvert sur l'ancienne version échoue alors en ouvrant une page
// (« 'text/html' is not a valid JavaScript MIME type » sur Safari). On recharge UNE fois
// pour récupérer la nouvelle version, au lieu d'afficher une erreur.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  const KEY = 'catk-chunk-reload-at';
  const last = Number(sessionStorage.getItem(KEY) || 0);
  if (Date.now() - last > 10_000) {
    sessionStorage.setItem(KEY, String(Date.now()));
    window.location.reload();
  }
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);