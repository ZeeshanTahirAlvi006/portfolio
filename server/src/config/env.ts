import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(5000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_EXPIRES_IN: z.string().default('1h'),
  BCRYPT_COST: z.coerce.number().default(12),
  TRUST_PROXY_HOPS: z.coerce.number().default(1),
  CACHE_TTL_SECONDS: z.coerce.number().default(60),
  REDIS_URL: z.string().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().min(1, 'CLOUDINARY_CLOUD_NAME is required'),
  CLOUDINARY_API_KEY: z.string().min(1, 'CLOUDINARY_API_KEY is required'),
  CLOUDINARY_API_SECRET: z.string().min(1, 'CLOUDINARY_API_SECRET is required'),
  GITHUB_TOKEN: z.string().trim().optional(),
  GITHUB_USERNAME: z.string().trim().optional(),
  GITHUB_CACHE_TTL_SECONDS: z.coerce.number().int().min(30).max(86400).default(300),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const missingOrInvalid = parsed.error.issues.map((issue) => issue.path.join('.'));
  console.error(
    `[FATAL] Environment validation failed. Missing or invalid variable names: ${missingOrInvalid.join(', ')}`
  );
  process.exit(1);
}

export const env = parsed.data;

export const getAllowedOrigins = (): string[] => {
  return env.CLIENT_URL.split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
};
