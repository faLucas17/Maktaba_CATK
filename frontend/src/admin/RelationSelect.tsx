import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Loader2, Search, X } from 'lucide-react';
import { adminApi, type Option } from './api';
import { useDebounce } from '../hooks/useDebounce';
import { inputClass } from './shared';
import { cn } from '../utils/helpers';

interface Props {
  resource: string;
  multiple?: boolean;
  value: Option[]; // éléments sélectionnés (avec leur libellé)
  onChange: (value: Option[]) => void;
  disabled?: boolean;
  placeholder?: string;
  allowEmpty?: boolean;
  id?: string;
}

/** Liste déroulante avec recherche pour choisir une catégorie, un auteur, des mots-clés... */
export const RelationSelect = ({ resource, multiple, value, onChange, disabled, placeholder, allowEmpty = true, id }: Props) => {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const search = useDebounce(term, 250);
  const box = useRef<HTMLDivElement>(null);

  const q = useQuery({
    queryKey: ['admin', 'choices', resource, search],
    queryFn: () => adminApi.choices(resource, { search }),
    enabled: open,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const selected = new Set(value.map((v) => v.value));
  const pick = (opt: Option) => {
    if (multiple) {
      onChange(selected.has(opt.value) ? value.filter((v) => v.value !== opt.value) : [...value, opt]);
    } else {
      onChange([opt]);
      setOpen(false);
    }
    setTerm('');
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        id={id}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={cn(inputClass, 'flex items-center gap-2 text-start min-h-[44px] flex-wrap')}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {multiple ? (
          value.length ? (
            value.map((v) => (
              <span key={v.value} className="inline-flex items-center gap-1 bg-primary/10 text-primary rounded-lg px-2 py-0.5 text-xs font-semibold">
                {v.label}
                <X
                  size={12}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange(value.filter((x) => x.value !== v.value));
                  }}
                />
              </span>
            ))
          ) : (
            <span className="text-[var(--text-secondary)]">{placeholder || 'Choisir...'}</span>
          )
        ) : (
          <span className={cn('flex-1 truncate', !value[0] && 'text-[var(--text-secondary)]')}>
            {value[0]?.label || placeholder || 'Choisir...'}
          </span>
        )}
        <ChevronDown size={16} className="ms-auto shrink-0 text-[var(--text-secondary)]" />
      </button>

      {open && (
        <div className="absolute z-30 mt-1 w-full bg-[var(--surface)] border border-[var(--border-light)] rounded-xl shadow-xl overflow-hidden">
          <div className="flex items-center gap-2 px-3 border-b border-[var(--border-light)]">
            <Search size={15} className="text-[var(--text-secondary)]" />
            <input
              autoFocus
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Rechercher..."
              className="w-full bg-transparent py-2.5 text-[16px] sm:text-sm focus:outline-none"
            />
            {q.isFetching && <Loader2 size={15} className="animate-spin text-primary" />}
          </div>
          <ul role="listbox" className="max-h-64 overflow-y-auto py-1">
            {!multiple && allowEmpty && value[0] && (
              <li>
                <button type="button" onClick={() => { onChange([]); setOpen(false); }} className="w-full text-start px-3 py-2 text-sm text-[var(--text-secondary)] hover:bg-primary/10">
                  (aucun)
                </button>
              </li>
            )}
            {(q.data || []).map((opt) => (
              <li key={opt.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={selected.has(opt.value)}
                  onClick={() => pick(opt)}
                  className={cn('w-full text-start px-3 py-2 text-sm hover:bg-primary/10', selected.has(opt.value) && 'text-primary font-semibold bg-primary/5')}
                >
                  {multiple && <span className="inline-block w-4">{selected.has(opt.value) ? '✓' : ''}</span>} {opt.label}
                </button>
              </li>
            ))}
            {q.data && q.data.length === 0 && <li className="px-3 py-3 text-sm text-[var(--text-secondary)]">Aucun résultat</li>}
            {q.isError && <li className="px-3 py-3 text-sm text-red-500">Chargement impossible</li>}
          </ul>
        </div>
      )}
    </div>
  );
};
