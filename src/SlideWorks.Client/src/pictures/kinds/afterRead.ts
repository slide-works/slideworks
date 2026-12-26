import type { Rule } from '../check';

// Hands on each value a rule could read, with its path, for the rules across fields that the Checker can't say. They
// then see every well-formed row even when something else in the file is wrong.
export const afterRead = <T>(rule: Rule<T>, then: (value: T, path: string) => void): Rule<T> => ({
  optional: false,
  read(value, path) {
    const read = rule.read(value, path);
    if (read !== undefined) then(read, path);
    return read;
  },
});
