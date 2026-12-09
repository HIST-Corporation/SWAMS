/**
 * Keep `<html lang>` on the active language. Screen readers pick the voice from
 * it and the browser picks the font face from it, so a Nepali page must not
 * claim to be English.
 *
 * @param {import('i18next').i18n} i18n
 * @returns {() => void} stops following later language changes
 */
export function followLanguageOnDocument(i18n) {
  const apply = (language) => {
    document.documentElement.lang = language;
  };
  apply(i18n.language);
  i18n.on('languageChanged', apply);
  return () => i18n.off('languageChanged', apply);
}
