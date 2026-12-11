import { normalizeDigits } from '@/lib/phone';

// Finding a parent on "add student" by name or by part of the phone number.

/** Only the digits, so "0750 123" finds "+964 750 123 4567". */
function digits(text: string): string {
  return normalizeDigits(text).replace(/\D/g, '');
}

/** True when the name contains the text, or the phone contains 3+ typed digits (a leading 0 is ignored). */
export function parentMatches(parent: { fullName: string; phone: string | null }, query: string): boolean {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return true;
  if (parent.fullName.toLocaleLowerCase().includes(q)) return true;
  const typed = digits(q).replace(/^0+/, '');
  return typed.length >= 3 && digits(parent.phone ?? '').includes(typed);
}

/** "0750 12" or "٠٧٥٠" looks like a phone number; "Test Parent 1" does not. */
export function looksLikePhone(text: string): boolean {
  return digits(text).length >= 4 && !/\p{L}/u.test(text);
}
