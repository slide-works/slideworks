import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, type Theme } from '../../../theme';
import { talkTestIds } from '../testIds';
import { SpeakerLayoutSwitch } from './SpeakerLayoutSwitch';
import type { StatusBarProps } from './props';

const AMBER_MS = 5 * 60_000;
const pad = (n: number) => String(n).padStart(2, '0');

// m:ss under an hour, h:mm:ss from an hour, as the web's phone remote shows it; a negative value gets a minus.
function formatElapsed(ms: number): string {
  const total = Math.floor(Math.abs(ms) / 1000);
  const sign = ms < 0 && total > 0 ? '-' : '';
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0
    ? `${sign}${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${sign}${minutes}:${pad(seconds)}`;
}

const CAPTION_WORDS: Record<StatusBarProps['captions'], string | null> = {
  off: null,
  needsSetup: null,
  starting: 'Subtitles starting',
  live: 'Subtitles live',
  paused: 'Subtitles paused',
  offline: 'Subtitles offline',
};

// The top of the speaker screen: Live or Reconnecting, the timer (a tap pauses or resumes it) with the time left of a
// set talk length, the slide count, the subtitles state (a tap opens the subtitles sheet) and who is reading.
export function StatusBar({
  title,
  slide,
  total,
  partName,
  timer,
  talkMinutes,
  connection,
  captions,
  reading,
  disabled,
  onToggleTimer,
  onOpenSubtitles,
}: StatusBarProps) {
  const theme = useTheme();
  const styles = stylesFor(theme);
  // The server's elapsed time when the timer last changed, advanced with the monotonic clock while it runs.
  const arrived = useRef(performance.now());
  const [now, setNow] = useState(arrived.current);
  useEffect(() => {
    arrived.current = performance.now();
    setNow(arrived.current);
    if (timer?.state !== 'running') return;
    const tick = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(tick);
  }, [timer]);

  const elapsedMs =
    timer === null
      ? 0
      : timer.state === 'running'
        ? timer.elapsedMs + Math.floor(Math.max(0, now - arrived.current))
        : timer.elapsedMs;
  const leftMs = talkMinutes === null ? null : talkMinutes * 60_000 - elapsedMs;
  const tone =
    leftMs === null
      ? theme.colors.text
      : leftMs < 0
        ? theme.colors.bad
        : leftMs <= AMBER_MS
          ? theme.colors.paused
          : theme.colors.text;
  const live = connection === 'live';
  const connecting = connection === 'connecting';
  const offline = (!live && !connecting) || captions === 'offline';
  const caption = CAPTION_WORDS[captions];
  const guests = reading.reduce((sum, row) => sum + row.count, 0);
  const timerWords =
    timer?.state === 'paused' ? 'Paused' : timer?.state === 'notStarted' ? 'Not started' : null;
  const dot = offline ? theme.colors.offline : connecting ? theme.colors.muted : theme.colors.live;
  const word = offline ? 'OFFLINE' : connecting ? 'CONNECTING' : 'LIVE';

  return (
    <View testID={talkTestIds.statusBar} style={styles.bar}>
      <View style={styles.row}>
        <View
          accessible
          accessibilityLabel={`${title}, ${offline ? 'Offline' : connecting ? 'Connecting' : 'Live'}`}
          style={styles.connection}
        >
          <View style={[styles.dot, { backgroundColor: dot }]} />
          <Text
            testID={talkTestIds.statusConnection}
            accessibilityLabel={offline ? 'Offline' : connecting ? 'Connecting' : 'Live'}
            style={[styles.state, { color: dot }]}
          >
            {word}
          </Text>
        </View>
        <View style={styles.spacer} />
        <SpeakerLayoutSwitch />
        <Pressable
          testID={talkTestIds.statusTimer}
          accessibilityRole="button"
          accessibilityLabel={
            timer?.state === 'running'
              ? 'Pause the timer'
              : timer?.state === 'paused'
                ? 'Resume the timer'
                : 'Start the timer'
          }
          accessibilityState={{ disabled: disabled || !live }}
          disabled={disabled || !live}
          onPress={onToggleTimer}
          style={styles.timer}
        >
          <Text style={[theme.type.clock, { color: tone }]}>{formatElapsed(elapsedMs)}</Text>
          {leftMs !== null && (
            <Text testID={talkTestIds.statusLeft} style={[styles.left, { color: tone }]}>
              {leftMs < 0 ? `${formatElapsed(-leftMs)} over` : `${formatElapsed(leftMs)} left`}
            </Text>
          )}
          {timerWords !== null && <Text style={styles.small}>{timerWords.toUpperCase()}</Text>}
        </Pressable>
      </View>
      <View style={styles.row}>
        <Text testID={talkTestIds.statusSlide} style={styles.now}>
          {`NOW ${slide} / ${total}`}
        </Text>
        <View style={styles.spacer} />
        {partName !== null && (
          <Text testID={talkTestIds.statusPart} numberOfLines={1} style={styles.now}>
            {partName}
          </Text>
        )}
      </View>
      {(guests > 0 || caption !== null) && (
        <View style={styles.row}>
          {guests > 0 && (
            <Text testID={talkTestIds.statusGuests} style={styles.small}>
              {guests} reading
            </Text>
          )}
          <View style={styles.spacer} />
          {caption !== null && (
            <Pressable
              testID={talkTestIds.statusSubtitles}
              accessibilityRole="button"
              onPress={onOpenSubtitles}
            >
              <Text style={styles.small}>{caption}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

function stylesFor({ colors, space, type, fonts }: Theme) {
  return StyleSheet.create({
    bar: { gap: space.xs, paddingTop: space.xs },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    spacer: { flex: 1 },
    connection: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
    dot: { width: 9, height: 9, borderRadius: 5 },
    state: { ...type.label },
    small: { ...type.label, color: colors.muted },
    timer: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
    left: { ...type.small, fontFamily: fonts.mono },
    now: { ...type.label, color: colors.muted, flexShrink: 1 },
  });
}
