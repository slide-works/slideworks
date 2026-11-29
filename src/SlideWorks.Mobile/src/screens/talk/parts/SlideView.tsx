import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type Ref,
  type RefObject,
} from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WebView as NativeWebView, type WebViewMessageEvent } from 'react-native-webview';
import { getSpeakerView } from '@slideworks/core/liveSpeech/speakerView';
import { parseFromPage, reloadMessage, showMessage } from '../../../speaker/speakerView';
import { useTheme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { NextPictureProps, SlideViewProps } from './props';

// react-native-webview 14.0.1's props type intersects the iOS, Android and Windows props into `never`, so JSX rejects
// it; this is the part of its surface used here.
type PageHandle = { postMessage(message: string): void };
const WebView = NativeWebView as unknown as ComponentType<{
  ref?: Ref<PageHandle>;
  testID: string;
  source: { uri: string };
  onMessage(event: WebViewMessageEvent): void;
  style: object;
  scrollEnabled: boolean;
}>;

type Picture = {
  testID: string;
  deckId: string;
  slide: number;
  step: number;
  black: boolean;
  title: string | null;
};

// The mounted pictures' pages by deck: the Now picture's reloadKey reloads the Next picture's page too.
const pages = new Set<{ deckId: string; page: RefObject<PageHandle | null> }>();

// One slide on the speaker page (L7): mints a URL, posts `show` when the slide, step or black changes (and when the page
// reports ready), and mints a new URL when the page reports `expired`.
function SlidePicture({ testID, deckId, slide, step, black, title }: Picture) {
  const { colors } = useTheme();
  const page = useRef<PageHandle>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const mint = useCallback(() => {
    setReady(false);
    getSpeakerView(deckId).then(
      (token) => setUrl(token.url),
      () => setUrl(null),
    );
  }, [deckId]);
  useEffect(mint, [mint]);

  useEffect(() => {
    const entry = { deckId, page };
    pages.add(entry);
    return () => void pages.delete(entry);
  }, [deckId]);

  useEffect(() => {
    if (ready) page.current?.postMessage(showMessage(slide, step, black));
  }, [ready, slide, step, black]);

  const onMessage = (event: WebViewMessageEvent) => {
    const message = parseFromPage(event.nativeEvent.data);
    if (message?.type === 'ready') setReady(true);
    else if (message?.type === 'expired') mint();
  };

  return (
    <View style={[styles.frame, { backgroundColor: colors.surface }]}>
      {url === null ? (
        <View testID={testID} style={styles.fill} />
      ) : (
        <WebView
          ref={page}
          testID={testID}
          source={{ uri: url }}
          onMessage={onMessage}
          style={styles.fill}
          scrollEnabled={false}
        />
      )}
      {!ready && title !== null && (
        <View pointerEvents="none" style={styles.placeholder}>
          <Text testID={talkTestIds.slideViewTitle} numberOfLines={3} style={styles.title}>
            {title}
          </Text>
        </View>
      )}
    </View>
  );
}

// The Now picture: the presenter's slide and step.
export function SlideView({ deckId, slide, step, black, title, reloadKey }: SlideViewProps) {
  const seen = useRef(reloadKey);
  useEffect(() => {
    if (seen.current === reloadKey) return;
    seen.current = reloadKey;
    for (const entry of pages) {
      if (entry.deckId === deckId) entry.page.current?.postMessage(reloadMessage());
    }
  }, [deckId, reloadKey]);
  return (
    <SlidePicture
      testID={talkTestIds.slideView}
      deckId={deckId}
      slide={slide}
      step={step}
      black={black}
      title={title}
    />
  );
}

// The Next picture: the given slide at step 0.
export function NextPicture({ deckId, slide }: NextPictureProps) {
  return (
    <SlidePicture
      testID={talkTestIds.nextPicture}
      deckId={deckId}
      slide={slide}
      step={0}
      black={false}
      title={null}
    />
  );
}

const styles = StyleSheet.create({
  frame: { aspectRatio: 16 / 9, overflow: 'hidden', borderRadius: 4 },
  fill: { flex: 1 },
  placeholder: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },
  title: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
});
