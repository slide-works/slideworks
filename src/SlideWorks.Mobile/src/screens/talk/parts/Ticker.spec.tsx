import { screen } from '@testing-library/react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import { Ticker } from './Ticker';

describe('Ticker', () => {
  it('Ticker_WhenOffline_ShouldShowQueuedCount', async () => {
    await renderScreen(<Ticker text="hello" queued={4} offline />);
    expect(screen.getByTestId(talkTestIds.tickerQueued)).toHaveTextContent(
      '4 lines waiting · still listening',
    );
    expect(screen.queryByTestId(talkTestIds.tickerText)).toBeNull();
  });

  it('Ticker_WhenOffline_ShouldCountOneWaitingLine', async () => {
    await renderScreen(<Ticker text={null} queued={1} offline />);
    expect(screen.getByTestId(talkTestIds.tickerQueued)).toHaveTextContent(
      '1 lines waiting · still listening',
    );
  });

  it('Ticker_WhenLive_ShouldShowLatestWordsOnly', async () => {
    await renderScreen(<Ticker text="so the next step" queued={0} offline={false} />);
    expect(screen.getByTestId(talkTestIds.tickerText)).toHaveTextContent('so the next step');
  });

  it('Ticker_WhenNothingHeard_ShouldRenderEmptyRoot', async () => {
    await renderScreen(<Ticker text={null} queued={0} offline={false} />);
    expect(screen.getByTestId(talkTestIds.ticker)).toBeOnTheScreen();
    expect(screen.queryByTestId(talkTestIds.tickerText)).toBeNull();
  });
});
