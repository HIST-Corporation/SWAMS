// @ts-check
/**
 * The working week — one vocabulary for the stored setting and the screens
 * that read it, so a roster cell and the settings card cannot disagree about
 * which day is a working day.
 */

/** Sunday first, matching how the week is written in Nepal. */
export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Saturday off: the org's default week (schema + seed use the same string). */
export const DEFAULT_WORKDAYS = 'sun,mon,tue,wed,thu,fri';

/** @param {string | null | undefined} value */
export function parseWorkdays(value) {
  const days = String(value ?? DEFAULT_WORKDAYS)
    .split(',')
    .filter((key) => DAY_KEYS.includes(key));
  return days.length ? DAY_KEYS.filter((key) => days.includes(key)) : DAY_KEYS.slice(0, 6);
}

/** The stored form of a day list, in week order and without duplicates. */
export function serializeWorkdays(days) {
  return DAY_KEYS.filter((key) => days.includes(key)).join(',');
}

/** `2026-12-19` → `sat`. */
export function weekdayKey(date) {
  return DAY_KEYS[new Date(`${date}T12:00:00.000Z`).getUTCDay()];
}
