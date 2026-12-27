// The waits before trying again for an answer whose call never reached the server, while the connection still says live.
// The last one repeats. Each is taken from half to one and a half times over, so a room of phones spreads out.
const WAITS_MS = [1000, 2000, 5000, 10000];

export const retryWait = (failures: number) =>
  Math.floor(WAITS_MS[Math.min(failures, WAITS_MS.length - 1)]! * (0.5 + Math.random()));
