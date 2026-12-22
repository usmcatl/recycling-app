import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { restoreLanguage } from '@/i18n';
import { SessionProvider, useSession } from '@/providers/session';
import { colors } from '@/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });
  const [langReady, setLangReady] = useState(false);

  useEffect(() => {
    restoreLanguage().finally(() => setLangReady(true));
  }, []);

  if (!fontsLoaded || !langReady) return null;

  return (
    <SafeAreaProvider>
      <PhoneFrame>
        <SessionProvider>
          <StatusBar style="dark" />
          <Navigator />
        </SessionProvider>
      </PhoneFrame>
    </SafeAreaProvider>
  );
}

/**
 * On the web, show the app at a phone-like width centered on a full background, so it looks the
 * same in every browser and window size. On phones it fills the screen as usual.
 */
function PhoneFrame({ children }: { children: ReactNode }) {
  if (Platform.OS !== 'web') return <>{children}</>;
  return (
    <View style={frame.backdrop}>
      <View style={frame.phone}>{children}</View>
    </View>
  );
}

const frame = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', backgroundColor: '#dfe7e2' },
  phone: {
    flex: 1,
    width: '100%',
    maxWidth: 430,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    boxShadow: '0 0 32px rgba(0, 0, 0, 0.12)',
  },
});

function Navigator() {
  const { ready } = useSession();

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.surface } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="sign-in" />
      <Stack.Screen name="profile-setup" />
      <Stack.Screen name="(donor)" />
      <Stack.Screen name="(driver)" />
      <Stack.Screen name="request" />
      <Stack.Screen name="confirmed/[id]" options={{ gestureEnabled: false }} />
    </Stack>
  );
}
