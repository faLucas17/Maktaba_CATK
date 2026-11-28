import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Download, Eye, Loader2, MessageCircleQuestion, Plus } from 'lucide-react';
import { adminApi, errorText, type LogItem } from './api';
import { formatDate, Icon, useAdminMeta } from './shared';
import { usePageTitle } from '../hooks/usePageTitle';
import { cn } from '../utils/helpers';

const ACTION_TONE: Record<string, string> = {
  ajout: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  modification: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  suppression: 'bg-red-500/15 text-red-700 dark:text-red-300',
};

export const LogLine = ({ item }: { item: LogItem }) => (
  <li className="py-2.5 flex items-start gap-3 text-sm">
    <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold capitalize', ACTION_TONE[item.action] || 'bg-zinc-500/15')}>{item.action || 'action'}</span>
    <div className="min-w-0 flex-1">
      <p className="truncate">
        {item.resource && item.action !== 'suppression' ? (
          <Link to={`/administration/${item.resource}/${item.object_id}`} className="font-semibold text-primary hover:underline">{item.object}</Link>
        ) : (
          <span className="font-semibold">{item.object}</span>
        )}
        <span className="text-[var(--text-secondary)]"> · {item.type}</span>
      </p>
      <p className="text-xs text-[var(--text-secondary)] truncate">
        {formatDate(item.time)} · {item.user}{item.message ? ` · ${item.message}` : ''}
      </p>
    </div>
  </li>
);

export const Dashboard = () => {
  usePageTitle('Administration');
  const meta = useAdminMeta();
  const q = useQuery({ queryKey: ['admin', 'dashboard'], queryFn: adminApi.dashboard, staleTime: 30_000 });
  const icon = (key: string) => meta.data?.resources.find((r) => r.key === key)?.icon;

  if (q.isLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" size={28} /></div>;
  if (q.isError || !q.data) return <p className="text-red-500 text-center py-20">{errorText(q.error)}</p>;
  const d = q.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Tableau de bord</h1>
        <p className="text-sm text-[var(--text-secondary)]">Tout ce qui se gérait dans l'admin Django se gère ici.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {d.cards.map((c) => (
          <Link key={c.key} to={`/administration/${c.key}`} className="rounded-2xl bg-[var(--surface)] border border-[var(--border-light)] p-4 hover:border-primary transition-colors">
            <div className="flex items-center gap-2 text-[var(--text-secondary)] text-sm"><Icon name={icon(c.key)} size={16} /> {c.label}</div>
            <p className="text-3xl font-bold mt-1">{c.total}</p>
            <p className="text-xs text-[var(--text-secondary)] mt-1">{c.detail}</p>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          ['teachings', 'Nouvel enseignement'], ['audios', 'Nouvel audio'], ['videos', 'Nouvelle émission'], ['questions', 'Nouvelle question'],
        ].map(([k, label]) => (
          <Link key={k} to={`/administration/${k}/nouveau`} className="inline-flex items-center gap-1.5 rounded-xl bg-primary/10 text-primary px-3 py-2 text-sm font-semibold hover:bg-primary/20">
            <Plus size={15} /> {label}
          </Link>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-light)] p-4 sm:p-5">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-bold flex items-center gap-2"><MessageCircleQuestion size={18} className="text-gold" /> Questions de visiteurs en attente <span className="rounded-full bg-gold text-white text-xs px-2">{d.pending_count}</span></h2>
            <Link to="/administration/questions?source=public&status=pending" className="text-sm text-primary inline-flex items-center gap-1">Tout voir <ArrowRight size={14} className="rtl:rotate-180" /></Link>
          </div>
          {d.pending_questions.length ? (
            <ul className="divide-y divide-[var(--border-light)]">
              {d.pending_questions.map((p) => (
                <li key={p.pk} className="py-2.5">
                  <Link to={`/administration/questions/${p.pk}`} className="font-semibold hover:text-primary line-clamp-1">{p.title}</Link>
                  <p className="text-xs text-[var(--text-secondary)]">{p.name || 'Anonyme'} · {formatDate(p.created_at)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--text-secondary)] py-3">Aucune question en attente. Bravo !</p>
          )}
        </section>

        <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-light)] p-4 sm:p-5">
          <h2 className="font-bold mb-3">Fréquentation</h2>
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="rounded-xl bg-[var(--background)] p-3"><p className="text-xs text-[var(--text-secondary)] flex items-center gap-1"><Eye size={13} /> Vues aujourd'hui</p><p className="text-2xl font-bold">{d.traffic.views_today}</p><p className="text-xs text-[var(--text-secondary)]">{d.traffic.views_total} au total</p></div>
            <div className="rounded-xl bg-[var(--background)] p-3"><p className="text-xs text-[var(--text-secondary)] flex items-center gap-1"><Download size={13} /> Téléchargements aujourd'hui</p><p className="text-2xl font-bold">{d.traffic.downloads_today}</p><p className="text-xs text-[var(--text-secondary)]">{d.traffic.downloads_total} au total</p></div>
          </div>
          <h3 className="text-sm font-semibold mb-1">Enseignements les plus consultés</h3>
          <ol className="text-sm space-y-1">
            {d.top_teachings.map((t, i) => (
              <li key={t.pk} className="flex gap-2">
                <span className="text-[var(--text-secondary)] w-4">{i + 1}.</span>
                <Link to={`/administration/teachings/${t.pk}`} className="flex-1 truncate hover:text-primary">{t.title}</Link>
                <span className="text-[var(--text-secondary)] whitespace-nowrap">{t.views} vues</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-light)] p-4 sm:p-5">
        <div className="flex items-center justify-between mb-1">
          <h2 className="font-bold">Dernières actions</h2>
          <Link to="/administration/journal" className="text-sm text-primary inline-flex items-center gap-1">Journal complet <ArrowRight size={14} className="rtl:rotate-180" /></Link>
        </div>
        {d.recent.length ? (
          <ul className="divide-y divide-[var(--border-light)]">{d.recent.map((r) => <LogLine key={r.id} item={r} />)}</ul>
        ) : (
          <p className="text-sm text-[var(--text-secondary)] py-3">Aucune action pour le moment.</p>
        )}
      </section>
    </div>
  );
};
