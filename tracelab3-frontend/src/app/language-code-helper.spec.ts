import { LanguageCodeHelper } from './language-code-helper';
import { vietnameseMessages } from './vietnamese-ui';

describe('Vietnamese frontend routes', () => {
  it('uses Vietnamese without consulting profile or browser preferences', () => {
    expect(LanguageCodeHelper.getCurrentLocale()).toBe('vi');
  });

  it('keeps known legacy links, token routes and callbacks routable', () => {
    expect(LanguageCodeHelper.vietnamesePath('/en')).toBe('/vi/');
    expect(LanguageCodeHelper.vietnamesePath('/es/reset-password/some-token')).toBe('/vi/reset-password/some-token');
    expect(LanguageCodeHelper.vietnamesePath('/q/test')).toBe('/vi/q/test');
    expect(LanguageCodeHelper.vietnamesePath('/my-stock/orders/tab')).toBe('/vi/my-stock/orders/tab');
    expect(LanguageCodeHelper.vietnamesePath('/vi/login')).toBe('/vi/login');
  });

  it('translates shared labels without breaking Angular placeholders', () => {
    expect(vietnameseMessages({
      login: '{$START_TAG_SPAN}Login{$CLOSE_TAG_SPAN}',
      missing: 'Unknown {$INTERPOLATION}',
    })).toEqual({
      login: '{$START_TAG_SPAN}Đăng nhập{$CLOSE_TAG_SPAN}',
      missing: 'Unknown {$INTERPOLATION}',
    });
  });
});
