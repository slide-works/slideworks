import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { radius, space, useTheme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { SubtitlesSheetProps } from './props';

// The speaker's subtitles controls: the lines just heard with their language, the Listening for chips, the big-screen
// switch, who is reading, and Start / Pause / Resume / Stop. The root renders open or closed. Start, Pause, Resume and Stop
// do nothing while another phone holds control. A language whose model isn't on this phone can't be switched on here;
// Start opens the setup sheet when captions need setup.
export function SubtitlesSheet({
  visible,
  captions,
  available,
  reading,
  bigScreen,
  corrections,
  disabled,
  onStart,
  onPause,
  onResume,
  onStop,
  onSetListening,
  onSetKeepTranscript,
  onSetBigScreen,
  onOpenSetup,
  onClose,
}: SubtitlesSheetProps) {
  const { colors } = useTheme();
  // Offline is still listening and queueing lines, so it can be paused; only paused can be resumed.
  const running =
    captions.state === 'live' || captions.state === 'starting' || captions.state === 'offline';
  const stopped = captions.state === 'paused';
  const toggleLanguage = (lang: string) =>
    onSetListening(
      captions.listening.includes(lang)
        ? captions.listening.filter((l) => l !== lang)
        : [...captions.listening, lang],
    );
  return (
    <View
      testID={talkTestIds.subtitlesSheet}
      pointerEvents={visible ? 'auto' : 'none'}
      style={visible ? [styles.open, { backgroundColor: colors.background }] : styles.closed}
    >
      {visible && (
        <>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>Live subtitles</Text>
            <Pressable
              testID={talkTestIds.subtitlesDone}
              accessibilityRole="button"
              accessibilityLabel="Close subtitles"
              onPress={onClose}
            >
              <Text style={{ color: colors.accent }}>Done</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body}>
            {captions.heard.map((line) => (
              <View
                key={line.seq}
                testID={talkTestIds.subtitlesHeard(line.seq)}
                style={styles.line}
              >
                <Text style={[styles.lang, { color: colors.muted }]}>
                  {line.lang.toUpperCase()}
                </Text>
                <Text style={[styles.lineText, { color: colors.text }]}>{line.text}</Text>
              </View>
            ))}

            <Text style={[styles.label, { color: colors.muted }]}>Listening for</Text>
            <View style={styles.chips}>
              {available.map(({ lang, state }) => {
                const on = captions.listening.includes(lang);
                const ready = state === 'ready';
                return (
                  <Pressable
                    key={lang}
                    testID={talkTestIds.subtitlesListening(lang)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on, disabled: !ready && !on }}
                    disabled={!ready && !on}
                    onPress={() => toggleLanguage(lang)}
                    style={[
                      styles.chip,
                      { backgroundColor: on ? colors.accent : colors.chip },
                      !ready && styles.disabled,
                    ]}
                  >
                    <Text style={{ color: on ? colors.onAccent : colors.text }}>
                      {lang.toUpperCase()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.hint, { color: colors.muted }]}>
              Each line goes to the surer model
            </Text>

            <View style={styles.switchRow}>
              <Text style={[styles.switchLabel, { color: colors.text }]}>
                Captions on the big screen
              </Text>
              <Switch
                testID={talkTestIds.subtitlesBigScreen}
                value={bigScreen}
                onValueChange={onSetBigScreen}
              />
            </View>
            <View style={styles.switchRow}>
              <View style={styles.switchLabel}>
                <Text style={{ color: colors.text }}>Keep the transcript</Text>
                {!captions.keepTranscript && (
                  <Text style={[styles.hint, { color: colors.muted }]}>
                    Off: no text is kept after the talk
                  </Text>
                )}
              </View>
              <Switch
                testID={talkTestIds.subtitlesKeepTranscript}
                value={captions.keepTranscript}
                onValueChange={onSetKeepTranscript}
              />
            </View>

            <Text style={[styles.label, { color: colors.muted }]}>Corrections</Text>
            {corrections.status === 'failed' && (
              <Text testID={talkTestIds.subtitlesCorrectionsFailed} style={{ color: colors.text }}>
                Corrections couldn&apos;t be loaded.
              </Text>
            )}
            {corrections.status === 'ready' && corrections.items.length === 0 && (
              <Text testID={talkTestIds.subtitlesCorrectionsEmpty} style={{ color: colors.muted }}>
                No corrections. Add them on the deck page on the web.
              </Text>
            )}
            {corrections.status === 'ready' &&
              corrections.items.map(({ heard, meant }, index) => (
                <Text
                  key={heard}
                  testID={talkTestIds.subtitlesCorrection(index)}
                  style={{ color: colors.text }}
                >
                  {`${heard} → ${meant}`}
                </Text>
              ))}

            {reading.length > 0 && (
              <Text testID={talkTestIds.subtitlesReading} style={{ color: colors.text }}>
                {`Reading ${reading.map(({ code, count }) => `${code.toUpperCase()} ${count}`).join(' · ')}`}
              </Text>
            )}

            <View style={styles.actions}>
              {!running && !stopped && (
                <Pressable
                  testID={talkTestIds.subtitlesStart}
                  accessibilityRole="button"
                  accessibilityState={{ disabled }}
                  disabled={disabled}
                  onPress={captions.state === 'needsSetup' ? onOpenSetup : onStart}
                  style={[
                    styles.primary,
                    { backgroundColor: colors.accent },
                    disabled && styles.disabled,
                  ]}
                >
                  <Text style={[styles.primaryText, { color: colors.onAccent }]}>
                    Start subtitles
                  </Text>
                </Pressable>
              )}
              {running && (
                <Pressable
                  testID={talkTestIds.subtitlesPause}
                  accessibilityRole="button"
                  accessibilityState={{ disabled }}
                  disabled={disabled}
                  onPress={onPause}
                  style={[
                    styles.primary,
                    { backgroundColor: colors.chip },
                    disabled && styles.disabled,
                  ]}
                >
                  <Text style={[styles.primaryText, { color: colors.text }]}>
                    Pause · off the record
                  </Text>
                </Pressable>
              )}
              {stopped && (
                <Pressable
                  testID={talkTestIds.subtitlesResume}
                  accessibilityRole="button"
                  accessibilityState={{ disabled }}
                  disabled={disabled}
                  onPress={onResume}
                  style={[
                    styles.primary,
                    { backgroundColor: colors.accent },
                    disabled && styles.disabled,
                  ]}
                >
                  <Text style={[styles.primaryText, { color: colors.onAccent }]}>Resume</Text>
                </Pressable>
              )}
              {(running || stopped) && (
                <Pressable
                  testID={talkTestIds.subtitlesStop}
                  accessibilityRole="button"
                  accessibilityState={{ disabled }}
                  disabled={disabled}
                  onPress={onStop}
                  style={[
                    styles.primary,
                    { backgroundColor: colors.chip },
                    disabled && styles.disabled,
                  ]}
                >
                  <Text style={[styles.primaryText, { color: colors.text }]}>Stop</Text>
                </Pressable>
              )}
            </View>
          </ScrollView>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  open: { ...StyleSheet.absoluteFill, paddingTop: space.xl },
  closed: { height: 0, overflow: 'hidden' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: space.md,
    paddingBottom: space.sm,
  },
  title: { fontSize: 16, fontWeight: '700' },
  body: { paddingHorizontal: space.md, gap: space.md },
  line: { flexDirection: 'row', gap: space.sm },
  lang: { width: 28, fontSize: 11, fontWeight: '700', paddingTop: 3 },
  lineText: { flex: 1, fontSize: 15 },
  label: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xs },
  hint: { fontSize: 12 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  switchLabel: { flex: 1 },
  actions: { gap: space.sm },
  primary: { borderRadius: radius.pill, paddingVertical: space.sm, alignItems: 'center' },
  primaryText: { fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
