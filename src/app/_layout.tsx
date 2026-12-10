import { ChakraPetch_500Medium, ChakraPetch_600SemiBold, useFonts } from '@expo-google-fonts/chakra-petch';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { StoreProvider, useStore } from '@/data/store';
import { applyTheme, C, ThemeContext } from '@/ui/theme';

SplashScreen.preventAutoHideAsync();

/** Applies the saved light/dark choice before anything below renders. */
function Themed() {
  const { theme: mode } = useStore();
  applyTheme(mode);
  const base = mode === 'light' ? DefaultTheme : DarkTheme;
  const nav = { ...base, colors: { ...base.colors, background: C.bg, card: C.panel, border: C.line, primary: C.glow, text: C.ink } };
  return (
    <ThemeContext.Provider value={mode}>
      <ThemeProvider value={nav}>
        <StatusBar style={mode === 'light' ? 'dark' : 'light'} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }} />
      </ThemeProvider>
    </ThemeContext.Provider>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({ ChakraPetch_500Medium, ChakraPetch_600SemiBold });
  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);
  if (!loaded && !error) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StoreProvider>
        <Themed />
      </StoreProvider>
    </GestureHandlerRootView>
  );
}
