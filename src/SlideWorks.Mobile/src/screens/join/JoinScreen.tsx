import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { HOSTED_SERVER } from '../../links';
import { useTheme, type Theme } from '../../theme';
import { Screen } from '../../ui';
import { NO_SESSION_LEAD, REFUSAL_ADVICE, spacedCode } from './refusals';
import { joinTestIds } from './testIds';
import { useGuestTalk, type GuestTalk } from './useGuestTalk';

// Join: joins the talk with that code as a guest of server (the hosted one unless a link names another) and shows its
// title and live slide number. Signed in or not, the guest id is what proves who joined. Needs the guest screen's
// GuestConnectionProvider above it.
export function JoinScreen({ code, server }: { code: string; server?: string }) {
  const origin = server || HOSTED_SERVER;
  const talk = useGuestTalk(origin, code);
  return <JoinStates code={code} origin={origin} talk={talk} />;
}

// What a join looks like at each step: the lobby, the live slide number, ended, refused and offline.
export function JoinStates({
  code,
  origin,
  talk,
}: {
  code: string;
  origin: string;
  talk: GuestTalk;
}) {
  const theme = useTheme();
  const styles = stylesFor(theme);

  if (talk.status === 'failed') throw talk.error;

  return (
    <Screen edges={['bottom']} testID={joinTestIds.root}>
      {origin !== HOSTED_SERVER && (
        <Text testID={joinTestIds.server} style={styles.muted}>
          {hostOf(origin)}
        </Text>
      )}
      {talk.status === 'joining' && (
        <ActivityIndicator testID={joinTestIds.joining} color={theme.colors.accent} />
      )}
      {talk.status === 'refused' &&
        (talk.refusal === 'no_session' ? (
          <Text testID={joinTestIds.noSession} style={styles.refusal}>
            {NO_SESSION_LEAD}
            <Text style={styles.strong}>{spacedCode(code)}</Text>. {REFUSAL_ADVICE.no_session}
          </Text>
        ) : (
          <Text testID={joinTestIds.tooManyAttempts} style={styles.refusal}>
            {REFUSAL_ADVICE.too_many_attempts}
          </Text>
        ))}
      {talk.status === 'joined' && (
        <>
          <Text testID={joinTestIds.title} style={styles.title}>
            {talk.view.deckTitle}
          </Text>
          {talk.state.phase === 'lobby' && (
            <Text testID={joinTestIds.lobby} style={styles.body}>
              Waiting for the talk to start.
            </Text>
          )}
          {talk.state.phase === 'live' && talk.state.current && (
            <Text testID={joinTestIds.slide} style={styles.slide}>
              Slide {talk.state.current.index} of {talk.state.current.count}
            </Text>
          )}
          {talk.state.phase === 'ended' && (
            <Text testID={joinTestIds.ended} style={styles.body}>
              The talk has ended.
            </Text>
          )}
          {talk.offline && talk.state.phase !== 'ended' && (
            <Text testID={joinTestIds.offline} style={styles.muted}>
              Reconnecting…
            </Text>
          )}
        </>
      )}
    </Screen>
  );
}

// The server a link named, so a person can see where it sent them (no URL parser: React Native's lacks host).
const hostOf = (origin: string) => /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i.exec(origin)?.[1] ?? origin;

function stylesFor({ colors, type }: Theme) {
  return StyleSheet.create({
    title: { ...type.title, color: colors.text },
    slide: { ...type.heading, color: colors.text },
    body: { ...type.body, color: colors.text },
    muted: { ...type.small, color: colors.muted },
    refusal: { ...type.body, color: colors.bad },
    strong: { fontWeight: '700' },
  });
}
