// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    rules: {
      // Reanimated shared values (.value) are mutable by design; the React
      // Compiler immutability rule does not understand them.
      'react-hooks/immutability': 'off',
    },
  },
]);
