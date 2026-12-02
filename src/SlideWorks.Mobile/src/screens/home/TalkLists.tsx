import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ActivityIndicator, Text, View } from 'react-native';
import type { DeckRowSummary } from '@slideworks/core/decks';
import { links } from '../../links';
import { useTheme } from '../../theme';
import { Button, ListRow, SectionLabel } from '../../ui';
import { decksTestIds } from './decksTestIds';
import { talksQuery } from './talksQuery';

// Your talks and Shared with you (SW-1258): every deck the signed-in person can open, with when it was last updated.
// A tap opens the talk. The persisted list shows at once while GET /api/decks is re-read.
export function TalkLists() {
  const { colors, space, type } = useTheme();
  const talks = useQuery(talksQuery);

  if (talks.data === undefined) {
    if (talks.isError) {
      return (
        <View testID={decksTestIds.failed} style={{ gap: space.sm, alignItems: 'center' }}>
          <Text style={[type.body, { color: colors.muted }]}>Couldn&apos;t load your talks.</Text>
          <Button
            testID={decksTestIds.retry}
            variant="outline"
            label="Try again"
            onPress={() => void talks.refetch()}
          />
        </View>
      );
    }
    return <ActivityIndicator testID={decksTestIds.loading} color={colors.accent} />;
  }

  const { decks, sharedWithMe } = talks.data;
  if (decks.length === 0 && sharedWithMe.length === 0) {
    return (
      <Text
        testID={decksTestIds.empty}
        style={[type.body, { color: colors.muted, textAlign: 'center', padding: space.lg }]}
      >
        No talks yet. Make one on the web.
      </Text>
    );
  }
  return (
    <>
      <DeckSection sectionKey="mine" label="Your talks" decks={decks} />
      <DeckSection sectionKey="shared" label="Shared with you" decks={sharedWithMe} />
    </>
  );
}

function DeckSection({
  sectionKey,
  label,
  decks,
}: {
  sectionKey: 'mine' | 'shared';
  label: string;
  decks: DeckRowSummary[];
}) {
  const { space } = useTheme();
  if (decks.length === 0) return null;
  return (
    <View testID={decksTestIds.section(sectionKey)} style={{ gap: space.sm }}>
      <SectionLabel>{label}</SectionLabel>
      {decks.map((deck) => (
        <ListRow
          key={deck.id}
          testID={decksTestIds.row(deck.id)}
          title={deck.title}
          detail={`Updated ${deck.updatedLabel}`}
          onPress={() => router.push(links.talk(deck.id))}
        />
      ))}
    </View>
  );
}
