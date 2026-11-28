import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ChevronRight, Filter, Loader2, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { adminApi, errorText, type ActionMeta, type FilterMeta, type Option, type ResourceMeta, type Row } from './api';
import { RelationSelect } from './RelationSelect';
import { Cell, Icon, inputClass, useResourceMeta } from './shared';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Pagination } from '../components/common/Pagination';
import { useDebounce } from '../hooks/useDebounce';
import { usePageTitle } from '../hooks/usePageTitle';
import { toast } from '../stores/toastStore';
import { cn } from '../utils/helpers';

const PAGE_SIZE = 25;
const RESERVED = new Set(['page', 'search', 'ordering']);

/* ------------------------------------------------------------------ filtres */
const FilterControl = ({ f, value, onChange }: { f: FilterMeta; value: string; onChange: (v: string) => void }) => {
  const [label, setLabel] = useState<string>('');
  if (f.type === 'fk' && f.resource) {
    const sel: Option[] = value ? [{ value, label: label || '(sélection)' }] : [];
    return (
      <RelationSelect
        resource={f.resource}
        value={sel}
        placeholder={f.label}
        onChange={(v) => { setLabel(v[0]?.label || ''); onChange(v[0]?.value || ''); }}
      />
    );
  }
  const options: Option[] = f.type === 'boolean'
    ? [{ value: 'true', label: 'Oui' }, { value: 'false', label: 'Non' }]
    : f.choices || [];
  return (
    <select aria-label={f.label} className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{f.label} : tous</option>
      {options.map((o) => <option key={o.value} value={o.value}>{f.label} : {o.label}</option>)}
    </select>
  );
};

/* ------------------------------------------------------------------ cellule modifiable directement (ex. thème d'une émission) */
const EditableCell = ({ res, row, name }: { res: ResourceMeta; row: Row; name: string }) => {
  const qc = useQueryClient();
  const f = res.fields[name];
  const m = useMutation({
    mutationFn: (v: string | null) => adminApi.patch(res.key, row.pk, { [name]: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'list', res.key] });
      toast.success('Enregistré');
    },
    onError: (e) => toast.error(errorText(e)),
  });
  if (f.type === 'fk' && f.resource) {
    const current: Option[] = row[name] ? [{ value: String(row[name]), label: String(row[`${name}_label`] || '') }] : [];
    return (
      <div className="min-w-[170px]" onClick={(e) => e.stopPropagation()}>
        <RelationSelect resource={f.resource} value={current} onChange={(v) => m.mutate(v[0]?.value ?? null)} placeholder="(aucun)" />
      </div>
    );
  }
  return <Cell field={f} row={row} name={name} />;
};

/* ------------------------------------------------------------------ page */
const ResourceListInner = ({ resource }: { resource: string }) => {
  const { res, isLoading: metaLoading } = useResourceMeta(resource);
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const [term, setTerm] = useState(params.get('search') || '');
  const search = useDebounce(term, 350);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<ActionMeta | null>(null);
  const [actionName, setActionName] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  usePageTitle(res ? res.label_plural : 'Administration');

  const page = Number(params.get('page') || 1);
  const ordering = params.get('ordering') || '';
  const filters = useMemo(() => {
    const out: Record<string, string> = {};
    params.forEach((v, k) => { if (!RESERVED.has(k) && v) out[k] = v; });
    return out;
  }, [params]);

  const update = (changes: Record<string, string | null>, resetPage = true) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (resetPage) next.delete('page');
    setParams(next, { replace: true });
    setSelected(new Set());
  };

  // la recherche suit la saisie (avec un petit délai)
  useEffect(() => {
    if ((params.get('search') || '') !== search) update({ search: search || null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const q = useQuery({
    queryKey: ['admin', 'list', resource, { page, search: params.get('search') || '', ordering, ...filters }],
    queryFn: () => adminApi.list(resource, { page, page_size: PAGE_SIZE, search: params.get('search') || undefined, ordering: ordering || undefined, ...filters }),
    enabled: !!res,
    placeholderData: keepPreviousData,
  });

  const bulk = useMutation({
    mutationFn: (name: string) => adminApi.bulk(resource, name, [...selected]),
    onSuccess: (r) => {
      toast.success(r.message);
      setSelected(new Set());
      setPending(null);
      setActionName('');
      qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (e) => {
      setPending(null);
      toast.error(errorText(e));
    },
  });

  if (metaLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" size={28} /></div>;
  if (!res) return <p className="py-20 text-center text-[var(--text-secondary)]">Section introuvable.</p>;

  const rows = q.data?.results || [];
  const cols = res.list_display;
  const allChecked = rows.length > 0 && rows.every((r) => selected.has(r.pk));
  const actions: ActionMeta[] = [
    ...res.actions,
    ...(res.can_delete ? [{ name: 'delete', label: 'Supprimer la sélection', destructive: true, confirm: 'Les éléments sélectionnés seront supprimés définitivement.', icon: 'x' }] : []),
  ];
  const activeFilters = Object.keys(filters).length;

  const run = (name: string) => {
    const a = actions.find((x) => x.name === name);
    if (!a || !selected.size) return;
    if (a.confirm || a.destructive) setPending(a);
    else bulk.mutate(a.name);
  };

  const sortBy = (c: string) => {
    if (!res.sortable.includes(c)) return;
    update({ ordering: ordering === c ? `-${c}` : ordering === `-${c}` ? null : c }, false);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Icon name={res.icon} size={22} className="text-primary" /> {res.label_plural}</h1>
          <p className="text-sm text-[var(--text-secondary)]">{q.data ? `${q.data.count} élément(s)` : ' '}</p>
        </div>
        {res.can_add && (
          <Link to={`/administration/${res.key}/nouveau`} className="inline-flex items-center gap-2 rounded-xl bg-primary text-white px-4 py-2.5 font-semibold hover:bg-primary-dark">
            <Plus size={18} /> Ajouter
          </Link>
        )}
      </div>

      {res.quick_filters.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-3">
          {res.quick_filters.map((qf) => {
            const active = Object.entries(qf.params).every(([k, v]) => filters[k] === v);
            return (
              <button
                key={qf.label}
                onClick={() => update(active ? Object.fromEntries(Object.keys(qf.params).map((k) => [k, null])) : qf.params)}
                className={cn('rounded-full px-3 py-1.5 text-sm font-semibold border', active ? 'bg-primary text-white border-primary' : 'border-[var(--border-light)] hover:border-primary hover:text-primary')}
              >
                {qf.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-3">
        {res.search && (
          <div className="relative flex-1 min-w-[220px]">
            <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
            <input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder={`Rechercher (${res.search_hint})`}
              className={cn(inputClass, 'ps-9')}
              type="search"
            />
          </div>
        )}
        {res.filters.length > 0 && (
          <button onClick={() => setShowFilters((s) => !s)} className={cn('inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold', showFilters || activeFilters ? 'border-primary text-primary' : 'border-[var(--border-light)]')} aria-expanded={showFilters}>
            <Filter size={16} /> Filtres {activeFilters > 0 && <span className="rounded-full bg-primary text-white text-xs px-1.5">{activeFilters}</span>}
          </button>
        )}
        {(activeFilters > 0 || params.get('search') || ordering) && (
          <button onClick={() => { setTerm(''); setParams(new URLSearchParams(), { replace: true }); }} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm text-[var(--text-secondary)] hover:text-primary">
            <RotateCcw size={15} /> Tout afficher
          </button>
        )}
      </div>

      {showFilters && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 mb-4 p-3 rounded-2xl bg-[var(--surface)] border border-[var(--border-light)]">
          {res.filters.map((f) => (
            <FilterControl key={f.name} f={f} value={filters[f.name] || ''} onChange={(v) => update({ [f.name]: v || null })} />
          ))}
        </div>
      )}

      {selected.size > 0 && actions.length > 0 && (
        <div className="sticky top-16 z-20 flex flex-wrap items-center gap-2 mb-3 p-3 rounded-2xl bg-primary/10 border border-primary/30 backdrop-blur">
          <span className="text-sm font-semibold">{selected.size} sélectionné(s)</span>
          <select aria-label="Action" className={cn(inputClass, 'w-auto flex-1 min-w-[200px] py-2')} value={actionName} onChange={(e) => setActionName(e.target.value)}>
            <option value="">Choisir une action...</option>
            {actions.map((a) => <option key={a.name} value={a.name}>{a.label}</option>)}
          </select>
          <button onClick={() => run(actionName)} disabled={!actionName || bulk.isPending} className="inline-flex items-center gap-2 rounded-xl bg-primary text-white px-4 py-2 text-sm font-semibold disabled:opacity-50">
            {bulk.isPending && <Loader2 size={15} className="animate-spin" />} Appliquer
          </button>
          <button onClick={() => setSelected(new Set())} className="text-sm text-[var(--text-secondary)] underline">Désélectionner</button>
        </div>
      )}

      {q.isError ? (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-6 text-center">
          <p className="text-red-500 mb-3">{errorText(q.error)}</p>
          <button onClick={() => q.refetch()} className="rounded-xl bg-primary text-white px-4 py-2 text-sm font-semibold">Réessayer</button>
        </div>
      ) : q.isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" size={28} /></div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-light)] p-10 text-center text-[var(--text-secondary)]">
          Aucun élément{activeFilters || params.get('search') ? ' ne correspond à votre recherche' : ' pour le moment'}.
        </div>
      ) : (
        <>
          {/* Ordinateur et tablette : tableau */}
          <div className={cn('hidden md:block overflow-x-auto rounded-2xl border border-[var(--border-light)] bg-[var(--surface)]', q.isFetching && 'opacity-70')}>
            <table className="w-full text-sm">
              <thead className="bg-[var(--background)] text-[var(--text-secondary)]">
                <tr>
                  <th className="w-10 px-3 py-3">
                    <input type="checkbox" aria-label="Tout sélectionner" checked={allChecked} onChange={() => setSelected(allChecked ? new Set() : new Set(rows.map((r) => r.pk)))} className="h-4 w-4 accent-[var(--primary-green)]" />
                  </th>
                  {cols.map((c) => {
                    const sortable = res.sortable.includes(c);
                    return (
                      <th key={c} className="px-3 py-3 text-start font-semibold whitespace-nowrap">
                        <button disabled={!sortable} onClick={() => sortBy(c)} className={cn('inline-flex items-center gap-1', sortable && 'hover:text-primary')}>
                          {res.fields[c]?.label || c}
                          {ordering === c && <ArrowUp size={13} />}
                          {ordering === `-${c}` && <ArrowDown size={13} />}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-light)]">
                {rows.map((r) => (
                  <tr key={r.pk} className={cn('hover:bg-primary/5', selected.has(r.pk) && 'bg-primary/5')}>
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Sélectionner ${r._label}`}
                        checked={selected.has(r.pk)}
                        onChange={() => setSelected((s) => { const n = new Set(s); if (n.has(r.pk)) n.delete(r.pk); else n.add(r.pk); return n; })}
                        className="h-4 w-4 accent-[var(--primary-green)]"
                      />
                    </td>
                    {cols.map((c, i) => (
                      <td key={c} className={cn('px-3 py-2.5 align-middle', i === 0 ? 'font-semibold max-w-[340px]' : 'max-w-[240px] truncate')}>
                        {i === 0 ? (
                          <Link to={`/administration/${res.key}/${r.pk}`} className="text-primary hover:underline line-clamp-2">
                            <Cell field={res.fields[c]} row={r} name={c} />
                            {!r[c] && !r[`${c}_label`] && r._label}
                          </Link>
                        ) : res.list_editable.includes(c) ? (
                          <EditableCell res={res} row={r} name={c} />
                        ) : (
                          <Cell field={res.fields[c]} row={r} name={c} />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Téléphone : cartes */}
          <ul className={cn('md:hidden space-y-2', q.isFetching && 'opacity-70')}>
            {rows.map((r) => (
              <li key={r.pk} className={cn('rounded-2xl border bg-[var(--surface)] p-3 flex gap-3', selected.has(r.pk) ? 'border-primary' : 'border-[var(--border-light)]')}>
                <input
                  type="checkbox"
                  aria-label={`Sélectionner ${r._label}`}
                  checked={selected.has(r.pk)}
                  onChange={() => setSelected((s) => { const n = new Set(s); if (n.has(r.pk)) n.delete(r.pk); else n.add(r.pk); return n; })}
                  className="mt-1 h-5 w-5 accent-[var(--primary-green)] shrink-0"
                />
                <Link to={`/administration/${res.key}/${r.pk}`} className="flex-1 min-w-0">
                  <p className="font-semibold text-primary line-clamp-2">{r._label}</p>
                  <dl className="mt-1 space-y-0.5 text-xs">
                    {cols.slice(1, 5).map((c) => (
                      <div key={c} className="flex gap-1 min-w-0">
                        <dt className="text-[var(--text-secondary)] shrink-0">{res.fields[c]?.label} :</dt>
                        <dd className="truncate"><Cell field={res.fields[c]} row={r} name={c} /></dd>
                      </div>
                    ))}
                  </dl>
                </Link>
                <ChevronRight size={18} className="self-center text-[var(--text-secondary)] rtl:rotate-180" />
              </li>
            ))}
          </ul>

          <Pagination page={page} totalPages={q.data?.total_pages || 1} onChange={(p) => update({ page: String(p) }, false)} />
        </>
      )}

      <ConfirmDialog
        isOpen={!!pending}
        title={pending?.label ?? ''}
        message={`${pending?.confirm ?? ''} (${selected.size} élément(s))`}
        confirmLabel={pending?.name === 'delete' ? 'Supprimer' : 'Confirmer'}
        danger={pending?.destructive}
        icon={pending?.name === 'delete' ? <Trash2 className="text-red-500" size={32} /> : undefined}
        isLoading={bulk.isPending}
        onConfirm={() => pending && bulk.mutate(pending.name)}
        onCancel={() => setPending(null)}
      />
    </div>
  );
};

/** Une instance par section : la recherche et la sélection repartent de zéro quand on change de section. */
export const ResourceList = () => {
  const { resource = '' } = useParams();
  return <ResourceListInner key={resource} resource={resource} />;
};
