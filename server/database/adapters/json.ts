/**
 * Local JSON file backend.
 *
 * Each collection is one JSON array in its own file, for example
 * `data/users.json`. Files are written atomically (temporary file, then
 * rename) and writes to the same collection run one at a time.
 *
 * This backend is meant for development and small deployments. It keeps the
 * whole collection in memory, so use a real database for large data sets or
 * for more than one server process.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type {
  DatabaseAdapter,
  Document,
  DocumentPatch,
  ListOptions,
  NewDocument,
} from "../types";

export interface JsonAdapterOptions {
  /** Folder that holds the collection files. Defaults to `<cwd>/data`. */
  directory?: string;
  /** Write readable files with indentation. Defaults to true. */
  pretty?: boolean;
}

const COLLECTION_NAME = /^[A-Za-z0-9_-]+$/;

export class JsonFileDatabase implements DatabaseAdapter {
  readonly provider = "json";

  private readonly directory: string;
  private readonly pretty: boolean;
  private readonly cache = new Map<string, Document[]>();
  private readonly writeQueue = new Map<string, Promise<void>>();

  constructor(options: JsonAdapterOptions = {}) {
    this.directory = options.directory ?? path.join(process.cwd(), "data");
    this.pretty = options.pretty ?? true;
  }

  async connect(): Promise<void> {
    await fs.mkdir(this.directory, { recursive: true });
  }

  async close(): Promise<void> {
    await Promise.all(this.writeQueue.values());
    this.cache.clear();
    this.writeQueue.clear();
  }

  async list<T extends Document = Document>(
    collection: string,
    options: ListOptions = {},
  ): Promise<T[]> {
    const documents = await this.load(collection);
    let result = options.filter
      ? documents.filter((document) => options.filter!(document))
      : [...documents];

    if (options.sortBy) {
      const field = options.sortBy;
      const direction = options.sortDirection === "desc" ? -1 : 1;
      result.sort((a, b) => compareValues(a[field], b[field]) * direction);
    }

    const offset = options.offset ?? 0;
    const end =
      options.limit === undefined ? undefined : offset + Math.max(options.limit, 0);

    return result.slice(offset, end) as T[];
  }

  async get<T extends Document = Document>(
    collection: string,
    id: string,
  ): Promise<T | null> {
    const documents = await this.load(collection);
    const found = documents.find((document) => document.id === id);
    return (found as T | undefined) ?? null;
  }

  async insert<T extends Document = Document>(
    collection: string,
    document: NewDocument,
  ): Promise<T> {
    return this.enqueue(collection, async () => {
      const documents = await this.load(collection);
      const id =
        typeof document.id === "string" && document.id.length > 0
          ? document.id
          : randomUUID();

      if (documents.some((entry) => entry.id === id)) {
        throw new Error(
          `A document with id "${id}" already exists in "${collection}"`,
        );
      }

      const stored: Document = { ...document, id };
      documents.push(stored);
      await this.persist(collection, documents);
      return stored as T;
    });
  }

  async update<T extends Document = Document>(
    collection: string,
    id: string,
    patch: DocumentPatch,
  ): Promise<T | null> {
    return this.enqueue(collection, async () => {
      const documents = await this.load(collection);
      const index = documents.findIndex((document) => document.id === id);
      if (index === -1) return null;

      const { id: _ignored, ...fields } = patch;
      const updated: Document = { ...documents[index], ...fields, id };
      documents[index] = updated;
      await this.persist(collection, documents);
      return updated as T;
    });
  }

  async delete(collection: string, id: string): Promise<boolean> {
    return this.enqueue(collection, async () => {
      const documents = await this.load(collection);
      const index = documents.findIndex((document) => document.id === id);
      if (index === -1) return false;

      documents.splice(index, 1);
      await this.persist(collection, documents);
      return true;
    });
  }

  async count(
    collection: string,
    filter?: (document: Readonly<Document>) => boolean,
  ): Promise<number> {
    const documents = await this.load(collection);
    return filter ? documents.filter((document) => filter(document)).length : documents.length;
  }

  /** Read a collection into memory. A missing file is an empty collection. */
  private async load(collection: string): Promise<Document[]> {
    const cached = this.cache.get(collection);
    if (cached) return cached;

    const file = this.filePath(collection);
    let documents: Document[] = [];

    try {
      const raw = await fs.readFile(file, "utf8");
      if (raw.trim().length > 0) {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) {
          throw new Error(`Collection file "${file}" must contain a JSON array`);
        }
        documents = parsed as Document[];
      }
    } catch (error) {
      if (!isMissingFile(error)) throw error;
    }

    this.cache.set(collection, documents);
    return documents;
  }

  /** Write a collection to disk without leaving a half-written file behind. */
  private async persist(collection: string, documents: Document[]): Promise<void> {
    await fs.mkdir(this.directory, { recursive: true });

    const file = this.filePath(collection);
    const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
    const payload = this.pretty
      ? `${JSON.stringify(documents, null, 2)}\n`
      : JSON.stringify(documents);

    await fs.writeFile(temporary, payload, "utf8");
    try {
      await fs.rename(temporary, file);
    } catch (error) {
      await fs.rm(temporary, { force: true });
      throw error;
    }
  }

  /** Run mutations of one collection one at a time, in call order. */
  private enqueue<T>(collection: string, task: () => Promise<T>): Promise<T> {
    const previous = this.writeQueue.get(collection) ?? Promise.resolve();
    const run = previous.then(task, task);
    this.writeQueue.set(
      collection,
      run.then(
        () => undefined,
        () => undefined,
      ),
    );
    return run;
  }

  private filePath(collection: string): string {
    if (!COLLECTION_NAME.test(collection)) {
      throw new Error(
        `Invalid collection name "${collection}". Use letters, numbers, "_" or "-".`,
      );
    }
    return path.join(this.directory, `${collection}.json`);
  }
}

function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === undefined || a === null) return 1;
  if (b === undefined || b === null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

function isMissingFile(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as NodeJS.ErrnoException).code === "ENOENT"
  );
}
