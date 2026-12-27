// How long the presenter's quiz waits for an answer to a call or a read.
export const CALL_LIMIT_MS = 10_000;

// The call's answer, or a failure once the limit has passed. fetch has no limit of its own. An answer after that goes
// nowhere: the promise has already been settled.
export function within<T>(call: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('No answer in time.')), CALL_LIMIT_MS);
    call().then(
      (answer) => {
        clearTimeout(timer);
        resolve(answer);
      },
      (failure: unknown) => {
        clearTimeout(timer);
        reject(failure);
      },
    );
  });
}
