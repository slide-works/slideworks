import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useAppRuntime } from '../../../platform/appRuntime';
import { HEARD_LINES } from '../../../captions/types';
import { languageName } from '../../../speech/languageName';
import { useTheme } from '../../../theme';
import { Button, Card, Chip, Pill, SectionLabel, Sheet } from '../../../ui';
import { talkTestIds } from '../testIds';
import { MicPicker } from './MicPicker';
import { MIC_TIP_SEEN_KEY, MicTip } from './MicTip';
import type { SubtitlesSheetProps } from './props';

// Text lines shown for each heard line; a longer one is clipped from its start.
const HEARD_ROWS = 2;

// The speaker's subtitles controls while captions are running or paused: the lines just heard with their language (a
// fixed-height box, so the sheet never jumps as lines arrive), the
// Listening for chips, the Microphone chips, the big-screen switch with its language (while on, when the deck has translation languages), who is reading, and Pause / Resume / Stop. The root renders open or
// closed. Pause, Resume and Stop do nothing while another phone holds control. A language whose model isn't on this
// phone can't be switched on here. Starting is the setup sheet's job.
export function SubtitlesSheet({
  visible,
  captions,
  available,
  reading,
  bigScreen,
  screenLanguage,
  screenLanguages,
  corrections,
  disabled,
  onPause,
  onResume,
  onStop,
  onSetListening,
  onSetKeepTranscript,
  onSetBigScreen,
  onSetScreenLanguage,
  onSetMicrophone,
  onClose,
}: SubtitlesSheetProps) {
  const { colors, space, radius, type } = useTheme();
  const { kv } = useAppRuntime();
  const [tipOpen, setTipOpen] = useState(false);
  // Offline is still listening and queueing lines, so it can be paused; only paused can be resumed. Off and needsSetup
  // (after Stop or a failed start) show no pill and no actions. Starting reads Live until the first line is heard.
  const paused = captions.state === 'paused';
  const active =
    paused ||
    captions.state === 'live' ||
    captions.state === 'starting' ||
    captions.state === 'offline';
  const pill =
    captions.state === 'paused'
      ? ({ tone: 'paused', label: 'Paused' } as const)
      : captions.state === 'offline'
        ? ({ tone: 'offline', label: 'Offline' } as const)
        : ({ tone: 'live', label: 'Live' } as const);
  // The last HEARD_LINES finals, padded with empty rows at the top.
  const slots = [
    ...Array.from({ length: Math.max(0, HEARD_LINES - captions.heard.length) }, () => null),
    ...captions.heard.slice(-HEARD_LINES),
  ];
  const rowHeight = HEARD_ROWS * type.body.lineHeight;
  const toggleLanguage = (lang: string) =>
    onSetListening(
      captions.listening.includes(lang)
        ? captions.listening.filter((l) => l !== lang)
        : [...captions.listening, lang],
    );
  if (tipOpen) {
    return (
      <Sheet testID={talkTestIds.subtitlesSheet} open={visible} onClose={onClose}>
        <MicTip
          onGotIt={() => {
            kv.setItem(MIC_TIP_SEEN_KEY, '1');
            setTipOpen(false);
          }}
        />
      </Sheet>
    );
  }
  return (
    <Sheet
      testID={talkTestIds.subtitlesSheet}
      open={visible}
      onClose={onClose}
      title="Live subtitles"
      accessory={
        active ? (
          <Pill tone={pill.tone} label={pill.label} testID={talkTestIds.subtitlesPill(pill.tone)} />
        ) : undefined
      }
    >
      {/* Always drawn at one height: HEARD_LINES rows of HEARD_ROWS text lines each, newest at the bottom, so a line
          arriving or wrapping never moves the rest of the sheet. A long line keeps its newest words: the row is
          bottom-aligned and its first words are clipped. */}
      <SectionLabel>Just heard</SectionLabel>
      <Card>
        <View testID={talkTestIds.subtitlesHeardBox} style={{ gap: space.sm }}>
          {slots.map((line, index) => (
            <View
              key={line ? line.seq : `empty-${index}`}
              testID={talkTestIds.subtitlesHeardRow(index)}
              style={{ height: rowHeight }}
            >
              {line ? (
                <View
                  testID={talkTestIds.subtitlesHeard(line.seq)}
                  style={[styles.line, { gap: space.sm }]}
                >
                  <View
                    style={[
                      styles.tag,
                      { backgroundColor: colors.chip, borderRadius: radius.sm, padding: space.xs },
                    ]}
                  >
                    <Text
                      testID={talkTestIds.subtitlesHeardTag(line.seq)}
                      style={[type.label, { color: colors.text }]}
                    >
                      {languageName(line.lang)}
                    </Text>
                  </View>
                  <View style={[styles.lineClip, { height: rowHeight }]}>
                    <Text style={[type.body, { color: colors.text }]}>{line.text}</Text>
                  </View>
                </View>
              ) : (
                index === slots.length - 1 &&
                captions.heard.length === 0 && (
                  <Text
                    testID={talkTestIds.subtitlesHeardEmpty}
                    style={[type.small, { color: colors.muted }]}
                  >
                    Lines appear here as you speak
                  </Text>
                )
              )}
            </View>
          ))}
        </View>
      </Card>

      <SectionLabel>Listening for</SectionLabel>
      <View style={[styles.chips, { gap: space.xs }]}>
        {available.map(({ lang, state }) => {
          const on = captions.listening.includes(lang);
          return (
            <Chip
              key={lang}
              testID={talkTestIds.subtitlesListening(lang)}
              label={languageName(lang)}
              on={on}
              disabled={state !== 'ready' && !on}
              onPress={() => toggleLanguage(lang)}
            />
          );
        })}
      </View>
      {captions.listening.length >= 2 && (
        <Text
          testID={talkTestIds.subtitlesSurerModel}
          style={[type.small, { color: colors.muted }]}
        >
          Each line goes to the surer model
        </Text>
      )}

      <MicPicker
        microphone={captions.microphone}
        microphones={captions.microphones}
        chipTestId={talkTestIds.subtitlesMic}
        missingTestId={talkTestIds.subtitlesMicMissing}
        onPick={onSetMicrophone}
        onTips={() => setTipOpen(true)}
      />

      <Card>
        <View style={[styles.switchRow, { gap: space.sm }]}>
          <View style={styles.switchLabel}>
            <Text style={[type.body, { color: colors.text }]}>Captions on the big screen</Text>
            <Text style={[type.small, { color: colors.muted }]}>
              {bigScreen
                ? `On: lines ${screenLanguage === null ? 'as heard' : `in ${languageName(screenLanguage)}`}, above the join bar`
                : 'Off for this deck'}
            </Text>
          </View>
          <Switch
            testID={talkTestIds.subtitlesBigScreen}
            value={bigScreen}
            onValueChange={onSetBigScreen}
          />
        </View>
        {bigScreen && screenLanguages.length > 0 && (
          <View style={[styles.chips, { gap: space.xs, marginTop: space.sm }]}>
            <Chip
              testID={talkTestIds.subtitlesScreenLanguage('heard')}
              label="As spoken"
              on={screenLanguage === null}
              onPress={() => onSetScreenLanguage(null)}
            />
            {screenLanguages.map((lang) => (
              <Chip
                key={lang}
                testID={talkTestIds.subtitlesScreenLanguage(lang)}
                label={languageName(lang)}
                on={screenLanguage === lang}
                onPress={() => onSetScreenLanguage(lang)}
              />
            ))}
          </View>
        )}
      </Card>
      <Card>
        <View style={[styles.switchRow, { gap: space.sm }]}>
          <View style={styles.switchLabel}>
            <Text style={[type.body, { color: colors.text }]}>Keep the transcript</Text>
            {!captions.keepTranscript && (
              <Text style={[type.small, { color: colors.muted }]}>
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
      </Card>

      <SectionLabel>Corrections</SectionLabel>
      {corrections.status === 'failed' && (
        <Text
          testID={talkTestIds.subtitlesCorrectionsFailed}
          style={[type.small, { color: colors.text }]}
        >
          Corrections couldn&apos;t be loaded.
        </Text>
      )}
      {corrections.status === 'ready' && corrections.items.length === 0 && (
        <Text
          testID={talkTestIds.subtitlesCorrectionsEmpty}
          style={[type.small, { color: colors.muted }]}
        >
          No corrections. Add them on the deck page on the web.
        </Text>
      )}
      {corrections.status === 'ready' && corrections.items.length > 0 && (
        <Card>
          {corrections.items.map(({ heard, meant }, index) => (
            <Text
              key={heard}
              testID={talkTestIds.subtitlesCorrection(index)}
              style={[type.body, { color: colors.text }]}
            >
              {`${heard} → ${meant}`}
            </Text>
          ))}
        </Card>
      )}

      {reading.length > 0 && (
        <Text testID={talkTestIds.subtitlesReading} style={[type.small, { color: colors.muted }]}>
          {`Reading ${reading
            .map(
              ({ code, count, listeners }) =>
                `${code === 'en' ? 'EN' : languageName(code)} ${count}${listeners > 0 ? ` (🎧 ${listeners})` : ''}`,
            )
            .join(' · ')}`}
        </Text>
      )}

      {active && (
        <>
          {paused ? (
            <Button
              testID={talkTestIds.subtitlesResume}
              label="Resume"
              variant="subtitles"
              disabled={disabled}
              onPress={onResume}
            />
          ) : (
            <Button
              testID={talkTestIds.subtitlesPause}
              label="Pause · off the record"
              glyph="❚❚"
              variant="paused"
              disabled={disabled}
              onPress={onPause}
            />
          )}
          <Button
            testID={talkTestIds.subtitlesStop}
            label="Stop"
            variant="outline"
            disabled={disabled}
            onPress={onStop}
          />
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-start' },
  tag: { minWidth: 32, alignItems: 'center' },
  lineClip: { flex: 1, overflow: 'hidden', justifyContent: 'flex-end' },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  switchRow: { flexDirection: 'row', alignItems: 'center' },
  switchLabel: { flex: 1 },
});
