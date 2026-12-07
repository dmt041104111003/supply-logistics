import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useFonts } from 'expo-font';
import { Slot } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { LogBox } from 'react-native';
import { BottomSheetModalProvider } from '@/components/common/AppBottomSheet';

import { SessionProvider } from '@/context/AuthContext';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import DocumentationModal from '@/components/documentation-modal/DocumentationModal';
import '../global.css';

export { ErrorBoundary } from 'expo-router';

if (__DEV__) {
  // Match Expo's filter for the generic DevTools banner, not actual errors.
  LogBox.ignoreLogs([/^Open debugger to view warnings\.?$/]);
}

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
    ...FontAwesome.font,
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return (
    <SessionProvider>
      <GestureHandlerRootView style={{ height: '100%' }}>
        <BottomSheetModalProvider>
          <Slot />
          <DocumentationModal />
        </BottomSheetModalProvider>
      </GestureHandlerRootView>
    </SessionProvider>
  );
}
