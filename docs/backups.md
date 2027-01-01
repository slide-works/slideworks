# Backups

SlideWorks can back itself up on a schedule. Each run writes one encrypted file to an S3 bucket or to a folder. This page covers what is in it, how to set it up and how to restore it on a new server.

The schedule, destination and passphrase are set on the admin **Backups** page. There is no restore button: you restore from the command line, with the commands under [Restore](#restore).

## What is in a backup

| Data | In the backup? |
|---|---|
| The database (SQLite or Postgres) | Yes |
| Sign-in keys | Yes. With SQLite they are the `slide-works-keys` folder beside the database. With Postgres they are rows in the database. |
| Uploaded files in the data folder | Yes: everything under `images/`, `templates/`, `avatars/` and `page-files/` |
| Uploaded files in a Postgres blob database of their own | Yes, the same four folders |
| Uploaded files in the app's own Postgres database | Yes, as part of the database |
| Uploaded files in S3 | **No.** See [Files in S3](#files-in-s3). |
| Environment variables, `.env` and the compose file | **No.** Keep a copy somewhere else. |
| Previews, picture drafts, drawn pictures and half-finished uploads | No |
| Logs, translation models, live-talk state in Redis | No |

A file in the data folder that can't be read doesn't stop the run. The log names it, and the page says how many files were missing. A symbolic link, or a file with a name the file store refuses, is left out and logged. If a folder can't be listed at all, the run fails.

### Files in S3

When `SLIDEWORKS_BLOB_S3_CONNECTION` is set, uploaded files are not copied. Protect that bucket itself:

- Turn on versioning.
- Keep old versions for at least as long as your oldest backup.
- Add no lifecycle rule that expires objects under `images/`, `templates/`, `avatars/` or `page-files/` (below your `prefix`, if you set one).

## Set it up

1. Sign in as an admin and open **Backups** in the admin pages (`/admin/backups`).
2. Choose **S3 bucket** or **Folder** and fill in the destination.
3. Press **Test connection**. It writes, reads and deletes a small file.
4. Set the schedule and how many backups to keep. The schedule is a cron expression in UTC. The page starts with every day at 02:00 and the last 14.
5. Type a passphrase of 12 to 256 characters, twice. Keep it somewhere other than this server. Without it nobody can open a backup.
6. Press **Save**, then **Back up now**, and check that the run says done.

Older backups are deleted after each new one, so that only the number you chose is left. If you change the passphrase, the backups made before still need the old one.

An admin's agent can check the state with the `backup_status` tool and start a run with `run_backup`. It can't change the settings.

One backup runs at a time. A destination that stops answering during a run can hold that run until SlideWorks is restarted, and no other backup starts until then.

If SlideWorks can't read the saved passphrase because its sign-in keys changed, the page says **Secrets needed** and no backup runs until you type the passphrase (and the S3 secret key) again.

### An S3 bucket

Use a bucket or prefix that only the backups use, not the one uploaded files are in. The bucket must exist. A prefix is a folder inside it, such as `slideworks/`. Leave both keys empty to use the server's own AWS credentials (an IAM role, environment variables or a profile).

The key needs these permissions:

| Permission | Why |
|---|---|
| `s3:PutObject` | Upload backups, in parts above 64 MiB |
| `s3:GetObject` | Read the test file back, and check that a backup is there |
| `s3:DeleteObject` | Remove the test file and old backups |
| `s3:ListBucket` | List backups |
| `s3:AbortMultipartUpload` | Clean up an upload that failed part-way |

With Amazon S3, this policy limits the key to one prefix. Replace `example-backups` and `slideworks/`. With no prefix, use `*` in both places.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject", "s3:AbortMultipartUpload"],
      "Resource": "arn:aws:s3:::example-backups/slideworks/*"
    },
    {
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::example-backups",
      "Condition": { "StringLike": { "s3:prefix": "slideworks/*" } }
    }
  ]
}
```

Add a lifecycle rule to the backup bucket that removes unfinished multipart uploads. A server that dies during an upload leaves parts behind, and they cost money.

For an S3-compatible server, choose **Another S3 service** and give its address and signing region (often `us-east-1`).

### A folder

A folder is only worth it on another disk or another machine, such as a mounted share. The app runs in a container as user `1654`, so mount the share into it and make one folder inside the share for the backups. Add the mount under the `slide-works` service's `volumes`:

```yaml
      - /mnt/share:/backups
```

```sh
sudo mkdir /mnt/share/slideworks
sudo chown 1654:1654 /mnt/share/slideworks
docker compose up -d
```

On the page, the folder is then `/backups/slideworks`. Use a folder inside the share, not the mount point: when the share isn't mounted, the folder is missing and the run fails, where the empty mount point would have taken the backup onto the local disk. SlideWorks never creates the folder itself. Only SlideWorks should be able to write there.

### Disk space during a run

A run builds its file before it uploads it, in the folder `SLIDEWORKS_BACKUP_TEMP` names. Unset, that is `/tmp` inside the container.

- When the backup holds files (SQLite always, and Postgres with files in the data folder or in a blob database of their own), leave room for two copies of the database plus all uploaded files.
- On Postgres with files in the app's database or in S3, leave room for one compressed dump.

To use another disk, mount a folder that user `1654` can write and set `SLIDEWORKS_BACKUP_TEMP` to its path in the container.

### Postgres connections

Connect SlideWorks to Postgres directly. A transaction pooler breaks the lock that keeps two backups from running at once. PgBouncer works only in session mode with `options` in `ignore_startup_parameters`.

The copy is made by `pg_dump` 18, which is in the image, so the server must be version 18 or older. It understands these connection-string settings: `Host` (one host), `Port`, `Database`, `Username`, `Password`, `SSL Mode`, `Root Certificate`, `SSL Certificate`, `SSL Key` and `Gss Encryption Mode`. Pool sizes, timeouts, `Application Name`, `Include Error Detail` and `Search Path` are fine too. A run fails on other settings, such as `Keepalive` or `Options`, and names the one it refused. `SLIDEWORKS_BACKUP_PG_DUMP` points at a different `pg_dump`.

## Restore

This gets you from a backup to a running SlideWorks on a new server. The commands assume Docker Compose and a clone of the repo. Run them in an empty folder outside the clone, so that the downloaded and decrypted files don't end up in the repo or the image:

```sh
export COMPOSE_FILE="$HOME/slideworks/src/docker-compose.yml"   # where your clone is
mkdir -p "$HOME/slideworks-restore" && cd "$HOME/slideworks-restore"
```

### What you need

| You need | Without it |
|---|---|
| The passphrase that encrypted the backup | Nothing in it can be read. Nobody can recover it for you. |
| Read access to the bucket or folder | There is nothing to restore. |
| A SlideWorks image of the version that made the backup, or newer | You can't decrypt or restore. |
| The environment variables and compose file | They aren't in the backup. Set SlideWorks up again by hand, as in [self-hosting.md](self-hosting.md). |
| Postgres: a server of the same version as the old one, or newer | The dump may not restore. |
| A new, empty prefix, bucket or folder for later backups | The restored server would delete the old server's backups (step 8). |

**Trying a restore while the real server still runs?** The restored database holds the live server's destination, passphrase and list of backups. Switch the schedule off as shown in step 5 and don't press **Back up now** until you have set a new destination: a run from the copy counts the live backups as its own and deletes the oldest. Don't give the copy the live `SLIDEWORKS_BLOB_S3_CONNECTION` either. Restoring and using the copy would write into the live files. Use a copy of that bucket.

### 1. Set up, but don't start

Clone the repo on the new server and write `src/.env` as before. If you keep files in a blob store, add its `SLIDEWORKS_BLOB_*` setting to the `slide-works` service's `environment`, as on the old server. Then build the image and create the container and its volume without starting it:

```sh
docker compose up --no-start
```

Nothing may write to the database or the files while you restore. On a server that is already running, use `docker compose stop slide-works`.

### 2. Download the backups

For S3, with your bucket and prefix. An S3-compatible server also needs `--endpoint-url`:

```sh
aws s3 sync s3://example-backups/slideworks/ backup/
```

For a folder, mount the share and copy from it. The files there belong to user `1654`, hence `sudo`:

```sh
mkdir -p backup
sudo cp -r /mnt/share/slideworks/. backup/
sudo chown -R "$(id -u):$(id -g)" backup
```

Let the container read what you downloaded:

```sh
chmod -R u=rwX,go=rX backup
ls backup/database
```

A name looks like `slideworks-20270105T020000Z-1a2b3c4d-g2.tar.slbk`. The time is UTC, so the last name is the newest. `g2` means the second passphrase you set: use the one that was current then. If a downloaded file turns out to be damaged, delete it and download it again.

The ending before `.slbk` tells you what it is:

| Ending | Made by | Holds |
|---|---|---|
| `.tar` | SQLite, or Postgres with files in the data folder or a blob database of their own | The database, any uploaded files, and with SQLite the sign-in keys |
| `.dump` | Postgres with files in the app's database or in S3 | The database |

### 3. Decrypt it

Type the passphrase without putting it in your shell history:

```sh
read -rs SLIDEWORKS_BACKUP_PASSPHRASE && export SLIDEWORKS_BACKUP_PASSPHRASE
mkdir -p restore
```

Replace the file name with yours. For a `.tar`:

```sh
docker compose run --rm --no-deps --user "$(id -u):$(id -g)" -v "$PWD:/work" -e SLIDEWORKS_BACKUP_PASSPHRASE slide-works \
  decrypt-backup --in /work/backup/database/slideworks-20270105T020000Z-1a2b3c4d-g2.tar.slbk --out /work/restore/backup.tar
tar -xf restore/backup.tar -C restore
```

`tar` may warn `Ignoring unknown extended header keyword 'BACKUP.contentType'`. That is expected.

For a `.dump`:

```sh
docker compose run --rm --no-deps --user "$(id -u):$(id -g)" -v "$PWD:/work" -e SLIDEWORKS_BACKUP_PASSPHRASE slide-works \
  decrypt-backup --in /work/backup/database/slideworks-20270105T020000Z-1a2b3c4d-g2.dump.slbk --out /work/restore/database.dump
```

The command exits with 0 when it worked, 1 for a wrong passphrase or a damaged file (the two look the same) and 2 when the command itself is wrong. It never overwrites a file.

You now have `restore/database.sqlite` or `restore/database.dump`, and for SQLite `restore/folders/slide-works-keys/`. Ignore `restore/files/`: step 6 puts the files back.

### 4. Check what you have (SQLite)

```sh
docker run --rm -v "$PWD/restore:/restore" alpine sh -c \
  "apk add --no-cache sqlite >/dev/null && sqlite3 /restore/database.sqlite 'PRAGMA integrity_check'"
```

It prints `ok`.

### 5. Restore the database with the schedule off

Switch the schedule off before SlideWorks starts. Otherwise it makes up a missed backup within seconds, into the old destination.

**SQLite.** Switch it off in the copy:

```sh
docker run --rm -v "$PWD/restore:/restore" alpine sh -c \
  "apk add --no-cache sqlite >/dev/null && sqlite3 /restore/database.sqlite 'UPDATE BackupSettings SET Enabled = 0'"
```

Then put the database and the sign-in keys in the data volume, owned by the app's user. Anything already there is moved to `/data/before-restore`, including an old `-wal` file, which SQLite would otherwise replay into the restored database:

```sh
docker compose run --rm --no-deps --user root --entrypoint sh -v "$PWD/restore:/restore:ro" slide-works -c '
  set -e
  mkdir /data/before-restore
  for f in /data/slide-works.db /data/slide-works.db-wal /data/slide-works.db-shm /data/slide-works-keys; do
    if [ -e "$f" ]; then mv "$f" /data/before-restore/; fi
  done
  cp /restore/database.sqlite /data/slide-works.db
  cp -r /restore/folders/slide-works-keys /data/
  chown -R 1654:1654 /data/slide-works.db /data/slide-works-keys
'
```

If `mkdir` says the folder exists, you did this step before. Use another folder name, so you don't overwrite what you moved the first time.

**Postgres.** Restore into a new, empty database, as the user SlideWorks connects with. Set `PGHOST`, `PGUSER` and `PGPASSWORD` for the new server and export them. If the server runs on this machine, add `--network host` to each command and use `PGHOST=localhost`.

```sh
docker run --rm -e PGHOST -e PGUSER -e PGPASSWORD postgres:18 createdb slideworks
docker run --rm -e PGHOST -e PGUSER -e PGPASSWORD -v "$PWD/restore:/restore:ro" postgres:18 \
  pg_restore --no-owner --no-privileges --exit-on-error -d slideworks /restore/database.dump
docker run --rm -e PGHOST -e PGUSER -e PGPASSWORD postgres:18 \
  psql -d slideworks -c 'UPDATE "BackupSettings" SET "Enabled" = false'
```

The last command prints `UPDATE 1`. Point `SLIDEWORKS_DB_CONNECTION` at this database. The sign-in keys are in it.

### 6. Restore the files

Skip this if the files are in S3, or in the app's Postgres database (you restored them in step 5).

If they are in a blob database of their own, create that database first, empty (`createdb`, as above). `restore-blobs` creates its table.

Give `restore-blobs` the archive you used in step 3, still encrypted. It puts the files into the store your settings choose:

```sh
docker compose run --rm --no-deps --user 1654:1654 -v "$PWD:/work" -e SLIDEWORKS_BACKUP_PASSPHRASE slide-works \
  restore-blobs --in /work/backup/database/slideworks-20270105T020000Z-1a2b3c4d-g2.tar.slbk
```

The first line says where it is writing, such as `Restoring into the blob store: File (/data)`. Check it before you trust the rest. It ends like this:

```
Restoring into the blob store: File (/data)
Restored 120, skipped 0 (already in the store; not checked for being older), failed 0.
The database and any folders in the archive were not restored: decrypt-backup gives them as a .tar file.
```

It skips files that are in the store already. `--overwrite` replaces them. The exit code is 0 when everything was restored, 1 for a wrong passphrase, a damaged file or a store error, and 2 for a wrong command. After a failure, fix what is printed and run the same command again.

### 7. Start and check

```sh
docker compose up -d
curl -fsS http://localhost:8080/health
```

Sign in and open a few decks with images. On the **Backups** page the schedule is off. The run that made your backup was still going when the database was copied, so it shows as failed, with "The backup stopped before it finished." If the page says **Secrets needed**, type the passphrase and secret key again.

### 8. Move backups to a new place

Do this after every restore.

1. On the **Backups** page, set a new, empty prefix, bucket or folder. It must not be inside the old one. After `slideworks/`, use something like `second-slideworks/`, not `slideworks/new/`, and not `slideworks-2/` either, which deleting `slideworks` without the slash also takes. If the S3 key is limited to a prefix, allow the new one first.
2. Switch the schedule on, save and press **Back up now**.
3. Wait until the run says done.
4. Keep the old place until you are sure you have everything back. Then delete it by hand: SlideWorks no longer prunes it, and it still holds the backup you restored from.

Last, remove the unencrypted copy of your data:

```sh
unset SLIDEWORKS_BACKUP_PASSPHRASE
rm -r restore
```
