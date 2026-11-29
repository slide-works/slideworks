import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { radius, space, useTheme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { SetupSheetProps } from './props';

export const setupDoneTestId = 'talk-setup-done';
export const setupStartTestId = 'talk-setup-start';
export const setupErrorTestId = 'talk-setup-error';
export const setupListeningTestId = (lang: string) => `talk-setup-listening-${lang}`;
// Per model row: the Get on Wi-Fi button, the use-mobile-data button, cancel, and the confirm's two buttons.
export const setupGetTestId = (id: string) => `${talkTestIds.setupDownload}-${id}`;
export const setupUseMobileDataTestId = (id: string) => `talk-setup-use-mobile-data-${id}`;
export const setupCancelTestId = (id: string) => `talk-setup-cancel-${id}`;
export const setupMobileDataYesTestId = 'talk-setup-mobile-data-yes';
export const setupMobileDataNoTestId = 'talk-setup-mobile-data-no';

function sizeLabel(bytes: number): string {
  return bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(1)} GB`
    : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

// The first-start sheet: Listening for, one status row per model for those languages (Wi-Fi only until the speaker
// confirms mobile data), the mic reason, Keep the transcript and Start subtitles. The root renders open or closed.
// Start does nothing while another phone holds control or until the chosen languages' models and the voice model are
// on this phone.
export function SetupSheet({
  visible,
  models,
  statuses,
  listening,
  available,
  mic,
  keepTranscript,
  error,
  disabled,
  onDownload,
  onCancel,
  onSetListening,
  onSetKeepTranscript,
  onStart,
  onClose,
}: SetupSheetProps) {
  const { colors } = useTheme();
  const [confirming, setConfirming] = useState<string | null>(null);
  // The listened languages' speech models, plus the voice-activity model the engine can't start without.
  const rows = models.filter(
    (m) =>
      m.purpose === 'vad' ||
      (m.purpose === 'stt' && m.languages.some((lang) => listening.includes(lang))),
  );
  const hasSpeechRow = rows.some((m) => m.purpose === 'stt');
  const hasVad = rows.some((m) => m.purpose === 'vad');
  const stateOf = (id: string) => statuses.find((s) => s.id === id);
  const allReady = hasSpeechRow && hasVad && rows.every((m) => stateOf(m.id)?.state === 'ready');
  const canStart = allReady && mic !== 'denied' && !disabled;
  const toggleLanguage = (lang: string) =>
    onSetListening(
      listening.includes(lang) ? listening.filter((l) => l !== lang) : [...listening, lang],
    );
  const confirmModel = models.find((m) => m.id === confirming);
  return (
    <View
      testID={talkTestIds.setupSheet}
      pointerEvents={visible ? 'auto' : 'none'}
      style={visible ? [styles.open, { backgroundColor: colors.background }] : styles.closed}
    >
      {visible && (
        <>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>Live subtitles</Text>
            <Pressable
              testID={setupDoneTestId}
              accessibilityRole="button"
              accessibilityLabel="Close setup"
              onPress={onClose}
            >
              <Text style={{ color: colors.accent }}>Done</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body}>
            <Text style={[styles.label, { color: colors.muted }]}>Listening for</Text>
            <View style={styles.chips}>
              {available.map(({ lang }) => {
                const on = listening.includes(lang);
                return (
                  <Pressable
                    key={lang}
                    testID={setupListeningTestId(lang)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => toggleLanguage(lang)}
                    style={[styles.chip, { backgroundColor: on ? colors.accent : colors.chip }]}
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

            {rows.map((model) => {
              const status = stateOf(model.id);
              const state = status?.state ?? 'missing';
              const percent =
                status && status.bytes > 0
                  ? Math.floor((status.receivedBytes / status.bytes) * 100)
                  : 0;
              return (
                <View
                  key={model.id}
                  testID={talkTestIds.setupModelRow(model.id)}
                  style={[
                    styles.row,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.rowText}>
                    <Text style={{ color: colors.text, fontWeight: '600' }}>
                      {model.purpose === 'vad'
                        ? 'Voice detection'
                        : model.languages.map((l) => l.toUpperCase()).join(' + ')}
                    </Text>
                    <Text style={[styles.hint, { color: colors.muted }]}>
                      {state === 'missing' && `Not on this phone · ${sizeLabel(model.bytes)}`}
                      {state === 'waitingForWifi' && 'Waiting for Wi-Fi'}
                      {state === 'downloading' && `Downloading… ${percent}%`}
                      {state === 'ready' && 'On this phone'}
                      {state === 'failed' && 'Download failed. Try again.'}
                    </Text>
                  </View>
                  {(state === 'missing' || state === 'failed') && (
                    <Pressable
                      testID={setupGetTestId(model.id)}
                      accessibilityRole="button"
                      onPress={() => onDownload([model.id], { allowMobileData: false })}
                      style={[styles.small, { backgroundColor: colors.accent }]}
                    >
                      <Text style={[styles.smallText, { color: colors.onAccent }]}>
                        Get on Wi-Fi
                      </Text>
                    </Pressable>
                  )}
                  {state === 'waitingForWifi' && (
                    <Pressable
                      testID={setupUseMobileDataTestId(model.id)}
                      accessibilityRole="button"
                      onPress={() => setConfirming(model.id)}
                      style={[styles.small, { backgroundColor: colors.chip }]}
                    >
                      <Text style={[styles.smallText, { color: colors.text }]}>
                        Use mobile data
                      </Text>
                    </Pressable>
                  )}
                  {(state === 'downloading' || state === 'waitingForWifi') && (
                    <Pressable
                      testID={setupCancelTestId(model.id)}
                      accessibilityRole="button"
                      onPress={() => onCancel(model.id)}
                      style={[styles.small, { backgroundColor: colors.chip }]}
                    >
                      <Text style={[styles.smallText, { color: colors.text }]}>Cancel</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}

            {confirmModel !== undefined && (
              <View
                testID={talkTestIds.setupMobileDataConfirm}
                style={[
                  styles.row,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.rowText, { color: colors.text }]}>
                  {`Download ${sizeLabel(confirmModel.bytes)} over mobile data?`}
                </Text>
                <Pressable
                  testID={setupMobileDataYesTestId}
                  accessibilityRole="button"
                  onPress={() => {
                    onDownload([confirmModel.id], { allowMobileData: true });
                    setConfirming(null);
                  }}
                  style={[styles.small, { backgroundColor: colors.accent }]}
                >
                  <Text style={[styles.smallText, { color: colors.onAccent }]}>Download</Text>
                </Pressable>
                <Pressable
                  testID={setupMobileDataNoTestId}
                  accessibilityRole="button"
                  onPress={() => setConfirming(null)}
                  style={[styles.small, { backgroundColor: colors.chip }]}
                >
                  <Text style={[styles.smallText, { color: colors.text }]}>Cancel</Text>
                </Pressable>
              </View>
            )}

            <View style={styles.switchRow}>
              <View style={styles.rowText}>
                <Text style={{ color: colors.text }}>Keep the transcript</Text>
                {!keepTranscript && (
                  <Text style={[styles.hint, { color: colors.muted }]}>
                    Off: no text is kept after the talk
                  </Text>
                )}
              </View>
              <Switch
                testID={talkTestIds.subtitlesKeepTranscript}
                value={keepTranscript}
                onValueChange={onSetKeepTranscript}
              />
            </View>

            {mic === 'denied' ? (
              <Text testID={talkTestIds.setupMicDenied} style={{ color: colors.bad }}>
                SlideWorks can't hear you. Allow the microphone in Settings.
              </Text>
            ) : (
              <Text style={[styles.hint, { color: colors.muted }]}>
                Your speech is turned into subtitles on this phone. Audio is never uploaded or kept.
              </Text>
            )}
            {error !== null && (
              <Text testID={setupErrorTestId} style={{ color: colors.bad }}>
                {error}
              </Text>
            )}

            <Pressable
              testID={setupStartTestId}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canStart }}
              disabled={!canStart}
              onPress={onStart}
              style={[
                styles.start,
                { backgroundColor: colors.accent },
                !canStart && styles.disabled,
              ]}
            >
              <Text style={[styles.startText, { color: colors.onAccent }]}>Start subtitles</Text>
            </Pressable>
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
  label: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.sm,
  },
  rowText: { flex: 1 },
  hint: { fontSize: 12 },
  small: { borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: space.xs },
  smallText: { fontSize: 12, fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  start: { borderRadius: radius.pill, paddingVertical: space.sm, alignItems: 'center' },
  startText: { fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
