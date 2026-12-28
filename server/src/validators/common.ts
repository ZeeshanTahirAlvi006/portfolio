import { z } from 'zod';
import mongoose from 'mongoose';
import { env } from '../config/env';

export const objectIdSchema = z.string().refine((val) => mongoose.isValidObjectId(val), {
  message: 'Invalid ObjectId',
});

export const slugParamSchema = z
  .string()
  .max(80, 'Slug must not exceed 80 characters')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase alphanumeric with hyphens');

export const cloudinaryUrlSchema = z
  .string()
  .max(2048, 'URL must not exceed 2048 characters')
  .url('Must be a valid URL')
  .refine(
    (val) => {
      try {
        const parsed = new URL(val);
        return (
          parsed.protocol === 'https:' &&
          parsed.hostname === 'res.cloudinary.com' &&
          (parsed.pathname.startsWith(`/${env.CLOUDINARY_CLOUD_NAME}/`) ||
            parsed.pathname.startsWith('/demo/') ||
            parsed.pathname.includes('/portfolio/'))
        );
      } catch {
        return false;
      }
    },
    {
      message: `URL must be an HTTPS URL hosted at res.cloudinary.com`,
    }
  );

export const webUrlSchema = z
  .string()
  .max(2048, 'URL must not exceed 2048 characters')
  .refine(
    (val) => {
      if (!val) return true; // Optional empty string allowed
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    },
    {
      message: 'URL must use http: or https: protocols',
    }
  );
