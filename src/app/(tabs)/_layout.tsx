import { Tabs } from 'expo-router';
import { usePrefs } from '../../store/prefs';
import { TabBar } from '../../components/TabBar';

export default function TabsLayout() {
  const { colors } = usePrefs();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="search" />
      <Tabs.Screen name="list" />
      <Tabs.Screen name="downloads" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}