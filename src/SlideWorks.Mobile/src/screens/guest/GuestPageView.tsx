import { languageSegment } from '@slideworks/core/i18n';
import type { AppToGuest } from '@slideworks/core/liveSpeech/guestBridge';
import { useRef, type ComponentType, type Ref } from 'react';
import { Linking, StyleSheet } from 'react-native';
import { WebView as NativeWebView, type WebViewMessageEvent } from 'react-native-webview';
import { useAppLanguage } from '../../i18n/AppLanguage';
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

// C11: an address that gives one of the talk's files, on the talk's own origin, with or without a language in front.
// The page asks for it and goes there; the file is for the phone's browser to download.
const DOWNLOAD_ADDRESS =
  /^https?:\/\/[^/?#]*(?:\/[a-z]{2,3}(?:-[a-z]+)?)?\/api\/join\/downloads\//i;

// A phone with no browser, or one that refuses, leaves the page as it is. The error is not logged or reported: its
// message holds the address, and a download address gives the file to whoever has it.
function openInBrowser(url: string): void {
  Linking.openURL(url).catch(() => undefined);
}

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
// a link to anywhere else, and a file's download address, open the system browser.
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
  const { language } = useAppLanguage();
  const failed = useRef(false);
  const fail = () => {
    failed.current = true;
    onFailed();
  };
  return (
    <WebView
      ref={sink.attach}
      testID={guestScreenTestIds.pageHost}
      source={{ uri: `${origin}${languageSegment(language)}/${code}`, headers }}
      originWhitelist={[origin]}
      injectedJavaScriptBeforeContentLoaded={INJECTED_FLAG}
      onShouldStartLoadWithRequest={(request) => {
        const target = originOf(request.url);
        if (target === origin && !DOWNLOAD_ADDRESS.test(request.url)) return true;
        if (target !== null) openInBrowser(request.url);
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
