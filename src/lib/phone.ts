import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

/** Turns ٠١٢٣ / ۰۱۲۳ / full-width digits into 0123, so any keyboard works. */
export function normalizeDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹０-９]/g, (ch) => {
    const code = ch.charCodeAt(0);
    const base = code >= 0xff10 ? 0xff10 : code >= 0x06f0 ? 0x06f0 : 0x0660;
    return String(code - base);
  });
}

/** "0750 123 4567" or "+964 750 123 4567" → "+9647501234567". Null if it is not a valid number. */
export function toE164(input: string, defaultCountry: CountryCode = 'IQ'): string | null {
  const cleaned = normalizeDigits(input).replace(/[\s\-().]/g, '');
  if (!cleaned) return null;
  const parsed = parsePhoneNumberFromString(cleaned, defaultCountry);
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}

/** "+9647501234567" → "+964 750 123 4567" for showing on screen. */
export function formatPhone(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164);
  return parsed ? parsed.formatInternational() : e164;
}
