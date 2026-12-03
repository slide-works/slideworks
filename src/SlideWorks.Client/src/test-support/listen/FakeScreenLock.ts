import type { ScreenLock } from '../../guest/listen/screenLock';
import type { HoldResult } from '../../guest/listen/types';

// A screen lock the test drives by hand (C6): hold() answers `answer`; lose() is the system releasing it.
export class FakeScreenLock implements ScreenLock {
  supported = true;
  answer: HoldResult = 'held';
  holds = 0;
  releases = 0;
  private lost = new Set<() => void>();

  hold(): Promise<HoldResult> {
    this.holds += 1;
    return Promise.resolve(this.answer);
  }
  release(): void {
    this.releases += 1;
  }
  onLost(cb: () => void): () => void {
    this.lost.add(cb);
    return () => void this.lost.delete(cb);
  }
  lose(): void {
    for (const cb of [...this.lost]) cb();
  }
}
