# App configuration

One file per topic. Edit a value, restart the server, done.

| File | Holds |
|------|-------|
| `branding.json` | App name, tagline and description used by the UI. |
| `database.json` | Storage backend (`json` today) and the data folder. |

The data folder also holds `uploads/`, so the database and the files stay
together and survive a restart. Keep that folder on a persistent disk in
deployment. Files from an older `uploads/` folder next to the app are copied in
at startup.
| `server.json` | Port, host, upload size limit and allowed upload file types. |
| `cdn.json` | Asset CDN port and public base URL. |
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
| `CDN_PORT` | `cdn.json` → `port` |
| `CDN_BASE_URL` | `cdn.json` → `publicBaseUrl` |

## Asset CDN

Uploads and profile pictures are served from `/cdn/…` on the app port by
default. To give the files their own origin, set `cdn.json`:

```json
{ "port": 5001, "publicBaseUrl": "https://cdn.example.com" }
```

- `port` starts a second listener that serves only the CDN and `/healthz`.
- `publicBaseUrl` is the public name of that listener. The server writes it
  into the page, so the browser loads files from that host. Leave it empty to
  use the app host.

Stored links stay relative (`/cdn/…`), so changing the public name does not
need a database change.

Every file is stored under its SHA-256 hash, so a link never changes, the same
file is stored once, and files can be cached for a year.


## Add a setting

1. Add the field to the matching JSON file.
2. Add the same field to its schema in `index.ts`.
3. Read it from `config` where it is used, in the same change.
