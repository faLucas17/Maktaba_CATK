import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { History, Loader2, Search } from 'lucide-react';
import { adminApi, errorText } from './api';
import { LogLine } from './Dashboard';
import { inputClass } from './shared';
import { Pagination } from '../components/common/Pagination';
import { useDebounce } from '../hooks/useDebounce';
import { usePageTitle } from '../hooks/usePageTitle';
import { cn } from '../utils/helpers';

/** Historique de toutes les actions (ajouts, modifications, suppressions), comme dans l'admin Django. */
export const LogPage = () => {
  usePageTitle('Journal des actions');
  const [page, setPage] = useState(1);
  const [term, setTerm] = useState('');
  const search = useDebounce(term, 350);
  const q = useQuery({
    queryKey: ['admin', 'logs', page, search],
    queryFn: () => adminApi.logs({ page, search: search || undefined }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="max-w-4xl">
      <h1 className="text-2xl font-bold flex items-center gap-2 mb-1"><History size={22} className="text-primary" /> Journal des actions</h1>
      <p className="text-sm text-[var(--text-secondary)] mb-4">Qui a ajouté, modifié ou supprimé quoi, et quand (depuis l'application ou l'admin Django).</p>
      <div className="relative mb-4">
        <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
        <input type="search" value={term} onChange={(e) => { setTerm(e.target.value); setPage(1); }} placeholder="Rechercher (élément, email, détail)" className={cn(inputClass, 'ps-9')} />
      </div>
      {q.isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" size={28} /></div>
      ) : q.isError ? (
        <p className="text-red-500">{errorText(q.error)}</p>
      ) : (
        <>
          <ul className={cn('rounded-2xl bg-[var(--surface)] border border-[var(--border-light)] px-4 divide-y divide-[var(--border-light)]', q.isFetching && 'opacity-70')}>
            {q.data?.results.map((r) => <LogLine key={r.id} item={r} />)}
            {!q.data?.results.length && <li className="py-6 text-center text-sm text-[var(--text-secondary)]">Aucune action.</li>}
          </ul>
          <Pagination page={page} totalPages={q.data?.total_pages || 1} onChange={setPage} />
        </>
      )}
    </div>
  );
};
