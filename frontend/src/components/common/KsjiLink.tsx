import { useTranslation } from 'react-i18next';
import { ExternalLink } from 'lucide-react';
import KsjiLogo from '../../assets/ksji-logo.png';
import { KSJI_URL } from '../../config/links';
import { cn } from '../../utils/helpers';

/** Carte « Du même auteur » menant au cabinet KSJI du Professeur (s'ouvre dans un nouvel onglet). */
export const KsjiLink = ({ className, compact = false }: { className?: string; compact?: boolean }) => {
  const { t } = useTranslation();
  return (
    <a
      href={KSJI_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'group flex items-center gap-3 rounded-2xl border border-[var(--border-light)] bg-[var(--surface)] p-3 transition-colors hover:border-gold',
        className,
      )}
      aria-label={`${t('ksji.cta')} : ${t('ksji.name')}`}
    >
      <span className="shrink-0 rounded-xl bg-white p-1.5 shadow-sm">
        <img src={KsjiLogo} alt="KSJI" width={56} height={45} loading="lazy" className={cn('object-contain', compact ? 'h-9 w-11' : 'h-11 w-14')} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold uppercase tracking-wide text-gold">{t('ksji.also_by')}</span>
        <span className="block font-semibold text-[var(--text-primary)] leading-snug">{t('ksji.name')}</span>
        {!compact && <span className="block text-xs text-[var(--text-secondary)] mt-0.5">{t('ksji.desc')}</span>}
      </span>
      <ExternalLink size={16} className="shrink-0 text-[var(--text-secondary)] group-hover:text-gold" aria-hidden />
    </a>
  );
};
