import { registerRootComponent } from 'expo';
import { StyleSheet, Text } from 'react-native';
import { LoadSkiaWeb } from 'react-native-skia/lib/module/web';
import { version } from 'canvaskit-wasm/package.json';

LoadSkiaWeb({
  locateFile: (file) =>
    `https://cdn.jsdelivr.net/npm/canvaskit-wasm@${version}/bin/full/${file}`,
})
  .then(async () => {
    const { default: App } = await import('./src/App');
    registerRootComponent(App);
  })
  .catch((error) => {
    console.error('Failed to start the example app', error);
    registerRootComponent(() => (
      <Text style={styles.error}>
        Failed to start the example app: {String(error)}
      </Text>
    ));
  });

const styles = StyleSheet.create({
  error: {
    padding: 16,
    color: '#b91c1c',
  },
});
