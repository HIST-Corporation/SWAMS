/**
 * Escape one CSV cell. App-level because the people directory, HR reports and
 * payroll audit all export files and Section 6.2 rule 1 forbids reaching into
 * another feature's folders for a shared helper.
 * @param {unknown} value
 */
export function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
