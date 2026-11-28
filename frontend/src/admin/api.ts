import { api } from '../services/api';

/* ------------------------------------------------------------------ types (envoyés par /backoffice/meta/) */
export type FieldType =
  | 'text' | 'textarea' | 'email' | 'url' | 'slug' | 'password' | 'color' | 'uuid' | 'json'
  | 'integer' | 'decimal' | 'boolean' | 'choice' | 'fk' | 'm2m'
  | 'date' | 'datetime' | 'duration' | 'file' | 'image' | 'image_url';

export interface Option { value: string; label: string }

export interface FieldMeta {
  name: string;
  label: string;
  type: FieldType;
  readonly: boolean;
  required: boolean;
  required_on_create?: boolean;
  help_text?: string;
  max_length?: number;
  choices?: Option[];
  resource?: string | null;
  prepopulate_from?: string;
  dir?: 'rtl';
  list_editable?: boolean;
  allow_blank?: boolean;
  default?: string | number | boolean;
}

export interface FilterMeta { name: string; label: string; type: FieldType; choices?: Option[]; resource?: string | null }
export interface ActionMeta { name: string; label: string; confirm?: string | null; destructive?: boolean; icon?: string }

export interface ResourceMeta {
  key: string;
  label: string;
  label_plural: string;
  group: string;
  icon: string;
  in_menu: boolean;
  can_add: boolean;
  can_delete: boolean;
  list_display: string[];
  list_editable: string[];
  search: boolean;
  search_hint: string;
  ordering: string[];
  sortable: string[];
  filters: FilterMeta[];
  quick_filters: { label: string; params: Record<string, string> }[];
  fieldsets: { title: string; fields: string[]; collapsed: boolean }[];
  fields: Record<string, FieldMeta>;
  actions: ActionMeta[];
  inlines: { resource: string; fk: string; label: string }[];
}

export interface AdminMeta {
  groups: string[];
  resources: ResourceMeta[];
  user: { email: string; is_super: boolean };
}

export type Row = Record<string, unknown> & { pk: string; _label: string };

export interface Page<T> {
  count: number;
  total_pages: number;
  current_page: number;
  results: T[];
}

export interface LogItem {
  id: number;
  time: string;
  user: string;
  action: 'ajout' | 'modification' | 'suppression' | '';
  object: string;
  object_id: string;
  type: string;
  resource: string | null;
  message: string;
}

export interface Dashboard {
  cards: { key: string; label: string; total: number; detail: string }[];
  traffic: { views_today: number; downloads_today: number; views_total: number; downloads_total: number };
  pending_questions: { pk: string; title: string; name: string; created_at: string }[];
  pending_count: number;
  top_teachings: { pk: string; title: string; views: number; downloads: number }[];
  recent: LogItem[];
}

/* ------------------------------------------------------------------ appels */
const B = '/backoffice';

export const adminApi = {
  meta: () => api.get<AdminMeta>(`${B}/meta/`).then((r) => r.data),
  dashboard: () => api.get<Dashboard>(`${B}/dashboard/`).then((r) => r.data),
  logs: (params: Record<string, unknown>) => api.get<Page<LogItem>>(`${B}/logs/`, { params }).then((r) => r.data),
  list: (resource: string, params: Record<string, unknown>) =>
    api.get<Page<Row>>(`${B}/${resource}/`, { params }).then((r) => r.data),
  get: (resource: string, pk: string) => api.get<Row>(`${B}/${resource}/${pk}/`).then((r) => r.data),
  save: (resource: string, pk: string | null, body: FormData, onProgress?: (pct: number) => void) =>
    api
      .request<Row>({
        url: pk ? `${B}/${resource}/${pk}/` : `${B}/${resource}/`,
        method: pk ? 'patch' : 'post',
        data: body,
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 15 * 60 * 1000, // gros fichiers audio sur une connexion lente
        onUploadProgress: (e) => {
          if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100));
        },
      })
      .then((r) => r.data),
  patch: (resource: string, pk: string, data: Record<string, unknown>) =>
    api.patch<Row>(`${B}/${resource}/${pk}/`, data).then((r) => r.data),
  remove: (resource: string, pk: string) => api.delete(`${B}/${resource}/${pk}/`),
  bulk: (resource: string, action: string, ids: string[]) =>
    api.post<{ count: number; message: string }>(`${B}/${resource}/bulk/`, { action, ids }).then((r) => r.data),
  choices: (resource: string, params: { search?: string; ids?: string }) =>
    api.get<Option[]>(`${B}/${resource}/choices/`, { params }).then((r) => r.data),
};

/** Message lisible à partir d'une erreur DRF (detail, non_field_errors ou premier champ). */
export const errorText = (err: unknown): string => {
  const e = err as { response?: { status?: number; data?: unknown } };
  const data = e?.response?.data as Record<string, unknown> | string | undefined;
  if (!e?.response) return 'Connexion impossible. Vérifiez internet puis réessayez.';
  if (e.response.status === 413) return 'Fichier trop lourd pour le serveur.';
  if (!data || typeof data === 'string') return 'Erreur du serveur. Réessayez dans un instant.';
  if (typeof data.detail === 'string') return data.detail;
  const first = Object.entries(data)[0];
  if (!first) return 'Erreur inconnue.';
  const [k, v] = first;
  const msg = Array.isArray(v) ? v.join(' ') : String(v);
  return k === 'non_field_errors' ? msg : `${k} : ${msg}`;
};

export const fieldErrors = (err: unknown): Record<string, string> => {
  const data = (err as { response?: { data?: unknown } })?.response?.data;
  if (!data || typeof data !== 'object') return {};
  const out: Record<string, string> = {};
  Object.entries(data as Record<string, unknown>).forEach(([k, v]) => {
    out[k] = Array.isArray(v) ? v.map(String).join(' ') : String(v);
  });
  return out;
};
