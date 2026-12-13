# Database module

The server reaches storage through one interface, `DatabaseAdapter`
(`types.ts`). Each backend is a small adapter behind that interface. This keeps
app code free of database details and makes a backend change a config change.

## Current support

| Provider | Status | Notes |
|----------|--------|-------|
| `json` | Ready | Local JSON files, one file per collection, in `data/` by default. |
| `postgres` | Planned | The app's current schema and `server/storage.ts` still use PostgreSQL directly. |
| `sqlite` | Planned | Local single-file database, good for Termux and small hosts. |
| `mongodb` | Planned | Document database, fits the adapter interface well. |

The JSON backend stores the whole collection in memory, writes atomically
(temporary file, then rename) and runs writes to one collection one at a time.
It is meant for development and small deployments, not for large data sets or
more than one server process.

## Configuration

| Variable | Default | Meaning |
|----------|---------|---------|
| `DATABASE_PROVIDER` | `json` | Backend to use. |
| `DATABASE_JSON_DIR` | `./data` | Folder for JSON collection files. |

## Use

```ts
import { getDatabase } from "./database";

const database = await getDatabase();

const user = await database.insert("users", { username: "ada" });
await database.update("users", user.id, { bio: "Hello" });
const found = await database.get("users", user.id);
const admins = await database.list("users", {
  filter: (doc) => doc.role === "admin",
  sortBy: "username",
  limit: 20,
});
await database.delete("users", user.id);
```

`getDatabase()` creates the adapter once and reuses it. Call `closeDatabase()`
on shutdown to flush pending writes.

## Add a new backend

1. Create `adapters/<name>.ts` with a class that implements `DatabaseAdapter`.
   - `connect` and `close` open and release the connection.
   - `list`, `get`, `insert`, `update`, `delete` and `count` do the CRUD work.
   - `insert` generates an id when the document has none.
   - `update` and `delete` return `null` or `false` for an unknown id.
2. Register it in `index.ts` with `registerDatabaseAdapter("<name>", factory)`.
3. Read its settings from `DatabaseConfig` and environment variables.
4. Remove the name from `PLANNED_PROVIDERS` once it works.

Callers keep importing `getDatabase()` and do not change.

## Notes for future expansion

- Keep adapters free of Express and route code. They only store and load data.
- Add one adapter at a time and keep each one covered by the shared contract.
- Filtering uses a predicate, so every adapter must apply the same rules.
- The current app schema and `server/storage.ts` are tied to PostgreSQL. Moving
  the app to this module means implementing `IStorage` on top of
  `DatabaseAdapter`, then switching `server/storage.ts` to it.
- Large data sets need real queries. A future adapter should translate
  `ListOptions` into the backend's own query language instead of loading all
  documents.
