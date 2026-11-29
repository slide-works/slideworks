import { screen } from '@testing-library/react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import { Ticker, tickerQueuedTestId, tickerTextTestId } from './Ticker';

describe('Ticker', () => {
  it('Ticker_WhenOffline_ShouldShowQueuedCount', async () => {
    await renderScreen(<Ticker text="hello" queued={4} offline />);
    expect(screen.getByTestId(tickerQueuedTestId)).toHaveTextContent(
      '4 lines waiting · still listening',
    );
    expect(screen.queryByTestId(tickerTextTestId)).toBeNull();
  });

  it('Ticker_WhenLive_ShouldShowLatestWordsOnly', async () => {
    await renderScreen(<Ticker text="so the next step" queued={0} offline={false} />);
    expect(screen.getByTestId(tickerTextTestId)).toHaveTextContent('so the next step');
  });

  it('Ticker_WhenNothingHeard_ShouldRenderEmptyRoot', async () => {
    await renderScreen(<Ticker text={null} queued={0} offline={false} />);
    expect(screen.getByTestId(talkTestIds.ticker)).toBeOnTheScreen();
    expect(screen.queryByTestId(tickerTextTestId)).toBeNull();
  });
});
