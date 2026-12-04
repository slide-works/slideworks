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
import { Screen } from '../../ui';
import { deviceName } from '../signIn/handoffDevice';
import { pairTestIds } from './testIds';

const NOT_OURS = "That isn't a SlideWorks code.";
const GENERIC_ERROR = "Couldn't sign in. Try again.";

type Notice = { kind: 'notOurs' } | { kind: 'refusal'; message: string };

// Scan the code on your laptop (L6, D39): reads the QR, trades its code for a device session at the QR's origin and
// opens Presenting now. The server words every refusal.
export function PairScreen() {
  const { session, queryClient } = useAppRuntime();
  const { colors, space, radius, type } = useTheme();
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
      router.replace(links.home());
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
    camera: {
      flex: 1,
      borderRadius: radius.xl,
      overflow: 'hidden',
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      padding: space.lg,
    },
    frame: {
      width: 200,
      height: 200,
      borderRadius: radius.lg,
      borderWidth: 3,
      borderColor: colors.text,
    },
    instruction: { ...type.small, color: colors.text, textAlign: 'center' },
    instructionBar: { position: 'absolute', bottom: space.md, left: 0, right: 0 },
    text: { ...type.body, color: colors.text, textAlign: 'center' },
    bad: { ...type.body, color: colors.bad, textAlign: 'center' },
  });

  return (
    <Screen column edges={['bottom']} testID={pairTestIds.root}>
      <View style={styles.camera}>
        {granted ? (
          <>
            <CameraView
              testID={pairTestIds.camera}
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => void onScanned(data)}
            />
            <View style={styles.frame} />
          </>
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
        <View style={styles.instructionBar}>
          <Text style={styles.instruction}>Scan the code on your laptop</Text>
        </View>
      </View>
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
    </Screen>
  );
}
