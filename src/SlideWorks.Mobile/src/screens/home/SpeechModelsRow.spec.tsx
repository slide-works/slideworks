import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { links } from '../../links';
import { renderApp } from '../../test-support/renderApp';
import { signedInApi } from '../../test-support/signedInApi';
import { presentingTestIds } from './presentingTestIds';

const signedIn = {
  origin: 'https://slides.example.org',
  email: 'sam@example.com',
  secret: 'swd_secret',
};

// Its own file: a second renderApp in PresentingNow.spec would meet the first one's query cache and router.
describe('SpeechModelsRow', () => {
  it('SpeechModelsRow_WhenPressed_ShouldOpenSpeechModels', async () => {
    await renderApp({
      url: links.home(),
      api: signedInApi({ 'GET /api/presentations': { presentations: [] } }),
      signedIn,
    });

    fireEvent.press(await screen.findByTestId(presentingTestIds.speechModelsRow));

    await waitFor(() => expect(screen).toHavePathname(String(links.speechModels())));
  });
});
