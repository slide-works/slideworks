import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { links } from '../../links';
import { useSession } from '../../platform/appRuntime';
import { useTheme, type Theme } from '../../theme';
import { Button } from '../../ui';
import { CODE_LENGTH, CodeBoxes } from './CodeBoxes';
import { Keypad } from './Keypad';
import { isJoinCode } from './joinCode';
import { joinCardTestIds } from './joinTestIds';

// Join a talk by its six-digit code (on the hosted server; join links name their own), or by scanning its QR code.
// The sixth digit joins at once. Joining never needs a session. The keypad sits below the card: signed out it always
// shows; signed in (where Presenting now is the focus) it opens when the boxes are tapped and closes after a join or
// when delete empties the code.
export function JoinCard() {
  const styles = stylesFor(useTheme());
  const { signedIn } = useSession();
  const [code, setCode] = useState('');
  const [opened, setOpened] = useState(false);
  // The source of truth between renders, so two taps in one frame cannot both complete the code.
  const typed = useRef('');

  const update = (next: string) => {
    typed.current = next;
    setCode(next);
  };

  const addDigit = (digit: number) => {
    if (typed.current.length >= CODE_LENGTH) return;
    const next = `${typed.current}${digit}`;
    if (!isJoinCode(next)) {
      update(next);
      return;
    }
    update('');
    setOpened(false);
    router.push(links.join(next));
  };

  const deleteDigit = () => {
    const next = typed.current.slice(0, -1);
    update(next);
    if (next === '') setOpened(false);
  };

  return (
    <View style={styles.stack}>
      <View testID={joinCardTestIds.card} style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>
          Join a talk
        </Text>
        <Text style={styles.body}>
          Type the code on the big screen, or scan its QR code. No account needed.
        </Text>
        <CodeBoxes code={code} onPress={signedIn ? () => setOpened(true) : undefined} />
        <Button
          testID={joinCardTestIds.scan}
          variant="outline"
          glyph="▣"
          label="Scan the code"
          onPress={() => router.push(links.scanJoin())}
        />
      </View>
      {!signedIn || opened ? <Keypad onDigit={addDigit} onDelete={deleteDigit} /> : null}
    </View>
  );
}

function stylesFor({ colors, space, radius, type }: Theme) {
  return StyleSheet.create({
    stack: { gap: space.sm },
    card: {
      gap: space.sm,
      padding: space.md,
      borderRadius: radius.lg,
      backgroundColor: colors.raised,
      borderWidth: 1,
      borderColor: colors.subtitles,
    },
    heading: { ...type.heading, color: colors.text },
    body: { ...type.small, color: colors.muted },
  });
}
