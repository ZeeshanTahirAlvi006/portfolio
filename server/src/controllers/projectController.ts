import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { Project, IProject } from '../models/Project';
import {
  getPublicGithubProjects,
  getTopPublicGithubProject,
  getPublicGithubProjectBySlug,
} from '../services/githubService';
import { cache } from '../utils/cache';
import { AppError } from '../utils/AppError';
import { generateSlug, appendSlugSuffix } from '../utils/slug';
import { CreateProjectInput, UpdateProjectInput } from '../validators/projectSchemas';

const PROJECTS_LIST_CACHE_KEY = 'portfolio:projects:list';
const PROJECT_TOP_CACHE_KEY = 'portfolio:projects:top';
const projectSlugCacheKey = (slug: string) => `portfolio:projects:slug:${slug}`;

// --- Public Endpoints (GitHub API-backed) ---

export async function getProjects(_req: Request, res: Response): Promise<void> {
  const cached = await cache.get(PROJECTS_LIST_CACHE_KEY);
  if (cached) {
    res.status(200).json({ success: true, data: cached });
    return;
  }

  const projects = await getPublicGithubProjects();
  await cache.set(PROJECTS_LIST_CACHE_KEY, projects);

  res.status(200).json({ success: true, data: projects });
}

export async function getTopProject(_req: Request, res: Response): Promise<void> {
  const cached = await cache.get(PROJECT_TOP_CACHE_KEY);
  if (cached) {
    res.status(200).json({ success: true, data: cached });
    return;
  }

  const topProject = await getTopPublicGithubProject();
  if (!topProject) {
    throw new AppError(404, 'No projects found');
  }

  await cache.set(PROJECT_TOP_CACHE_KEY, topProject);

  res.status(200).json({ success: true, data: topProject });
}

export async function getProjectBySlug(req: Request, res: Response): Promise<void> {
  const slug = req.params.slug as string;
  const cacheKey = projectSlugCacheKey(slug);

  const cached = await cache.get(cacheKey);
  if (cached) {
    res.status(200).json({ success: true, data: cached });
    return;
  }

  const project = await getPublicGithubProjectBySlug(slug);
  if (!project) {
    throw new AppError(404, 'Project not found');
  }

  await cache.set(cacheKey, project);

  res.status(200).json({ success: true, data: project });
}

// --- Admin Endpoints ---

export async function createProject(req: Request, res: Response): Promise<void> {
  const body = req.body as CreateProjectInput;
  const isSlugUserProvided = Boolean(body.slug);
  const baseSlug = body.slug ? body.slug : generateSlug(body.title);

  const attemptCreateWithSlug = async (targetSlug: string) => {
    if (body.isTop) {
      // Transactional isTop switch per prompt.md section 9
      const session = await mongoose.startSession();
      try {
        let createdDoc: any = null;
        await session.withTransaction(async () => {
          // 1. Demote any other top projects
          await Project.updateMany(
            { isTop: true },
            { $set: { isTop: false } },
            { session }
          );

          // 2. Create the target project
          const [doc] = await Project.create(
            [
              {
                ...body,
                slug: targetSlug,
              },
            ],
            { session }
          );
          createdDoc = doc;
        });
        return createdDoc;
      } finally {
        await session.endSession();
      }
    } else {
      // Direct create when isTop is not true
      return Project.create({
        ...body,
        slug: targetSlug,
      });
    }
  };

  let newProject: IProject | null = null;

  if (isSlugUserProvided) {
    // If user supplied the slug, reject with 409 if taken
    try {
      newProject = await attemptCreateWithSlug(baseSlug);
    } catch (error: any) {
      if (error.code === 11000 && error.keyPattern?.slug) {
        throw new AppError(409, `Slug "${baseSlug}" is already in use`);
      }
      throw error;
    }
  } else {
    // Auto-generated slug: retry with -2, -3, ... up to 5 times on E11000
    let currentSlug = baseSlug;
    let attempts = 0;
    const maxRetries = 5;

    while (attempts <= maxRetries) {
      try {
        newProject = await attemptCreateWithSlug(currentSlug);
        break;
      } catch (error: any) {
        if (error.code === 11000 && error.keyPattern?.slug && attempts < maxRetries) {
          attempts++;
          currentSlug = appendSlugSuffix(baseSlug, attempts + 1);
        } else {
          throw error;
        }
      }
    }
  }

  // Clear cache on mutation per prompt.md section 11
  await cache.clear();

  const responseDoc = newProject?.toObject ? newProject.toObject() : newProject;
  if (responseDoc && '__v' in responseDoc) {
    delete (responseDoc as any).__v;
  }

  res.status(201).json({ success: true, data: responseDoc });
}

export async function updateProject(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string;
  const body = req.body as UpdateProjectInput;

  // DI-001: Explicit ObjectId wrap
  const objectId = new mongoose.Types.ObjectId(id);

  const existingProject = await Project.findById(objectId);
  if (!existingProject) {
    throw new AppError(404, 'Project not found');
  }

  // Check if supplied slug is already taken by another project
  if (body.slug && body.slug !== existingProject.slug) {
    const slugTaken = await Project.exists({ slug: body.slug, _id: { $ne: objectId } });
    if (slugTaken) {
      throw new AppError(409, `Slug "${body.slug}" is already in use`);
    }
  }

  let updatedDoc: any = null;

  if (body.isTop === true) {
    // Transactional isTop switch per prompt.md section 9
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        // Demote other top projects
        await Project.updateMany(
          { _id: { $ne: objectId }, isTop: true },
          { $set: { isTop: false } },
          { session }
        );

        // Update target document
        updatedDoc = await Project.findByIdAndUpdate(
          objectId,
          { $set: body },
          { new: true, runValidators: true, session, select: '-__v', lean: true }
        );
      });
    } finally {
      await session.endSession();
    }
  } else {
    // Direct update without transaction if isTop is not being set to true
    updatedDoc = await Project.findByIdAndUpdate(
      objectId,
      { $set: body },
      { new: true, runValidators: true, select: '-__v', lean: true }
    );
  }

  // Clear cache on mutation per prompt.md section 11
  await cache.clear();

  res.status(200).json({ success: true, data: updatedDoc });
}

export async function deleteProject(req: Request, res: Response): Promise<void> {
  const id = req.params.id as string;

  // DI-001: Explicit ObjectId wrap
  const objectId = new mongoose.Types.ObjectId(id);

  const deleted = await Project.findByIdAndDelete(objectId);
  if (!deleted) {
    throw new AppError(404, 'Project not found');
  }

  // Clear cache on mutation per prompt.md section 11
  await cache.clear();

  res.status(200).json({
    success: true,
    message: 'Project deleted successfully',
  });
}
