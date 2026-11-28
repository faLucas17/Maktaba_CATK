import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, History, LayoutDashboard, Loader2, Menu, Moon, ShieldAlert, Sun, X } from 'lucide-react';
import LogoMark from '../assets/logo-mark.png';
import { authService } from '../services/authService';
import { useAuthStore } from '../stores/authStore';
import { useUIStore } from '../stores/uiStore';
import { Dashboard } from './Dashboard';
import { LogPage } from './LogPage';
import { ResourceFormPage } from './ResourceForm';
import { ResourceList } from './ResourceList';
import { errorText } from './api';
import { Icon, useAdminMeta } from './shared';
import { cn } from '../utils/helpers';

/* ------------------------------------------------------------------ menu latéral */
const Sidebar = ({ onNavigate }: { onNavigate?: () => void }) => {
  const meta = useAdminMeta();
  const link = ({ isActive }: { isActive: boolean }) =>
    cn('flex items-center gap-3 px-3 py-2 rounded-xl text-sm transition-colors', isActive ? 'bg-primary text-white font-semibold' : 'text-[var(--text-primary)] hover:bg-primary/10');

  return (
    <nav aria-label="Menu de l'administration" className="space-y-5">
      <div className="space-y-1">
        <NavLink to="/administration" end className={link} onClick={onNavigate}><LayoutDashboard size={18} /> Tableau de bord</NavLink>
        <NavLink to="/administration/journal" className={link} onClick={onNavigate}><History size={18} /> Journal des actions</NavLink>
      </div>
      {meta.isLoading && <Loader2 className="animate-spin text-primary mx-3" size={18} />}
      {meta.data?.groups.map((g) => (
        <div key={g}>
          <p className="px-3 mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">{g}</p>
          <div className="space-y-0.5">
            {meta.data.resources.filter((r) => r.group === g && r.in_menu).map((r) => (
              <NavLink key={r.key} to={`/administration/${r.key}`} className={link} onClick={onNavigate}>
                <Icon name={r.icon} size={18} /> {r.label_plural}
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
};

/* ------------------------------------------------------------------ accès */
const useAdminAccess = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const updateUser = useAuthStore((s) => s.updateUser);
  const q = useQuery({
    queryKey: ['admin', 'me'],
    queryFn: authService.getProfile,
    enabled: isAuthenticated,
    staleTime: 5 * 60_000,
  });
  useEffect(() => {
    if (q.data) updateUser(q.data);
  }, [q.data, updateUser]);
  return { isAuthenticated, q };
};

const Denied = ({ message }: { message: string }) => (
  <div className="min-h-[100dvh] flex items-center justify-center p-6 bg-[var(--background)] text-[var(--text-primary)]">
    <div className="max-w-sm text-center">
      <ShieldAlert size={44} className="mx-auto text-gold mb-3" />
      <h1 className="text-xl font-bold mb-2">Accès réservé</h1>
      <p className="text-sm text-[var(--text-secondary)] mb-5">{message}</p>
      <Link to="/" className="inline-flex items-center gap-2 rounded-xl bg-primary text-white px-4 py-2.5 font-semibold">Retour au site</Link>
    </div>
  </div>
);

/* ------------------------------------------------------------------ application */
const AdminApp = () => {
  const location = useLocation();
  const { isAuthenticated, q } = useAdminAccess();
  const [drawer, setDrawer] = useState(false);
  const isDark = useUIStore((s) => s.isDarkMode);
  const toggleDark = useUIStore((s) => s.toggleDarkMode);

  useEffect(() => setDrawer(false), [location.pathname]);

  if (!isAuthenticated) return <Navigate to="/connexion" replace state={{ from: location.pathname + location.search }} />;
  if (q.isLoading) return <div className="min-h-[100dvh] flex items-center justify-center bg-[var(--background)]"><Loader2 className="animate-spin text-primary" size={32} /></div>;
  if (q.isError) return <Denied message={errorText(q.error)} />;
  if (!q.data?.can_access_admin) return <Denied message="Cet espace est réservé aux administrateurs de Bayt Al-Ilm CATK." />;

  return (
    <div dir="ltr" lang="fr" className="min-h-[100dvh] bg-[var(--background)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-40 h-16 bg-[var(--surface)]/95 backdrop-blur border-b border-[var(--border-light)] pt-[env(safe-area-inset-top)] box-content">
        <div className="h-16 flex items-center gap-3 px-3 sm:px-5">
          <button onClick={() => setDrawer(true)} className="lg:hidden p-2 rounded-xl hover:bg-primary/10" aria-label="Ouvrir le menu"><Menu size={22} /></button>
          <Link to="/administration" className="flex items-center gap-2 min-w-0">
            <img src={LogoMark} alt="" className="h-9 w-9 object-contain" />
            <span className="leading-tight min-w-0">
              <span className="block font-bold truncate">Administration</span>
              <span className="block text-[11px] text-gold font-medium truncate">Bayt Al-Ilm CATK</span>
            </span>
          </Link>
          <div className="ms-auto flex items-center gap-1 sm:gap-2">
            <span className="hidden md:block text-sm text-[var(--text-secondary)] truncate max-w-[220px]">{q.data.email}</span>
            <button onClick={toggleDark} className="p-2 rounded-xl hover:bg-primary/10" aria-label={isDark ? 'Mode clair' : 'Mode sombre'}>{isDark ? <Sun size={19} className="text-gold" /> : <Moon size={19} />}</button>
            <Link to="/" className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-light)] px-3 py-2 text-sm font-semibold hover:border-primary hover:text-primary">
              <ArrowLeft size={15} /> <span className="hidden sm:inline">Retour au site</span><span className="sm:hidden">Site</span>
            </Link>
          </div>
        </div>
      </header>

      <div className="flex">
        <aside className="hidden lg:block w-64 shrink-0 sticky top-16 h-[calc(100dvh-4rem)] overflow-y-auto border-e border-[var(--border-light)] bg-[var(--surface)] p-3">
          <Sidebar />
        </aside>

        {drawer && (
          <div className="lg:hidden fixed inset-0 z-50">
            <div className="absolute inset-0 bg-black/50" onClick={() => setDrawer(false)} />
            <aside className="absolute inset-y-0 start-0 w-[82%] max-w-xs bg-[var(--surface)] p-3 overflow-y-auto shadow-2xl pt-[calc(0.75rem+env(safe-area-inset-top))]">
              <div className="flex items-center justify-between mb-3 px-1">
                <span className="font-bold">Menu</span>
                <button onClick={() => setDrawer(false)} className="p-2 rounded-xl hover:bg-primary/10" aria-label="Fermer le menu"><X size={20} /></button>
              </div>
              <Sidebar onNavigate={() => setDrawer(false)} />
            </aside>
          </div>
        )}

        <main id="main" className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <Routes>
            <Route index element={<Dashboard />} />
            <Route path="journal" element={<LogPage />} />
            <Route path=":resource" element={<ResourceList />} />
            <Route path=":resource/nouveau" element={<ResourceFormPage />} />
            <Route path=":resource/:pk" element={<ResourceFormPage />} />
          </Routes>
        </main>
      </div>
    </div>
  );
};

export default AdminApp;
