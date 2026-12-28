import { Request, Response } from 'express';
import { Profile } from '../models/Profile';
import { cache } from '../utils/cache';
import { AppError } from '../utils/AppError';
import { createProfileSchema, updateProfileSchema } from '../validators/profileSchemas';

const PROFILE_CACHE_KEY = 'portfolio:profile';

function normalizeProfileBioResponse<
  T extends { bio?: string; bioItems?: string[] }
>(profile: T): T & { bioItems: string[] } {
  const cleanedItems = Array.isArray(profile.bioItems)
    ? profile.bioItems.map((item) => item.trim()).filter(Boolean)
    : [];
  const bioItems =
    cleanedItems.length > 0
      ? cleanedItems
      : profile.bio?.trim()
        ? [profile.bio.trim()]
        : [];
  return {
    ...profile,
    bioItems,
  };
}

export async function getProfile(_req: Request, res: Response): Promise<void> {
  // Read-through cache
  const cachedProfile = await cache.get<Record<string, unknown>>(PROFILE_CACHE_KEY);
  if (cachedProfile) {
    res.status(200).json({
      success: true,
      data: normalizeProfileBioResponse(cachedProfile as { bio?: string; bioItems?: string[] }),
    });
    return;
  }

  // DI-002: lean query, excludes __v and key per prompt.md section 5
  const profile = await Profile.findOne({ key: 'singleton' })
    .select('-__v -key')
    .lean();

  if (!profile) {
    throw new AppError(404, 'Profile not set up');
  }

  const normalized = normalizeProfileBioResponse(profile);
  await cache.set(PROFILE_CACHE_KEY, normalized);

  res.status(200).json({ success: true, data: normalized });
}

export async function upsertProfile(req: Request, res: Response): Promise<void> {
  const profileExists = await Profile.exists({ key: 'singleton' });

  // Defense-in-depth: strip any database metadata fields before validation
  const { _id, createdAt, updatedAt, key, __v, ...cleanBody } = req.body;

  // Validate based on whether profile already exists
  const validatedData = profileExists
    ? updateProfileSchema.parse(cleanBody)
    : createProfileSchema.parse(cleanBody);

  const updatePayload = { ...validatedData };
  if (updatePayload.bioItems && updatePayload.bioItems.length > 0) {
    updatePayload.bio = updatePayload.bioItems.join(' • ').slice(0, 3000);
  } else if (updatePayload.bio) {
    updatePayload.bioItems = [updatePayload.bio.slice(0, 40)];
  }

  const executeUpsert = async () => {
    return Profile.findOneAndUpdate(
      { key: 'singleton' },
      { $set: updatePayload, $setOnInsert: { key: 'singleton' } },
      {
        upsert: true,
        new: true,
        runValidators: true,
        setDefaultsOnInsert: true,
        select: '-__v -key',
        lean: true,
      }
    );
  };

  let updatedProfile;
  try {
    updatedProfile = await executeUpsert();
  } catch (error: any) {
    // Retry once on duplicate-key race per prompt.md section 9
    if (error.code === 11000) {
      updatedProfile = await executeUpsert();
    } else {
      throw error;
    }
  }

  // Clear cache on successful write per prompt.md section 11
  await cache.clear();

  res.status(200).json({
    success: true,
    data: updatedProfile ? normalizeProfileBioResponse(updatedProfile) : updatedProfile,
  });
}
