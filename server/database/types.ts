/**
 * Shared contracts for the database module.
 *
 * Every storage backend (JSON files, MongoDB, PostgreSQL, SQLite, ...)
 * implements `DatabaseAdapter`. The rest of the server talks only to this
 * interface, so a backend can be added or swapped without changing app code.
 */

/** A stored record. Every document has a string id. */
export interface Document {
  id: string;
  [field: string]: unknown;
}

/** Data accepted by `insert`. The id is optional and generated when missing. */
export type NewDocument = Record<string, unknown> & { id?: string };

/** Field-level changes accepted by `update`. The id cannot be changed. */
export type DocumentPatch = Record<string, unknown>;

export interface ListOptions {
  /** Keep only the documents for which this returns true. */
  filter?: (document: Readonly<Document>) => boolean;
  /** Field used to sort the results. */
  sortBy?: string;
  sortDirection?: "asc" | "desc";
  limit?: number;
  offset?: number;
}

export interface DatabaseAdapter {
  /** Name of the backend, for example "json". */
  readonly provider: string;

  /** Prepare the backend (create folders, open a connection, ...). */
  connect(): Promise<void>;

  /** Flush pending work and release resources. */
  close(): Promise<void>;

  /** Read all documents of a collection that match the options. */
  list<T extends Document = Document>(
    collection: string,
    options?: ListOptions,
  ): Promise<T[]>;

  /** Read one document by id, or null when it does not exist. */
  get<T extends Document = Document>(
    collection: string,
    id: string,
  ): Promise<T | null>;

  /** Add a document. Throws when the id is already used. */
  insert<T extends Document = Document>(
    collection: string,
    document: NewDocument,
  ): Promise<T>;

  /** Change some fields of a document. Returns null when the id is unknown. */
  update<T extends Document = Document>(
    collection: string,
    id: string,
    patch: DocumentPatch,
  ): Promise<T | null>;

  /** Remove a document. Returns false when the id is unknown. */
  delete(collection: string, id: string): Promise<boolean>;

  /** Number of documents in a collection, after the optional filter. */
  count(
    collection: string,
    filter?: (document: Readonly<Document>) => boolean,
  ): Promise<number>;
}
