import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { links } from '../../links';
import { useTheme, type Theme } from '../../theme';
import { Button } from '../../ui';
import { CODE_LENGTH, CodeBoxes } from './CodeBoxes';
import { Keypad } from './Keypad';
import { isJoinCode } from './joinCode';
import { joinCardTestIds } from './joinTestIds';

// Join a talk by its six-digit code (on the hosted server; join links name their own), or by scanning its QR code.
// The sixth digit joins at once. Joining never needs a session. Home renders it only when signed out, so the keypad
// always sits below the card.
export function JoinCard() {
  const styles = stylesFor(useTheme());
  const [code, setCode] = useState('');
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
    router.push(links.join(next));
  };

  const deleteDigit = () => {
    update(typed.current.slice(0, -1));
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
        <CodeBoxes code={code} />
        <Button
          testID={joinCardTestIds.scan}
          variant="outline"
          glyph="▣"
          label="Scan the code"
          onPress={() => router.push(links.scanJoin())}
        />
      </View>
      <Keypad onDigit={addDigit} onDelete={deleteDigit} />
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
