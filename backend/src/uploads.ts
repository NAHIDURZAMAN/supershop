import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { open, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import multer from "multer";
import { HttpError } from "./http.js";

export const uploadsDir = process.env.UPLOADS_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../uploads");
mkdirSync(uploadsDir, { recursive: true });

const TYPES: Record<string, { ext: string; magic: string }> = {
  "image/png": { ext: ".png", magic: "89504e470d0a1a0a" },
  "image/jpeg": { ext: ".jpg", magic: "ffd8ff" },
  "image/gif": { ext: ".gif", magic: "47494638" },
  "image/webp": { ext: ".webp", magic: "52494646" },
};

/** One picture in the "image" field. No SVG: it could carry script. */
export const uploadImage = multer({
  storage: multer.diskStorage({
    destination: uploadsDir,
    filename: (_req, file, cb) => cb(null, randomUUID() + (TYPES[file.mimetype]?.ext ?? "")),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype in TYPES),
}).single("image");

export const removeUpload = (url: string | null) => (url ? unlink(path.join(uploadsDir, path.basename(url))).catch(() => undefined) : undefined);

/** Checks the bytes of an uploaded picture and returns its address; a bad file is removed. */
export async function acceptImage(file: Express.Multer.File | undefined) {
  if (file) {
    const handle = await open(file.path, "r");
    const { buffer } = await handle.read(Buffer.alloc(12), 0, 12, 0).finally(() => handle.close());
    if (buffer.toString("hex").startsWith(TYPES[file.mimetype].magic)) return `/uploads/${file.filename}`;
    await unlink(file.path).catch(() => undefined);
  }
  throw new HttpError(400, "Choose a PNG, JPG, WebP or GIF image (max 5 MB)");
}
