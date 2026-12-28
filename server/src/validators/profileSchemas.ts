import { z } from 'zod';
import { cloudinaryUrlSchema, webUrlSchema } from './common';

export const socialLinkSchema = z
  .object({
    platform: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, 'Platform is required')
      .max(30, 'Platform must be at most 30 characters'),
    url: webUrlSchema.refine((val) => Boolean(val && val.length > 0), {
      message: 'Social link URL is required',
    }),
  })
  .strict();

const bioItemSchema = z
  .string()
  .trim()
  .min(1, 'Bio entry cannot be empty')
  .max(40, 'Each bio entry must not exceed 40 characters');

const bioItemsSchema = z
  .array(bioItemSchema)
  .min(1, 'At least one bio entry is required')
  .max(12, 'Cannot exceed 12 bio entries');

export const createProfileSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1, 'Full name is required')
      .max(100, 'Full name must not exceed 100 characters'),
    headline: z
      .string()
      .trim()
      .min(1, 'Headline is required')
      .max(160, 'Headline must not exceed 160 characters'),
    bio: z
      .string()
      .trim()
      .min(1, 'Bio is required')
      .max(3000, 'Bio must not exceed 3000 characters')
      .optional(),
    bioItems: bioItemsSchema.optional(),
    avatarUrl: cloudinaryUrlSchema,
    resumeUrl: cloudinaryUrlSchema,
    socialLinks: z
      .array(socialLinkSchema)
      .max(10, 'Cannot exceed 10 social links')
      .default([]),
  })
  .strict()
  .refine(
    (data) => Boolean(data.bio || (data.bioItems && data.bioItems.length > 0)),
    {
      message: 'At least one bio entry is required',
      path: ['bioItems'],
    }
  );

export const updateProfileSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1, 'Full name cannot be empty')
      .max(100, 'Full name must not exceed 100 characters')
      .optional(),
    headline: z
      .string()
      .trim()
      .min(1, 'Headline cannot be empty')
      .max(160, 'Headline must not exceed 160 characters')
      .optional(),
    bio: z
      .string()
      .trim()
      .min(1, 'Bio cannot be empty')
      .max(3000, 'Bio must not exceed 3000 characters')
      .optional(),
    bioItems: bioItemsSchema.optional(),
    avatarUrl: cloudinaryUrlSchema.optional(),
    resumeUrl: cloudinaryUrlSchema.optional(),
    socialLinks: z
      .array(socialLinkSchema)
      .max(10, 'Cannot exceed 10 social links')
      .optional(),
  })
  .strict();

export type CreateProfileInput = z.infer<typeof createProfileSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
