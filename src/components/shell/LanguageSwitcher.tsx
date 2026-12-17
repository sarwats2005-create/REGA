'use client';

import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Check, ChevronRight } from 'lucide-react';
import { IconTile } from '@/components/ui/Card';
import { AnimateIcon, Globe02 } from '@/components/icons/animated';
import { usePathname, useRouter } from '@/i18n/navigation';
import { isRtl, localeNames, locales, type Locale } from '@/i18n/routing';
import { saveMyLocale } from '@/lib/actions/locale';
import { Sheet } from '@/components/ui/Sheet';

/** Language button + bottom sheet. Switching to Kurdish or Arabic flips the layout right-to-left. */
export function LanguageSwitcher({
  onDark = false,
  saveToProfile = false,
  wide = false,
  row = false,
}: {
  onDark?: boolean;
  /** Also remember the choice on the user's profile (when logged in). */
  saveToProfile?: boolean;
  wide?: boolean;
  /** A `.settings-row` (Account page): icon, "Language", the current one, arrow. */
  row?: boolean;
}) {
  const t = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function choose(next: Locale) {
    setOpen(false);
    if (next === locale) return;
    startTransition(async () => {
      if (saveToProfile) await saveMyLocale(next);
      // Keep ?as=… on the login page, so a driver who switches language stays on their own login.
      router.replace(`${pathname}${window.location.search}`, { locale: next });
    });
  }

  const look = onDark ? 'btn-on-dark' : wide ? 'btn-secondary w-full' : 'btn-ghost';

  return (
    <>
      {row ? (
        <AnimateIcon animateOnHover animateOnTap asChild>
          <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" disabled={pending} className="settings-row">
            <IconTile tone="gray" size="sm">
              <Globe02 size={18} />
            </IconTile>
            <span className="settings-row-label">{t('language')}</span>
            <span className="settings-row-value">{localeNames[locale]}</span>
            <ChevronRight aria-hidden className="size-5 flex-none text-dove rtl:rotate-180" />
          </button>
        </AnimateIcon>
      ) : (
        <AnimateIcon animateOnHover animateOnTap asChild>
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-haspopup="dialog"
            disabled={pending}
            className={`btn btn-sm ${look}`}
          >
            <Globe02 aria-hidden size={20} className="flex-none" />
            <span className="language-name">{localeNames[locale]}</span>
            <span className="sr-only">· {t('language')}</span>
          </button>
        </AnimateIcon>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title={t('language')} closeLabel={t('close')}>
        <ul className="flex flex-col gap-2">
          {locales.map((code) => (
            <li key={code}>
              <button
                type="button"
                lang={code}
                dir={isRtl(code) ? 'rtl' : 'ltr'}
                aria-current={code === locale ? 'true' : undefined}
                onClick={() => choose(code)}
                className="list-option"
              >
                <span className="flex-1 text-start text-lg font-semibold">{localeNames[code]}</span>
                {code === locale ? <Check aria-hidden className="size-5 flex-none" /> : null}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
