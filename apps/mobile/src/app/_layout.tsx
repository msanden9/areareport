import 'expo-sqlite/localStorage/install'; // core's cache helpers use localStorage, as on the web

import { Stack } from 'expo-router';
import { ShareIntentProvider } from 'expo-share-intent';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { color } from '@/lib/theme';

export default function RootLayout() {
  return (
    // Must wrap everything so a share that cold-starts the app is caught before any screen mounts.
    <ShareIntentProvider options={{ resetOnBackground: true }}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShadowVisible: false,
            headerStyle: { backgroundColor: color.paper },
            headerTintColor: color.ink,
            headerTitleStyle: { fontWeight: '800' },
            contentStyle: { backgroundColor: color.paper },
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="share" options={{ presentation: 'modal', title: 'Save listing' }} />
          <Stack.Screen name="saved" options={{ title: 'Saved' }} />
          <Stack.Screen name="compare" options={{ title: 'Compare' }} />
          <Stack.Screen name="places" options={{ presentation: 'modal', title: 'Your places' }} />
        </Stack>
      </SafeAreaProvider>
    </ShareIntentProvider>
  );
}
