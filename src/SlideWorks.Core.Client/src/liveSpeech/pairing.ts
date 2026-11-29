import { api } from '../client';
import type { DeviceSessionExchangeView } from '../deviceSessions';
import { DEVICE_SESSIONS_PATH } from '../deviceSessions';

// The pairing QR (L6, D39: the code carries no deck; sample screens/pairing.json and pair-exchange.json).
export type PairingView = { pairUrl: string; expiresInSeconds: number };

// The exchange body is SW-946's, unchanged.
export type PairExchangeView = DeviceSessionExchangeView;

// Cookie only: mints a code for the QR on the laptop.
export function mintPairing(): Promise<PairingView> {
  return api.post<PairingView>(`${DEVICE_SESSIONS_PATH}/pairings`, {});
}

// Anonymous: trades a scanned code for a session at the origin the QR names.
export function pairDevice(
  origin: string,
  code: string,
  deviceName: string,
): Promise<PairExchangeView> {
  return api.post<PairExchangeView>(
    `${DEVICE_SESSIONS_PATH}/pair`,
    { code, deviceName },
    { as: 'guest', origin },
  );
}
