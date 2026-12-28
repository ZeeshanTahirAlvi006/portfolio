import { Router } from 'express';
import { z } from 'zod';
import { authGuard } from '../middleware/authGuard';
import { noStoreCacheControl } from '../middleware/cacheControl';
import { storageLimiter, githubSyncLimiter } from '../middleware/rateLimiter';
import { validate } from '../middleware/validate';
import { upsertProfile } from '../controllers/profileController';
import {
  createProject,
  updateProject,
  deleteProject,
} from '../controllers/projectController';
import {
  getAdminGithubRepos,
  updateAdminGithubConfig,
  syncAdminGithubRepos,
} from '../controllers/githubController';
import { getSignature } from '../controllers/storageController';
import { objectIdSchema } from '../validators/common';
import { createProjectSchema, updateProjectSchema } from '../validators/projectSchemas';
import { updateGithubConfigSchema } from '../validators/githubSchemas';
import { storageSignatureSchema } from '../validators/storageSchemas';

const router = Router();

// Protect all admin routes with authGuard and no-store
router.use(authGuard);
router.use(noStoreCacheControl);

// Profile
router.put('/profile', upsertProfile);

// Projects
router.post('/projects', validate({ body: createProjectSchema }), createProject);

router.put(
  '/projects/:id',
  validate({
    params: z.object({ id: objectIdSchema }),
    body: updateProjectSchema,
  }),
  updateProject
);

router.delete(
  '/projects/:id',
  validate({
    params: z.object({ id: objectIdSchema }),
  }),
  deleteProject
);

// Storage Direct Upload Signature
router.post(
  '/storage/signature',
  storageLimiter,
  validate({ body: storageSignatureSchema }),
  getSignature
);

// GitHub Showcase Configuration & Sync
router.get('/github/repos', getAdminGithubRepos);

router.put(
  '/github/config',
  validate({ body: updateGithubConfigSchema }),
  updateAdminGithubConfig
);

router.post('/github/sync', githubSyncLimiter, syncAdminGithubRepos);

export default router;
