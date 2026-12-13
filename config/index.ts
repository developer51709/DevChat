/**
 * App configuration.
 *
 * The values live in the JSON files next to this file, one file per topic, so
 * each part is easy to find and change:
 *
 * - `branding.json`  app name, tagline, description
 * - `database.json`  storage backend and data folder
 * - `server.json`    port, host, upload limits
 * - `cdn.json`       asset CDN port and public base URL
 * - `features.json`  feature switches and limits
 *
 * The files are imported, so they end up in the server bundle and in the
 * client build. A bad value stops the app at startup with a clear message.
 *
 * Environment variables win over the files: `PORT`, `DATABASE_PROVIDER`,
 * `DATABASE_JSON_DIR`, `CDN_PORT` and `CDN_BASE_URL`.
 */
import path from "node:path";
import { z } from "zod";
import branding from "./branding.json";
import database from "./database.json";
import features from "./features.json";
import server from "./server.json";
import cdn from "./cdn.json";

const brandingSchema = z.object({
  appName: z.string().min(1),
  tagline: z.string().min(1),
  description: z.string().min(1),
});

const databaseSchema = z.object({
  provider: z.string().min(1),
  jsonDir: z.string().min(1),
});

const serverSchema = z.object({
  port: z.number().int().min(1).max(65535),
  host: z.string().min(1),
  maxUploadMb: z.number().positive(),
  allowedUploadTypes: z.array(z.string().min(1)).min(1),
});

const cdnSchema = z.object({
  port: z.number().int().min(1).max(65535).nullable(),
  publicBaseUrl: z.string(),
});

const featuresSchema = z.object({
  maxUsers: z.number().int().positive(),
  fileUploads: z.boolean(),
});

function readConfig<T>(name: string, schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "value"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid config/${name}.json: ${details}`);
  }
  return result.data;
}

const parsedServer = readConfig("server", serverSchema, server);
const parsedDatabase = readConfig("database", databaseSchema, database);
const parsedCdn = readConfig("cdn", cdnSchema, cdn);

const environmentPort = Number(process.env.PORT);
const port =
  Number.isInteger(environmentPort) && environmentPort > 0
    ? environmentPort
    : parsedServer.port;

const environmentCdnPort = Number(process.env.CDN_PORT);
const cdnPort =
  Number.isInteger(environmentCdnPort) && environmentCdnPort > 0
    ? environmentCdnPort
    : parsedCdn.port;

export const config = {
  branding: readConfig("branding", brandingSchema, branding),
  features: readConfig("features", featuresSchema, features),
  server: { ...parsedServer, port },
  cdn: {
    port: cdnPort,
    publicBaseUrl: process.env.CDN_BASE_URL ?? parsedCdn.publicBaseUrl,
  },
  database: {
    ...parsedDatabase,
    provider: process.env.DATABASE_PROVIDER ?? parsedDatabase.provider,
    jsonDir: path.resolve(
      process.cwd(),
      process.env.DATABASE_JSON_DIR ?? parsedDatabase.jsonDir,
    ),
  },
};

export type AppConfig = typeof config;
