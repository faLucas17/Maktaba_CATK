import { useEffect, useMemo, useRef } from 'react';
import { ExternalLink, Trash2, Upload } from 'lucide-react';
import type { FieldMeta, Option, ResourceMeta, Row } from './api';
import { RelationSelect } from './RelationSelect';
import { displayValue, fileName, inputClass } from './shared';
import { cn } from '../utils/helpers';

/* ------------------------------------------------------------------ état du formulaire */
export interface FileValue { url: string | null; file: File | null; clear: boolean }
export type FormValue = string | boolean | Option[] | FileValue;
export type FormState = Record<string, FormValue>;

const pad = (n: number) => String(n).padStart(2, '0');
const toLocalInput = (iso: unknown) => {
  if (!iso) return '';
  const d = new Date(String(iso));
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const slugify = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 200);

export const formFields = (res: ResourceMeta) => res.fieldsets.flatMap((fs) => fs.fields).filter((n) => res.fields[n]);

export const initialState = (res: ResourceMeta, row: Row | null, defaults: Record<string, Option[] | string> = {}): FormState => {
  const s: FormState = {};
  formFields(res).forEach((name) => {
    const f = res.fields[name];
    const v = row?.[name];
    switch (f.type) {
      case 'boolean':
        s[name] = row ? !!v : f.default === true;
        break;
      case 'fk':
        s[name] = (defaults[name] as Option[]) || (v ? [{ value: String(v), label: String(row?.[`${name}_label`] ?? v) }] : []);
        break;
      case 'm2m':
        s[name] = ((row?.[`${name}_labels`] as Option[]) || []).map((o) => ({ value: String(o.value), label: o.label }));
        break;
      case 'file':
      case 'image':
        s[name] = { url: v ? String(v) : null, file: null, clear: false };
        break;
      case 'datetime':
        s[name] = toLocalInput(v);
        break;
      case 'json':
        s[name] = v == null ? '' : JSON.stringify(v, null, 2);
        break;
      case 'password':
        s[name] = '';
        break;
      case 'choice':
        s[name] = v == null ? (row ? '' : f.default != null ? String(f.default) : f.allow_blank ? '' : (f.choices?.[0]?.value ?? '')) : String(v);
        break;
      default:
        s[name] = v == null
          ? typeof defaults[name] === 'string' ? (defaults[name] as string) : !row && f.default != null ? String(f.default) : ''
          : String(v);
    }
  });
  return s;
};

/** Convertit l'état du formulaire en FormData (fichiers compris) pour l'API. */
export const toFormData = (res: ResourceMeta, state: FormState, isCreate: boolean, only?: Set<string>): FormData => {
  const fd = new FormData();
  formFields(res).forEach((name) => {
    const f = res.fields[name];
    if (f.readonly || (only && !only.has(name))) return;
    const v = state[name];
    switch (f.type) {
      case 'fk':
        fd.append(name, (v as Option[])[0]?.value ?? '');
        break;
      case 'm2m': {
        const list = v as Option[];
        if (!list.length) fd.append(name, '');
        list.forEach((o) => fd.append(name, o.value));
        break;
      }
      case 'file':
      case 'image': {
        const fv = v as FileValue;
        if (fv.file) fd.append(name, fv.file);
        else if (fv.clear) fd.append(`${name}__clear`, '1');
        break;
      }
      case 'boolean':
        fd.append(name, v ? 'true' : 'false');
        break;
      case 'datetime':
        fd.append(name, v ? new Date(String(v)).toISOString() : '');
        break;
      case 'password':
        if (v) fd.append(name, String(v));
        break;
      default:
        if (isCreate && v === '' && !f.required) return;
        fd.append(name, String(v ?? ''));
    }
  });
  return fd;
};

/* ------------------------------------------------------------------ champ */
interface Props {
  field: FieldMeta;
  value: FormValue;
  onChange: (v: FormValue) => void;
  error?: string;
  isCreate: boolean;
  row: Row | null;
  hideLabel?: boolean;
}

const isAudio = (url: string) => /\.(mp3|m4a|ogg|oga|opus|wav|aac|webm)(\?|$)/i.test(url);
const isPdf = (url: string) => /\.pdf(\?|$)/i.test(url);

const FileInput = ({ field, value, onChange, disabled }: { field: FieldMeta; value: FileValue; onChange: (v: FileValue) => void; disabled: boolean }) => {
  const input = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (value.file ? URL.createObjectURL(value.file) : null), [value.file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const current = value.clear ? null : value.url;
  const shown = preview || current;
  const accept = field.type === 'image' ? 'image/*' : field.name.includes('audio') ? 'audio/*' : field.name.includes('pdf') ? 'application/pdf' : undefined;

  return (
    <div className="rounded-xl border border-dashed border-[var(--border-light)] p-3 space-y-3">
      {shown && field.type === 'image' && <img src={shown} alt="" className="h-28 rounded-lg object-cover" />}
      {shown && field.type === 'file' && isAudio(value.file?.name || shown) && <audio controls preload="none" src={shown} className="w-full" />}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {value.file ? (
          <span className="font-medium text-primary truncate max-w-full">Nouveau : {value.file.name} ({(value.file.size / 1024 / 1024).toFixed(1)} Mo)</span>
        ) : current ? (
          <a href={current} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline truncate max-w-full">
            {fileName(current)} <ExternalLink size={13} />
          </a>
        ) : (
          <span className="text-[var(--text-secondary)]">{value.clear ? 'Le fichier sera supprimé à l\'enregistrement' : 'Aucun fichier'}</span>
        )}
      </div>
      {!disabled && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => input.current?.click()} className="inline-flex items-center gap-2 rounded-xl bg-primary/10 text-primary px-3 py-2 text-sm font-semibold hover:bg-primary/20">
            <Upload size={15} /> {current || value.file ? 'Remplacer' : 'Choisir un fichier'}
          </button>
          {(current || value.file) && !field.required && (
            <button type="button" onClick={() => onChange({ ...value, file: null, clear: !!value.url })} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-red-500 hover:bg-red-500/10">
              <Trash2 size={15} /> Retirer
            </button>
          )}
          {value.clear && (
            <button type="button" onClick={() => onChange({ ...value, clear: false })} className="text-sm text-[var(--text-secondary)] underline">Annuler</button>
          )}
          {current && isPdf(current) && (
            <a href={current} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-[var(--text-secondary)] underline">Ouvrir le PDF</a>
          )}
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onChange({ ...value, file, clear: false });
          e.target.value = '';
        }}
      />
    </div>
  );
};

export const FieldInput = ({ field, value, onChange, error, isCreate, row, hideLabel }: Props) => {
  const id = `f-${field.name}`;
  const required = field.required || (isCreate && field.required_on_create);
  const readonly = field.readonly;

  let control: React.ReactNode;
  if (readonly) {
    const shown = row ? displayValue(field, row, field.name) : '';
    control = (
      <div className="rounded-xl bg-[var(--background)] px-3 py-2.5 text-sm text-[var(--text-secondary)] min-h-[42px] break-words">
        {field.type === 'image_url' && row?.[field.name] ? (
          <img src={String(row[field.name])} alt="" className="h-28 rounded-lg object-cover" />
        ) : (
          shown || '-'
        )}
      </div>
    );
  } else {
    const common = { id, className: inputClass, dir: field.dir, required, 'aria-invalid': !!error || undefined };
    switch (field.type) {
      case 'textarea':
        control = <textarea {...common} rows={field.name.startsWith('description') || field.name.startsWith('question') || field.name.startsWith('transcript') ? 5 : 3} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
        break;
      case 'json':
        control = <textarea {...common} rows={4} className={cn(inputClass, 'font-mono text-xs')} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} placeholder="{}" />;
        break;
      case 'boolean':
        control = (
          <label htmlFor={id} className="inline-flex items-center gap-3 cursor-pointer select-none py-1">
            <input id={id} type="checkbox" className="peer sr-only" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
            <span className="relative h-6 w-11 rounded-full bg-[var(--border-light)] peer-checked:bg-primary transition-colors after:absolute after:top-0.5 after:start-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5 rtl:peer-checked:after:-translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40" />
            <span className="text-sm font-medium">{field.label}</span>
          </label>
        );
        break;
      case 'choice':
        control = (
          <select {...common} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
            {(field.allow_blank || !field.choices?.some((c) => c.value === value)) && <option value="">-</option>}
            {field.choices?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        );
        break;
      case 'fk':
      case 'm2m':
        control = field.resource ? (
          <RelationSelect id={id} resource={field.resource} multiple={field.type === 'm2m'} value={value as Option[]} onChange={onChange} allowEmpty={!required} />
        ) : (
          <input {...common} value={String((value as Option[])[0]?.value ?? '')} onChange={(e) => onChange([{ value: e.target.value, label: e.target.value }])} />
        );
        break;
      case 'file':
      case 'image':
        control = <FileInput field={field} value={value as FileValue} onChange={onChange} disabled={false} />;
        break;
      case 'color':
        control = (
          <div className="flex items-center gap-3">
            <input type="color" aria-label={field.label} value={String(value || '#000000')} onChange={(e) => onChange(e.target.value)} className="h-11 w-14 rounded-lg border border-[var(--border-light)] bg-transparent cursor-pointer" />
            <input {...common} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} maxLength={7} />
          </div>
        );
        break;
      default: {
        const type = { integer: 'number', decimal: 'number', email: 'email', url: 'url', date: 'date', datetime: 'datetime-local', password: 'password' }[field.type as string] || 'text';
        control = (
          <input
            {...common}
            type={type}
            step={field.type === 'decimal' ? 'any' : undefined}
            inputMode={field.type === 'integer' ? 'numeric' : field.type === 'decimal' ? 'decimal' : undefined}
            maxLength={field.max_length}
            placeholder={field.type === 'duration' ? 'hh:mm:ss' : field.type === 'url' ? 'https://...' : undefined}
            autoComplete={field.type === 'password' ? 'new-password' : undefined}
            value={String(value ?? '')}
            onChange={(e) => onChange(e.target.value)}
          />
        );
      }
    }
  }

  return (
    <div className="space-y-1.5">
      {!hideLabel && field.type !== 'boolean' && (
        <label htmlFor={id} className="block text-sm font-semibold text-[var(--text-primary)]">
          {field.label} {required && !readonly && <span className="text-red-500">*</span>}
        </label>
      )}
      {control}
      {field.help_text && !readonly && <p className="text-xs text-[var(--text-secondary)]">{field.help_text}</p>}
      {error && <p className="text-xs font-medium text-red-500" role="alert">{error}</p>}
    </div>
  );
};
