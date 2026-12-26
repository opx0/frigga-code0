import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { AppError } from '../errors/AppError.js';

interface ResolvedHttpError {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
}

function resolveHttpError(err: unknown): ResolvedHttpError {
  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      code: err.code,
      message: err.message,
      details: err.details,
    };
  }
  if (err instanceof ZodError) {
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    };
  }
  if (err instanceof mongoose.Error.CastError) {
    return {
      statusCode: 400,
      code: 'INVALID_ID',
      message: `Invalid identifier for field "${err.path}"`,
    };
  }
  if (err instanceof mongoose.Error.ValidationError) {
    return {
      statusCode: 400,
      code: 'MONGOOSE_VALIDATION_ERROR',
      message: err.message,
    };
  }
  if (typeof err === 'object' && err !== null && 'code' in err && err.code === 11000) {
    return {
      statusCode: 409,
      code: 'DUPLICATE_RESOURCE',
      message: 'A resource with the same unique key already exists.',
    };
  }
  return {
    statusCode: 500,
    code: 'INTERNAL_ERROR',
    message: err instanceof Error ? err.message : 'An unexpected internal error occurred.',
  };
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    ok: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `No route matches ${req.method} ${req.originalUrl}`,
    },
  });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const { statusCode, code, message, details } = resolveHttpError(err);
  res.status(statusCode).json({
    ok: false,
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  });
}
