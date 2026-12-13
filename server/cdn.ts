import express, { type Request, type Response } from "express";
import multer from "multer";
import path from "path";
import {
  constants,
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  unlinkSync,
  promises as fs,
} from "fs";
import { createHash, randomUUID } from "crypto";
import type { Server } from "http";
import { config } from "../config";

/**
 * The asset CDN.
 *
 * The app hosts it, so no outside service is needed. Every file is stored under
 * its SHA-256 content hash, which gives three CDN properties:
 *
 * - A URL always points at the same bytes, so it can live in caches for a year.
 * - The same file sent twice is stored once.
 * - No request can choose a path: the hash and the name are checked.
 *
 * URLs follow the pattern Discord uses:
 *   /cdn/attachments/{hash}/{filename}   e.g. /cdn/attachments/9f2c1d4b7a8e0c53/notes.pdf
 *   /cdn/avatars/{userId}/{hash}.{ext}   e.g. /cdn/avatars/u_12/4c8a90dd1e6b7f23.png
 *
 * Set `cdn.json` → `port` to serve the same files from a second port. Then put
 * nginx or a public proxy in front of that port and set `publicBaseUrl` to the
 * public name, for example `https://cdn.example.com`.
 */

/**
 * Files sit in the data folder, next to the database, so one backup or one
 * persistent disk keeps both. A restart keeps the files.
 */
export const uploadsDir = path.join(config.database.jsonDir, "uploads");

function prepareUploadsDir(): void {
  mkdirSync(uploadsDir, { recursive: true });

  // Remove half-written uploads from an interrupted request.
  for (const entry of readdirSync(uploadsDir)) {
    if (entry.endsWith(".tmp")) unlinkSync(path.join(uploadsDir, entry));
  }

  // Older versions kept files next to the app: copy them in once.
  const legacy = path.join(process.cwd(), "uploads");
  if (path.resolve(legacy) === path.resolve(uploadsDir) || !existsSync(legacy)) {
    return;
  }
  for (const entry of readdirSync(legacy)) {
    const from = path.join(legacy, entry);
    if (entry.endsWith(".tmp") || !statSync(from).isFile()) continue;
    try {
      copyFileSync(from, path.join(uploadsDir, entry), constants.COPYFILE_EXCL);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        console.error(`Could not copy ${entry} to the uploads folder:`, error);
      }
    }
  }
}

prepareUploadsDir();

const HASH_ID = /^[0-9a-f]{16}$/;
const AVATAR_FILE = /^[0-9a-f]{16}\.[a-z0-9]{1,10}$/;

// Types that may open in the browser. All other types download.
const INLINE_EXT = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".mp4",
  ".mp3",
  ".pdf",
  ".txt",
]);

export function newAssetId(): string {
  return randomUUID().replace(/-/g, "").slice(0, 16);
}

/** Keeps a readable file name, with no path parts and no control characters. */
export function safeFileName(original: string): string {
  const base = path
    .basename(original)
    .normalize("NFKD")
    .replace(/[^\w.\- \u00C0-\uFFFF]+/g, "_")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+/, "")
    .trim()
    .slice(0, 80);
  return base || "file";
}

function fileFilter(_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) {
  const allowed = new RegExp(config.server.allowedUploadTypes.join("|"), "i");
  const ext = path.extname(file.originalname).toLowerCase().replace(".", "");
  if (allowed.test(ext)) cb(null, true);
  else cb(new Error("File type not allowed"));
}

const limits = { fileSize: config.server.maxUploadMb * 1024 * 1024 };

// Multer writes a temporary name. finalizeUpload() then renames to the hash.
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, _file, cb) => cb(null, `${newAssetId()}.tmp`),
  }),
  limits,
  fileFilter,
});

export const attachmentUpload = upload;
export const avatarUpload = upload;

function hashOf(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(filePath)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex").slice(0, 16)))
      .on("error", reject);
  });
}

/**
 * Moves an upload to its content-hash name. Returns the file name on disk.
 * The same bytes under the same name are stored once.
 */
export async function finalizeUpload(
  file: Express.Multer.File,
  kind: "attachment" | "avatar",
): Promise<string> {
  const id = await hashOf(file.path);
  const ext = path.extname(file.originalname).toLowerCase();
  const name =
    kind === "avatar" ? `${id}${ext}` : `${id}-${safeFileName(file.originalname)}`;
  const target = path.join(uploadsDir, name);

  if (existsSync(target)) {
    await fs.unlink(file.path);
    return name;
  }
  await fs.rename(file.path, target);
  return name;
}

/*
 * Links are stored relative, so the database stays valid if the public host
 * changes. The client asks /api/config for the CDN base URL and adds it.
 */
export function attachmentUrl(filename: string): string {
  const id = filename.slice(0, 16);
  const name = filename.slice(17);
  return `/cdn/attachments/${id}/${encodeURIComponent(name)}`;
}

export function avatarUrl(userId: string, filename: string): string {
  return `/cdn/avatars/${encodeURIComponent(userId)}/${encodeURIComponent(filename)}`;
}

function sendAsset(res: Response, filename: string) {
  const abs = path.join(uploadsDir, filename);
  const ext = path.extname(filename).toLowerCase();

  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  // Files may be shown in embeds and fetched by other sites.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader(
    "Access-Control-Expose-Headers",
    "ETag, Content-Length, Content-Range, Content-Disposition",
  );

  if (!INLINE_EXT.has(ext)) {
    // Downloads keep the name the user gave the file, without the hash.
    const downloadName = filename.replace(/^[0-9a-f]{16}-/, "");
    const ascii = downloadName
      .replace(/[^\x20-\x7e]/g, "_")
      .replace(/["\\]/g, "_");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
    );
  }

  res.sendFile(abs, { dotfiles: "deny", etag: true, lastModified: true }, (err) => {
    if (err && !res.headersSent) {
      res.status(404).send("Asset not found");
    }
  });
}

/** Express router mounted at /cdn. It also answers on the optional CDN port. */
export function cdnRouter(): express.Router {
  const router = express.Router();

  router.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.setHeader(
      "Access-Control-Expose-Headers",
      "ETag, Content-Length, Content-Range, Content-Disposition",
    );
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  router.get("/attachments/:assetId/:name", (req, res) => {
    const { assetId, name } = req.params;
    if (!HASH_ID.test(assetId) || path.basename(name) !== name) {
      return res.status(404).send("Asset not found");
    }
    const filename = `${assetId}-${name}`;
    if (!existsSync(path.join(uploadsDir, filename))) {
      return res.status(404).send("Asset not found");
    }
    sendAsset(res, filename);
  });

  router.get("/avatars/:userId/:file", (req, res) => {
    const { file } = req.params;
    if (!AVATAR_FILE.test(file)) {
      return res.status(404).send("Asset not found");
    }
    if (!existsSync(path.join(uploadsDir, file))) {
      return res.status(404).send("Asset not found");
    }
    sendAsset(res, file);
  });

  // Links from before the CDN keep working, with the same cache rules.
  router.get("/legacy/:name", (req, res) => {
    const { name } = req.params;
    if (path.basename(name) !== name) {
      return res.status(404).send("Asset not found");
    }
    if (!existsSync(path.join(uploadsDir, name))) {
      return res.status(404).send("Asset not found");
    }
    sendAsset(res, name);
  });

  return router;
}

/**
 * Starts a second HTTP listener that serves only the CDN, for a proxy or a
 * public name of its own. Returns null when `cdn.json` → `port` is not set.
 */
export function startCdnServer(): Server | null {
  if (!config.cdn.port) return null;

  const app = express();
  app.disable("x-powered-by");
  app.use("/cdn", cdnRouter());
  app.get("/healthz", (_req, res) => res.json({ ok: true }));
  app.use((_req, res) => res.status(404).send("Asset not found"));

  return app.listen(config.cdn.port, config.server.host, () => {
    console.log(`CDN serving on port ${config.cdn.port}`);
  });
}
