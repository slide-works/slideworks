// Test ids for the Sign in (server address, server check, Sign in with Google) screen. Specs assert these, never copy.
export const signInTestIds = {
  root: 'sign-in',
  logo: 'sign-in-logo',
  server: 'sign-in-server',
  useAnotherServer: 'sign-in-use-another-server',
  serverInput: 'sign-in-server-input',
  unreachable: 'sign-in-unreachable',
  httpRefused: 'sign-in-http-refused',
  signIn: 'sign-in-google',
  scanCode: 'sign-in-scan-code',
  error: 'sign-in-error',
} as const;
