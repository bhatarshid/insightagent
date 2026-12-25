import type { NextFunction, Request, Response } from "express";
import type { Logger } from "pino";
import { AppError, NotFoundError } from "../common/errors/app-error.js";

export interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
    requestId?: string;
  };
}

interface JsonSyntaxError extends SyntaxError {
  status?: number;
  type?: string;
}

function isMalformedJsonError(err: unknown): err is JsonSyntaxError {
  return (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as JsonSyntaxError).status === 400
  );
}

export function notFoundHandler(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  next(new NotFoundError(`Route ${req.method} ${req.originalUrl} not found`));
}

export function createErrorHandler(logger: Logger) {
  return function errorHandler(
    err: unknown,
    req: Request,
    res: Response<ErrorResponseBody>,
    _next: NextFunction
  ): void {
    const requestId = req.requestId;

    if (err instanceof AppError) {
      if (err.statusCode >= 500) {
        logger.error({ err, requestId }, err.message);
      } else {
        logger.warn({ code: err.code, requestId }, err.message);
      }

      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          ...(requestId ? { requestId } : {}),
        },
      });
      return;
    }

    if (isMalformedJsonError(err)) {
      logger.warn({ requestId }, "Malformed JSON request body");

      res.status(400).json({
        error: {
          code: "INVALID_JSON",
          message: "Request body contains invalid JSON",
          ...(requestId ? { requestId } : {}),
        },
      });
      return;
    }

    logger.error({ err, requestId }, "Unhandled application error");

    res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Internal server error",
        ...(requestId ? { requestId } : {}),
      },
    });
  };
}
