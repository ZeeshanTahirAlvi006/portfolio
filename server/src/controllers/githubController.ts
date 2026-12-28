import { Request, Response } from 'express';
import {
  getAdminGithubOverview,
  updateGithubShowcaseConfig,
} from '../services/githubService';
import { cache } from '../utils/cache';
import { UpdateGithubConfigInput } from '../validators/githubSchemas';

export async function getAdminGithubRepos(_req: Request, res: Response): Promise<void> {
  const overview = await getAdminGithubOverview(false);
  res.status(200).json({ success: true, data: overview });
}

export async function updateAdminGithubConfig(req: Request, res: Response): Promise<void> {
  const body = req.body as UpdateGithubConfigInput;
  await updateGithubShowcaseConfig(body);
  const overview = await getAdminGithubOverview(false);
  res.status(200).json({ success: true, data: overview });
}

export async function syncAdminGithubRepos(_req: Request, res: Response): Promise<void> {
  await cache.clear();
  const overview = await getAdminGithubOverview(true);
  res.status(200).json({ success: true, data: overview });
}
