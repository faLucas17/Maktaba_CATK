import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronDown, ExternalLink, Loader2, MoreHorizontal, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { adminApi, errorText, fieldErrors, type Option, type ResourceMeta, type Row } from './api';
import { FieldInput, formFields, initialState, slugify, toFormData, type FormState, type FormValue } from './FieldInput';
import { Cell, Icon, useResourceMeta } from './shared';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Modal } from '../components/common/Modal';
import { toast } from '../stores/toastStore';
import { usePageTitle } from '../hooks/usePageTitle';
import { cn } from '../utils/helpers';

const PUBLIC_PATH: Record<string, string> = {
  teachings: '/enseignements', audios: '/audios', videos: '/videos', questions: '/questions',
};

const WIDE = new Set(['textarea', 'json', 'file', 'image', 'image_url', 'm2m']);

/* ============================================================================ corps du formulaire */
interface BodyProps {
  res: ResourceMeta;
  pk: string | null;
  defaults?: Record<string, Option[]>;
  hidden?: string[];
  embedded?: boolean;
  onSaved: (row: Row, mode: 'close' | 'stay' | 'new') => void;
  onCancel?: () => void;
  onDeleted?: () => void;
}

export const ResourceFormBody = ({ res, pk, defaults, hidden = [], embedded, onSaved, onCancel, onDeleted }: BodyProps) => {
  const qc = useQueryClient();
  const isCreate = !pk;
  const rowQ = useQuery({
    queryKey: ['admin', 'row', res.key, pk],
    queryFn: () => adminApi.get(res.key, pk as string),
    enabled: !!pk,
  });
  const row = rowQ.data ?? null;

  const [state, setState] = useState<FormState>(() => initialState(res, null, defaults));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [slugTouched, setSlugTouched] = useState(!isCreate);
  const [progress, setProgress] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    if (row) setState(initialState(res, row, defaults));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row, res]);

  const set = (name: string, v: FormValue) => {
    setState((s) => {
      const next = { ...s, [name]: v };
      Object.values(res.fields).forEach((f) => {
        if (f.prepopulate_from === name && !slugTouched && typeof v === 'string') next[f.name] = slugify(v);
      });
      return next;
    });
    if (res.fields[name]?.type === 'slug') setSlugTouched(true);
    if (errors[name]) setErrors((e) => ({ ...e, [name]: '' }));
  };

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'list'] });
    qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    qc.invalidateQueries({ queryKey: ['admin', 'choices'] });
  };

  const save = useMutation({
    mutationFn: async (mode: 'close' | 'stay' | 'new') => {
      const fd = toFormData(res, state, isCreate);
      const hasFile = [...fd.values()].some((v) => v instanceof File);
      setProgress(hasFile ? 0 : null);
      const saved = await adminApi.save(res.key, pk, fd, hasFile ? setProgress : undefined);
      return { saved, mode };
    },
    onSuccess: ({ saved, mode }) => {
      setProgress(null);
      setErrors({});
      invalidate();
      qc.setQueryData(['admin', 'row', res.key, saved.pk], saved);
      toast.success(isCreate ? `${res.label} ajouté(e) : « ${saved._label} »` : 'Modifications enregistrées');
      onSaved(saved, mode);
      if (mode === 'new') {
        setState(initialState(res, null, defaults));
        setSlugTouched(false);
      }
    },
    onError: (err) => {
      setProgress(null);
      const fe = fieldErrors(err);
      setErrors(fe);
      const fieldNames = new Set(formFields(res));
      const firstField = Object.keys(fe).find((k) => fieldNames.has(k));
      if (firstField) {
        // ouvre la section qui contient l'erreur
        res.fieldsets.forEach((fs, i) => fs.fields.includes(firstField) && setOpen((o) => ({ ...o, [i]: true })));
        setTimeout(() => document.getElementById(`f-${firstField}`)?.focus(), 50);
        toast.error('Veuillez corriger les champs en rouge.');
      } else {
        toast.error(errorText(err));
      }
    },
  });

  const del = useMutation({
    mutationFn: () => adminApi.remove(res.key, pk as string),
    onSuccess: () => {
      invalidate();
      toast.success('Élément supprimé');
      setConfirmDelete(false);
      onDeleted?.();
    },
    onError: (err) => {
      setConfirmDelete(false);
      toast.error(errorText(err));
    },
  });

  const act = useMutation({
    mutationFn: (name: string) => adminApi.bulk(res.key, name, [pk as string]),
    onSuccess: (r) => {
      setPendingAction(null);
      invalidate();
      qc.invalidateQueries({ queryKey: ['admin', 'row', res.key, pk] });
      toast.success(r.message);
    },
    onError: (err) => {
      setPendingAction(null);
      toast.error(errorText(err));
    },
  });

  if (pk && rowQ.isLoading) {
    return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" size={28} /></div>;
  }
  if (pk && rowQ.isError) {
    return <p className="text-red-500 py-10 text-center">{errorText(rowQ.error)}</p>;
  }

  const action = res.actions.find((a) => a.name === pendingAction);
  const publicPath = !isCreate && PUBLIC_PATH[res.key];

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation(); // le formulaire d'une réponse (fenêtre) ne doit pas enregistrer aussi la question
        save.mutate('close');
      }}
      className="space-y-4"
    >
      {!isCreate && (res.actions.length > 0 || publicPath) && (
        <div className="flex flex-wrap items-center gap-2">
          {publicPath && (
            <a href={`${publicPath}/${pk}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-light)] px-3 py-2 text-sm hover:border-primary hover:text-primary">
              <ExternalLink size={15} /> Voir sur le site
            </a>
          )}
          {res.actions.length > 0 && (
            <div className="relative">
              <button type="button" onClick={() => setMenu((m) => !m)} className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-light)] px-3 py-2 text-sm hover:border-primary hover:text-primary" aria-expanded={menu}>
                <MoreHorizontal size={15} /> Actions
              </button>
              {menu && (
                <div className="absolute z-30 mt-1 min-w-[230px] bg-[var(--surface)] border border-[var(--border-light)] rounded-xl shadow-xl py-1">
                  {res.actions.map((a) => (
                    <button
                      key={a.name}
                      type="button"
                      onClick={() => { setMenu(false); if (a.confirm) setPendingAction(a.name); else act.mutate(a.name); }}
                      className={cn('w-full flex items-center gap-2 px-3 py-2 text-sm text-start hover:bg-primary/10', a.destructive && 'text-red-500')}
                    >
                      <Icon name={a.icon} size={15} /> {a.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {act.isPending && <Loader2 size={16} className="animate-spin text-primary" />}
        </div>
      )}

      {res.fieldsets.map((fs, i) => {
        const names = fs.fields.filter((n) => res.fields[n] && !hidden.includes(n) && !(isCreate && res.fields[n].readonly));
        if (!names.length) return null;
        const isOpen = open[i] ?? !fs.collapsed;
        return (
          <section key={fs.title} className="bg-[var(--surface)] border border-[var(--border-light)] rounded-2xl">
            <button
              type="button"
              onClick={() => setOpen((o) => ({ ...o, [i]: !isOpen }))}
              className="w-full flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 text-start"
              aria-expanded={isOpen}
            >
              <h2 className="font-bold text-[var(--text-primary)]">{fs.title}</h2>
              <ChevronDown size={18} className={cn('transition-transform text-[var(--text-secondary)]', isOpen && 'rotate-180')} />
            </button>
            {isOpen && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 px-4 sm:px-5 pb-5">
                {names.map((n) => (
                  <div key={n} className={cn(WIDE.has(res.fields[n].type) && 'md:col-span-2')}>
                    <FieldInput field={res.fields[n]} value={state[n]} onChange={(v) => set(n, v)} error={errors[n]} isCreate={isCreate} row={row} />
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}

      {errors.detail && <p className="text-sm text-red-500" role="alert">{errors.detail}</p>}
      {errors.non_field_errors && <p className="text-sm text-red-500" role="alert">{errors.non_field_errors}</p>}

      {!isCreate && !embedded && res.inlines.map((inl) => (
        <InlineList key={inl.resource} parent={res} parentRow={row} parentPk={pk as string} inline={inl} />
      ))}

      {/* barre d'enregistrement, toujours visible en bas sur téléphone */}
      <div className={cn('flex flex-wrap items-center gap-2 pt-2', !embedded && 'sticky bottom-0 z-20 -mx-4 sm:mx-0 px-4 sm:px-0 py-3 bg-[var(--background)]/95 backdrop-blur border-t border-[var(--border-light)] sm:border-0 sm:bg-transparent sm:backdrop-blur-0')}>
        <button type="submit" disabled={save.isPending} className="inline-flex items-center gap-2 rounded-xl bg-primary text-white px-5 py-2.5 font-semibold hover:bg-primary-dark disabled:opacity-60">
          {save.isPending ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />} Enregistrer
        </button>
        {!embedded && (
          <button type="button" disabled={save.isPending} onClick={() => save.mutate('stay')} className="rounded-xl border border-[var(--border-light)] px-4 py-2.5 text-sm font-semibold hover:border-primary hover:text-primary disabled:opacity-60">
            Enregistrer et continuer
          </button>
        )}
        {res.can_add && (
          <button type="button" disabled={save.isPending} onClick={() => save.mutate('new')} className="hidden sm:inline-flex rounded-xl border border-[var(--border-light)] px-4 py-2.5 text-sm font-semibold hover:border-primary hover:text-primary disabled:opacity-60">
            Enregistrer et ajouter un autre
          </button>
        )}
        {onCancel && (
          <button type="button" onClick={onCancel} className={cn('rounded-xl px-4 py-2.5 text-sm text-[var(--text-secondary)] hover:bg-[var(--border-light)]', !embedded && 'hidden sm:inline-flex')}>
            Annuler
          </button>
        )}
        {!isCreate && res.can_delete && (
          <button type="button" onClick={() => setConfirmDelete(true)} className="ms-auto inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-red-500 hover:bg-red-500/10">
            <Trash2 size={16} /> Supprimer
          </button>
        )}
        {progress !== null && (
          <div className="w-full">
            <div className="h-2 rounded-full bg-[var(--border-light)] overflow-hidden">
              <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} />
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-1">Envoi du fichier : {progress} %{progress === 100 ? ' (enregistrement en cours...)' : ''}</p>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={confirmDelete}
        title="Supprimer cet élément ?"
        message={`« ${row?._label ?? ''} » sera supprimé définitivement. Cette action est irréversible.`}
        confirmLabel="Supprimer"
        danger
        isLoading={del.isPending}
        onConfirm={() => del.mutate()}
        onCancel={() => setConfirmDelete(false)}
      />
      <ConfirmDialog
        isOpen={!!action}
        title={action?.label ?? ''}
        message={action?.confirm ?? ''}
        danger={action?.destructive}
        isLoading={act.isPending}
        onConfirm={() => action && act.mutate(action.name)}
        onCancel={() => setPendingAction(null)}
      />
    </form>
  );
};

/* ============================================================================ sous-éléments (réponses, sous-catégories...) */
const InlineList = ({ parent, parentRow, parentPk, inline }: { parent: ResourceMeta; parentRow: Row | null; parentPk: string; inline: ResourceMeta['inlines'][number] }) => {
  const { res } = useResourceMeta(inline.resource);
  const [editing, setEditing] = useState<string | null | 'new'>(null);
  const q = useQuery({
    queryKey: ['admin', 'list', inline.resource, { [inline.fk]: parentPk }],
    queryFn: () => adminApi.list(inline.resource, { [inline.fk]: parentPk, page_size: 100 }),
    enabled: !!res,
  });
  if (!res) return null;
  const cols = res.list_display.filter((c) => c !== inline.fk).slice(0, 4);
  const defaults = { [inline.fk]: [{ value: parentPk, label: parentRow?._label ?? '' }] };

  return (
    <section className="bg-[var(--surface)] border border-[var(--border-light)] rounded-2xl p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="font-bold flex items-center gap-2"><Icon name={res.icon} size={17} /> {inline.label} <span className="text-sm font-normal text-[var(--text-secondary)]">({q.data?.count ?? 0})</span></h2>
        <button type="button" onClick={() => setEditing('new')} className="inline-flex items-center gap-1.5 rounded-xl bg-primary/10 text-primary px-3 py-2 text-sm font-semibold hover:bg-primary/20">
          <Plus size={15} /> Ajouter
        </button>
      </div>
      {q.isLoading ? (
        <Loader2 className="animate-spin text-primary" />
      ) : q.data?.results.length ? (
        <ul className="divide-y divide-[var(--border-light)]">
          {q.data.results.map((r) => (
            <li key={r.pk} className="py-3 flex items-start gap-3">
              <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-sm">
                {cols.map((c) => (
                  <div key={c} className="min-w-0 truncate"><span className="text-[var(--text-secondary)]">{res.fields[c]?.label} : </span><Cell field={res.fields[c]} row={r} name={c} /></div>
                ))}
                {Object.values(res.fields).filter((f) => f.type === 'file' && typeof r[f.name] === 'string' && /\.(mp3|m4a|ogg|oga|opus|wav|aac|webm)(\?|$)/i.test(String(r[f.name]))).map((f) => (
                  <audio key={f.name} controls preload="none" src={String(r[f.name])} className="sm:col-span-2 w-full mt-1" />
                ))}
              </div>
              <button type="button" onClick={() => setEditing(r.pk)} className="p-2 rounded-lg hover:bg-primary/10 text-primary" aria-label="Modifier"><Pencil size={16} /></button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-[var(--text-secondary)]">Aucun élément pour le moment.</p>
      )}
      <Modal isOpen={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? `Ajouter : ${res.label.toLowerCase()}` : `Modifier : ${res.label.toLowerCase()}`} size="xl">
        {editing !== null && (
          <ResourceFormBody
            res={res}
            pk={editing === 'new' ? null : editing}
            defaults={defaults}
            hidden={[inline.fk]}
            embedded
            onSaved={(_row, mode) => { if (mode !== 'new') setEditing(null); }}
            onCancel={() => setEditing(null)}
            onDeleted={() => setEditing(null)}
          />
        )}
      </Modal>
      <span className="sr-only">{parent.label}</span>
    </section>
  );
};

/* ============================================================================ page */
export const ResourceFormPage = () => {
  const { resource = '', pk } = useParams();
  const navigate = useNavigate();
  const { res, isLoading } = useResourceMeta(resource);
  const isCreate = !pk || pk === 'nouveau';
  const qc = useQueryClient();
  const cached = useMemo(() => (pk ? qc.getQueryData<Row>(['admin', 'row', resource, pk]) : undefined), [qc, resource, pk]);
  usePageTitle(res ? (isCreate ? `Ajouter : ${res.label}` : cached?._label || res.label) : 'Administration');

  if (isLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" size={28} /></div>;
  if (!res) return <p className="py-20 text-center text-[var(--text-secondary)]">Section introuvable.</p>;

  const listUrl = `/administration/${res.key}`;
  return (
    <div className="max-w-4xl">
      <Link to={listUrl} className="inline-flex items-center gap-1.5 text-sm text-[var(--text-secondary)] hover:text-primary mb-3">
        <ArrowLeft size={15} /> {res.label_plural}
      </Link>
      <h1 className="text-2xl font-bold mb-5 flex items-center gap-2">
        <Icon name={res.icon} size={22} className="text-primary" />
        <TitleText res={res} pk={isCreate ? null : (pk as string)} />
      </h1>
      <ResourceFormBody
        key={isCreate ? 'new' : pk}
        res={res}
        pk={isCreate ? null : (pk as string)}
        onSaved={(row, mode) => {
          if (mode === 'close') navigate(listUrl);
          else if (mode === 'stay' && isCreate) navigate(`${listUrl}/${row.pk}`, { replace: true });
          else if (mode === 'new' && !isCreate) navigate(`${listUrl}/nouveau`);
        }}
        onCancel={() => navigate(listUrl)}
        onDeleted={() => navigate(listUrl)}
      />
    </div>
  );
};

const TitleText = ({ res, pk }: { res: ResourceMeta; pk: string | null }) => {
  const q = useQuery({ queryKey: ['admin', 'row', res.key, pk], queryFn: () => adminApi.get(res.key, pk as string), enabled: !!pk });
  if (!pk) return <>Ajouter : {res.label.toLowerCase()}</>;
  return <span className="truncate">{q.data?._label || res.label}</span>;
};
