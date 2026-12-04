import { api } from '@slideworks/core/client';
import type { MeView } from '@slideworks/core/me';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useIsFocused } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import { links } from '../../links';
import { useSession } from '../../platform/appRuntime';
import { signedInKey } from '../../queries/queryClient';
import { useLayoutSize } from '../../layout/useLayoutSize';
import { useTheme } from '../../theme';
import { BrandMark, ListRow, Screen } from '../../ui';
import { JoinCard } from './JoinCard';
import { TalkLists } from './TalkLists';
import { talksQueryKey } from './talksQuery';
import { PresentingNow, refetchPresenting, SpeechModelsRow } from './PresentingNow';
import { homeTestIds } from './testIds';

// Home (SW-885 04, screens 1 and 9). Signed in: the brand row, Presenting now, Your talks and Shared with you, and the
// Speech models row, with no Join a talk card (SW-1258). Signed out: the Join a talk card and the way to sign in.
export function HomeScreen() {
  const { signedIn } = useSession();
  const client = useQueryClient();
  const focused = useIsFocused();
  const [pulling, setPulling] = useState(false);
  const { unfolded, wide, short } = useLayoutSize();
  // A short unfolded screen held wide (the Duo open): the keypad sits beside the Join card (D4). Signed in, any
  // unfolded screen shows two columns.
  const beside = unfolded && wide && short;
  const twoColumns = unfolded;
  const { space } = useTheme();

  const refresh = async () => {
    setPulling(true);
    try {
      await Promise.all([
        refetchPresenting(client),
        client.refetchQueries({ queryKey: talksQueryKey }),
      ]);
    } finally {
      setPulling(false);
    }
  };

  return (
    <Screen
      scroll
      testID={homeTestIds.root}
      column={!signedIn && !beside}
      refreshControl={
        signedIn ? (
          <RefreshControl refreshing={pulling} onRefresh={() => void refresh()} />
        ) : undefined
      }
    >
      <TopRow signedIn={signedIn} />
      {signedIn ? (
        twoColumns ? (
          <View
            testID={homeTestIds.columns}
            style={{ flex: 1, flexDirection: 'row', gap: space.md }}
          >
            <View testID={homeTestIds.leftColumn} style={{ flex: 1, gap: space.sm }}>
              <PresentingNow focused={focused} />
              <Foot>
                <SpeechModelsRow />
              </Foot>
            </View>
            <View testID={homeTestIds.rightColumn} style={{ flex: 1, gap: space.sm }}>
              <TalkLists />
            </View>
          </View>
        ) : (
          <>
            <PresentingNow focused={focused} />
            <TalkLists />
            <Foot>
              <SpeechModelsRow />
            </Foot>
          </>
        )
      ) : (
        <>
          <JoinCard beside={beside} />
          <Foot beside={beside}>
            <ListRow
              testID={homeTestIds.signIn}
              title="Presenting?"
              detail="Sign in to run your own talks from this phone"
              onPress={() => router.push(links.signIn())}
            />
          </Foot>
        </>
      )}
    </Screen>
  );
}

// The foot rows sit at the bottom of the screen when the content is short (mockup screens 1 and 9).
function Foot({ children, beside = false }: { children: ReactNode; beside?: boolean }) {
  // Beside the keypad, the foot row keeps to the left half so Presenting? stays at the foot of the left side.
  return (
    <View
      style={[
        { flexGrow: 1, justifyContent: 'flex-end' },
        beside ? { width: '50%', paddingRight: 8 } : null,
      ]}
    >
      {children}
    </View>
  );
}

function TopRow({ signedIn }: { signedIn: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <BrandMark size="small" />
      {signedIn ? <AccountName /> : null}
    </View>
  );
}

// The person's name, top right; a tap opens Account. The session's email stands in while it loads or on error.
function AccountName() {
  const { colors, type } = useTheme();
  const { email } = useSession();
  const me = useQuery({ queryKey: signedInKey('me'), queryFn: () => api.get<MeView>('/api/me') });
  return (
    <Pressable
      testID={homeTestIds.account}
      accessibilityRole="button"
      onPress={() => router.push(links.account())}
    >
      <Text testID={homeTestIds.accountName} style={[type.small, { color: colors.muted }]}>
        {me.data?.name ?? email ?? ''}
      </Text>
    </Pressable>
  );
}
