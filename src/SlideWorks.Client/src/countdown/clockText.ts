const two = (n: number) => String(n).padStart(2, '0');

const parts = (seconds: number) => ({
  h: Math.floor(seconds / 3600),
  m: Math.floor(seconds / 60) % 60,
  s: seconds % 60,
});

// A countdown's digits from whole seconds: 25:00, 0:47, and 1:25:00 from one hour.
export function clockText(seconds: number): string {
  const { h, m, s } = parts(seconds);
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

// A length in words, English only, for the presenter: 25 min, 1 min 30 s, 30 s, 1 h 30 min. Rounds up as the clock does.
export function lengthText(ms: number): string {
  const { h, m, s } = parts(Math.ceil(ms / 1000));
  const words = [h && `${h} h`, m && `${m} min`, s && `${s} s`].filter(Boolean);
  return words.join(' ') || '0 s';
}
