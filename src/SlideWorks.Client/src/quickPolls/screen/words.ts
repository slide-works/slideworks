// The big screen's own words for a quick poll are English (SW-619 D12), as are its numbers.
const NUMBER = new Intl.NumberFormat('en-US');

export const written = (value: number) => NUMBER.format(value);

export const answersWord = (count: number) => (count === 1 ? 'answer' : 'answers');

// The share of the people who answered, as a whole percentage. 0 while nobody has.
export const percentOf = (count: number, answered: number) =>
  answered > 0 ? Math.round((count / answered) * 100) : 0;
