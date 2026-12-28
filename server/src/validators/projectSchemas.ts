import { z } from 'zod';
import { cloudinaryUrlSchema, webUrlSchema } from './common';

const slugValidator = z
  .string()
  .trim()
  .toLowerCase()
  .max(80, 'Slug must not exceed 80 characters')
  .transform((val) => val.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, ''))
  .refine((val) => !val || /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(val), {
    message: 'Slug must be lowercase alphanumeric with hyphens',
  })
  .optional()
  .or(z.literal(''))
  .transform((val) => (val && val.length > 0 ? val : undefined));

export const createProjectSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Title is required')
      .max(120, 'Title must not exceed 120 characters'),
    slug: slugValidator,
    description: z
      .string()
      .trim()
      .min(1, 'Description is required')
      .max(2000, 'Description must not exceed 2000 characters'),
    thumbnailUrl: cloudinaryUrlSchema,
    techStack: z
      .array(
        z
          .string()
          .trim()
          .min(1, 'Tech stack item cannot be empty')
          .max(40, 'Tech stack item must not exceed 40 characters')
      )
      .max(30, 'Tech stack cannot exceed 30 items')
      .default([]),
    liveUrl: webUrlSchema.optional().default(''),
    repoUrl: webUrlSchema.optional().default(''),
    isTop: z.boolean().optional().default(false),
    order: z.number().int().optional().default(0),
  })
  .strict();

export const updateProjectSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Title cannot be empty')
      .max(120, 'Title must not exceed 120 characters')
      .optional(),
    slug: slugValidator,
    description: z
      .string()
      .trim()
      .min(1, 'Description cannot be empty')
      .max(2000, 'Description must not exceed 2000 characters')
      .optional(),
    thumbnailUrl: cloudinaryUrlSchema.optional(),
    techStack: z
      .array(
        z
          .string()
          .trim()
          .min(1, 'Tech stack item cannot be empty')
          .max(40, 'Tech stack item must not exceed 40 characters')
      )
      .max(30, 'Tech stack cannot exceed 30 items')
      .optional(),
    liveUrl: webUrlSchema.optional(),
    repoUrl: webUrlSchema.optional(),
    isTop: z.boolean().optional(),
    order: z.number().int().optional(),
  })
  .strict();

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
