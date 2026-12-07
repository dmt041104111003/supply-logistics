import appConfig from '../app.config';

describe('iOS bundle identifier configuration', () => {
  const originalBundleIdentifier = process.env.IOS_BUNDLE_IDENTIFIER;

  afterEach(() => {
    if (originalBundleIdentifier === undefined) {
      delete process.env.IOS_BUNDLE_IDENTIFIER;
    } else {
      process.env.IOS_BUNDLE_IDENTIFIER = originalBundleIdentifier;
    }
  });

  it('uses the configured identifier without changing the Android package', () => {
    process.env.IOS_BUNDLE_IDENTIFIER = 'org.example.inatrace';
    const { expo } = appConfig({ config: {} });

    expect(expo.ios.bundleIdentifier).toBe('org.example.inatrace');
    expect(expo.android.package).toBe('com.sunesis.inatrace');
  });

  it.each([undefined, ''])('uses the configured ATC default when the override is %s', (value) => {
    if (value === undefined) delete process.env.IOS_BUNDLE_IDENTIFIER;
    else process.env.IOS_BUNDLE_IDENTIFIER = value;

    expect(appConfig({ config: {} }).expo.ios.bundleIdentifier).toBe('com.atc.mobile');
  });
});

describe('app version', () => {
  it('is the version in package.json, which a release must match (RELEASE.md)', () => {
    const { version } = require('../package.json');
    expect(appConfig({ config: {} }).expo.version).toBe(version);
  });
});
