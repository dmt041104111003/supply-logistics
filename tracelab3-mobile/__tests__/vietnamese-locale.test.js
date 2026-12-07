import i18n from '@/locales/i18n';
import english from '@/locales/en.json';
import vietnamese from '@/locales/vi.json';

const removedLanguageOptions = new Set([
  'userSettings.language',
  'userSettings.english',
  'userSettings.spanish',
  'userSettings.german',
  'userSettings.kinyarwanda',
]);

function entries(node, prefix = '') {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[prefix + key, value]]
      : entries(value, `${prefix}${key}.`)
  );
}

test('uses Vietnamese without depending on the device language', () => {
  expect(i18n.locale).toBe('vi');
  expect(i18n.t('login.login')).toBe('Đăng nhập');
  expect(i18n.t('plots.addPlot.highGPSAccuracy', { accuracy: 4 })).toContain('±4 m');
});

test('keeps all application translations and interpolation parameters', () => {
  const translated = new Map(entries(vietnamese));
  const placeholders = (value) => (value.match(/%\{[^}]+\}/g) ?? []).sort();
  for (const [key, original] of entries(english)) {
    if (removedLanguageOptions.has(key)) continue;
    expect(translated.has(key)).toBe(true);
    expect(placeholders(translated.get(key))).toEqual(placeholders(original));
  }
});
