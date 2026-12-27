// An answer's letter, as the phone and the slide give it: A for the first option.
export const letterOf = (option: number) => String.fromCharCode('A'.charCodeAt(0) + option);

export const secondsOf = (milliseconds: number) => `${(milliseconds / 1000).toFixed(1)} s`;
