// Invite links (Phase E). Pure, so they are tested on their own.
// Rule: an invite NEVER carries a driver PIN or a password; the PIN is told by phone call or in person.

/** "+9647500000001" → "9647500000001" (wa.me wants digits only: no +, spaces or dashes). */
export function phoneDigits(e164: string): string {
  return e164.replace(/\D/g, '');
}

/** WhatsApp click-to-chat: opens the chat with the text typed in. The admin still presses Send. */
export function whatsappLink(e164: string, text: string): string {
  return `https://wa.me/${phoneDigits(e164)}?text=${encodeURIComponent(text)}`;
}

/** Viber: opens the chat with this number (no text: Viber has no documented way). The page copies the message. */
export function viberLink(e164: string): string {
  return `viber://chat?number=${encodeURIComponent(`+${phoneDigits(e164)}`)}`;
}

/** Login page link for the invite, with the right tab open. */
export function loginUrl(origin: string, locale: string, who: 'parent' | 'driver'): string {
  return `${origin.replace(/\/$/, '')}/${locale}/login?as=${who}`;
}

/** True when a text looks like it holds a 4-digit PIN next to the word PIN (a last guard before sending). */
export function looksLikePin(text: string): boolean {
  return /pin\W{0,3}\d{4}\b/i.test(text);
}
