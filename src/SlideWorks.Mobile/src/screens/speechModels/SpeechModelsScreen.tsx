import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useModelStore } from '../../speech/models/useModelStore';
import type { ModelStatus } from '../../speech/models/types';
import { useTheme } from '../../theme';
import { speechModelsTestIds } from './testIds';

const MB = 1_000_000;
const GB = 1_000_000_000;

export function formatSize(bytes: number): string {
  return bytes >= GB
    ? `${(bytes / GB).toFixed(1)} GB`
    : `${Math.max(1, Math.round(bytes / MB))} MB`;
}

// The row's state line (L12).
export function stateText(status: ModelStatus): string {
  switch (status.state) {
    case 'missing':
      return `Not on this phone · ${formatSize(status.bytes)}`;
    case 'waitingForWifi':
      return 'Waiting for Wi-Fi';
    case 'downloading': {
      const percent = (status.receivedBytes / Math.max(1, status.bytes)) * 100;
      return `Downloading… ${Math.min(100, Math.max(0, Math.round(percent)))}%`;
    }
    case 'ready':
      return 'On this phone';
    case 'failed':
      return 'Download failed. Try again.';
  }
}

// Speech models (D14): each model the server lists, with its state and a Get button.
export function SpeechModelsScreen() {
  const store = useModelStore();
  const { colors, space, radius } = useTheme();
  const statuses = useSyncExternalStore(store.subscribe, store.statuses);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    store.refresh().then(
      () => setLoadError(false),
      () => setLoadError(true),
    );
  }, [store]);

  const manifest = store.manifest();
  const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { padding: space.lg, gap: space.md },
    row: {
      gap: space.xs,
      padding: space.md,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    title: { color: colors.text, fontSize: 17, fontWeight: '600' },
    muted: { color: colors.muted },
    button: { paddingVertical: space.sm, alignSelf: 'flex-start' },
    buttonText: { color: colors.accent, fontWeight: '600' },
  });

  function renderActions(model: SpeechModelView, status: ModelStatus) {
    const get = () => void store.download([model.id], { allowMobileData: false });
    const cancel = (
      <Pressable
        key="cancel"
        testID={speechModelsTestIds.cancel(model.id)}
        accessibilityRole="button"
        style={styles.button}
        onPress={() => void store.cancel(model.id)}
      >
        <Text style={styles.buttonText}>Cancel</Text>
      </Pressable>
    );
    switch (status.state) {
      case 'missing':
      case 'failed':
        return (
          <Pressable
            testID={speechModelsTestIds.download(model.id)}
            accessibilityRole="button"
            style={styles.button}
            onPress={get}
          >
            <Text style={styles.buttonText}>Get on Wi-Fi</Text>
          </Pressable>
        );
      case 'waitingForWifi':
        return [
          <Pressable
            key="mobile"
            testID={speechModelsTestIds.mobileDataConfirm(status.id)}
            accessibilityRole="button"
            style={styles.button}
            onPress={() => void store.download([model.id], { allowMobileData: true })}
          >
            <Text
              style={styles.buttonText}
            >{`Download ${formatSize(model.bytes)} over mobile data?`}</Text>
          </Pressable>,
          cancel,
        ];
      case 'downloading':
        return cancel;
      case 'ready':
        return null;
    }
  }

  return (
    <ScrollView
      testID={speechModelsTestIds.root}
      style={styles.screen}
      contentContainerStyle={styles.content}
    >
      {loadError ? (
        <Text testID={speechModelsTestIds.error} style={styles.muted}>
          Couldn't load the speech models.
        </Text>
      ) : null}
      {manifest.map((model) => {
        const status = statuses.find((s) => s.id === model.id);
        if (!status) return null;
        return (
          <View key={model.id} testID={speechModelsTestIds.row(model.id)} style={styles.row}>
            <Text style={styles.title}>{model.id}</Text>
            {model.languages.length > 0 ? (
              <Text style={styles.muted}>{model.languages.join(', ')}</Text>
            ) : null}
            <Text testID={speechModelsTestIds.rowState(model.id)} style={styles.muted}>
              {stateText(status)}
            </Text>
            {renderActions(model, status)}
          </View>
        );
      })}
    </ScrollView>
  );
}
