import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { normaliseTag, pickVoice, voiceTargets } from '@slideworks/core/liveSpeech/voicePick';
import { languageName } from '../speech/languageName';
import { useTheme } from '../theme';
import { Button, Card, Chip, SectionLabel, Sheet } from '../ui';
import type { NativeVoice } from '../../modules/live-speech/src/LiveSpeech.types';
import { BetterVoiceSheet } from './BetterVoiceSheet';
import { listenSheetTestIds } from './listenSheetTestIds';
import { PlaysOnChips } from './PlaysOnChips';
import { listenTestIds } from './testIds';
import type { ZhHantChoice } from './types';
import { useAppListen } from './useAppListen';

const RATES = [0.8, 1, 1.25, 1.5] as const;
const ZH_HANT_CHOICES: { variant: ZhHantChoice; label: string }[] = [
  { variant: 'zh-HK', label: '粵語 Cantonese' },
  { variant: 'zh-TW', label: '國語 Mandarin' },
];

const isEnhanced = (voice: NativeVoice) => voice.quality !== 'default';

// The voices that can read `language`: those whose tag is one of the targets or shares its primary language, except
// that a Chinese voice never stands in for another Chinese variety.
function voicesFor(voices: NativeVoice[], language: string, zhHant: ZhHantChoice | null) {
  const targets = voiceTargets(language, zhHant).map(normaliseTag);
  const primaries = new Set(targets.map((t) => t.split('-')[0]));
  return voices.filter((v) => {
    const tag = normaliseTag(v.locale);
    const primary = tag.split('-')[0]!;
    if (targets.includes(tag)) return true;
    return primaries.has(primary) && primary !== 'zh' && primary !== 'cmn' && primary !== 'yue';
  });
}

// The app's Listen sheet (D32, AC5, AC11): voices with Try, Compact or Enhanced with Get, speed, Plays on, Start. With
// no voice for the language it says so and keeps Start off. Plays on is T11b's PlaysOnChips.
export function AppListenSheet() {
  const listen = useAppListen();
  const { colors, space, radius, type } = useTheme();
  const [betterFor, setBetterFor] = useState<NativeVoice | null>(null);
  const language = listen.language ?? '';
  const isZhHant = language === 'zh-Hant';
  const name = isZhHant ? '繁體中文' : languageName(language);
  const noVoice = listen.status === 'noVoice';
  const candidates = voicesFor(listen.voices, language, listen.zhHant);
  const startOff = noVoice || (isZhHant && listen.zhHant === null);

  const start = async () => {
    try {
      await listen.start();
    } catch {
      // start() rejecting is C9's way of setting error 'couldntStart', which the sheet shows.
      return;
    }
    listen.closeSheet();
  };

  return (
    <>
      <Sheet
        testID={listenTestIds.sheet}
        open={listen.sheetOpen}
        onClose={listen.closeSheet}
        title={`Listen in ${name}`}
      >
        <Text style={[type.small, { color: colors.muted }]}>
          Keeps playing with the screen locked.
        </Text>

        {noVoice ? (
          <NoVoice name={name} />
        ) : (
          <>
            {isZhHant && (
              <>
                <Text style={[type.small, { color: colors.muted }]}>
                  Traditional Chinese can be read in two spoken languages.
                </Text>
                <SectionLabel>Spoken as</SectionLabel>
                <View style={[styles.row, { gap: space.xs }]}>
                  {ZH_HANT_CHOICES.map(({ variant, label }) => {
                    const voice = pickVoice(
                      listen.voices.map((v) => ({ ...v, lang: v.locale })),
                      voiceTargets(language, variant),
                    );
                    return (
                      <Chip
                        key={variant}
                        testID={listenSheetTestIds.zhHant(variant)}
                        label={voice ? `${label} (${voice.name} · ${voice.locale})` : label}
                        on={listen.zhHant === variant}
                        onPress={() => void listen.choose({ zhHant: variant })}
                      />
                    );
                  })}
                </View>
                <Text style={[type.small, { color: colors.muted }]}>
                  Remembered on this phone for next time.
                </Text>
              </>
            )}

            <SectionLabel>Voice</SectionLabel>
            <Card>
              {candidates.map((voice) => {
                const enhanced = isEnhanced(voice);
                const selected = listen.voice?.id === voice.id;
                return (
                  <View key={voice.id} style={[styles.row, { gap: space.xs }]}>
                    <Pressable
                      testID={listenSheetTestIds.voice(voice.id)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      onPress={() => void listen.choose({ voiceId: voice.id })}
                      style={styles.voiceText}
                    >
                      <Text style={[type.body, { color: colors.text }]}>
                        {`${selected ? '✓ ' : ''}${voice.name}${enhanced ? ' (Enhanced)' : ''}`}
                      </Text>
                      <Text style={[type.small, { color: colors.muted }]}>
                        {!enhanced
                          ? 'Compact · on this phone'
                          : voice.needsDownload
                            ? 'Sounds more natural · a free download'
                            : 'Sounds more natural · on this phone'}
                      </Text>
                    </Pressable>
                    {voice.needsDownload ? (
                      <Pressable
                        testID={listenSheetTestIds.get(voice.id)}
                        accessibilityRole="button"
                        onPress={() => setBetterFor(voice)}
                        style={{
                          paddingHorizontal: space.sm,
                          paddingVertical: space.xs,
                          borderRadius: radius.pill,
                          borderWidth: 1.5,
                          borderColor: colors.border,
                        }}
                      >
                        <Text style={[type.small, { color: colors.text }]}>Get</Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        testID={listenSheetTestIds.try(voice.id)}
                        accessibilityRole="button"
                        onPress={() => listen.previewVoice(voice.id)}
                        style={{
                          paddingHorizontal: space.sm,
                          paddingVertical: space.xs,
                          borderRadius: radius.pill,
                          borderWidth: 1.5,
                          borderColor: colors.border,
                        }}
                      >
                        <Text style={[type.small, { color: colors.text }]}>Try</Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </Card>

            <SectionLabel>Speed</SectionLabel>
            <View style={[styles.row, { gap: space.xs }]}>
              {RATES.map((rate) => (
                <Chip
                  key={rate}
                  testID={listenSheetTestIds.rate(rate)}
                  label={`${rate}×`}
                  on={listen.rate === rate}
                  onPress={() => void listen.choose({ rate })}
                />
              ))}
            </View>

            <PlaysOnChips />
          </>
        )}

        <Button
          testID={listenSheetTestIds.start}
          label="Start listening"
          disabled={startOff}
          onPress={() => void start()}
        />
        {listen.error === 'couldntStart' && (
          <Text
            testID={listenSheetTestIds.couldntStart}
            style={[type.small, { color: colors.text }]}
          >
            Couldn&apos;t start listening. Try again.
          </Text>
        )}
        {noVoice && (
          <Button
            testID={listenSheetTestIds.keepSubtitles}
            label="Keep reading subtitles"
            variant="outline"
            onPress={listen.closeSheet}
          />
        )}
      </Sheet>
      {betterFor !== null && (
        <BetterVoiceSheet open voice={betterFor} onClose={() => setBetterFor(null)} />
      )}
    </>
  );
}

function NoVoice({ name }: { name: string }) {
  const listen = useAppListen();
  const { colors, type } = useTheme();
  const ios = Platform.OS === 'ios';
  return (
    <View testID={listenSheetTestIds.noVoice} style={{ gap: 8 }}>
      <Text
        style={[type.heading, { color: colors.text }]}
      >{`This phone has no ${name} voice.`}</Text>
      <Text
        style={[type.body, { color: colors.text }]}
      >{`Listen needs one to read the ${name} lines aloud.`}</Text>
      <Text style={[type.body, { color: colors.text }]}>
        {ios
          ? `Add one: Settings › Accessibility › Spoken Content › Voices › ${name}, then come back.`
          : "Add one with the phone's voice installer, then come back."}
      </Text>
      <Button
        testID={listenSheetTestIds.noVoiceAction}
        label={ios ? 'Open Settings' : 'Install a voice'}
        variant="outline"
        onPress={() => void listen.openVoiceInstaller()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  voiceText: { flex: 1 },
});
