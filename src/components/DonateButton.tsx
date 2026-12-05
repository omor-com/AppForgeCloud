import { Heart } from 'lucide-react';
import { DEVELOPER_DONATE_URL, t } from '../lib/i18n.ts';
import type { LanguageCode } from '../lib/types.ts';

interface DonateButtonProps {
  lang: LanguageCode;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
}

export function DonateButton({ lang, size = 'md', fullWidth = false }: DonateButtonProps) {
  const dict = t(lang);

  return (
    <a
      href={DEVELOPER_DONATE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`group relative overflow-hidden inline-flex items-center justify-center gap-2 font-semibold text-slate-950 rounded-lg bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.45)] hover:shadow-[0_0_28px_rgba(251,191,36,0.7)] hover:brightness-105 transition-all whitespace-nowrap shrink-0 ${
        size === 'sm' ? 'px-3.5 py-2 text-xs' : 'px-5 py-2.5 text-sm'
      } ${fullWidth ? 'w-full' : ''}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/55 to-transparent group-hover:translate-x-full transition-transform duration-700"
      />
      <Heart className="w-3.5 h-3.5 fill-slate-950 shrink-0 relative z-10" />
      <span className="relative z-10">{dict.donateCta}</span>
    </a>
  );
}
