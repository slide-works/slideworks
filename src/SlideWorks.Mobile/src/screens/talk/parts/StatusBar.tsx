import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, type Theme } from '../../../theme';
import { talkTestIds } from '../testIds';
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
          ? '#d97706'
          : theme.colors.text;
  const live = connection === 'live';
  const caption = CAPTION_WORDS[captions];
  const guests = reading.reduce((sum, row) => sum + row.count, 0);
  const timerWords =
    timer?.state === 'paused' ? 'Paused' : timer?.state === 'notStarted' ? 'Not started' : null;

  return (
    <View testID={talkTestIds.statusBar} style={styles.bar}>
      <View style={styles.row}>
        <Text
          accessibilityLabel={
            live ? 'Live' : connection === 'connecting' ? 'Connecting' : 'Reconnecting'
          }
          style={[styles.small, { color: live ? theme.colors.good : theme.colors.bad }]}
        >
          {live ? 'LIVE' : connection === 'connecting' ? 'CONNECTING' : 'RECONNECTING'}
        </Text>
        <Text testID={talkTestIds.statusTitle} numberOfLines={1} style={styles.title}>
          {title}
        </Text>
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
          <Text style={[styles.time, { color: tone }]}>{formatElapsed(elapsedMs)}</Text>
          {leftMs !== null && (
            <Text style={[styles.left, { color: tone }]}>
              {leftMs < 0 ? `${formatElapsed(-leftMs)} over` : `${formatElapsed(leftMs)} left`}
            </Text>
          )}
          {timerWords !== null && <Text style={styles.small}>{timerWords.toUpperCase()}</Text>}
        </Pressable>
      </View>
      <View style={styles.row}>
        <Text testID={talkTestIds.statusSlide} style={styles.count}>
          {slide} / {total}
        </Text>
        {partName !== null && (
          <Text testID={talkTestIds.statusPart} numberOfLines={1} style={styles.part}>
            {partName}
          </Text>
        )}
        <View style={styles.spacer} />
        {guests > 0 && (
          <Text testID={talkTestIds.statusGuests} style={styles.small}>
            {guests} reading
          </Text>
        )}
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
    </View>
  );
}

function stylesFor({ colors, space }: Theme) {
  return StyleSheet.create({
    bar: { gap: space.xs, paddingHorizontal: space.md, paddingTop: space.sm },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    spacer: { flex: 1 },
    title: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
    small: { color: colors.muted, fontSize: 11, fontWeight: '600', letterSpacing: 1 },
    timer: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
    time: { fontSize: 18, fontVariant: ['tabular-nums'] },
    left: { fontSize: 12, fontVariant: ['tabular-nums'] },
    part: { flexShrink: 1, color: colors.muted, fontSize: 13 },
    count: { color: colors.text, fontSize: 13, fontVariant: ['tabular-nums'] },
  });
}
