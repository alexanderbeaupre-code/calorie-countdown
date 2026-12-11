import { Tabs } from 'expo-router';
import { Platform, Text, type ColorValue } from 'react-native';

import { MissedDays } from '@/ui/MissedDays';
import { C, useThemeMode } from '@/ui/theme';

const icon = (glyph: string) =>
  function TabIcon({ color }: { color: ColorValue }) {
    return <Text style={{ color, fontSize: 18, lineHeight: 22 }}>{glyph}</Text>;
  };

export default function TabLayout() {
  useThemeMode(); // re-render on light/dark switch
  return (
    <>
    <MissedDays />
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.ink,
        tabBarInactiveTintColor: C.dim,
        tabBarStyle: { backgroundColor: C.panel, borderTopColor: C.line, ...(Platform.OS === 'web' ? { height: 62, paddingBottom: 8, paddingTop: 4 } : null) },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Clock', tabBarIcon: icon('◷') }} />
      <Tabs.Screen name="report" options={{ title: 'Report', tabBarIcon: icon('≡') }} />
      <Tabs.Screen name="calendar" options={{ title: 'Calendar', tabBarIcon: icon('▦') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon('⚙') }} />
    </Tabs>
    </>
  );
}
