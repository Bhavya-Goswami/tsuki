import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold } from '@expo-google-fonts/sora';
import { PrefsProvider, usePrefs } from '../store/prefs';
import { MyListProvider } from '../store/mylist';
import { WatchedProvider } from '../store/watched';
import { DownloadsProvider } from '../store/downloads';
import { AppErrorBoundary } from '../components/AppErrorBoundary';

// expo-router wraps this layout in the exported boundary, so a throwing route
// renders a recovery screen instead of a blank one.
export { AppErrorBoundary as ErrorBoundary };

SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
    },
  },
});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Sora_600SemiBold,
    Sora_700Bold,
    Sora_800ExtraBold,
  });

  return (
    <GestureHandlerRootView style={styles.root}>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <PrefsProvider>
            <MyListProvider>
              <WatchedProvider>
                <DownloadsProvider>
                  <AppShell fontsReady={fontsLoaded || !!fontError} />
                </DownloadsProvider>
              </WatchedProvider>
            </MyListProvider>
          </PrefsProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

function AppShell({ fontsReady }: { fontsReady: boolean }) {
  const pathname = usePathname();
  const immersive = pathname.startsWith('/watch');
  const { colors, loaded } = usePrefs();
  const ready = fontsReady && loaded;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return null;

  return (
    <>
      <StatusBar style={colors.isLight && !immersive ? 'dark' : 'light'} hidden={immersive} />
      <View
        style={[
          styles.canvas,
          { backgroundColor: colors.bg },
          immersive && styles.canvasWide,
        ]}
      >
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
            animation: immersive ? 'fade' : 'default',
          }}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#07070C',
  },
  canvas: {
    flex: 1,
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 560 : undefined,
    alignSelf: 'center',
  },
  canvasWide: {
    maxWidth: '100%',
    backgroundColor: '#000',
  },
});