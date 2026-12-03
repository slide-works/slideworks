import { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from '../ui';
import { playsOnTestIds } from './playsOnTestIds';
import { listenTestIds } from './testIds';
import { useAppListen } from './useAppListen';

const UNDETERMINED =
  'To play through the earpiece, or the loudspeaker while headphones are in, iOS asks to use the microphone. SlideWorks never records you while you listen.';
const DENIED =
  "Microphone access is off, so iOS won't switch the sound here. Turn it on in Settings › SlideWorks, or take your headphones out for the loudspeaker.";

// The iOS microphone question for Earpiece, or Loudspeaker while headphones are in (C12, SW-1238), in its three states:
// undetermined explains before iOS asks, granted applies the choice (the controller does, so nothing shows), denied
// says so and opens Settings. Android never asks, so there it draws nothing.
export function EarpieceExplainer() {
  const { colors, space, type } = useTheme();
  const { pendingOutput, earpiece, playsOn, askEarpiece, choose } = useAppListen();
  // After Continue the controller clears pendingOutput on a refusal, so remember that we asked.
  const [asked, setAsked] = useState(false);
  const denied = earpiece === 'denied' && (pendingOutput !== null || asked);
  const explaining = pendingOutput !== null && earpiece === 'undetermined';
  if (!denied && !explaining) return null;

  const cont = () => {
    setAsked(true);
    void askEarpiece();
  };
  // Not now drops the pending output: re-choosing the output already playing leaves the previous choice in place.
  const notNow = () => {
    setAsked(false);
    void choose({ playsOn });
  };

  return (
    <View testID={listenTestIds.earpieceExplainer} style={[styles.box, { gap: space.sm }]}>
      {denied ? (
        <>
          <Text
            testID={playsOnTestIds.explainerDenied}
            style={[type.small, { color: colors.text }]}
          >
            {DENIED}
          </Text>
          <Button
            testID={playsOnTestIds.explainerOpenSettings}
            label="Open Settings"
            variant="outline"
            onPress={() => void Linking.openSettings()}
          />
        </>
      ) : (
        <>
          <Text testID={playsOnTestIds.explainerText} style={[type.small, { color: colors.text }]}>
            {UNDETERMINED}
          </Text>
          <Button testID={playsOnTestIds.explainerContinue} label="Continue" onPress={cont} />
          <Button
            testID={playsOnTestIds.explainerNotNow}
            label="Not now"
            variant="outline"
            onPress={notNow}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ box: { alignSelf: 'stretch' } });
