import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';
import { joinHrefFor } from '../../joinLinks';
import { useTheme, type Theme } from '../../theme';
import { Button, Screen } from '../../ui';
import { scanTestIds } from './testIds';

// Scan the code: join a talk from the QR code on the big screen. The scanned text maps through the same rules as the
// system's join links. TODO: the mockup's "The code opens <title> by <speaker>" line needs a lookup the app lacks.
export function ScanJoinScreen() {
  const theme = useTheme();
  const styles = stylesFor(theme);
  const [permission, requestPermission] = useCameraPermissions();
  const [notATalk, setNotATalk] = useState(false);
  const [requestFailed, setRequestFailed] = useState(false);
  // The camera reports the same QR many times a second: act on a text once until a different one is seen.
  const lastText = useRef<string | null>(null);

  const undetermined = permission?.status === 'undetermined';
  const asked = useRef(false);
  useEffect(() => {
    if (!undetermined || asked.current) return;
    asked.current = true;
    Promise.resolve()
      .then(() => requestPermission())
      .catch(() => setRequestFailed(true));
  }, [undetermined, requestPermission]);

  // After "don't ask again" a request resolves denied without a prompt, so the only way out is Settings.
  const askAgain = () => {
    if (permission?.canAskAgain === false) {
      void Linking.openSettings();
      return;
    }
    Promise.resolve()
      .then(() => requestPermission())
      .catch(() => setRequestFailed(true));
  };

  const onScanned = (data: string) => {
    if (data === lastText.current) return;
    lastText.current = data;
    const href = joinHrefFor(data);
    if (!href) {
      setNotATalk(true);
      return;
    }
    setNotATalk(false);
    router.replace(href);
  };

  return (
    <Screen column edges={['bottom']} testID={scanTestIds.root}>
      {permission?.granted ? (
        <View style={styles.stage}>
          <CameraView
            testID={scanTestIds.camera}
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => onScanned(data)}
          />
          <View pointerEvents="none" style={styles.frame} />
          <Text style={styles.caption}>Point at the QR code on the big screen</Text>
        </View>
      ) : requestFailed ? (
        <Text testID={scanTestIds.requestFailed} style={styles.message}>
          SlideWorks couldn't ask for the camera.
        </Text>
      ) : !permission || undetermined ? (
        <ActivityIndicator testID={scanTestIds.loading} color={theme.colors.accent} />
      ) : (
        <View style={styles.denied}>
          <Text testID={scanTestIds.denied} style={styles.message}>
            SlideWorks needs the camera to scan the code.
          </Text>
          <Button
            testID={scanTestIds.askAgain}
            label={permission.canAskAgain ? 'Allow the camera' : 'Open Settings'}
            onPress={askAgain}
          />
        </View>
      )}
      {notATalk ? (
        <Text testID={scanTestIds.notATalk} accessibilityLiveRegion="polite" style={styles.bad}>
          That QR code isn't a SlideWorks talk.
        </Text>
      ) : null}
    </Screen>
  );
}

function stylesFor({ colors, space, radius, type }: Theme) {
  return StyleSheet.create({
    stage: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    frame: {
      width: 200,
      height: 200,
      borderRadius: radius.lg,
      borderWidth: 3,
      borderColor: colors.accent,
    },
    caption: { ...type.small, position: 'absolute', bottom: space.md, color: colors.text },
    denied: { flex: 1, justifyContent: 'center', gap: space.md },
    message: { ...type.body, color: colors.text, textAlign: 'center' },
    bad: { ...type.body, color: colors.bad, textAlign: 'center', paddingVertical: space.sm },
  });
}
