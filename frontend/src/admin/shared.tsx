import { useQuery } from '@tanstack/react-query';
import {
  Activity, Archive, Award, Ban, BookOpen, Check, CreditCard, Eye, EyeOff, File, FileText, FolderTree,
  HandHeart, Headphones, Heart, HelpCircle, Layers, Library, List, LogOut, MailCheck, Medal, MessageSquare,
  Repeat, Settings, Shield, Star, StarOff, Tag, User, UserX, Users, Video, X, Zap, type LucideIcon,
} from 'lucide-react';
import { adminApi, type AdminMeta, type FieldMeta, type ResourceMeta } from './api';

const ICONS: Record<string, LucideIcon> = {
  activity: Activity, archive: Archive, award: Award, ban: Ban, 'book-open': BookOpen, check: Check,
  'credit-card': CreditCard, eye: Eye, 'eye-off': EyeOff, file: File, 'file-text': FileText,
  'folder-tree': FolderTree, 'hand-heart': HandHeart, headphones: Headphones, heart: Heart,
  'help-circle': HelpCircle, layers: Layers, library: Library, list: List, 'log-out': LogOut,
  'mail-check': MailCheck, medal: Medal, 'message-square': MessageSquare, repeat: Repeat, settings: Settings,
  shield: Shield, star: Star, 'star-off': StarOff, tag: Tag, user: User, 'user-x': UserX, users: Users,
  video: Video, x: X, zap: Zap,
};

export const Icon = ({ name, size = 18, className }: { name?: string; size?: number; className?: string }) => {
  const C = (name && ICONS[name]) || File;
  return <C size={size} className={className} aria-hidden />;
};

export const useAdminMeta = () =>
  useQuery<AdminMeta>({ queryKey: ['admin', 'meta'], queryFn: adminApi.meta, staleTime: Infinity, gcTime: Infinity });

export const useResourceMeta = (key?: string): { meta?: AdminMeta; res?: ResourceMeta; isLoading: boolean; error: unknown } => {
  const q = useAdminMeta();
  return { meta: q.data, res: q.data?.resources.find((r) => r.key === key), isLoading: q.isLoading, error: q.error };
};

/* ------------------------------------------------------------------ affichage des valeurs */
const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const formatDate = (v: unknown, withTime = true) => {
  if (!v) return '';
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? String(v) : (withTime ? dateTimeFmt : dateFmt).format(d);
};

export const fileName = (url: unknown) => {
  if (!url) return '';
  try {
    return decodeURIComponent(String(url).split('?')[0].split('/').pop() || '');
  } catch {
    return String(url);
  }
};

export const displayValue = (field: FieldMeta | undefined, row: Record<string, unknown>, name: string): React.ReactNode => {
  const v = row[name];
  if (!field) return v == null ? '' : String(v);
  switch (field.type) {
    case 'boolean':
      return v ? (
        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400"><Check size={15} /> Oui</span>
      ) : (
        <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]"><X size={15} /> Non</span>
      );
    case 'choice':
      return field.choices?.find((c) => c.value === v)?.label ?? (v == null ? '' : String(v));
    case 'fk':
      return (row[`${name}_label`] as string) || '';
    case 'm2m':
      return ((row[`${name}_labels`] as { label: string }[]) || []).map((o) => o.label).join(', ');
    case 'datetime':
      return formatDate(v);
    case 'date':
      return formatDate(v, false);
    case 'image':
    case 'image_url':
      return v ? <img src={String(v)} alt="" className="h-10 w-16 object-cover rounded-lg" loading="lazy" /> : '';
    case 'file':
      return v ? fileName(v) : '';
    case 'color':
      return v ? (
        <span className="inline-flex items-center gap-2"><span className="h-4 w-4 rounded border border-black/10" style={{ background: String(v) }} />{String(v)}</span>
      ) : '';
    case 'json':
      return v ? JSON.stringify(v) : '';
    default:
      return v == null ? '' : String(v);
  }
};

/** Pastilles de couleur pour les statuts les plus courants. */
const TONE: Record<string, string> = {
  published: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  answered: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  active: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  succeeded: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  draft: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  trial: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  rejected: 'bg-red-500/15 text-red-700 dark:text-red-300',
  failed: 'bg-red-500/15 text-red-700 dark:text-red-300',
  archived: 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-300',
  expired: 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-300',
  canceled: 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-300',
};

export const Cell = ({ field, row, name }: { field?: FieldMeta; row: Record<string, unknown>; name: string }) => {
  const content = displayValue(field, row, name);
  if (field?.type === 'choice' && typeof row[name] === 'string' && TONE[row[name] as string]) {
    return <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${TONE[row[name] as string]}`}>{content}</span>;
  }
  return <>{content}</>;
};

export const inputClass =
  'w-full rounded-xl border border-[var(--border-light)] bg-[var(--background)] px-3 py-2.5 text-[16px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary disabled:opacity-60';
