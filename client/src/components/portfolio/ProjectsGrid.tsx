import React, { useMemo, useState } from 'react';
import { IProject } from '../../types';
import {
  ArrowClockwise,
  ArrowRight,
  ArrowUpRight,
  GitFork,
  Stack,
  Star,
} from '@phosphor-icons/react';
import { GithubIcon } from '../common/Icons';

interface ProjectsGridProps {
  projects: IProject[];
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
  onSelectProject: (project: IProject) => void;
}

function formatShortDate(iso?: string): string | null {
  if (!iso) return null;
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return null;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    year: 'numeric',
  }).format(new Date(timestamp));
}

function getRepoMonogram(title: string): string {
  const parts = title
    .replace(/[-_.]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'GH';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export const ProjectsGrid: React.FC<ProjectsGridProps> = ({
  projects,
  loading,
  error,
  onRetry,
  onSelectProject,
}) => {
  const [selectedTag, setSelectedTag] = useState<string>('All');
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());

  const handleImageError = (projectId: string) => {
    setFailedImages((prev) => {
      if (prev.has(projectId)) return prev;
      const next = new Set(prev);
      next.add(projectId);
      return next;
    });
  };

  // Extract unique tech tags
  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    projects.forEach((p) => p.techStack.forEach((t) => tagSet.add(t)));
    return ['All', ...Array.from(tagSet)];
  }, [projects]);

  // Filter projects by selected tag
  const filteredProjects = useMemo(() => {
    if (selectedTag === 'All') return projects;
    return projects.filter((p) => p.techStack.includes(selectedTag));
  }, [projects, selectedTag]);

  return (
    <section
      id="projects"
      aria-labelledby="projects-heading"
      className="py-24 border-b border-rule bg-paper"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Stack size={16} weight="bold" className="text-accent" aria-hidden="true" />
              <h2 className="font-mono text-body uppercase tracking-widest text-muted">
                GitHub Repositories
              </h2>
            </div>
            <h3 id="projects-heading" className="text-heading font-extrabold text-ink">
              Selected Engineering Projects
            </h3>
          </div>

          {/* Filter Badges */}
          {allTags.length > 1 && (
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-label="Filter projects by technology"
            >
              {allTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={selectedTag === tag}
                  onClick={() => setSelectedTag(tag)}
                  className={`min-h-[44px] rounded-[var(--radius-control)] px-3.5 py-2 font-mono text-body transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] ${
                    selectedTag === tag
                      ? 'bg-accent text-accent-ink font-semibold'
                      : 'border border-rule bg-paper-2 text-ink-2 hover:border-rule-2 hover:text-ink'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <div className="py-20 flex justify-center" role="status" aria-label="Loading repositories">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-rule-2 border-t-accent" />
          </div>
        ) : error ? (
          <div className="py-16 px-6 text-center border border-rule bg-paper-2 rounded-[var(--radius-card)]">
            <p className="font-mono text-body text-ink-2 mb-5">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-control)] bg-accent px-5 py-2 text-body font-semibold text-accent-ink hover:bg-accent-hover transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
              >
                <ArrowClockwise size={14} weight="bold" aria-hidden="true" />
                Retry loading
              </button>
            )}
          </div>
        ) : projects.length === 0 ? (
          <div className="py-16 px-6 text-center border border-dashed border-rule-2 bg-paper-2 rounded-[var(--radius-card)]">
            <p className="font-mono text-body text-ink-2">
              No GitHub repositories are currently configured for display.
            </p>
            <p className="mt-2 font-mono text-body text-muted">
              Connect your GitHub profile URL in the Admin Console to showcase your repositories.
            </p>
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="py-16 px-6 text-center border border-dashed border-rule-2 rounded-[var(--radius-card)]">
            <p className="font-mono text-body text-muted">
              No repositories found matching filter &ldquo;{selectedTag}&rdquo;.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProjects.map((project) => {
              const showFallback = !project.thumbnailUrl || failedImages.has(project._id);
              const updatedLabel = formatShortDate(project.github?.pushedAt || project.updatedAt);

              return (
                <article
                  key={project._id}
                  className="bento-cell rounded-[var(--radius-card)] flex flex-col justify-between group"
                >
                  <div className="flex flex-col flex-1">
                    {/* Thumbnail trigger */}
                    <button
                      type="button"
                      onClick={() => onSelectProject(project)}
                      aria-label={`Inspect ${project.title}`}
                      className="relative aspect-video w-full overflow-hidden rounded-t-[var(--radius-card)] bg-paper-3 border-b border-rule cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                    >
                      {showFallback ? (
                        <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
                          <span className="font-display text-heading font-bold tracking-tight text-ink">
                            {getRepoMonogram(project.title)}
                          </span>
                          <span className="mt-1 font-mono text-body text-muted truncate max-w-full">
                            {project.github?.language || project.slug}
                          </span>
                        </div>
                      ) : (
                        <img
                          src={project.thumbnailUrl}
                          alt={`${project.title} preview`}
                          loading="lazy"
                          onError={() => handleImageError(project._id)}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      )}
                      {project.isTop && (
                        <span className="absolute top-2.5 right-2.5 rounded-[var(--radius-control)] bg-accent px-2 py-0.5 font-mono text-body font-bold text-accent-ink uppercase tracking-wide">
                          Top
                        </span>
                      )}
                    </button>

                    {/* Body */}
                    <div className="p-5 flex flex-col flex-1">
                      <h4 className="mb-2">
                        <button
                          type="button"
                          onClick={() => onSelectProject(project)}
                          className="text-left text-heading font-bold text-ink hover:text-ink-2 transition-colors cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] break-words"
                        >
                          {project.title}
                        </button>
                      </h4>

                      <p className="text-body text-ink-2 leading-relaxed line-clamp-3 mb-4 flex-1">
                        {project.description || 'Public GitHub repository.'}
                      </p>

                      {/* GitHub Metadata */}
                      {project.github && (
                        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 mb-4 font-mono text-body text-muted tabular-nums">
                          {project.github.language && (
                            <span className="inline-flex items-center gap-1.5 text-ink-2">
                              <span
                                className="h-1.5 w-1.5 rounded-full bg-accent"
                                aria-hidden="true"
                              />
                              {project.github.language}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Star size={12} weight="bold" aria-hidden="true" />
                            {project.github.stars}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <GitFork size={12} weight="bold" aria-hidden="true" />
                            {project.github.forks}
                          </span>
                          {updatedLabel && <span className="ml-auto">{updatedLabel}</span>}
                        </div>
                      )}

                      {/* Tech Badges */}
                      {project.techStack.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {project.techStack.slice(0, 4).map((tech) => (
                            <span
                              key={tech}
                              className="rounded-[var(--radius-control)] border border-rule bg-paper-3 px-2 py-0.5 font-mono text-body text-ink-2"
                            >
                              {tech}
                            </span>
                          ))}
                          {project.techStack.length > 4 && (
                            <span className="rounded-[var(--radius-control)] border border-rule px-1.5 py-0.5 font-mono text-body text-muted">
                              +{project.techStack.length - 4}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="px-4 py-2 flex items-center justify-between border-t border-rule">
                    <button
                      type="button"
                      onClick={() => onSelectProject(project)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded px-1.5 text-body font-mono text-ink-2 hover:text-ink transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                    >
                      Details
                      <ArrowRight size={13} weight="bold" aria-hidden="true" />
                    </button>

                    <div className="flex items-center gap-1">
                      {project.repoUrl && (
                        <a
                          href={project.repoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`View ${project.title} on GitHub`}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] text-muted hover:text-ink transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                        >
                          <GithubIcon className="h-4 w-4" />
                        </a>
                      )}
                      {project.liveUrl && (
                        <a
                          href={project.liveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open live site for ${project.title}`}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] text-muted hover:text-ink transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                        >
                          <ArrowUpRight size={16} weight="bold" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
