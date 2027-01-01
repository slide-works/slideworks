import { describe, expect, it } from 'vitest';
import { adminBackups, adminBackupsFolder } from '../../test-support/fixtures/screens';
import { canSave, draftFrom, isChanged, requestOf } from './backupDraft';

const unset = { ...adminBackups, settings: null };

describe('draftFrom', () => {
  it('fills another S3 service from the view, with no secret', () => {
    expect(draftFrom(adminBackups)).toMatchObject({
      provider: 's3',
      service: 'other',
      endpointUrl: 'https://s3.example.com',
      signingRegion: 'us-east-1',
      region: '',
      forcePathStyle: true,
      secretKey: '',
      passphrase: '',
      keep: '14',
    });
  });

  it('starts on Amazon S3, on a schedule, keeping 14, with path-style ready for another service', () => {
    expect(draftFrom(unset)).toMatchObject({
      enabled: true,
      provider: 's3',
      service: 'amazon',
      region: '',
      forcePathStyle: true,
      keep: '14',
      cron: '0 2 * * *',
    });
  });
});

describe('requestOf', () => {
  it('keeps the saved secret and passphrase when nothing is typed', () => {
    const request = requestOf(draftFrom(adminBackups));
    expect(request.destination.s3?.secretKey).toBeNull();
    expect(request.passphrase).toBeNull();
  });

  it('clears the secret when the access key ID is emptied', () => {
    const request = requestOf({ ...draftFrom(adminBackups), accessKeyId: '' });
    expect(request.destination.s3).toMatchObject({ accessKeyId: null, secretKey: '' });
  });

  it('sends a secret typed without an access key ID, for the server to refuse', () => {
    const saved = { ...draftFrom(adminBackups), accessKeyId: '' };
    const draft = { ...saved, secretKey: 'made-up-secret' };
    expect(requestOf(draft).destination.s3).toMatchObject({
      accessKeyId: null,
      secretKey: 'made-up-secret',
    });
    expect(isChanged(draft, saved)).toBe(true);
  });

  it('sends a passphrase as typed, with its spaces', () => {
    expect(requestOf({ ...draftFrom(unset), passphrase: ' made up ' }).passphrase).toBe(
      ' made up ',
    );
  });

  it.each([
    ['30', 30],
    ['', 0],
    ['1.5', 0],
    ['many', 0],
    ['-1', 0],
    ['2147483647', 2147483647],
    ['2147483648', 0],
    ['1e20', 0],
  ])('counts a keep of "%s" as %i', (keep, sent) => {
    expect(requestOf({ ...draftFrom(unset), keep }).keep).toBe(sent);
  });
});

describe('isChanged and canSave', () => {
  const saved = draftFrom(adminBackupsFolder);

  it('is unchanged by text typed for the destination that is not chosen', () => {
    expect(isChanged({ ...saved, bucket: 'example-backups' }, saved)).toBe(false);
    expect(isChanged({ ...saved, folderPath: '/mnt/other' }, saved)).toBe(true);
  });

  it('is changed by the second passphrase alone, which cannot be saved', () => {
    const draft = { ...saved, passphraseAgain: 'a' };
    expect(isChanged(draft, saved)).toBe(true);
    expect(canSave(draft, saved, false)).toBe(false);
  });

  it.each(['', '   '])('cannot save another S3 service at the address "%s"', (endpointUrl) => {
    const other = draftFrom(adminBackups);
    const draft = { ...other, endpointUrl };
    expect(canSave({ ...other, bucket: 'other' }, other, false)).toBe(true);
    expect(canSave(draft, other, false)).toBe(false);
  });

  it('needs a passphrase on the first save only', () => {
    const first = draftFrom(unset);
    const draft = { ...first, bucket: 'example-backups' };
    expect(canSave(draft, first, true)).toBe(false);
    expect(canSave(draft, first, false)).toBe(true);
    const typed = { ...draft, passphrase: 'made up', passphraseAgain: 'made up' };
    expect(canSave(typed, first, true)).toBe(true);
  });
});
