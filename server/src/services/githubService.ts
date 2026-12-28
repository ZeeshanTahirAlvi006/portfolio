import { env } from '../config/env';
import { Profile } from '../models/Profile';
import { GithubConfig } from '../models/GithubConfig';
import { cache } from '../utils/cache';
import { AppError } from '../utils/AppError';
import { generateSlug, appendSlugSuffix } from '../utils/slug';
import { UpdateGithubConfigInput } from '../validators/githubSchemas';

const USERNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;

const RESERVED_GITHUB_PATHS = new Set([
  'features',
  'explore',
  'topics',
  'trending',
  'collections',
  'events',
  'sponsors',
  'pricing',
  'login',
  'signup',
  'orgs',
  'settings',
  'marketplace',
  'about',
  'contact',
  'security',
]);

interface GithubApiRepo {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  html_url: string;
  description: string | null;
  fork: boolean;
  archived: boolean;
  homepage: string | null;
  stargazers_count: number;
  forks_count: number;
  language: string | null;
  topics?: string[];
  default_branch: string;
  open_issues_count: number;
  created_at: string;
  updated_at: string;
  pushed_at: string | null;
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

export interface IPortfolioGithubProject {
  _id: string;
  title: string;
  slug: string;
  description: string;
  thumbnailUrl: string;
  techStack: string[];
  liveUrl: string;
  repoUrl: string;
  isTop: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
  github: IGithubRepoMeta;
}

export interface IAdminGithubRepo extends IPortfolioGithubProject {
  isHidden: boolean;
}

export interface IGithubConfigData {
  repoOrder: string[];
  featuredRepoName: string | null;
  hiddenRepoNames: string[];
  includeForks: boolean;
  includeArchived: boolean;
}

export interface IAdminGithubOverview {
  configured: boolean;
  username: string | null;
  source: 'profile' | 'env' | null;
  rateLimitRemaining: number | null;
  rateLimitLimit: number | null;
  fetchError?: string | null;
  config: IGithubConfigData;
  repos: IAdminGithubRepo[];
}

interface CachedGithubFetch {
  repos: GithubApiRepo[];
  rateLimitRemaining: number | null;
  rateLimitLimit: number | null;
  fetchedAt: number;
}

const staleFallbackMap = new Map<string, CachedGithubFetch>();

const githubReposCacheKey = (username: string) =>
  `portfolio:github:repos:${username.toLowerCase()}`;

export function extractGithubUsername(urlStr: string): string | null {
  if (!urlStr || typeof urlStr !== 'string') return null;

  let parsed: URL;
  try {
    parsed = new URL(urlStr.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') {
    return null;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length === 0) {
    return null;
  }

  const candidate = segments[0];
  if (!USERNAME_REGEX.test(candidate)) {
    return null;
  }

  if (RESERVED_GITHUB_PATHS.has(candidate.toLowerCase())) {
    return null;
  }

  return candidate;
}

export async function resolveGithubUsername(): Promise<{
  username: string | null;
  source: 'profile' | 'env' | null;
}> {
  const profile = await Profile.findOne({ key: 'singleton' })
    .select('socialLinks')
    .lean();

  const socialLinks = profile?.socialLinks || [];

  // 1. Prefer link explicitly labeled 'github'
  const githubLink = socialLinks.find(
    (link) => link.platform?.toLowerCase() === 'github'
  );
  if (githubLink) {
    const extracted = extractGithubUsername(githubLink.url);
    if (extracted) {
      return { username: extracted, source: 'profile' };
    }
  }

  // 2. Scan remaining social links for any github.com profile URL
  for (const link of socialLinks) {
    const extracted = extractGithubUsername(link.url);
    if (extracted) {
      return { username: extracted, source: 'profile' };
    }
  }

  // 3. Fallback to GITHUB_USERNAME env variable
  if (env.GITHUB_USERNAME && USERNAME_REGEX.test(env.GITHUB_USERNAME)) {
    return { username: env.GITHUB_USERNAME, source: 'env' };
  }

  return { username: null, source: null };
}

function deduplicateLowercase(list: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of list) {
    const normalized = item.trim().toLowerCase();
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

export async function getGithubShowcaseConfig(): Promise<IGithubConfigData> {
  const doc = await GithubConfig.findOne({ key: 'singleton' })
    .select('-__v -key')
    .lean();

  if (!doc) {
    return {
      repoOrder: [],
      featuredRepoName: null,
      hiddenRepoNames: [],
      includeForks: false,
      includeArchived: false,
    };
  }

  return {
    repoOrder: doc.repoOrder || [],
    featuredRepoName: doc.featuredRepoName ?? null,
    hiddenRepoNames: doc.hiddenRepoNames || [],
    includeForks: Boolean(doc.includeForks),
    includeArchived: Boolean(doc.includeArchived),
  };
}

export async function updateGithubShowcaseConfig(
  input: UpdateGithubConfigInput
): Promise<IGithubConfigData> {
  const repoOrder = deduplicateLowercase(input.repoOrder || []);
  const hiddenRepoNames = deduplicateLowercase(input.hiddenRepoNames || []);
  const hiddenSet = new Set(hiddenRepoNames);

  let featuredRepoName = input.featuredRepoName
    ? input.featuredRepoName.trim().toLowerCase()
    : null;
  if (featuredRepoName && hiddenSet.has(featuredRepoName)) {
    featuredRepoName = null;
  }

  const cleanData: IGithubConfigData = {
    repoOrder,
    featuredRepoName,
    hiddenRepoNames,
    includeForks: Boolean(input.includeForks),
    includeArchived: Boolean(input.includeArchived),
  };

  const executeUpsert = async () =>
    GithubConfig.findOneAndUpdate(
      { key: 'singleton' },
      { $set: cleanData, $setOnInsert: { key: 'singleton' } },
      {
        upsert: true,
        new: true,
        runValidators: true,
        setDefaultsOnInsert: true,
        select: '-__v -key',
        lean: true,
      }
    );

  let updated;
  try {
    updated = await executeUpsert();
  } catch (error: any) {
    if (error?.code === 11000) {
      updated = await executeUpsert();
    } else {
      throw error;
    }
  }

  await cache.clear();

  return {
    repoOrder: updated?.repoOrder || [],
    featuredRepoName: updated?.featuredRepoName ?? null,
    hiddenRepoNames: updated?.hiddenRepoNames || [],
    includeForks: Boolean(updated?.includeForks),
    includeArchived: Boolean(updated?.includeArchived),
  };
}

function parseNextLinkHeader(linkHeader: string | null): string | null {
  if (!linkHeader) return null;
  const parts = linkHeader.split(',');
  for (const part of parts) {
    const match = part.match(/<([^>]+)>;\s*rel="next"/);
    if (match && match[1]) {
      return match[1];
    }
  }
  return null;
}

function parseRateLimitHeader(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeLiveUrl(homepage: string | null | undefined): string {
  if (!homepage) return '';
  const trimmed = homepage.trim();
  if (!trimmed) return '';

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
      return '';
    } catch {
      return '';
    }
  }

  // Reject explicit non-http schemes like javascript:, data:, mailto:, etc.
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return '';
  }

  // Accept bare domain-like URLs (contains dot, no whitespace)
  if (!/\s/.test(trimmed) && trimmed.includes('.')) {
    try {
      const parsed = new URL(`https://${trimmed}`);
      if (parsed.hostname.includes('.')) {
        return parsed.toString();
      }
    } catch {
      return '';
    }
  }

  return '';
}

function buildTechStack(repo: GithubApiRepo): string[] {
  const seen = new Set<string>();
  const stack: string[] = [];
  const candidates = [repo.language, ...(repo.topics || [])];

  for (const raw of candidates) {
    if (!raw) continue;
    const item = raw.trim();
    if (!item) continue;
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      stack.push(item);
      if (stack.length >= 30) break;
    }
  }

  return stack;
}

function normalizeRepoSlug(name: string): string {
  const base = generateSlug(name).replace(/-+$/, '');
  return base || 'project';
}

export async function fetchRawGithubRepos(
  username: string,
  forceRefresh = false
): Promise<CachedGithubFetch> {
  const keyLower = username.toLowerCase();
  const cacheKey = githubReposCacheKey(username);

  if (!forceRefresh) {
    const cached = await cache.get<CachedGithubFetch>(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'portfolio-api',
  };

  if (env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  }

  const initialUrl = `https://api.github.com/users/${encodeURIComponent(
    username
  )}/repos?type=owner&sort=updated&per_page=100`;

  const collected: GithubApiRepo[] = [];
  let nextUrl: string | null = initialUrl;
  let pagesFetched = 0;
  let rateLimitRemaining: number | null = null;
  let rateLimitLimit: number | null = null;

  try {
    while (nextUrl && pagesFetched < 2) {
      const response = await fetch(nextUrl, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(10000),
      });

      rateLimitRemaining = parseRateLimitHeader(
        response.headers.get('x-ratelimit-remaining')
      );
      rateLimitLimit = parseRateLimitHeader(
        response.headers.get('x-ratelimit-limit')
      );

      if (response.status === 401) {
        throw new AppError(
          503,
          'GitHub token is invalid or expired. Check GITHUB_TOKEN in server/.env and restart the server.'
        );
      }

      if (response.status === 404) {
        throw new AppError(404, `GitHub user "${username}" not found`);
      }

      if (response.status === 403 || response.status === 429) {
        const stale = staleFallbackMap.get(keyLower);
        if (stale && !forceRefresh) {
          console.warn(
            `[GitHub] Rate limited for "${username}", serving stale cached snapshot.`
          );
          return stale;
        }

        let ghMessage = '';
        try {
          const errBody = (await response.json()) as { message?: string };
          if (errBody && typeof errBody.message === 'string') {
            ghMessage = errBody.message;
          }
        } catch {
          // Ignore JSON parse errors on error responses
        }

        const isRateLimit =
          rateLimitRemaining === 0 ||
          ghMessage.toLowerCase().includes('rate limit');

        if (isRateLimit) {
          const resetHeader = response.headers.get('x-ratelimit-reset');
          const resetUnix = resetHeader ? Number.parseInt(resetHeader, 10) : NaN;
          let resetSuffix = '';
          if (Number.isFinite(resetUnix)) {
            const minutesLeft = Math.max(
              1,
              Math.ceil((resetUnix * 1000 - Date.now()) / 60000)
            );
            resetSuffix = ` (resets in ~${minutesLeft} min)`;
          }
          throw new AppError(
            503,
            `GitHub API rate limit reached${resetSuffix}. Add GITHUB_TOKEN to server/.env and restart the server to raise the limit from 60 to 5,000 requests/hour.`
          );
        }

        throw new AppError(
          503,
          `GitHub API rejected the request (${response.status}): ${ghMessage || 'Forbidden'}`
        );
      }

      if (!response.ok) {
        const stale = staleFallbackMap.get(keyLower);
        if (stale && !forceRefresh) {
          console.warn(
            `[GitHub] Upstream error (${response.status}) for "${username}", serving stale snapshot.`
          );
          return stale;
        }
        throw new AppError(
          503,
          `Unable to fetch repositories from GitHub (status ${response.status}).`
        );
      }

      const pageData = (await response.json()) as GithubApiRepo[];
      if (Array.isArray(pageData)) {
        collected.push(...pageData);
      }

      pagesFetched += 1;
      nextUrl = parseNextLinkHeader(response.headers.get('link'));
    }
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    const stale = staleFallbackMap.get(keyLower);
    if (stale && !forceRefresh) {
      console.warn(
        `[GitHub] Network error for "${username}", serving stale snapshot:`,
        error
      );
      return stale;
    }

    throw new AppError(
      503,
      'Failed to reach GitHub API. Check network connectivity or retry later.'
    );
  }

  const result: CachedGithubFetch = {
    repos: collected,
    rateLimitRemaining,
    rateLimitLimit,
    fetchedAt: Date.now(),
  };

  await cache.set(cacheKey, result, env.GITHUB_CACHE_TTL_SECONDS);
  staleFallbackMap.set(keyLower, result);

  return result;
}

export function mapAndOrderGithubRepos(
  rawRepos: GithubApiRepo[],
  username: string,
  config: IGithubConfigData
): IAdminGithubRepo[] {
  const hiddenSet = new Set(config.hiddenRepoNames.map((n) => n.toLowerCase()));
  const orderIndex = new Map<string, number>();
  config.repoOrder.forEach((name, idx) => {
    const lower = name.toLowerCase();
    if (!orderIndex.has(lower)) {
      orderIndex.set(lower, idx);
    }
  });

  // 1. Filter private (defensive), forks, and archived based on config
  const filtered = rawRepos.filter((repo) => {
    if (repo.private) return false;
    if (repo.fork && !config.includeForks) return false;
    if (repo.archived && !config.includeArchived) return false;
    return true;
  });

  // 2. Sort: explicitly ordered repos first, then unordered by pushed_at/updated_at desc
  const sorted = [...filtered].sort((a, b) => {
    const aIdx = orderIndex.get(a.name.toLowerCase());
    const bIdx = orderIndex.get(b.name.toLowerCase());

    if (aIdx !== undefined && bIdx !== undefined) {
      return aIdx - bIdx;
    }
    if (aIdx !== undefined) return -1;
    if (bIdx !== undefined) return 1;

    const aTime = Date.parse(a.pushed_at || a.updated_at || '') || 0;
    const bTime = Date.parse(b.pushed_at || b.updated_at || '') || 0;
    return bTime - aTime;
  });

  // 3. Map with collision-safe normalized slugs
  const usedSlugs = new Set<string>();
  const featuredLower = config.featuredRepoName
    ? config.featuredRepoName.toLowerCase()
    : null;

  return sorted.map((repo, idx): IAdminGithubRepo => {
    const lowerName = repo.name.toLowerCase();
    let slug = normalizeRepoSlug(repo.name);
    if (usedSlugs.has(slug)) {
      slug = appendSlugSuffix(slug, repo.id);
    }
    usedSlugs.add(slug);

    const isHidden = hiddenSet.has(lowerName);
    const isTop = Boolean(featuredLower && lowerName === featuredLower && !isHidden);
    const pushedAt = repo.pushed_at || repo.updated_at;

    return {
      _id: String(repo.id),
      title: repo.name,
      slug,
      description: repo.description?.trim() || '',
      thumbnailUrl: `https://opengraph.githubassets.com/1/${encodeURIComponent(
        username
      )}/${encodeURIComponent(repo.name)}`,
      techStack: buildTechStack(repo),
      liveUrl: normalizeLiveUrl(repo.homepage),
      repoUrl: repo.html_url,
      isTop,
      order: idx,
      createdAt: repo.created_at,
      updatedAt: pushedAt,
      isHidden,
      github: {
        repoId: repo.id,
        name: repo.name,
        fullName: repo.full_name,
        stars: repo.stargazers_count,
        forks: repo.forks_count,
        language: repo.language || null,
        topics: repo.topics || [],
        pushedAt,
        isFork: Boolean(repo.fork),
        isArchived: Boolean(repo.archived),
        defaultBranch: repo.default_branch,
        openIssues: repo.open_issues_count,
      },
    };
  });
}

function stripHiddenFlag(repo: IAdminGithubRepo): IPortfolioGithubProject {
  const { isHidden: _isHidden, ...publicRepo } = repo;
  return publicRepo;
}

export async function getPublicGithubProjects(): Promise<IPortfolioGithubProject[]> {
  const { username } = await resolveGithubUsername();
  if (!username) {
    return [];
  }

  const [fetched, config] = await Promise.all([
    fetchRawGithubRepos(username, false),
    getGithubShowcaseConfig(),
  ]);

  const mapped = mapAndOrderGithubRepos(fetched.repos, username, config);
  return mapped.filter((repo) => !repo.isHidden).map(stripHiddenFlag);
}

export async function getTopPublicGithubProject(): Promise<IPortfolioGithubProject | null> {
  const projects = await getPublicGithubProjects();
  if (projects.length === 0) return null;
  return projects.find((p) => p.isTop) ?? projects[0] ?? null;
}

export async function getPublicGithubProjectBySlug(
  slug: string
): Promise<IPortfolioGithubProject | null> {
  const projects = await getPublicGithubProjects();
  return projects.find((p) => p.slug === slug) ?? null;
}

export async function getAdminGithubOverview(
  forceRefresh = false
): Promise<IAdminGithubOverview> {
  const [{ username, source }, config] = await Promise.all([
    resolveGithubUsername(),
    getGithubShowcaseConfig(),
  ]);

  if (!username) {
    return {
      configured: false,
      username: null,
      source: null,
      rateLimitRemaining: null,
      rateLimitLimit: null,
      fetchError: null,
      config,
      repos: [],
    };
  }

  try {
    const fetched = await fetchRawGithubRepos(username, forceRefresh);
    const repos = mapAndOrderGithubRepos(fetched.repos, username, config);

    return {
      configured: true,
      username,
      source,
      rateLimitRemaining: fetched.rateLimitRemaining,
      rateLimitLimit: fetched.rateLimitLimit,
      fetchError: null,
      config,
      repos,
    };
  } catch (err) {
    return {
      configured: true,
      username,
      source,
      rateLimitRemaining: null,
      rateLimitLimit: null,
      fetchError:
        err instanceof Error
          ? err.message
          : 'Failed to fetch repositories from GitHub.',
      config,
      repos: [],
    };
  }
}
