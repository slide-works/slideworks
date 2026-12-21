// Expo merges this over app.json (which stays the file the version script and CI read).
//
// The Sentry plugin's native init (`useNativeInit`) puts `RNSentrySDK.start()` in the iOS AppDelegate. With an empty
// DSN in sentry.options.json (a self-hosted fork's default, and what means "no reports", see src/crashReports.ts)
// that call crashes the app at launch on iOS. So the native init is only switched on when a DSN is set.
const options = require('./sentry.options.json');

const hasDsn = typeof options.dsn === 'string' && options.dsn.trim() !== '';

module.exports = ({ config }) => ({
  ...config,
  plugins: config.plugins.map((plugin) =>
    Array.isArray(plugin) && plugin[0] === '@sentry/react-native/expo'
      ? [plugin[0], { ...plugin[1], useNativeInit: plugin[1].useNativeInit && hasDsn }]
      : plugin,
  ),
});
