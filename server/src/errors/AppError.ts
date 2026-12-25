export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }

  static badRequest(message: string, details?: unknown): AppError {
    return new AppError(400, 'BAD_REQUEST', message, details);
  }

  static notFound(message: string, details?: unknown): AppError {
    return new AppError(404, 'NOT_FOUND', message, details);
  }

  static conflict(message: string, details?: unknown): AppError {
    return new AppError(409, 'CONFLICT', message, details);
  }

  static rateLimited(message: string, details?: unknown): AppError {
    return new AppError(429, 'GITHUB_RATE_LIMITED', message, details);
  }

  static upstreamError(message: string, details?: unknown): AppError {
    return new AppError(502, 'UPSTREAM_ERROR', message, details);
  }
}
