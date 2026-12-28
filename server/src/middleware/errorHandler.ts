import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { AppError } from '../utils/AppError';
import { env } from '../config/env';

export function errorHandler(
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  // Always log server-side safely without crashing util.inspect
  try {
    console.error('[Error]', err?.stack || err?.message || String(err));
  } catch {
    console.error('[Error]', String(err));
  }

  let statusCode = 500;
  let message = 'Internal server error';

  // 1. ZodError -> 400 (handle both instanceof and name matching)
  if (err instanceof ZodError || err?.name === 'ZodError') {
    statusCode = 400;
    const issues = err.issues || [];
    message =
      issues.length > 0
        ? issues.map((issue: any) => `${issue.path.join('.')}: ${issue.message}`).join(', ')
        : err.message || 'Validation error';
    res.status(statusCode).json({ success: false, message });
    return;
  }

  // 2. Mongoose CastError or ValidationError -> 400
  if (err instanceof mongoose.Error.CastError || err?.name === 'CastError') {
    statusCode = 400;
    message = `Invalid value for field: ${err.path}`;
    res.status(statusCode).json({ success: false, message });
    return;
  }

  if (err instanceof mongoose.Error.ValidationError || err?.name === 'ValidationError') {
    statusCode = 400;
    const details = err.errors ? Object.values(err.errors).map((e: any) => e.message) : [];
    message = details.length > 0 ? details.join(', ') : err.message;
    res.status(statusCode).json({ success: false, message });
    return;
  }

  // 3. Mongo duplicate key code 11000 -> 409
  if (err?.code === 11000) {
    statusCode = 409;
    const field = err.keyValue ? Object.keys(err.keyValue)[0] : 'field';
    message = `Duplicate value for ${field}`;
    res.status(statusCode).json({ success: false, message });
    return;
  }

  // 4. JWT Errors -> 401
  if (err instanceof jwt.TokenExpiredError || err?.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Token expired';
    res.status(statusCode).json({ success: false, message });
    return;
  }

  if (err instanceof jwt.JsonWebTokenError || err?.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Unauthorized';
    res.status(statusCode).json({ success: false, message });
    return;
  }

  // 5. Body parser errors (malformed JSON, entity too large)
  if (err?.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Invalid JSON';
    res.status(statusCode).json({ success: false, message });
    return;
  }

  if (err?.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Payload too large';
    res.status(statusCode).json({ success: false, message });
    return;
  }

  // 6. Custom AppError
  if (err instanceof AppError || err?.name === 'AppError') {
    statusCode = err.statusCode || 400;
    message = err.message;
    res.status(statusCode).json({ success: false, message });
    return;
  }

  // 7. General 5xx errors
  if (env.NODE_ENV === 'production') {
    message = 'Internal server error';
  } else {
    message = err?.message || 'Internal server error';
  }

  res.status(statusCode).json({ success: false, message });
}
