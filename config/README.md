# App configuration

One file per topic. Edit a value, restart the server, done.

| File | Holds |
|------|-------|
| `branding.json` | App name, tagline and description used by the UI. |
| `database.json` | Storage backend (`json` today) and the data folder. |
| `server.json` | Port, host, upload size limit and allowed upload file types. |
| `features.json` | `maxUsers` (registration limit) and `fileUploads` (upload switch). |

Every value is read by the app. A value that is not used does not belong here.

`index.ts` loads the files, checks the values and exports them as `config`.
The folder is bundled into the server and the client, so the files do not need
to be copied to the server separately.

Bad values stop the app at startup with a message that names the file and the
field, for example `Invalid config/server.json: port: Number must be less than
or equal to 65535`.

## Environment overrides

These variables win over the files:

| Variable | Overrides |
|----------|-----------|
| `PORT` | `server.json` → `port` |
| `DATABASE_PROVIDER` | `database.json` → `provider` |
| `DATABASE_JSON_DIR` | `database.json` → `jsonDir` |

## Add a setting

1. Add the field to the matching JSON file.
2. Add the same field to its schema in `index.ts`.
3. Read it from `config` where it is used, in the same change.
