export interface ISocialLink {
  platform: string;
  url: string;
}

export interface IProfile {
  _id?: string;
  fullName: string;
  headline: string;
  bio: string;
  bioItems?: string[];
  avatarUrl: string;
  resumeUrl: string;
  socialLinks: ISocialLink[];
  createdAt?: string;
  updatedAt?: string;
}

export interface IGithubRepoMeta {
  repoId: number;
  name: string;
  fullName: string;
  stars: number;
  forks: number;
  language: string | null;
  topics: string[];
  pushedAt: string;
  isFork: boolean;
  isArchived: boolean;
  defaultBranch: string;
  openIssues: number;
}

export interface IProject {
  _id: string;
  title: string;
  slug: string;
  description: string;
  thumbnailUrl: string;
  techStack: string[];
  liveUrl?: string;
  repoUrl?: string;
  isTop: boolean;
  order: number;
  createdAt?: string;
  updatedAt?: string;
  github?: IGithubRepoMeta;
}

export interface IGithubShowcaseConfig {
  repoOrder: string[];
  featuredRepoName: string | null;
  hiddenRepoNames: string[];
  includeForks: boolean;
  includeArchived: boolean;
}

export interface IAdminGithubRepo extends IProject {
  isHidden: boolean;
}

export interface IAdminGithubReposResponse {
  configured: boolean;
  username: string | null;
  source: 'profile' | 'env' | null;
  rateLimitRemaining: number | null;
  rateLimitLimit: number | null;
  fetchError?: string | null;
  config: IGithubShowcaseConfig;
  repos: IAdminGithubRepo[];
}

export interface AuthResponse {
  success: boolean;
  token: string;
  tokenType: string;
  expiresIn: number;
}

export interface StorageSignatureData {
  timestamp: number;
  signature: string;
  apiKey: string;
  cloudName: string;
  folder: string;
  allowedFormats: string;
  resourceType: 'image' | 'raw';
  uploadUrl: string;
}
