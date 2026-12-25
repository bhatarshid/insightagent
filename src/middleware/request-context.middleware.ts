import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export const REQUEST_ID_HEADER = "x-request-id";
const MAX_REQUEST_ID_LENGTH = 128;

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

function resolveRequestId(headerValue: string | string[] | undefined): string {
  const candidate = Array.isArray(headerValue) ? headerValue[0] : headerValue;

  if (
    typeof candidate === "string" &&
    candidate.trim().length > 0 &&
    candidate.trim().length <= MAX_REQUEST_ID_LENGTH
  ) {
    return candidate.trim();
  }

  return randomUUID();
}

export function requestContextMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const requestId = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
  req.requestId = requestId;
  res.setHeader(REQUEST_ID_HEADER, requestId);
  next();
}
