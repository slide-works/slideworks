import { ApiError } from '../../../api/client';

// The sharing routes answer a refusal two ways: { error: code, message: sentence } for who may, and { error: sentence } for
// what was sent ("people: …", "teams: …", the hourly limit).
export function failureSentence(cause: unknown): string {
  return cause instanceof ApiError ? (cause.detail ?? cause.message) : "Can't reach SlideWorks.";
}
