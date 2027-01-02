// The words a guest's phone has for a deck's files: the Files tab, the card under a slide, a file's row, the list after
// the talk and the privacy sheet. Each takes the reader's `t` and calls it with a literal, so the extractor finds it.
import type { TFunction } from '@slideworks/core/i18n';
import { ApiError } from '../../api/client';

// The tab, and its accessible name beside the count badge.
export const filesLabel = (t: TFunction) => t('Files');
export const filesTabLabel = (t: TFunction, count: number) =>
  t('{count, plural, one {Files, # file} other {Files, # files}}', { count });
export const forThisSlide = (t: TFunction) => t('For this slide');
// Read out when a file arrives during the talk.
export const newFile = (t: TFunction, name: string) => t('New file: {name}', { name });

// A file's button, and its accessible name.
export const getLabel = (t: TFunction) => t('Get');
export const getFileLabel = (t: TFunction, name: string) => t('Get {name}', { name });

// After the talk. `date` is the server's `until`, already a month and day in the page's language.
export const downloadUntil = (t: TFunction, date: string) =>
  t('You can download these until {date}.', { date });
export const filesLoadFailed = (t: TFunction) => t("Couldn't load the files.");
export const tryAgain = (t: TFunction) => t('Try again');

export const filesPrivacyNote = (t: TFunction) =>
  t('If the talk has files, this browser keeps an ID for 10 days so you can download them.');

export const fileGone = (t: TFunction) => t('That file is no longer available.');

// Why the app got no link for a file. Anything that isn't the server's answer means the phone never reached it.
export function getFileErrorText(failure: unknown, t: TFunction): string {
  if (!(failure instanceof ApiError))
    return t('Your phone couldn’t reach the talk. Check your connection, then try again.');
  switch (failure.code) {
    case 'file_not_found':
    case 'no_session':
      return fileGone(t);
    case 'too_many_attempts':
      return t('Too many tries from this network right now. Wait a moment, then try again.');
    default:
      return t('Something went wrong on our side. Try again in a moment.');
  }
}
