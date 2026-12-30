import type { NextFunction, Request, Response } from "express";
import { z, ZodError } from "zod";

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

export const ok = (res: Response, data: unknown, status = 200) => res.status(status).json({ status: "ok", data });

export const parse = <T extends z.ZodType>(schema: T, input: unknown): z.output<T> => schema.parse(input);

/** Turns a duplicate-key failure into a message people understand. */
export async function unique<T>(message: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") throw new HttpError(409, message);
    throw err;
  }
}

export function errorHandler(err: Error & { code?: string; type?: string }, _req: Request, res: Response, _next: NextFunction) {
  let status = 500;
  let message = "Something went wrong";
  if (err instanceof HttpError) [status, message] = [err.status, err.message];
  else if (err instanceof ZodError) [status, message] = [422, err.issues.map((i) => i.message).join(", ")];
  else if (err.name === "MulterError") [status, message] = [400, err.code === "LIMIT_FILE_SIZE" ? "File is too large" : "Invalid upload"];
  else if (err.type === "entity.parse.failed") [status, message] = [400, "Malformed request body"];
  else console.error(err);
  res.status(status).json({ status: "error", error: { name: err.name, message, code: err.code } });
}
