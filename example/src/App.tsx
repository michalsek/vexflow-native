import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { type PropsWithChildren } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { enableScreens } from 'react-native-screens';
import { setVexflowNativeDebugEnabled } from 'vexflow-native';

import { ErrorBoundary } from './components';
import { useColorScheme } from './hooks/useColorScheme';
import type { ExampleStackParamList } from './navigation/ExampleStackParamList';
import { linking } from './navigation/linking';
import Benchmark from './screens/Benchmark';
import DrumKitExample from './screens/DrumKitExample';
import Main from './screens/Main';
import MusicXmlImport from './screens/MusicXmlImport';
import ScoreRendererStyleOverrides from './screens/ScoreRendererStyleOverrides';
import SimpleExample from './screens/SimpleExample';
import SimpleRenderer from './screens/SimpleRenderer';
import WorkletDiagnostics from './screens/WorkletDiagnostics';

enableScreens();

// The library's profiling logs are off by default; keep them on in the
// example app's dev builds.
setVexflowNativeDebugEnabled(__DEV__);

const Stack = createNativeStackNavigator<ExampleStackParamList>();

const screenLayout = ({ children }: PropsWithChildren) => (
  <ErrorBoundary>{children}</ErrorBoundary>
);

const App: React.FC = () => {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  const navigationTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
      background: isDark ? '#030712' : '#f9fafb',
      border: isDark ? '#1f2937' : '#e5e7eb',
      card: isDark ? '#030712' : '#f9fafb',
      primary: isDark ? '#f9fafb' : '#111827',
      text: isDark ? '#f9fafb' : '#111827',
    },
  };

  return (
    <GestureHandlerRootView style={styles.root}>
      <NavigationContainer theme={navigationTheme} linking={linking}>
        <Stack.Navigator
          initialRouteName="Main"
          screenLayout={screenLayout}
          screenOptions={{
            contentStyle: {
              backgroundColor: isDark ? '#030712' : '#f9fafb',
            },
            headerStyle: {
              backgroundColor: isDark ? '#030712' : '#f9fafb',
            },
            headerTintColor: isDark ? '#f9fafb' : '#111827',
          }}
        >
          <Stack.Screen
            name="Main"
            component={Main}
            options={{ title: 'Examples' }}
          />
          <Stack.Screen
            name="SimpleExample"
            component={SimpleExample}
            options={{ title: 'Simple Example' }}
          />
          <Stack.Screen
            name="SimpleRenderer"
            component={SimpleRenderer}
            options={{ title: 'Simple Renderer' }}
          />
          <Stack.Screen
            name="DrumKitExample"
            component={DrumKitExample}
            options={{ title: 'Drum Kit' }}
          />
          <Stack.Screen
            name="ScoreRendererStyleOverrides"
            component={ScoreRendererStyleOverrides}
            options={{ title: 'Style Overrides' }}
          />
          <Stack.Screen
            name="MusicXmlImport"
            component={MusicXmlImport}
            options={{ title: 'MusicXML Import' }}
          />
          <Stack.Screen
            name="Benchmark"
            component={Benchmark}
            getId={() => 'bench'}
            options={{ title: 'Benchmark' }}
          />
          <Stack.Screen
            name="WorkletDiagnostics"
            component={WorkletDiagnostics}
            options={{ title: 'Worklet Diagnostics' }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </GestureHandlerRootView>
  );
};

export default App;

const styles = {
  root: {
    flex: 1,
  },
};
