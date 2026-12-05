import type { routing } from '@/i18n/routing';
import type messages from '@/messages/en.json';

// Makes every t('...') call type-checked against the English file,
// so a missing or misspelled text key fails `npm run typecheck`.
declare module 'next-intl' {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof messages;
  }
}
