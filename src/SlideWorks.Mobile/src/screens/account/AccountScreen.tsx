import { useQuery } from '@tanstack/react-query';
import * as Application from 'expo-application';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '@slideworks/core/client';
import { endCurrentDeviceSession } from '@slideworks/core/deviceSessions';
import type { MeView } from '@slideworks/core/me';
import { links } from '../../links';
import { useAppRuntime, useSession } from '../../platform/appRuntime';
import { clearSignedInQueries, signedInKey } from '../../queries/queryClient';
import { useTheme } from '../../theme';
import { Button, Card, Screen } from '../../ui';
import { accountTestIds } from './testIds';

// Account (sheet): who is signed in, to which server, the app's version and build, and Sign out (asks first).
export function AccountScreen() {
  const { session, queryClient } = useAppRuntime();
  const snapshot = useSession();
  const { colors, space, radius, type } = useTheme();
  const [confirming, setConfirming] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const me = useQuery({ queryKey: signedInKey('me'), queryFn: () => api.get<MeView>('/api/me') });
  const server = snapshot.origin ?? '';

  // A later /api/me answer is what approves (or un-approves) a pending person.
  const access = me.data?.access;
  useEffect(() => {
    if (access) session.setPending(access === 'pending');
  }, [access, session]);

  async function signOut() {
    setSigningOut(true);
    // The server call may fail (offline, already ended); the phone signs out either way.
    await endCurrentDeviceSession().catch(() => undefined);
    session.clearSecret();
    clearSignedInQueries(queryClient);
    router.replace(links.home());
  }

  const text = { color: colors.text };
  const muted = { color: colors.muted };

  return (
    <Screen column edges={['bottom']} scroll testID={accountTestIds.root}>
      <Card style={{ gap: space.xs }}>
        <Text testID={accountTestIds.name} style={[type.title, text]}>
          {me.data?.name ?? ''}
        </Text>
        <Text testID={accountTestIds.email} style={[type.body, text]}>
          {me.data?.email ?? snapshot.email ?? ''}
        </Text>
        <Text testID={accountTestIds.server} style={[type.body, muted]}>
          {server}
        </Text>
        {snapshot.pending ? (
          <Text testID={accountTestIds.pending} style={[type.body, text, { marginTop: space.md }]}>
            Your account is waiting for approval.
          </Text>
        ) : null}
        <Text testID={accountTestIds.version} style={[type.small, muted, { marginTop: space.md }]}>
          Version {Application.nativeApplicationVersion} ({Application.nativeBuildVersion})
        </Text>
      </Card>
      {confirming ? (
        <View style={{ gap: space.sm, marginTop: space.md }}>
          <Text style={[type.body, text]}>Sign out of {server}?</Text>
          <View style={[styles.row, { gap: space.md }]}>
            <View style={styles.grow}>
              <Button
                testID={accountTestIds.cancelSignOut}
                variant="outline"
                label="Cancel"
                disabled={signingOut}
                onPress={() => setConfirming(false)}
              />
            </View>
            <Pressable
              testID={accountTestIds.confirmSignOut}
              accessibilityRole="button"
              disabled={signingOut}
              onPress={() => void signOut()}
              style={[
                styles.grow,
                styles.confirm,
                { backgroundColor: colors.bad, borderRadius: radius.md },
              ]}
            >
              <Text style={[type.body, styles.strong, { color: colors.onAccent }]}>Sign out</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={{ marginTop: space.md }}>
          <Button
            testID={accountTestIds.signOut}
            variant="outline"
            label="Sign out"
            onPress={() => setConfirming(true)}
          />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  grow: { flex: 1 },
  confirm: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  strong: { fontWeight: '700' },
});
