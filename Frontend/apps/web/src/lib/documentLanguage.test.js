// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { initI18n } from '@swams/i18n';
import { followLanguageOnDocument } from './documentLanguage.js';

describe('followLanguageOnDocument', () => {
  let stop;

  beforeEach(async () => {
    document.documentElement.lang = 'en';
  });

  afterEach(async () => {
    stop?.();
    stop = undefined;
    await initI18n().changeLanguage('en');
  });

  it('sets the document language at once and after a switch', async () => {
    const i18n = initI18n({ lng: 'ne' });
    stop = followLanguageOnDocument(i18n);
    expect(document.documentElement.lang).toBe('ne');

    await i18n.changeLanguage('en');
    expect(document.documentElement.lang).toBe('en');

    await i18n.changeLanguage('ne');
    expect(document.documentElement.lang).toBe('ne');
  });

  it('stops following once the caller unsubscribes', async () => {
    const i18n = initI18n({ lng: 'en' });
    const unsubscribe = followLanguageOnDocument(i18n);
    unsubscribe();

    await i18n.changeLanguage('ne');
    expect(document.documentElement.lang).toBe('en');
  });
});
