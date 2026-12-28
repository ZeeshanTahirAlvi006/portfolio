import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Admin } from '../src/models/Admin';

dotenv.config();

const adminCredentialsSchema = z.object({
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  ADMIN_USERNAME: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'ADMIN_USERNAME is required')
    .max(50, 'ADMIN_USERNAME must not exceed 50 characters'),
  ADMIN_PASSWORD: z
    .string()
    .min(12, 'ADMIN_PASSWORD must be at least 12 characters long'),
  BCRYPT_COST: z.coerce.number().default(12),
});

async function seedAdmin(): Promise<void> {
  const parsed = adminCredentialsSchema.safeParse(process.env);

  if (!parsed.success) {
    const errorDetails = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join(', ');
    console.error(`[SeedAdmin] Validation error: ${errorDetails}`);
    process.exit(1);
  }

  const { MONGODB_URI, ADMIN_USERNAME, ADMIN_PASSWORD, BCRYPT_COST } = parsed.data;

  try {
    console.log('[SeedAdmin] Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);

    console.log('[SeedAdmin] Hashing admin password with cost factor:', BCRYPT_COST);
    const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, BCRYPT_COST);

    console.log(`[SeedAdmin] Upserting admin with username: "${ADMIN_USERNAME}"...`);
    const admin = await Admin.findOneAndUpdate(
      { username: ADMIN_USERNAME },
      { $set: { passwordHash } },
      { upsert: true, new: true, runValidators: true }
    );

    // Delete any other Admin documents so exactly one remains per prompt.md section 7
    const deleteResult = await Admin.deleteMany({ _id: { $ne: admin._id } });
    console.log(
      `[SeedAdmin] Removed ${deleteResult.deletedCount} extraneous admin document(s). Exactly one admin active.`
    );

    console.log('[SeedAdmin] Admin seeded successfully.');
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('[SeedAdmin] Error seeding admin:', error);
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    process.exit(1);
  }
}

seedAdmin();
