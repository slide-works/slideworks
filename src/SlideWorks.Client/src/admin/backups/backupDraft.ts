import type {
  AdminBackupsView,
  BackupDestinationInput,
  BackupSettingsInput,
} from '../../api/types';

// What the form holds, as typed. Each destination and each S3 service keeps its own fields, so switching between them
// loses nothing; only the chosen one is sent.
export type BackupDraft = {
  enabled: boolean;
  provider: 's3' | 'folder';
  service: 'amazon' | 'other';
  region: string;
  endpointUrl: string;
  signingRegion: string;
  forcePathStyle: boolean;
  bucket: string;
  prefix: string;
  accessKeyId: string;
  secretKey: string;
  folderPath: string;
  cron: string;
  keep: string;
  passphrase: string;
  passphraseAgain: string;
};

export function draftFrom({ settings, schedule }: AdminBackupsView): BackupDraft {
  const s3 = settings?.destination.s3 ?? null;
  const other = s3 !== null && s3.endpointUrl !== null;
  return {
    enabled: settings?.enabled ?? true,
    provider: settings?.destination.provider ?? 's3',
    service: other ? 'other' : 'amazon',
    region: s3 !== null && !other ? s3.region : '',
    endpointUrl: s3?.endpointUrl ?? '',
    signingRegion: other ? s3.region : '',
    forcePathStyle: other ? s3.forcePathStyle : true,
    bucket: s3?.bucket ?? '',
    prefix: s3?.prefix ?? '',
    accessKeyId: s3?.accessKeyId ?? '',
    secretKey: '',
    folderPath: settings?.destination.folder?.path ?? '',
    cron: schedule.cron,
    keep: String(settings?.keep ?? 14),
    passphrase: '',
    passphraseAgain: '',
  };
}

export function destinationOf(draft: BackupDraft): BackupDestinationInput {
  if (draft.provider === 'folder') {
    return { provider: 'folder', s3: null, folder: { path: draft.folderPath } };
  }
  const other = draft.service === 'other';
  return {
    provider: 's3',
    s3: {
      region: other ? draft.signingRegion : draft.region,
      endpointUrl: other ? draft.endpointUrl : null,
      bucket: draft.bucket,
      prefix: draft.prefix,
      forcePathStyle: other && draft.forcePathStyle,
      accessKeyId: draft.accessKeyId === '' ? null : draft.accessKeyId,
      // No access key ID clears the saved secret; nothing typed keeps it.
      secretKey: draft.accessKeyId === '' ? '' : draft.secretKey || null,
    },
    folder: null,
  };
}

// A number of backups that isn't a whole number counts as none, which the server refuses in its own words.
const keepOf = (text: string) => (Number.isInteger(Number(text)) ? Number(text) : 0);

export function requestOf(draft: BackupDraft): BackupSettingsInput {
  return {
    enabled: draft.enabled,
    destination: destinationOf(draft),
    cron: draft.cron,
    keep: keepOf(draft.keep),
    passphrase: draft.passphrase === '' ? null : draft.passphrase,
  };
}

export function isChanged(draft: BackupDraft, saved: BackupDraft): boolean {
  return (
    draft.passphraseAgain !== '' ||
    JSON.stringify(requestOf(draft)) !== JSON.stringify(requestOf(saved))
  );
}

// The first save needs a passphrase; after that, none keeps the saved one.
export function canSave(draft: BackupDraft, saved: BackupDraft, first: boolean): boolean {
  return (
    isChanged(draft, saved) &&
    draft.passphrase === draft.passphraseAgain &&
    !(first && draft.passphrase === '')
  );
}
