// The native header title of each screen that shows a header, in one place (Home draws its own heading, so it has none).
// The layouts in app/ read these; without a title, expo-router shows the route name ("talk/[id]") instead.
export const screenTitles = {
  join: 'Live talk',
  signIn: 'Sign in',
  talks: 'Talks',
  talk: 'Talk',
  account: 'Account',
  pair: 'Scan the code',
  scanJoin: 'Scan the code',
  speechModels: 'Speech models',
} as const;
