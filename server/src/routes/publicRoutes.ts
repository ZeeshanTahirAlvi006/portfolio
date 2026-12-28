import { Router } from 'express';
import { z } from 'zod';
import { getProfile } from '../controllers/profileController';
import {
  getProjects,
  getTopProject,
  getProjectBySlug,
} from '../controllers/projectController';
import { publicCacheControl } from '../middleware/cacheControl';
import { validate } from '../middleware/validate';
import { slugParamSchema } from '../validators/common';

const router = Router();

// Apply public caching headers to all public GET routes
router.use(publicCacheControl);

// Profile
router.get('/profile', getProfile);

// Projects
router.get('/projects', getProjects);

// REGISTER /projects/top BEFORE /projects/:slug per prompt.md section 9
router.get('/projects/top', getTopProject);

router.get(
  '/projects/:slug',
  validate({
    params: z.object({
      slug: slugParamSchema,
    }),
  }),
  getProjectBySlug
);

export default router;
