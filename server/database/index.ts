/**
 * Database module entry point.
 *
 * The provider is chosen at runtime from `DATABASE_PROVIDER`. Only `json` is
 * implemented today. More providers can be added by writing an adapter for the
 * `DatabaseAdapter` interface and registering it here, without changing the
 * callers.
 */
import path from "node:path";
import { JsonFileDatabase } from "./adapters/json";
import type { DatabaseAdapter } from "./types";

export type AdapterFactory = (
  config: DatabaseConfig,
) => DatabaseAdapter | Promise<DatabaseAdapter>;

export interface DatabaseConfig {
  /** Provider name, for example "json". Defaults to `DATABASE_PROVIDER` or "json". */
  provider?: string;
  /** Folder for the JSON backend. Defaults to `DATABASE_JSON_DIR` or `<cwd>/data`. */
  jsonDir?: string;
}

export type { DatabaseAdapter, Document, DocumentPatch, ListOptions, NewDocument } from "./types";

/** Providers that are planned but not implemented yet. */
export const PLANNED_PROVIDERS = [
  "postgres",
  "sqlite",
  "mongodb",
] as const;

const factories = new Map<string, AdapterFactory>();

registerDatabaseAdapter(
  "json",
  (config) =>
    new JsonFileDatabase({
      directory:
        config.jsonDir ??
        process.env.DATABASE_JSON_DIR ??
        path.join(process.cwd(), "data"),
    }),
);

/** Add a backend. Call this once, at startup, before `createDatabase`. */
export function registerDatabaseAdapter(
  provider: string,
  factory: AdapterFactory,
): void {
  factories.set(provider.trim().toLowerCase(), factory);
}

/** Names of the backends that are ready to use. */
export function listDatabaseProviders(): string[] {
  return Array.from(factories.keys());
}

/** Build a new adapter for the configured provider. */
export async function createDatabase(
  config: DatabaseConfig = {},
): Promise<DatabaseAdapter> {
  const provider = (
    config.provider ??
    process.env.DATABASE_PROVIDER ??
    "json"
  )
    .trim()
    .toLowerCase();

  const factory = factories.get(provider);
  if (!factory) {
    if ((PLANNED_PROVIDERS as readonly string[]).includes(provider)) {
      throw new Error(
        `The "${provider}" database backend is not implemented yet. ` +
          `Use a supported provider (${listDatabaseProviders().join(", ")}) ` +
          `or register an adapter with registerDatabaseAdapter().`,
      );
    }
    throw new Error(
      `Unknown database provider "${provider}". ` +
        `Supported providers: ${listDatabaseProviders().join(", ")}.`,
    );
  }

  const database = await factory(config);
  await database.connect();
  return database;
}

let sharedDatabase: Promise<DatabaseAdapter> | null = null;

/** The shared adapter, created on first use. */
export function getDatabase(): Promise<DatabaseAdapter> {
  if (!sharedDatabase) {
    sharedDatabase = createDatabase().catch((error) => {
      sharedDatabase = null;
      throw error;
    });
  }
  return sharedDatabase;
}

/** Close the shared adapter and allow a new one to be created later. */
export async function closeDatabase(): Promise<void> {
  const pending = sharedDatabase;
  sharedDatabase = null;
  if (pending) {
    const database = await pending;
    await database.close();
  }
}
