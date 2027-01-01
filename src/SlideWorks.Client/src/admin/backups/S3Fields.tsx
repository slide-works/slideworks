import type { BackupRegionView } from '../../api/types';
import { addressMissing, type BackupDraft } from './backupDraft';
import { Field } from './Field';
import { ADMIN_BACKUPS_TEST_IDS as IDS } from './testIds';

export function S3Fields({
  draft,
  regions,
  hasSecretKey,
  locked,
  change,
}: {
  draft: BackupDraft;
  regions: BackupRegionView[];
  hasSecretKey: boolean;
  locked: boolean;
  change(part: Partial<BackupDraft>): void;
}) {
  // A saved region the server no longer lists still shows as itself.
  const unlisted = draft.region !== '' && !regions.some((region) => region.code === draft.region);
  const noAddress = addressMissing(draft);
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
      <Field
        label="Service"
        hint="Choose Another S3 service for MinIO, Cloudflare R2 and the like."
      >
        {(control) => (
          <select
            {...control}
            data-testid={IDS.service}
            className="field w-full"
            value={draft.service}
            onChange={(event) => change({ service: event.target.value as BackupDraft['service'] })}
          >
            <option value="amazon">Amazon S3</option>
            <option value="other">Another S3 service</option>
          </select>
        )}
      </Field>
      {draft.service === 'amazon' ? (
        <Field label="Region">
          {(control) => (
            <select
              {...control}
              data-testid={IDS.region}
              className="field w-full min-w-0"
              value={draft.region}
              onChange={(event) => change({ region: event.target.value })}
            >
              <option value="">Choose a region</option>
              {unlisted && <option value={draft.region}>{draft.region}</option>}
              {regions.map((region) => (
                <option key={region.code} value={region.code}>
                  {region.name} · {region.code}
                </option>
              ))}
            </select>
          )}
        </Field>
      ) : (
        <>
          <Field
            label="Service address"
            hint={
              noAddress ? (
                <span className="text-bad">Enter the service address.</span>
              ) : /^\s*http:/i.test(draft.endpointUrl) ? (
                <span className="text-warn">
                  Keys and backups&apos; names are sent unencrypted over http.
                </span>
              ) : undefined
            }
            hintTestId={noAddress ? undefined : IDS.httpWarning}
          >
            {(control) => (
              <input
                {...control}
                data-testid={IDS.endpoint}
                type="url"
                aria-invalid={noAddress || undefined}
                className="field w-full"
                value={draft.endpointUrl}
                onChange={(event) => change({ endpointUrl: event.target.value })}
              />
            )}
          </Field>
          <Field label="Signing region">
            {(control) => (
              <input
                {...control}
                data-testid={IDS.signingRegion}
                className="field w-full"
                value={draft.signingRegion}
                onChange={(event) => change({ signingRegion: event.target.value })}
              />
            )}
          </Field>
          <label className="tap flex items-center gap-2 self-end text-meta font-medium sm:justify-start sm:py-2">
            <input
              type="checkbox"
              data-testid={IDS.pathStyle}
              checked={draft.forcePathStyle}
              onChange={(event) => change({ forcePathStyle: event.target.checked })}
            />
            Path-style addresses
          </label>
        </>
      )}
      <Field label="Bucket">
        {(control) => (
          <input
            {...control}
            data-testid={IDS.bucket}
            className="field w-full"
            value={draft.bucket}
            onChange={(event) => change({ bucket: event.target.value })}
          />
        )}
      </Field>
      <Field label="Prefix" hint="A folder inside the bucket. Optional.">
        {(control) => (
          <input
            {...control}
            data-testid={IDS.prefix}
            className="field w-full"
            value={draft.prefix}
            onChange={(event) => change({ prefix: event.target.value })}
          />
        )}
      </Field>
      <Field
        label="Access key ID"
        hint="Leave both keys empty to use the server's own AWS credentials."
      >
        {(control) => (
          <input
            {...control}
            data-testid={IDS.accessKeyId}
            autoComplete="off"
            className="field w-full"
            value={draft.accessKeyId}
            onChange={(event) => change({ accessKeyId: event.target.value })}
          />
        )}
      </Field>
      <Field label="Secret key">
        {(control) => (
          <input
            {...control}
            data-testid={IDS.secretKey}
            type="password"
            autoComplete="new-password"
            className="field w-full"
            placeholder={
              hasSecretKey && draft.accessKeyId !== ''
                ? locked
                  ? 'Type it again'
                  : 'Saved. Type a new one to replace it'
                : undefined
            }
            value={draft.secretKey}
            onChange={(event) => change({ secretKey: event.target.value })}
          />
        )}
      </Field>
    </div>
  );
}
