import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Text } from 'react-native';
import { useModelStore } from '../../speech/models/useModelStore';
import type { ModelStatus } from '../../speech/models/types';
import { useTheme } from '../../theme';
import { Button, Card, Screen } from '../../ui';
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
  const { colors, space, type } = useTheme();
  const statuses = useSyncExternalStore(store.subscribe, store.statuses);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    store.refresh().then(
      () => setLoadError(false),
      () => setLoadError(true),
    );
  }, [store]);

  const manifest = store.manifest();

  function renderActions(model: SpeechModelView, status: ModelStatus) {
    const get = () => void store.download([model.id], { allowMobileData: false });
    const cancel = (
      <Button
        key="cancel"
        testID={speechModelsTestIds.cancel(model.id)}
        variant="outline"
        label="Cancel"
        onPress={() => void store.cancel(model.id)}
      />
    );
    switch (status.state) {
      case 'missing':
      case 'failed':
        return (
          <Button
            testID={speechModelsTestIds.download(model.id)}
            label="Get on Wi-Fi"
            onPress={get}
          />
        );
      case 'waitingForWifi':
        return [
          <Button
            key="mobile"
            testID={speechModelsTestIds.mobileDataConfirm(status.id)}
            variant="outline"
            label={`Download ${formatSize(model.bytes)} over mobile data?`}
            onPress={() => void store.download([model.id], { allowMobileData: true })}
          />,
          cancel,
        ];
      case 'downloading':
        return cancel;
      case 'ready':
        return null;
    }
  }

  return (
    <Screen column edges={['bottom']} scroll testID={speechModelsTestIds.root}>
      {loadError ? (
        <Text testID={speechModelsTestIds.error} style={[type.body, { color: colors.muted }]}>
          Couldn't load the speech models.
        </Text>
      ) : null}
      {manifest.map((model) => {
        const status = statuses.find((s) => s.id === model.id);
        if (!status) return null;
        return (
          <Card key={model.id} testID={speechModelsTestIds.row(model.id)} style={{ gap: space.xs }}>
            <Text style={[type.heading, { color: colors.text }]}>{model.id}</Text>
            {model.languages.length > 0 ? (
              <Text style={[type.small, { color: colors.muted }]}>
                {model.languages.join(', ')}
              </Text>
            ) : null}
            <Text
              testID={speechModelsTestIds.rowState(model.id)}
              style={[type.small, { color: colors.muted }]}
            >
              {stateText(status)}
            </Text>
            {renderActions(model, status)}
          </Card>
        );
      })}
    </Screen>
  );
}
