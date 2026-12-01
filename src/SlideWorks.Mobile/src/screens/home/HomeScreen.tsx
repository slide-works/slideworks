import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@slideworks/core/client';
import type { MeView } from '@slideworks/core/me';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import { links } from '../../links';
import { useLiveSpeechServices } from '../../liveSpeech/services';
import { useSession } from '../../platform/appRuntime';
import { signedInKey } from '../../queries/queryClient';
import { useTheme } from '../../theme';
import { BrandMark, ListRow, Screen } from '../../ui';
import { JoinCard } from './JoinCard';
import { PresentingNow, refetchPresenting, SpeechModelsRow } from './PresentingNow';
import { homeTestIds } from './testIds';

// Home (SW-885 04, screens 1 and 9): the brand row, the Join a talk card, and, signed in, Presenting now and the
// Speech models row; signed out, the way to sign in.
export function HomeScreen() {
  const { signedIn } = useSession();
  const client = useQueryClient();
  const focused = useIsFocused();
  const [pulling, setPulling] = useState(false);
  const { modelStore } = useLiveSpeechServices();

  // Home is signed in's front door and sits outside the (signed-in) layout: read the speech-model manifest and pick up
  // downloads that were waiting for Wi-Fi.
  useEffect(() => {
    if (signedIn) void modelStore.refresh().catch(() => undefined);
  }, [signedIn, modelStore]);

  const refresh = async () => {
    setPulling(true);
    try {
      await refetchPresenting(client);
    } finally {
      setPulling(false);
    }
  };

  return (
    <Screen
      scroll
      testID={homeTestIds.root}
      refreshControl={
        signedIn ? (
          <RefreshControl refreshing={pulling} onRefresh={() => void refresh()} />
        ) : undefined
      }
    >
      <TopRow signedIn={signedIn} />
      <JoinCard />
      {signedIn ? (
        <>
          <PresentingNow focused={focused} />
          <SpeechModelsRow />
        </>
      ) : (
        <ListRow
          testID={homeTestIds.signIn}
          title="Presenting?"
          detail="Sign in to run your own talks from this phone"
          onPress={() => router.push(links.signIn())}
        />
      )}
    </Screen>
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
      <Text style={[type.small, { color: colors.muted }]}>{me.data?.name ?? email ?? ''}</Text>
    </Pressable>
  );
}
