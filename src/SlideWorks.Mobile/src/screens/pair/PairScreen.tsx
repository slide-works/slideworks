import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '@slideworks/core/client';
import { pairDevice } from '@slideworks/core/liveSpeech/pairing';
import { links } from '../../links';
import { parsePairUrl } from '../../pairing/parsePairUrl';
import { useAppRuntime } from '../../platform/appRuntime';
import { signedInKey } from '../../queries/queryClient';
import { useTheme } from '../../theme';
import { deviceName } from '../signIn/handoffDevice';
import { pairTestIds } from './testIds';

const NOT_OURS = "That isn't a SlideWorks code.";
const GENERIC_ERROR = "Couldn't sign in. Try again.";

type Notice = { kind: 'notOurs' } | { kind: 'refusal'; message: string };

// Scan the code on your laptop (L6, D39): reads the QR, trades its code for a device session at the QR's origin and
// opens Presenting now. The server words every refusal.
export function PairScreen() {
  const { session, queryClient } = useAppRuntime();
  const { colors, space } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [working, setWorking] = useState(false);
  // One scan at a time: the camera reports the same QR many times a second.
  const busy = useRef(false);

  const granted = permission?.granted === true;
  // Ask once, and only while the choice is still open: after a refusal the user changes it in Settings, whatever
  // canAskAgain says, so there is no re-prompt loop.
  const asked = useRef(false);
  const [requesting, setRequesting] = useState(false);
  const [requestFailed, setRequestFailed] = useState(false);
  const undetermined = permission?.status === 'undetermined';
  useEffect(() => {
    if (!undetermined || asked.current) return;
    asked.current = true;
    setRequesting(true);
    Promise.resolve()
      .then(() => requestPermission())
      .catch(() => setRequestFailed(true))
      .finally(() => setRequesting(false));
  }, [undetermined, requestPermission]);

  async function onScanned(data: string) {
    if (busy.current) return;
    const target = parsePairUrl(data);
    if (!target) {
      setNotice({ kind: 'notOurs' });
      return;
    }
    busy.current = true;
    setWorking(true);
    setNotice(null);
    try {
      const exchanged = await pairDevice(target.origin, target.code, deviceName());
      session.beginSignIn(target.origin);
      try {
        session.setPendingSecret(exchanged.secret);
        session.commit(exchanged.me.email, exchanged.me.access === 'pending');
      } catch (failure) {
        session.abandon();
        throw failure;
      }
      queryClient.setQueryData(signedInKey('me'), exchanged.me);
      router.replace(links.talks());
    } catch (failure) {
      setNotice({
        kind: 'refusal',
        message: failure instanceof ApiError && failure.detail ? failure.detail : GENERIC_ERROR,
      });
      busy.current = false;
      setWorking(false);
    }
  }

  const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background, padding: space.lg, gap: space.md },
    title: { color: colors.text, fontSize: 20, fontWeight: '600', textAlign: 'center' },
    camera: { flex: 1 },
    text: { color: colors.text, fontSize: 17, textAlign: 'center' },
    bad: { color: colors.bad, fontSize: 17, textAlign: 'center' },
  });

  return (
    <View testID={pairTestIds.root} style={styles.screen}>
      <Text style={styles.title}>Scan the code on your laptop</Text>
      {granted ? (
        <CameraView
          testID={pairTestIds.camera}
          style={styles.camera}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => void onScanned(data)}
        />
      ) : requestFailed ? (
        <Text testID={pairTestIds.cameraError} style={styles.bad}>
          Couldn't ask for the camera. Allow it in Settings and try again.
        </Text>
      ) : !permission || undetermined || requesting ? (
        <ActivityIndicator testID={pairTestIds.cameraLoading} color={colors.accent} />
      ) : !permission.granted ? (
        <Text testID={pairTestIds.cameraDenied} style={styles.text}>
          Allow the camera in Settings to scan the code.
        </Text>
      ) : null}
      {working ? <ActivityIndicator testID={pairTestIds.working} color={colors.accent} /> : null}
      {notice?.kind === 'notOurs' ? (
        <Text testID={pairTestIds.notOurs} style={styles.bad}>
          {NOT_OURS}
        </Text>
      ) : null}
      {notice?.kind === 'refusal' ? (
        <Text testID={pairTestIds.refusal} style={styles.bad}>
          {notice.message}
        </Text>
      ) : null}
    </View>
  );
}
