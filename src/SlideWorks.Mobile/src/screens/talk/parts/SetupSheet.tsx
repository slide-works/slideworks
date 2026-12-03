import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useAppRuntime } from '../../../platform/appRuntime';
import { languageName } from '../../../speech/languageName';
import { useTheme } from '../../../theme';
import { Button, Card, Chip, SectionLabel, Sheet } from '../../../ui';
import { talkTestIds } from '../testIds';
import { MicPicker } from './MicPicker';
import { MIC_TIP_SEEN_KEY, MicTip } from './MicTip';
import type { SetupSheetProps } from './props';

function sizeLabel(bytes: number): string {
  return bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(1)} GB`
    : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

// The first-start sheet: Listening for, one status row per model for those languages (Wi-Fi only until the speaker
// confirms mobile data), the Microphone chips, the mic reason, Keep the transcript and Start subtitles. The root renders open or closed.
// Start does nothing while another phone holds control or until the chosen languages' models and the voice model are
// on this phone.
export function SetupSheet({
  visible,
  models,
  statuses,
  listening,
  available,
  mic,
  microphone,
  microphones,
  keepTranscript,
  error,
  disabled,
  onDownload,
  onCancel,
  onSetListening,
  onSetKeepTranscript,
  onSetMicrophone,
  onStart,
  onClose,
}: SetupSheetProps) {
  const { colors, space, type } = useTheme();
  const { kv } = useAppRuntime();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [tipSeen, setTipSeen] = useState(() => kv.getItem(MIC_TIP_SEEN_KEY) === '1');
  const [tipReopened, setTipReopened] = useState(false);
  const showTip = tipReopened || !tipSeen;
  const gotIt = () => {
    kv.setItem(MIC_TIP_SEEN_KEY, '1');
    setTipSeen(true);
    setTipReopened(false);
  };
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
  const modelName = (model: (typeof rows)[number]) =>
    model.purpose === 'vad'
      ? 'Voice detection'
      : `${model.languages.map((l) => languageName(l)).join(' + ')} model`;
  const downloading = rows.some((m) => stateOf(m.id)?.state === 'downloading');
  return (
    <Sheet
      testID={talkTestIds.setupSheet}
      open={visible}
      onClose={onClose}
      title={showTip ? undefined : 'Live subtitles'}
    >
      {showTip ? (
        <MicTip onGotIt={gotIt} />
      ) : (
        <>
          <Text style={[type.body, { color: colors.muted }]}>
            Guests read what you say, in their own language.
          </Text>
          <SectionLabel>Listening for</SectionLabel>
          <View style={styles.chips}>
            {available.map(({ lang }) => (
              <Chip
                key={lang}
                testID={talkTestIds.setupListening(lang)}
                label={languageName(lang)}
                on={listening.includes(lang)}
                onPress={() => toggleLanguage(lang)}
              />
            ))}
          </View>
          {listening.length >= 2 && (
            <Text
              testID={talkTestIds.setupSurerModel}
              style={[type.small, { color: colors.muted }]}
            >
              Both: each line goes to the surer model
            </Text>
          )}

          {rows.map((model) => {
            const status = stateOf(model.id);
            const state = status?.state ?? 'missing';
            const percent =
              status && status.bytes > 0
                ? Math.floor((status.receivedBytes / status.bytes) * 100)
                : 0;
            return (
              <Card key={model.id} testID={talkTestIds.setupModelRow(model.id)}>
                <View style={[styles.row, { gap: space.sm }]}>
                  <View style={styles.rowText}>
                    <Text style={[type.body, { color: colors.text, fontWeight: '600' }]}>
                      {modelName(model)}
                    </Text>
                    {state === 'ready' ? (
                      <Text
                        testID={talkTestIds.setupModelStatus(model.id)}
                        style={[type.small, { color: colors.good }]}
                      >
                        {`✓ ${model.modelType} · on this phone`}
                      </Text>
                    ) : (
                      <Text
                        testID={talkTestIds.setupModelStatus(model.id)}
                        style={[type.small, { color: colors.muted }]}
                      >
                        {state === 'missing' && `Not on this phone · ${sizeLabel(model.bytes)}`}
                        {state === 'waitingForWifi' && 'Waiting for Wi-Fi'}
                        {state === 'downloading' && `Downloading… ${percent}%`}
                        {state === 'failed' && 'Download failed. Try again.'}
                      </Text>
                    )}
                  </View>
                  {(state === 'missing' || state === 'failed') && (
                    <Button
                      testID={talkTestIds.setupGet(model.id)}
                      label="Get on Wi-Fi"
                      variant="subtitles"
                      onPress={() => onDownload([model.id], { allowMobileData: false })}
                    />
                  )}
                  {state === 'waitingForWifi' && (
                    <Button
                      testID={talkTestIds.setupUseMobileData(model.id)}
                      label="Use mobile data"
                      variant="outline"
                      onPress={() => setConfirming(model.id)}
                    />
                  )}
                  {(state === 'downloading' || state === 'waitingForWifi') && (
                    <Button
                      testID={talkTestIds.setupCancel(model.id)}
                      label="Cancel"
                      variant="outline"
                      onPress={() => onCancel(model.id)}
                    />
                  )}
                </View>
                {state === 'downloading' && (
                  <View
                    accessibilityRole="progressbar"
                    accessibilityValue={{ min: 0, max: 100, now: percent }}
                    style={[styles.track, { backgroundColor: colors.border }]}
                  >
                    <View
                      style={[
                        styles.fill,
                        { backgroundColor: colors.subtitles, width: `${percent}%` },
                      ]}
                    />
                  </View>
                )}
              </Card>
            );
          })}

          {confirmModel !== undefined && (
            <Card testID={talkTestIds.setupMobileDataConfirm}>
              <Text style={[type.body, { color: colors.text }]}>
                {`Download ${sizeLabel(confirmModel.bytes)} over mobile data?`}
              </Text>
              <View style={[styles.row, { gap: space.sm }]}>
                <View style={styles.rowText}>
                  <Button
                    testID={talkTestIds.setupMobileDataYes}
                    label="Download"
                    variant="subtitles"
                    onPress={() => {
                      onDownload([confirmModel.id], { allowMobileData: true });
                      setConfirming(null);
                    }}
                  />
                </View>
                <View style={styles.rowText}>
                  <Button
                    testID={talkTestIds.setupMobileDataNo}
                    label="Cancel"
                    variant="outline"
                    onPress={() => setConfirming(null)}
                  />
                </View>
              </View>
            </Card>
          )}

          <MicPicker
            microphone={microphone}
            microphones={microphones}
            chipTestId={talkTestIds.setupMic}
            missingTestId={talkTestIds.setupMicMissing}
            onPick={onSetMicrophone}
            onTips={() => setTipReopened(true)}
          />

          <Card>
            <View style={[styles.row, { gap: space.sm }]}>
              <View style={styles.rowText}>
                <Text style={[type.body, { color: colors.text }]}>Keep the transcript</Text>
                {!keepTranscript && (
                  <Text style={[type.small, { color: colors.muted }]}>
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
          </Card>

          {mic === 'denied' ? (
            <Text testID={talkTestIds.setupMicDenied} style={[type.small, { color: colors.bad }]}>
              SlideWorks can't hear you. Allow the microphone in Settings.
            </Text>
          ) : (
            <Text style={[type.small, { color: colors.muted }]}>
              Your speech is turned into subtitles on this phone. Audio is never uploaded or kept.
            </Text>
          )}
          {error !== null && (
            <Text testID={talkTestIds.setupError} style={[type.small, { color: colors.bad }]}>
              {error}
            </Text>
          )}

          <Button
            testID={talkTestIds.setupStart}
            label={downloading ? 'Downloading…' : 'Start subtitles'}
            variant="subtitles"
            disabled={!canStart}
            onPress={onStart}
          />
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowText: { flex: 1 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6 },
});
