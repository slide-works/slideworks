import type { AppToGuest } from '@slideworks/core/liveSpeech/guestBridge';
import { useRef, type ComponentType, type Ref } from 'react';
import { Linking, StyleSheet } from 'react-native';
import { WebView as NativeWebView, type WebViewMessageEvent } from 'react-native-webview';
import { originOf } from '../../speaker/speakerView';
import { guestScreenTestIds } from './testIds';

// react-native-webview 14.0.1's props type intersects the iOS, Android and Windows props into `never`, so JSX rejects
// it; this is the part of its surface used here.
type PageHandle = { postMessage(message: string): void };
const WebView = NativeWebView as unknown as ComponentType<{
  ref?: Ref<PageHandle>;
  testID: string;
  source: { uri: string; headers: Record<string, string> };
  originWhitelist: string[];
  injectedJavaScriptBeforeContentLoaded: string;
  onShouldStartLoadWithRequest(event: { url: string }): boolean;
  onMessage(event: WebViewMessageEvent): void;
  onLoadEnd(): void;
  onError(): void;
  onHttpError(event: { nativeEvent: { statusCode: number } }): void;
  style: object;
  pointerEvents: 'auto' | 'none';
}>;

// C7's detection flag, set before the page's own scripts run.
const INJECTED_FLAG = 'window.slideWorksApp = { bridge: 1 }; true;';

// Where messages for the page go (C7 listenState, C13 hub messages): to the mounted page, and nowhere while there is
// none. `post` is stable, so it can be handed to providers once.
export type PageSink = {
  post(message: AppToGuest): void;
  attach(page: PageHandle | null): void;
};

export function createPageSink(): PageSink {
  let page: PageHandle | null = null;
  return {
    post: (message) => page?.postMessage(JSON.stringify(message)),
    attach: (next) => {
      page = next;
    },
  };
}

export type GuestPageViewProps = {
  origin: string;
  code: string;
  // C3: the client marker and the guest id, as the platform builds them for this origin.
  headers: Record<string, string>;
  sink: PageSink;
  // What the page posted (onMessage's data), already known to come from the guest page's origin.
  onMessage(data: unknown): void;
  // The page finished loading (it is shown from now on).
  onLoaded(): void;
  onFailed(): void;
  visible: boolean;
};

// The web guest page of a talk, full screen, with no address bar (C11). Only its own origin may load or send messages;
// a link to anywhere else opens the system browser.
export function GuestPageView({
  origin,
  code,
  headers,
  sink,
  onMessage,
  onLoaded,
  onFailed,
  visible,
}: GuestPageViewProps) {
  const failed = useRef(false);
  const fail = () => {
    failed.current = true;
    onFailed();
  };
  return (
    <WebView
      ref={sink.attach}
      testID={guestScreenTestIds.pageHost}
      source={{ uri: `${origin}/${code}`, headers }}
      originWhitelist={[origin]}
      injectedJavaScriptBeforeContentLoaded={INJECTED_FLAG}
      onShouldStartLoadWithRequest={(request) => {
        const target = originOf(request.url);
        if (target === origin) return true;
        if (target !== null) void Linking.openURL(request.url);
        return false;
      }}
      onMessage={(event) => {
        if (originOf(event.nativeEvent.url) === origin) onMessage(event.nativeEvent.data);
      }}
      onLoadEnd={() => {
        if (!failed.current) onLoaded();
      }}
      onError={fail}
      onHttpError={(event) => {
        if (event.nativeEvent.statusCode >= 400) fail();
      }}
      style={visible ? styles.fill : styles.hidden}
      // While hidden and still loading it must not take touches that belong to the offline Retry beneath it.
      pointerEvents={visible ? 'auto' : 'none'}
    />
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill, backgroundColor: '#000' },
  hidden: { ...StyleSheet.absoluteFill, opacity: 0 },
});
