import { findings } from '@shiplean/findings';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { countUse, startUsage } from './usage';

vi.mock('@shiplean/findings', () => ({ findings: { start: vi.fn(), track: vi.fn() } }));

const USAGE = { person: '3f0c9c1e', collector: 'https://counts.example/v1/findings' };

afterEach(() => {
  startUsage(null);
  vi.clearAllMocks();
});

describe('usage counts', () => {
  it('CountUse_WhenStarted_ShouldSendUnderTheServersPersonAndCollector', () => {
    startUsage(USAGE);

    countUse('deck.exported', { format: 'pdf' });

    expect(findings.start).toHaveBeenCalledExactlyOnceWith({ app: 'SlideWorks', ...USAGE });
    expect(findings.track).toHaveBeenCalledExactlyOnceWith('deck.exported', undefined, {
      format: 'pdf',
    });
  });

  it('CountUse_WhenCountsAreOffOrNobodyIsSignedIn_ShouldSendNothing', () => {
    countUse('deck.created');
    startUsage(USAGE);
    startUsage(null);

    countUse('deck.created');

    expect(findings.track).not.toHaveBeenCalled();
  });
});
