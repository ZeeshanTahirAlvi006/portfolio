import { z } from 'zod';

const repoNameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Repository name cannot be empty')
  .max(100, 'Repository name must not exceed 100 characters')
  .regex(/^[a-z0-9._-]+$/, 'Invalid repository name');

export const updateGithubConfigSchema = z
  .object({
    repoOrder: z.array(repoNameSchema).max(200, 'Cannot exceed 200 repositories').default([]),
    featuredRepoName: repoNameSchema.nullable().optional().default(null),
    hiddenRepoNames: z.array(repoNameSchema).max(200, 'Cannot exceed 200 repositories').default([]),
    includeForks: z.boolean().default(false),
    includeArchived: z.boolean().default(false),
  })
  .strict();

export type UpdateGithubConfigInput = z.infer<typeof updateGithubConfigSchema>;
