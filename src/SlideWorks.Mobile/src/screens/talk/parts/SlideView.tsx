import { useCallback, useEffect, useRef, useState, type ComponentType, type Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WebView as NativeWebView, type WebViewMessageEvent } from 'react-native-webview';
import { ApiError } from '@slideworks/core/client';
import { getSpeakerView } from '@slideworks/core/liveSpeech/speakerView';
import {
  isSpeakerPage,
  originOf,
  parseFromPage,
  reloadMessage,
  showMessage,
} from '../../../speaker/speakerView';
import { radius, type, useTheme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { NextPictureProps, SlideViewProps } from './props';

// react-native-webview 14.0.1's props type intersects the iOS, Android and Windows props into `never`, so JSX rejects
// it; this is the part of its surface used here.
type PageHandle = { postMessage(message: string): void };
const WebView = NativeWebView as unknown as ComponentType<{
  ref?: Ref<PageHandle>;
  testID: string;
  source: { uri: string };
  originWhitelist: string[];
  onShouldStartLoadWithRequest(event: { url: string }): boolean;
  onMessage(event: WebViewMessageEvent): void;
  style: object;
  scrollEnabled: boolean;
}>;

// How long a failed mint waits before each automatic retry; after the last one the view waits for a reload, a reloadKey
// change or a deck change. A 4xx is permanent, except 408 and 429, so it is not retried at all.
export const MINT_RETRY_DELAYS_MS = [5000, 15000, 45000];

type Picture = {
  testID: string;
  deckId: string;
  slide: number;
  step: number;
  black: boolean;
  title: string | null;
  // The Now picture has the accent border; the Next thumbnail a faint line.
  accent: boolean;
};

// The mounted pictures by deck: the Now picture's reloadKey reloads the Next picture's page too.
type Entry = { deckId: string; reload(): void };
const pages = new Set<Entry>();

// One slide on the speaker page (L7): mints a URL (a transient failure is retried with a backoff, then on a reload or
// when the deck changes; a 4xx, except 408 and 429, only on those), posts `show` whenever the slide, step or black changes and on every `ready` (the page reports it
// again after a reload), and mints a new URL when the page reports `expired`. Only the minted page's origin may send
// messages, and the view never navigates away from the minted page.
function SlidePicture({ testID, deckId, slide, step, black, title, accent }: Picture) {
  const { colors } = useTheme();
  const page = useRef<PageHandle>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  // Counts the page's `ready` messages: every one posts `show`, even when the page was already ready.
  const [readies, setReadies] = useState(0);
  const generation = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attempts = useRef(0);

  const cancelRetry = () => {
    if (retry.current !== null) clearTimeout(retry.current);
    retry.current = null;
  };

  // Only the newest mint's result is used; unmounting and a deck change invalidate the one in flight.
  const mint = useCallback(
    (clear: boolean, automatic = false) => {
      cancelRetry();
      if (!automatic) attempts.current = 0;
      const mine = ++generation.current;
      setReady(false);
      setFailed(false);
      if (clear) setUrl(null);
      getSpeakerView(deckId).then(
        (token) => {
          if (generation.current === mine) setUrl(token.url);
        },
        (error: unknown) => {
          if (generation.current !== mine) return;
          setUrl(null);
          setFailed(true);
          // A 4xx is permanent, except 408 and 429, which clear on their own.
          const permanent =
            error instanceof ApiError &&
            error.status >= 400 &&
            error.status < 500 &&
            error.status !== 408 &&
            error.status !== 429;
          const delay = MINT_RETRY_DELAYS_MS[attempts.current];
          if (permanent || delay === undefined) return;
          attempts.current++;
          retry.current = setTimeout(() => mint(false, true), delay);
        },
      );
    },
    [deckId],
  );
  useEffect(() => {
    mint(true);
    return () => {
      generation.current++;
      cancelRetry();
    };
  }, [mint]);

  const failedRef = useRef(failed);
  failedRef.current = failed;
  useEffect(() => {
    const entry: Entry = {
      deckId,
      reload: () => {
        if (failedRef.current) {
          mint(false);
          return;
        }
        setReady(false);
        page.current?.postMessage(reloadMessage());
      },
    };
    pages.add(entry);
    return () => void pages.delete(entry);
  }, [deckId, mint]);

  useEffect(() => {
    if (ready) page.current?.postMessage(showMessage(slide, step, black));
  }, [ready, readies, slide, step, black]);

  const origin = url === null ? null : originOf(url);
  const onMessage = (event: WebViewMessageEvent) => {
    if (origin === null || originOf(event.nativeEvent.url) !== origin) return;
    const message = parseFromPage(event.nativeEvent.data);
    if (message?.type === 'ready') {
      setReady(true);
      setReadies((count) => count + 1);
    } else if (message?.type === 'expired') mint(false);
  };

  return (
    <View
      style={[
        styles.frame,
        accent ? styles.accent : styles.thumb,
        { backgroundColor: colors.surface, borderColor: accent ? colors.accent : colors.border },
      ]}
    >
      {url === null || origin === null ? (
        <View testID={testID} style={styles.fill} />
      ) : (
        <WebView
          ref={page}
          testID={testID}
          source={{ uri: url }}
          originWhitelist={[origin]}
          onShouldStartLoadWithRequest={(request) => isSpeakerPage(request.url, url)}
          onMessage={onMessage}
          style={styles.fill}
          scrollEnabled={false}
        />
      )}
      {!ready && title !== null && (
        <View pointerEvents="none" style={styles.placeholder}>
          <Text
            testID={talkTestIds.slideViewTitle}
            numberOfLines={3}
            style={[styles.title, { color: colors.text }]}
          >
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
      if (entry.deckId === deckId) entry.reload();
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
      accent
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
      accent={false}
    />
  );
}

const styles = StyleSheet.create({
  frame: { aspectRatio: 16 / 9, overflow: 'hidden' },
  accent: { borderWidth: 2, borderRadius: radius.md },
  thumb: { borderWidth: 1, borderRadius: radius.sm },
  fill: { flex: 1 },
  placeholder: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },
  title: { ...type.body, fontWeight: '600', textAlign: 'center' },
});
