import { AccessibilityInfo, TextInput } from 'react-native';
import { fireEvent, screen } from 'expo-router/testing-library';
import { HOSTED_SERVER, links } from '../../links';
import { anAudienceState, aJoinSummary } from '../../test-support/builders';
import { fakeApi } from '../../test-support/fakeApi';
import { fakeHub } from '../../test-support/fakeHub';
import { renderApp } from '../../test-support/renderApp';
import { joinTestIds as joinPageTestIds } from '../join/testIds';
import { joinTestIds } from './joinTestIds';
import { homeTestIds } from './testIds';

async function enter(code: string) {
  await fireEvent.changeText(screen.getByTestId(joinTestIds.codeInput), code);
  await fireEvent.press(screen.getByTestId(joinTestIds.join));
}

describe('Home join card', () => {
  it('join goes to the talk', async () => {
    const hub = fakeHub();
    hub.respond('JoinAudience', anAudienceState());
    const api = fakeApi({ 'GET /api/join/123456': aJoinSummary() });
    await renderApp({ api });

    await enter('123456');

    expect(await screen.findByTestId(joinPageTestIds.root)).toBeOnTheScreen();
    expect(screen).toHavePathname(String(links.join('123456')));
    expect(api.callsTo('GET /api/join/123456')[0].origin).toBe(HOSTED_SERVER);
  });

  it("rejects a code that isn't six digits", async () => {
    const api = fakeApi();
    await renderApp({ api });

    for (const code of ['12345', '12345a', '']) {
      await enter(code);
      expect(screen.getByTestId(joinTestIds.codeInvalid)).toBeOnTheScreen();
      expect(screen.getByTestId(homeTestIds.root)).toBeOnTheScreen();
    }
    expect(screen).toHavePathname(String(links.home()));
    expect(api.calls()).toEqual([]);

    await fireEvent.changeText(screen.getByTestId(joinTestIds.codeInput), '1');
    expect(screen.queryByTestId(joinTestIds.codeInvalid)).toBeNull();
  });

  it('returns focus to the field and announces an invalid code', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    announce.mockClear();
    await renderApp({ api: fakeApi() });
    const field = screen.getByTestId(joinTestIds.codeInput);

    await fireEvent.changeText(field, '12');
    const focus = jest.spyOn(TextInput.prototype, 'focus');
    await fireEvent(field, 'blur');
    focus.mockClear();
    announce.mockClear();
    await fireEvent(field, 'submitEditing');

    expect(focus).toHaveBeenCalled();
    expect(announce).toHaveBeenCalledTimes(1);
    const message = screen.getByTestId(joinTestIds.codeInvalid);
    expect(message.props.accessibilityRole).toBe('alert');
    expect(message.props.accessibilityLiveRegion).toBe('polite');
    announce.mockRestore();
    focus.mockRestore();
  });
});
