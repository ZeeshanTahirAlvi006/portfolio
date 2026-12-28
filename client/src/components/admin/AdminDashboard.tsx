import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IAdminGithubRepo,
  IAdminGithubReposResponse,
  IGithubShowcaseConfig,
  IProfile,
  ISocialLink,
} from '../../types';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { CloudinaryUploader } from './CloudinaryUploader';
import {
  ArrowClockwise,
  ArrowDown,
  ArrowLineUp,
  ArrowUp,
  ArrowUpRight,
  CheckCircle,
  DotsSixVertical,
  Eye,
  EyeSlash,
  FloppyDisk,
  GitFork,
  Plus,
  Star,
  Trash,
  User,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { GithubIcon } from '../common/Icons';

interface AdminDashboardProps {
  onClose: () => void;
  onRefreshData: () => void;
}

const DEFAULT_CONFIG: IGithubShowcaseConfig = {
  repoOrder: [],
  featuredRepoName: null,
  hiddenRepoNames: [],
  includeForks: false,
  includeArchived: false,
};

function configsEqual(a: IGithubShowcaseConfig, b: IGithubShowcaseConfig): boolean {
  if (a.featuredRepoName !== b.featuredRepoName) return false;
  if (a.includeForks !== b.includeForks) return false;
  if (a.includeArchived !== b.includeArchived) return false;
  if (a.repoOrder.length !== b.repoOrder.length) return false;
  if (a.hiddenRepoNames.length !== b.hiddenRepoNames.length) return false;
  for (let i = 0; i < a.repoOrder.length; i++) {
    if (a.repoOrder[i] !== b.repoOrder[i]) return false;
  }
  const hiddenA = [...a.hiddenRepoNames].sort();
  const hiddenB = [...b.hiddenRepoNames].sort();
  for (let i = 0; i < hiddenA.length; i++) {
    if (hiddenA[i] !== hiddenB[i]) return false;
  }
  return true;
}

function buildConfigFromRepos(
  repos: IAdminGithubRepo[],
  featuredRepoName: string | null,
  hiddenRepoNames: string[],
  includeForks: boolean,
  includeArchived: boolean
): IGithubShowcaseConfig {
  const normalizedHidden = Array.from(
    new Set(hiddenRepoNames.map((name) => name.toLowerCase()))
  );
  const hiddenSet = new Set(normalizedHidden);
  const normalizedFeatured = featuredRepoName
    ? featuredRepoName.toLowerCase()
    : null;

  return {
    repoOrder: repos.map((repo) => repo.title.toLowerCase()),
    featuredRepoName:
      normalizedFeatured && !hiddenSet.has(normalizedFeatured)
        ? normalizedFeatured
        : null,
    hiddenRepoNames: normalizedHidden,
    includeForks,
    includeArchived,
  };
}

function normalizeBioItems(data: Partial<IProfile>): string[] {
  if (Array.isArray(data.bioItems) && data.bioItems.length > 0) {
    return data.bioItems;
  }
  if (data.bio?.trim()) {
    return [data.bio.trim()];
  }
  return [''];
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  onClose,
  onRefreshData,
}) => {
  const { username, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<'profile' | 'projects'>('profile');
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [savingGithub, setSavingGithub] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Profile Form State
  const [profile, setProfile] = useState<Partial<IProfile>>({
    fullName: '',
    headline: '',
    bio: '',
    bioItems: [''],
    avatarUrl: '',
    resumeUrl: '',
    socialLinks: [],
  });

  // GitHub Showcase State
  const [githubData, setGithubData] = useState<IAdminGithubReposResponse | null>(null);
  const [githubError, setGithubError] = useState<string | null>(null);
  const [orderedRepos, setOrderedRepos] = useState<IAdminGithubRepo[]>([]);
  const [workingConfig, setWorkingConfig] = useState<IGithubShowcaseConfig>(DEFAULT_CONFIG);
  const [savedConfig, setSavedConfig] = useState<IGithubShowcaseConfig>(DEFAULT_CONFIG);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const applyGithubOverview = useCallback((overview: IAdminGithubReposResponse) => {
    setGithubData(overview);
    setGithubError(overview.fetchError || null);
    setOrderedRepos(overview.repos);

    const effectiveConfig = buildConfigFromRepos(
      overview.repos,
      overview.config.featuredRepoName,
      overview.config.hiddenRepoNames,
      overview.config.includeForks,
      overview.config.includeArchived
    );
    setWorkingConfig(effectiveConfig);
    setSavedConfig(effectiveConfig);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setStatusMessage(null);
    setGithubError(null);
    try {
      const [profileRes, githubRes] = await Promise.allSettled([
        api.getProfile(),
        api.getAdminGithubRepos(),
      ]);

      if (profileRes.status === 'fulfilled' && profileRes.value.data) {
        setProfile({
          ...profileRes.value.data,
          bioItems: normalizeBioItems(profileRes.value.data),
        });
      }

      if (githubRes.status === 'fulfilled' && githubRes.value.data) {
        applyGithubOverview(githubRes.value.data);
      } else if (githubRes.status === 'rejected') {
        setGithubData(null);
        setOrderedRepos([]);
        setGithubError(
          githubRes.reason?.message || 'Failed to load GitHub repositories.'
        );
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Failed to load console data',
      });
    } finally {
      setLoading(false);
    }
  }, [applyGithubOverview]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const hiddenSet = useMemo(
    () => new Set(workingConfig.hiddenRepoNames.map((n) => n.toLowerCase())),
    [workingConfig.hiddenRepoNames]
  );

  const visibleCount = useMemo(
    () =>
      orderedRepos.filter((repo) => !hiddenSet.has(repo.title.toLowerCase())).length,
    [orderedRepos, hiddenSet]
  );

  const hasUnsavedChanges = useMemo(
    () => !configsEqual(workingConfig, savedConfig),
    [workingConfig, savedConfig]
  );

  // Save Profile
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    const cleanedBioItems = (profile.bioItems || [])
      .map((item) => item.trim())
      .filter(Boolean);
    if (cleanedBioItems.length === 0) {
      setStatusMessage({
        type: 'error',
        text: 'Please add at least one bio entry.',
      });
      return;
    }
    if (cleanedBioItems.some((item) => item.length > 40)) {
      setStatusMessage({
        type: 'error',
        text: 'Each bio entry must be 40 characters or fewer.',
      });
      return;
    }
    try {
      const { _id, createdAt, updatedAt, key, __v, ...cleanProfile } = profile as any;
      const res = await api.upsertProfile({
        ...cleanProfile,
        bioItems: cleanedBioItems,
        bio: cleanedBioItems.join(' • ').slice(0, 3000),
      });
      setProfile({
        ...res.data,
        bioItems: normalizeBioItems(res.data),
      });
      setStatusMessage({
        type: 'success',
        text: 'Profile updated successfully and cache invalidated.',
      });
      // Refresh GitHub overview in case the user updated their GitHub social link
      try {
        const ghRes = await api.getAdminGithubRepos();
        applyGithubOverview(ghRes.data);
      } catch (ghErr: any) {
        setGithubData(null);
        setOrderedRepos([]);
        setGithubError(ghErr.message || 'Failed to refresh GitHub repositories.');
      }
      onRefreshData();
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Failed to update profile',
      });
    }
  };

  // Bio List Handlers
  const handleAddBioItem = () => {
    setProfile((prev) => {
      const current = prev.bioItems && prev.bioItems.length > 0 ? prev.bioItems : [''];
      if (current.length >= 12) return prev;
      return { ...prev, bioItems: [...current, ''] };
    });
  };

  const handleUpdateBioItem = (index: number, value: string) => {
    const clamped = value.slice(0, 40);
    setProfile((prev) => {
      const updated = [...(prev.bioItems && prev.bioItems.length > 0 ? prev.bioItems : [''])];
      updated[index] = clamped;
      return { ...prev, bioItems: updated };
    });
  };

  const handleRemoveBioItem = (index: number) => {
    setProfile((prev) => {
      const current = prev.bioItems && prev.bioItems.length > 0 ? prev.bioItems : [''];
      const next = current.filter((_, i) => i !== index);
      return { ...prev, bioItems: next.length > 0 ? next : [''] };
    });
  };

  const handleMoveBioItem = (fromIndex: number, toIndex: number) => {
    setProfile((prev) => {
      const current = prev.bioItems && prev.bioItems.length > 0 ? prev.bioItems : [''];
      if (
        fromIndex === toIndex ||
        toIndex < 0 ||
        toIndex >= current.length ||
        fromIndex < 0 ||
        fromIndex >= current.length
      ) {
        return prev;
      }
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return { ...prev, bioItems: next };
    });
  };

  // Add Social Link
  const handleAddSocialLink = () => {
    setProfile((prev) => ({
      ...prev,
      socialLinks: [...(prev.socialLinks || []), { platform: '', url: '' }],
    }));
  };

  const handleUpdateSocialLink = (
    index: number,
    field: keyof ISocialLink,
    value: string
  ) => {
    const updated = [...(profile.socialLinks || [])];
    updated[index] = { ...updated[index], [field]: value };
    setProfile((prev) => ({ ...prev, socialLinks: updated }));
  };

  const handleRemoveSocialLink = (index: number) => {
    setProfile((prev) => ({
      ...prev,
      socialLinks: (prev.socialLinks || []).filter((_, i) => i !== index),
    }));
  };

  // GitHub Reorder & Visibility Handlers
  const moveRepo = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      toIndex < 0 ||
      toIndex >= orderedRepos.length ||
      fromIndex < 0 ||
      fromIndex >= orderedRepos.length
    ) {
      return;
    }

    const nextRepos = [...orderedRepos];
    const [moved] = nextRepos.splice(fromIndex, 1);
    nextRepos.splice(toIndex, 0, moved);

    setOrderedRepos(nextRepos);
    setWorkingConfig((prev) => ({
      ...prev,
      repoOrder: nextRepos.map((repo) => repo.title.toLowerCase()),
    }));
  };

  const handleToggleFeatured = (repoName: string) => {
    const lower = repoName.toLowerCase();
    setWorkingConfig((prev) => {
      const isAlreadyFeatured = prev.featuredRepoName === lower;
      if (isAlreadyFeatured) {
        return { ...prev, featuredRepoName: null };
      }
      // Unhide repo automatically if it is promoted to Featured
      return {
        ...prev,
        featuredRepoName: lower,
        hiddenRepoNames: prev.hiddenRepoNames.filter((n) => n !== lower),
      };
    });
  };

  const handleToggleHidden = (repoName: string) => {
    const lower = repoName.toLowerCase();
    setWorkingConfig((prev) => {
      const currentlyHidden = prev.hiddenRepoNames.includes(lower);
      if (currentlyHidden) {
        return {
          ...prev,
          hiddenRepoNames: prev.hiddenRepoNames.filter((n) => n !== lower),
        };
      }
      return {
        ...prev,
        hiddenRepoNames: [...prev.hiddenRepoNames, lower],
        featuredRepoName:
          prev.featuredRepoName === lower ? null : prev.featuredRepoName,
      };
    });
  };

  const handleToggleIncludeForks = (checked: boolean) => {
    setWorkingConfig((prev) => ({ ...prev, includeForks: checked }));
  };

  const handleToggleIncludeArchived = (checked: boolean) => {
    setWorkingConfig((prev) => ({ ...prev, includeArchived: checked }));
  };

  const handleSaveGithubConfig = async () => {
    setSavingGithub(true);
    setStatusMessage(null);
    try {
      const payload: IGithubShowcaseConfig = {
        repoOrder: orderedRepos.map((repo) => repo.title.toLowerCase()),
        featuredRepoName: workingConfig.featuredRepoName,
        hiddenRepoNames: workingConfig.hiddenRepoNames,
        includeForks: workingConfig.includeForks,
        includeArchived: workingConfig.includeArchived,
      };
      const res = await api.updateGithubConfig(payload);
      applyGithubOverview(res.data);
      setStatusMessage({
        type: 'success',
        text: 'GitHub repository order and visibility saved. Public cache refreshed.',
      });
      onRefreshData();
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Failed to save GitHub configuration',
      });
    } finally {
      setSavingGithub(false);
    }
  };

  const handleSyncGithub = async () => {
    setSyncing(true);
    setStatusMessage(null);
    try {
      const res = await api.syncGithubRepos();
      applyGithubOverview(res.data);
      if (res.data.fetchError) {
        setStatusMessage({
          type: 'error',
          text: res.data.fetchError,
        });
      } else {
        setStatusMessage({
          type: 'success',
          text: `Synced ${res.data.repos.length} repositories from GitHub.`,
        });
        onRefreshData();
      }
    } catch (err: any) {
      setGithubError(err.message || 'Failed to sync from GitHub.');
      setStatusMessage({
        type: 'error',
        text: err.message || 'Failed to sync from GitHub.',
      });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-paper text-ink flex flex-col">
      {/* Dashboard Topbar */}
      <header className="border-b border-rule bg-paper-2 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-8 w-8 shrink-0 rounded-[var(--radius-control)] bg-accent text-accent-ink font-mono font-bold flex items-center justify-center text-body">
            CMS
          </div>
          <div className="min-w-0">
            <h2 className="font-mono text-heading font-semibold text-ink truncate">
              Portfolio Console
            </h2>
            <p className="font-mono text-body text-muted truncate">
              Logged in as: {username}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-[var(--radius-control)] border border-rule bg-paper-3 px-3.5 py-2 font-mono text-body text-ink-2 hover:border-rule-2 hover:text-ink transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
          >
            Return to Portfolio
          </button>
          <button
            type="button"
            onClick={logout}
            aria-label="Log out"
            className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border border-rule bg-paper-3 text-ink-2 hover:border-rule-2 hover:text-ink transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
          >
            <X size={16} weight="bold" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main CMS Container */}
      <div className="flex-1 mx-auto w-full max-w-5xl p-4 sm:p-8">
        {/* Navigation Tabs */}
        <div className="flex border-b border-rule mb-8" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'profile'}
            onClick={() => setActiveTab('profile')}
            className={`flex min-h-[44px] items-center gap-2 px-5 py-3 font-mono text-body font-semibold border-b-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#DC2626] ${
              activeTab === 'profile'
                ? 'border-accent text-ink'
                : 'border-transparent text-muted hover:text-ink-2'
            }`}
          >
            <User size={16} weight="bold" aria-hidden="true" />
            Profile &amp; Bio
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'projects'}
            onClick={() => setActiveTab('projects')}
            className={`flex min-h-[44px] items-center gap-2 px-5 py-3 font-mono text-body font-semibold border-b-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#DC2626] ${
              activeTab === 'projects'
                ? 'border-accent text-ink'
                : 'border-transparent text-muted hover:text-ink-2'
            }`}
          >
            <GithubIcon className="h-4 w-4" />
            GitHub Repos ({visibleCount}/{orderedRepos.length})
          </button>
        </div>

        {/* Status Notification */}
        {statusMessage && (
          <div
            role="status"
            className={`mb-6 flex items-center gap-2.5 rounded-[var(--radius-control)] border p-4 text-body font-mono ${
              statusMessage.type === 'success'
                ? 'border-emerald-700/70 bg-emerald-950/30 text-emerald-300'
                : 'border-red-700/70 bg-red-950/30 text-red-300'
            }`}
          >
            {statusMessage.type === 'success' ? (
              <CheckCircle
                size={16}
                weight="bold"
                className="shrink-0 text-emerald-400"
                aria-hidden="true"
              />
            ) : (
              <WarningCircle
                size={16}
                weight="bold"
                className="shrink-0 text-red-400"
                aria-hidden="true"
              />
            )}
            <span>{statusMessage.text}</span>
          </div>
        )}

        {loading ? (
          <div className="py-20 flex justify-center" role="status" aria-label="Loading console">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-rule-2 border-t-accent" />
          </div>
        ) : activeTab === 'profile' ? (
          /* Profile Tab */
          <form onSubmit={handleSaveProfile} className="space-y-6 max-w-3xl">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label
                  htmlFor="profile-fullName"
                  className="block font-mono text-body text-ink-2 mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="profile-fullName"
                  type="text"
                  required
                  value={profile.fullName || ''}
                  onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
                  className="w-full min-h-[44px] rounded-[var(--radius-control)] border border-rule bg-paper-2 px-3.5 py-2 font-mono text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-headline"
                  className="block font-mono text-body text-ink-2 mb-1.5"
                >
                  Professional Headline
                </label>
                <input
                  id="profile-headline"
                  type="text"
                  required
                  value={profile.headline || ''}
                  onChange={(e) => setProfile({ ...profile, headline: e.target.value })}
                  className="w-full min-h-[44px] rounded-[var(--radius-control)] border border-rule bg-paper-2 px-3.5 py-2 font-mono text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-3 mb-2">
                <div>
                  <span className="font-mono text-body text-ink-2">
                    Bio (Rotating Hero Lines)
                  </span>
                  <p className="font-mono text-body text-muted mt-0.5">
                    Add multiple entries (max 40 characters each) to rotate them one after another on the hero section.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddBioItem}
                  disabled={(profile.bioItems || []).length >= 12}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded px-2 font-mono text-body text-ink-2 hover:text-ink disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                >
                  <Plus size={14} weight="bold" aria-hidden="true" />
                  Add Bio Line
                </button>
              </div>

              <div className="space-y-2.5">
                {(profile.bioItems && profile.bioItems.length > 0
                  ? profile.bioItems
                  : ['']
                ).map((item, idx, arr) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="w-6 shrink-0 text-right font-mono text-body text-muted tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <input
                      type="text"
                      maxLength={40}
                      aria-label={`Bio entry ${idx + 1}`}
                      placeholder="e.g. AI Engineer & Full Stack Developer"
                      value={item}
                      onChange={(e) => handleUpdateBioItem(idx, e.target.value)}
                      className="flex-1 min-w-0 min-h-[44px] rounded-[var(--radius-control)] border border-rule bg-paper-2 px-3.5 py-2 text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                    />
                    <span
                      className={`w-12 shrink-0 text-right font-mono text-body tabular-nums ${
                        item.length > 40
                          ? 'text-red-400'
                          : item.length === 40
                            ? 'text-ink-2'
                            : 'text-muted'
                      }`}
                    >
                      {item.length}/40
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleMoveBioItem(idx, idx - 1)}
                        disabled={idx === 0}
                        aria-label={`Move bio entry ${idx + 1} up`}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border border-rule bg-paper-2 text-muted hover:border-rule-2 hover:text-ink disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                      >
                        <ArrowUp size={14} weight="bold" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveBioItem(idx, idx + 1)}
                        disabled={idx === arr.length - 1}
                        aria-label={`Move bio entry ${idx + 1} down`}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border border-rule bg-paper-2 text-muted hover:border-rule-2 hover:text-ink disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                      >
                        <ArrowDown size={14} weight="bold" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveBioItem(idx)}
                        disabled={arr.length <= 1}
                        aria-label={`Remove bio entry ${idx + 1}`}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border border-rule bg-paper-2 text-muted hover:border-rule-2 hover:text-ink disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                      >
                        <Trash size={16} weight="bold" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Direct Cloudinary Uploaders */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-4 rounded-[var(--radius-card)] border border-rule bg-paper-2">
              <CloudinaryUploader
                type="avatar"
                label="Profile Avatar Image"
                currentUrl={profile.avatarUrl}
                onUploadSuccess={(url) => setProfile({ ...profile, avatarUrl: url })}
              />

              <CloudinaryUploader
                type="resume"
                label="Resume PDF Document"
                currentUrl={profile.resumeUrl}
                onUploadSuccess={(url) => setProfile({ ...profile, resumeUrl: url })}
              />
            </div>

            {/* Social Links */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <div>
                  <span className="font-mono text-body text-ink-2">Social Links</span>
                  <p className="font-mono text-body text-muted mt-0.5">
                    Set platform <code className="text-ink-2">github</code> to{' '}
                    <code className="text-ink-2">https://github.com/&lt;username&gt;</code>{' '}
                    to automatically sync your repositories.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddSocialLink}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded px-2 font-mono text-body text-ink-2 hover:text-ink cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                >
                  <Plus size={14} weight="bold" aria-hidden="true" />
                  Add Link
                </button>
              </div>

              <div className="space-y-3">
                {(profile.socialLinks || []).map((link, idx) => (
                  <div key={idx} className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <input
                      type="text"
                      aria-label={`Social link ${idx + 1} platform`}
                      placeholder="Platform (e.g. github)"
                      value={link.platform}
                      onChange={(e) =>
                        handleUpdateSocialLink(idx, 'platform', e.target.value)
                      }
                      className="sm:w-1/3 min-h-[44px] rounded-[var(--radius-control)] border border-rule bg-paper-2 px-3 py-2 font-mono text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                    />
                    <div className="flex flex-1 items-center gap-2">
                      <input
                        type="url"
                        aria-label={`Social link ${idx + 1} URL`}
                        placeholder="https://github.com/username"
                        value={link.url}
                        onChange={(e) =>
                          handleUpdateSocialLink(idx, 'url', e.target.value)
                        }
                        className="flex-1 min-h-[44px] rounded-[var(--radius-control)] border border-rule bg-paper-2 px-3 py-2 font-mono text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveSocialLink(idx)}
                        aria-label={`Remove social link ${idx + 1}`}
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-rule bg-paper-2 text-muted hover:border-rule-2 hover:text-ink cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                      >
                        <Trash size={16} weight="bold" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4">
              <button
                type="submit"
                className="min-h-[44px] rounded-[var(--radius-control)] bg-accent px-6 py-2.5 font-semibold text-body text-accent-ink hover:bg-accent-hover transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
              >
                Save Profile Changes
              </button>
            </div>
          </form>
        ) : (
          /* GitHub Showcase Manager Tab */
          <div className="space-y-6">
            {/* Connection Header Bar */}
            <div className="rounded-[var(--radius-card)] border border-rule bg-paper-2 p-4 sm:p-5 flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <GithubIcon className="h-4 w-4 text-ink" />
                    <span className="font-mono text-body font-semibold text-ink">
                      {githubData?.configured && githubData.username
                        ? `@${githubData.username}`
                        : 'GitHub not connected'}
                    </span>
                    {githubData?.source && (
                      <span className="rounded-[var(--radius-control)] border border-rule bg-paper-3 px-2 py-0.5 font-mono text-body text-ink-2 uppercase">
                        {githubData.source === 'profile'
                          ? 'From Profile Link'
                          : 'From GITHUB_USERNAME Env'}
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-body text-muted tabular-nums">
                    {githubData?.configured
                      ? `Showing ${visibleCount} visible of ${orderedRepos.length} fetched public repositories`
                      : 'Add your GitHub profile URL (https://github.com/<username>) in Profile & Bio.'}
                    {githubData?.rateLimitRemaining !== null &&
                      githubData?.rateLimitRemaining !== undefined && (
                        <span>
                          {' '}
                          &bull; API limit: {githubData.rateLimitRemaining}
                          {githubData.rateLimitLimit
                            ? `/${githubData.rateLimitLimit}`
                            : ''}{' '}
                          remaining
                        </span>
                      )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleSyncGithub}
                    disabled={syncing || !githubData?.configured}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-control)] border border-rule bg-paper-3 px-4 py-2 font-mono text-body text-ink hover:border-rule-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                  >
                    <ArrowClockwise
                      size={14}
                      weight="bold"
                      className={syncing ? 'animate-spin' : ''}
                      aria-hidden="true"
                    />
                    {syncing ? 'Syncing...' : 'Sync from GitHub'}
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveGithubConfig}
                    disabled={savingGithub || !githubData?.configured || !hasUnsavedChanges}
                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-control)] px-4 py-2 font-semibold text-body transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] ${
                      hasUnsavedChanges
                        ? 'bg-accent text-accent-ink hover:bg-accent-hover'
                        : 'border border-rule bg-paper-3 text-ink-2'
                    }`}
                  >
                    <FloppyDisk size={14} weight="bold" aria-hidden="true" />
                    {savingGithub ? 'Saving...' : 'Save Order & Visibility'}
                  </button>
                </div>
              </div>

              {/* Filter Toggles */}
              {githubData?.configured && (
                <div className="flex flex-wrap items-center gap-6 pt-3 border-t border-rule">
                  <label className="inline-flex min-h-[44px] items-center gap-2.5 font-mono text-body text-ink-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={workingConfig.includeForks}
                      onChange={(e) => handleToggleIncludeForks(e.target.checked)}
                      className="h-4 w-4 accent-[#DC2626] rounded"
                    />
                    Include forks (save &amp; sync to apply)
                  </label>

                  <label className="inline-flex min-h-[44px] items-center gap-2.5 font-mono text-body text-ink-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={workingConfig.includeArchived}
                      onChange={(e) => handleToggleIncludeArchived(e.target.checked)}
                      className="h-4 w-4 accent-[#DC2626] rounded"
                    />
                    Include archived repos (save &amp; sync to apply)
                  </label>
                </div>
              )}
            </div>

            {/* Unconfigured Warning */}
            {githubData && !githubData.configured && !githubError && (
              <div className="rounded-[var(--radius-card)] border border-rule-2 bg-paper-2 p-6 sm:p-8 space-y-4">
                <div className="flex items-start gap-3">
                  <WarningCircle
                    size={20}
                    weight="bold"
                    className="shrink-0 text-accent mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-2">
                    <h3 className="text-heading font-bold text-ink">
                      Connect your GitHub profile URL
                    </h3>
                    <p className="text-body text-ink-2 leading-relaxed max-w-[60ch]">
                      Your portfolio automatically reads public repositories from the GitHub
                      username in your <strong className="text-ink">Social Links</strong>.
                      Currently no valid profile URL (for example{' '}
                      <code className="font-mono text-body text-ink">
                        https://github.com/your-username
                      </code>
                      ) is configured. You can also set{' '}
                      <code className="font-mono text-body text-ink">GITHUB_USERNAME</code> in{' '}
                      <code className="font-mono text-body text-ink">server/.env</code>.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-control)] bg-accent px-5 py-2 text-body font-semibold text-accent-ink hover:bg-accent-hover transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                >
                  Open Profile &amp; Bio
                </button>
              </div>
            )}

            {/* GitHub Fetch Error */}
            {githubError && (
              <div className="rounded-[var(--radius-card)] border border-red-700/70 bg-red-950/30 p-5 text-body font-mono text-red-200 flex items-center justify-between gap-4">
                <span>{githubError}</span>
                <button
                  type="button"
                  onClick={() => (githubData?.configured ? handleSyncGithub() : loadData())}
                  className="min-h-[44px] shrink-0 rounded-[var(--radius-control)] border border-red-700/70 px-3.5 py-2 text-body text-red-100 hover:bg-red-900/40 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Repository Ordering List */}
            {githubData?.configured && !githubError && (
              <div className="space-y-3">
                {orderedRepos.length === 0 ? (
                  <div className="py-16 px-6 text-center border border-dashed border-rule-2 bg-paper-2 rounded-[var(--radius-card)]">
                    <p className="font-mono text-body text-ink-2">
                      No public repositories matched your current filters.
                    </p>
                  </div>
                ) : (
                  <>
                    <p className="font-mono text-body text-muted">
                      Drag rows or use the arrow buttons to set your exact showcase order.
                      Click the star to choose the Featured project, or the eye icon to hide
                      a repository from your portfolio.
                    </p>

                    {orderedRepos.map((repo, index) => {
                      const lowerName = repo.title.toLowerCase();
                      const isHidden = hiddenSet.has(lowerName);
                      const isFeatured =
                        workingConfig.featuredRepoName === lowerName && !isHidden;

                      return (
                        <div
                          key={repo._id}
                          draggable
                          onDragStart={() => setDragIndex(index)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (dragIndex !== null && dragIndex !== index) {
                              moveRepo(dragIndex, index);
                            }
                            setDragIndex(null);
                          }}
                          onDragEnd={() => setDragIndex(null)}
                          className={`rounded-[var(--radius-card)] border p-4 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                            dragIndex === index
                              ? 'border-accent bg-paper-3'
                              : isHidden
                                ? 'border-rule bg-paper/60 opacity-65'
                                : 'border-rule bg-paper-2 hover:border-rule-2'
                          }`}
                        >
                          {/* Left: Drag Handle, Position, Metadata */}
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <span
                              className="hidden sm:flex h-11 w-6 shrink-0 items-center justify-center text-muted cursor-grab active:cursor-grabbing"
                              aria-hidden="true"
                            >
                              <DotsSixVertical size={18} weight="bold" />
                            </span>

                            <span className="inline-flex h-11 min-w-[2.5rem] shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-rule bg-paper-3 font-mono text-body font-semibold text-ink tabular-nums px-2">
                              #{index + 1}
                            </span>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <h4 className="font-bold text-ink text-heading break-words">
                                  {repo.title}
                                </h4>
                                {isFeatured && (
                                  <span className="inline-flex items-center gap-1 rounded-[var(--radius-control)] bg-accent px-2 py-0.5 font-mono text-body font-bold text-accent-ink uppercase">
                                    <Star size={10} weight="fill" aria-hidden="true" />
                                    Featured
                                  </span>
                                )}
                                {isHidden && (
                                  <span className="rounded-[var(--radius-control)] border border-rule-2 px-2 py-0.5 font-mono text-body text-muted uppercase">
                                    Hidden
                                  </span>
                                )}
                                {repo.github?.isFork && (
                                  <span className="rounded-[var(--radius-control)] border border-rule px-2 py-0.5 font-mono text-body text-ink-2 uppercase">
                                    Fork
                                  </span>
                                )}
                                {repo.github?.isArchived && (
                                  <span className="rounded-[var(--radius-control)] border border-rule px-2 py-0.5 font-mono text-body text-muted uppercase">
                                    Archived
                                  </span>
                                )}
                              </div>

                              <p className="text-body text-ink-2 line-clamp-1 mb-2">
                                {repo.description || 'No description on GitHub.'}
                              </p>

                              {repo.github && (
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-body text-muted tabular-nums">
                                  {repo.github.language && (
                                    <span className="text-ink-2">{repo.github.language}</span>
                                  )}
                                  <span className="inline-flex items-center gap-1">
                                    <Star size={12} weight="bold" aria-hidden="true" />
                                    {repo.github.stars}
                                  </span>
                                  <span className="inline-flex items-center gap-1">
                                    <GitFork size={12} weight="bold" aria-hidden="true" />
                                    {repo.github.forks}
                                  </span>
                                  {repo.repoUrl && (
                                    <a
                                      href={repo.repoUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-ink-2 hover:text-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] rounded"
                                    >
                                      GitHub
                                      <ArrowUpRight size={11} weight="bold" aria-hidden="true" />
                                    </a>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Right: Ordering & Visibility Controls */}
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => moveRepo(index, 0)}
                              disabled={index === 0}
                              aria-label={`Move ${repo.title} to top`}
                              title="Move to top"
                              className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border border-rule bg-paper-3 text-ink-2 hover:border-rule-2 hover:text-ink disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                            >
                              <ArrowLineUp size={15} weight="bold" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => moveRepo(index, index - 1)}
                              disabled={index === 0}
                              aria-label={`Move ${repo.title} up`}
                              title="Move up"
                              className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border border-rule bg-paper-3 text-ink-2 hover:border-rule-2 hover:text-ink disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                            >
                              <ArrowUp size={15} weight="bold" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => moveRepo(index, index + 1)}
                              disabled={index === orderedRepos.length - 1}
                              aria-label={`Move ${repo.title} down`}
                              title="Move down"
                              className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border border-rule bg-paper-3 text-ink-2 hover:border-rule-2 hover:text-ink disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                            >
                              <ArrowDown size={15} weight="bold" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleFeatured(repo.title)}
                              aria-pressed={isFeatured}
                              aria-label={
                                isFeatured
                                  ? `Unset ${repo.title} as featured`
                                  : `Set ${repo.title} as featured`
                              }
                              title={isFeatured ? 'Featured project' : 'Set as featured'}
                              className={`inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] ${
                                isFeatured
                                  ? 'border-accent bg-accent text-accent-ink hover:bg-accent-hover'
                                  : 'border-rule bg-paper-3 text-ink-2 hover:border-rule-2 hover:text-ink'
                              }`}
                            >
                              <Star
                                size={15}
                                weight={isFeatured ? 'fill' : 'bold'}
                                aria-hidden="true"
                              />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleHidden(repo.title)}
                              aria-pressed={isHidden}
                              aria-label={
                                isHidden
                                  ? `Show ${repo.title} on portfolio`
                                  : `Hide ${repo.title} from portfolio`
                              }
                              title={isHidden ? 'Hidden from portfolio' : 'Visible on portfolio'}
                              className={`inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] ${
                                isHidden
                                  ? 'border-rule-2 bg-paper text-muted hover:text-ink'
                                  : 'border-rule bg-paper-3 text-ink-2 hover:border-rule-2 hover:text-ink'
                              }`}
                            >
                              {isHidden ? (
                                <EyeSlash size={15} weight="bold" aria-hidden="true" />
                              ) : (
                                <Eye size={15} weight="bold" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
