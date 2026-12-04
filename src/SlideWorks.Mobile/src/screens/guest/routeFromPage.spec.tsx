import { routeFromPage, type PageRoutes } from './routeFromPage';

function routes() {
  const got: { to: string; message: unknown }[] = [];
  const sinks: PageRoutes = {
    layout: (message) => got.push({ to: 'layout', message }),
    language: (message) => got.push({ to: 'language', message }),
    tap: (message) => got.push({ to: 'tap', message }),
    relay: (message) => got.push({ to: 'relay', message }),
  };
  return { got, sinks };
}

describe('routeFromPage', () => {
  it('routeFromPage_WhenHubInvoke_ShouldGoToRelay', () => {
    const { got, sinks } = routes();
    const message = { type: 'hub.invoke', gen: 7, id: 1, method: 'JoinAudience', args: ['123456'] };
    expect(routeFromPage(JSON.stringify(message), sinks)).toBe(true);
    expect(got).toEqual([{ to: 'relay', message }]);
  });

  it('routes start, send and stop to the relay too', () => {
    const { got, sinks } = routes();
    routeFromPage({ type: 'hub.start', gen: 7, id: 0 }, sinks);
    routeFromPage({ type: 'hub.send', gen: 7, method: 'WatchPoll', args: [] }, sinks);
    routeFromPage({ type: 'hub.stop', gen: 7 }, sinks);
    expect(got.map((entry) => entry.to)).toEqual(['relay', 'relay', 'relay']);
  });

  it('routeFromPage_WhenListenTapped_ShouldGoToListen', () => {
    const { got, sinks } = routes();
    routeFromPage('{"type":"listenTapped"}', sinks);
    routeFromPage('{"type":"stopTapped"}', sinks);
    routeFromPage(
      '{"type":"guestReady","code":"123456","language":"th","showsListen":true}',
      sinks,
    );
    routeFromPage('{"type":"language","language":null,"showsListen":false}', sinks);
    expect(got.map((entry) => entry.to)).toEqual(['tap', 'tap', 'language', 'language']);
  });

  it('routeFromPage_WhenGuestLayout_ShouldRouteToLayout', () => {
    const { got, sinks } = routes();
    expect(routeFromPage('{"type":"guestLayout","layout":"two"}', sinks)).toBe(true);
    expect(got).toEqual([{ to: 'layout', message: { type: 'guestLayout', layout: 'two' } }]);
    expect(routeFromPage('{"type":"guestLayout","layout":"both"}', sinks)).toBe(false);
    expect(got).toHaveLength(1);
  });

  it('ignores anything else', () => {
    const { got, sinks } = routes();
    expect(routeFromPage('not json', sinks)).toBe(false);
    expect(routeFromPage({ type: 'nope' }, sinks)).toBe(false);
    expect(
      routeFromPage({ type: 'hub.invoke', gen: 1, id: 1, method: 'Other', args: [] }, sinks),
    ).toBe(false);
    expect(got).toEqual([]);
  });
});
