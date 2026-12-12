// Name rule (owner 2026-12-12): every person's name (students, parents, drivers, staff) is UPPERCASE
// English letters A–Z with single spaces. Same rule as the database (migration 0020:
// clean_person_name / person_name_ok); the database has the last word.

const NAME_OK = /^[A-Z]+( [A-Z]+)*$/;

/** What the database stores: UPPERCASE, - . ' _ become a space, spaces squeezed, ends trimmed. */
export function cleanPersonName(name: string): string {
  return name
    .toUpperCase()
    .replace(/[-.'’_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** True when a (cleaned) name follows the rule. */
export function personNameOk(name: string): boolean {
  return NAME_OK.test(name);
}

/**
 * For a name box while typing: UPPERCASE, drops every character that is not A–Z or a space
 * (so Kurdish/Arabic letters and digits cannot be typed), no double spaces, no space at the start.
 * The end is not trimmed, so the person can still type the space before the next word.
 */
export function typedPersonName(value: string): string {
  return value
    .toUpperCase()
    .replace(/[-.'’_]+/g, ' ')
    .replace(/[^A-Z ]+/g, '')
    .replace(/ {2,}/g, ' ')
    .replace(/^ +/, '');
}
