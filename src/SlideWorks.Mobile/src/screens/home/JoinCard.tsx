import { router } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { links } from '../../links';
import { useTheme, type Theme } from '../../theme';
import { isJoinCode } from './joinCode';
import { joinTestIds } from './joinTestIds';

const INVALID_MESSAGE = 'Enter the six-digit code.';

// Join a talk by its six-digit code (on the hosted server; join links name their own). Joining never needs a session.
// TODO: the mockup's join card (keypad and scan) replaces this field and button.
export function JoinCard() {
  const theme = useTheme();
  const styles = stylesFor(theme);
  const [code, setCode] = useState('');
  const [invalid, setInvalid] = useState(false);

  const input = useRef<ComponentRef<typeof TextInput>>(null);

  const join = () => {
    const entered = code.trim();
    if (!isJoinCode(entered)) {
      setInvalid(true);
      // Keyboard submit blurs the field: put the person back in it, and have a screen reader say what is wrong.
      input.current?.focus();
      AccessibilityInfo.announceForAccessibility(INVALID_MESSAGE);
      return;
    }
    setInvalid(false);
    router.push(links.join(entered));
  };

  return (
    <View testID={joinTestIds.card} style={styles.card}>
      <TextInput
        ref={input}
        testID={joinTestIds.codeInput}
        style={styles.input}
        value={code}
        onChangeText={(text) => {
          setCode(text);
          setInvalid(false);
        }}
        onSubmitEditing={join}
        keyboardType="number-pad"
        inputMode="numeric"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder="123456"
        placeholderTextColor={theme.colors.muted}
        accessibilityLabel="Join code"
      />
      <Text
        testID={invalid ? joinTestIds.codeInvalid : undefined}
        accessibilityRole={invalid ? 'alert' : undefined}
        accessibilityLiveRegion={invalid ? 'polite' : 'none'}
        style={[styles.hint, invalid && styles.hintInvalid]}
      >
        {INVALID_MESSAGE}
      </Text>
      <Pressable
        testID={joinTestIds.join}
        accessibilityRole="button"
        style={styles.primary}
        onPress={join}
      >
        <Text style={styles.primaryText}>Join a talk</Text>
      </Pressable>
    </View>
  );
}

function stylesFor({ colors, space, radius }: Theme) {
  return StyleSheet.create({
    card: { gap: space.md },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: space.md,
      fontSize: 28,
      letterSpacing: 6,
      color: colors.text,
      backgroundColor: colors.surface,
    },
    hint: { color: colors.muted },
    hintInvalid: { color: colors.bad },
    primary: {
      borderRadius: radius.md,
      padding: space.md,
      alignItems: 'center',
      backgroundColor: colors.accent,
    },
    primaryText: { fontWeight: '700', color: colors.onAccent },
  });
}
