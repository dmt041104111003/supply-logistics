import 'dotenv/config';

export default ({ config }) => ({
  expo: {
    ...config.expo,
    name: 'TRACE.LAB3',
    slug: 'tracelab3-mobile',
    version: '3.0.0',
    orientation: 'portrait',
    icon: './assets/images/icon.png',
    scheme: 'myapp',
    userInterfaceStyle: 'automatic',
    splash: {
      image: './assets/images/splash.png',
      resizeMode: 'contain',
      backgroundColor: '#ffffff',
    },
    assetBundlePatterns: ['**/*'],
    ios: {
      supportsTablet: true,
      bundleIdentifier: process.env.IOS_BUNDLE_IDENTIFIER || 'com.atc.mobile',
      privacyManifests: {
        NSPrivacyAccessedAPITypes: [
          {
            NSPrivacyAccessedAPIType:
              'NSPrivacyAccessedAPICategoryUserDefaults',
            NSPrivacyAccessedAPITypeReasons: ['CA92.1'],
          },
        ],
      },
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        NSPhotoLibraryUsageDescription:
          'INATrace có thể truy cập thư viện ảnh khi bạn chia sẻ hình ảnh, chẳng hạn như mã QR.',
      },
    },
    android: {
      adaptiveIcon: {
        foregroundImage: './assets/images/adaptive-icon.png',
        backgroundColor: '#ffffff',
      },
      package: 'com.sunesis.inatrace',
      permissions: [
        'ACCESS_COARSE_LOCATION',
        'ACCESS_FINE_LOCATION',
        'android.permission.ACCESS_COARSE_LOCATION',
        'android.permission.ACCESS_FINE_LOCATION',
      ],
    },
    web: {
      bundler: 'metro',
      output: 'single',
      favicon: './assets/images/favicon.png',
    },
    plugins: [
      'expo-router',
      './plugins/withServerTransport',
      './plugins/withAndroidProguardRules',
      './plugins/withCleartextTraffic',
      '@maplibre/maplibre-react-native',
      [
        'expo-location',
        {
          locationWhenInUsePermission: 'Cho phép INATrace hiển thị vị trí và ghi tọa độ GPS của thửa đất.',
        },
      ],
      'expo-localization',
    ],
    experiments: {
      typedRoutes: true,
    },
    extra: {
      router: {
        origin: false,
      },
      eas: {
        projectId: '92b692fc-0be1-40d1-9c1d-bd10d94be7d0',
      },
      EXPO_PUBLIC_API_URI: process.env.EXPO_PUBLIC_API_URI,
      EXPO_PUBLIC_API_TEST_URI: process.env.EXPO_PUBLIC_API_TEST_URI,
      EXPO_PUBLIC_API_RW_URI: process.env.EXPO_PUBLIC_API_RW_URI,
      EXPO_PUBLIC_DOCUMENTATION_URI: process.env.EXPO_PUBLIC_DOCUMENTATION_URI,
    },
  },
});
