import 'expo-sqlite/localStorage/install'; // a localStorage for any web-style code paths

import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { ShareIntentProvider } from 'expo-share-intent';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { configureCore } from '@/lib/engine';
import { FONTS } from '@/lib/fonts';
import { color, font } from '@/lib/theme';

configureCore();

// A share cold-starts the app straight into /share; keep the map underneath it.
export const unstable_settings = { anchor: 'index' };
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [loaded, error] = useFonts(FONTS);
  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync().catch(() => {});
  }, [loaded, error]);

  return (
    // Wraps everything so a share that cold-starts the app is caught before any screen mounts.
    <ShareIntentProvider options={{ resetOnBackground: true }}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        {loaded || error ? (
          <Stack
            screenOptions={{
              headerShadowVisible: false,
              headerStyle: { backgroundColor: color.paper },
              headerTintColor: color.ink,
              headerTitleStyle: { fontFamily: font.displayBold.fontFamily, fontSize: 18 },
              headerBackButtonDisplayMode: 'minimal',
              contentStyle: { backgroundColor: color.paper },
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="share" options={{ presentation: 'modal', title: 'Save listing' }} />
            <Stack.Screen name="saved" options={{ title: 'Saved' }} />
            <Stack.Screen name="compare" options={{ title: 'Compare' }} />
            <Stack.Screen name="places" options={{ presentation: 'modal', title: 'Your places' }} />
          </Stack>
        ) : null}
      </SafeAreaProvider>
    </ShareIntentProvider>
  );
}
