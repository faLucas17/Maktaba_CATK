import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import KsjiLogo from '../../assets/ksji-logo.png';
import { KSJI_URL } from '../../config/links';
import { cn } from '../../utils/helpers';

/**
 * Carte qui présente le cabinet KSJI du Professeur et donne envie de le découvrir
 * (s'ouvre dans un nouvel onglet). Couleurs de Bayt Al-Ilm (vert principal).
 */
export const KsjiLink = ({ className, compact = false }: { className?: string; compact?: boolean }) => {
  const { t } = useTranslation();
  return (
    <a
      href={KSJI_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'group flex items-start gap-3 rounded-2xl border border-[var(--border-light)] bg-[var(--surface)] p-3.5 transition-all hover:border-primary hover:shadow-md',
        className,
      )}
    >
      <span className="shrink-0 rounded-xl bg-white p-1.5 shadow-sm ring-1 ring-black/5">
        <img src={KsjiLogo} alt="KSJI" width={56} height={45} loading="lazy" className={cn('object-contain', compact ? 'h-10 w-12' : 'h-12 w-14')} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold text-primary">{t('ksji.eyebrow')}</span>
        <span className="block font-bold text-[var(--text-primary)] leading-snug mt-0.5">{t('ksji.name')}</span>
        <span className={cn('block text-[var(--text-secondary)] mt-1 leading-relaxed', compact ? 'text-xs' : 'text-sm')}>{t('ksji.desc')}</span>
        <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-primary">
          {t('ksji.cta')}
          <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" aria-hidden />
        </span>
      </span>
    </a>
  );
};
