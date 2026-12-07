export abstract class LanguageCodeHelper {
  static readonly defaultLocaleId = 'vi';

  static getCurrentLocale(): string {
    return this.defaultLocaleId;
  }

  static vietnamesePath(pathname: string): string {
    const route = pathname.replace(/^\/(?:en|de|rw|es|vi)(?=\/|$)/i, '');
    return `/vi${route || '/'}`;
  }

  static normalizeCurrentUrl(): void {
    const { pathname, search, hash } = window.location;
    const localizedPath = this.vietnamesePath(pathname);
    if (localizedPath !== pathname) {
      window.history.replaceState(window.history.state, '', localizedPath + search + hash);
    }
  }
}
