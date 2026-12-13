# Data Recovery

Data is stored by the database module. The default backend is local JSON files
in the `data/` folder.

## Backup

Copy the `data/` folder:

```bash
cp -r data data-backup
```

## Restore

Stop the server, then put the files back:

```bash
cp -r data-backup/. data/
```

Each collection is one file, for example `data/users.json` and
`data/messages.json`. A missing file is treated as an empty collection, so the
app starts with a new, empty database.

If a file is damaged, the server stops with an error that names the file. Fix
the JSON or replace that one file from a backup.

# Password Recovery
Currently, password recovery is not implemented via email. Please contact an administrator to reset your password manually in the `data/users.json` file.
