// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'android/*', 'ios/*'],
    rules: {
      // Reanimated: los shared values (.value) y las referencias imperativas son mutaciones intencionales.
      'react-hooks/immutability': 'off',
      // La regla de refs confunde callbacks runOnJS dentro de worklets con accesos durante render.
      'react-hooks/refs': 'off',
    },
  },
]);
