import React, { useEffect, useState } from 'react';
import { IProject } from '../../types';
import { ArrowRight, ArrowUpRight, GitFork, Sparkle, Star } from '@phosphor-icons/react';
import { GithubIcon } from '../common/Icons';

interface FeaturedProjectProps {
  project: IProject | null;
  onSelectProject: (project: IProject) => void;
}

function formatRepoDate(iso?: string): string | null {
  if (!iso) return null;
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return null;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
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

export const FeaturedProject: React.FC<FeaturedProjectProps> = ({
  project,
  onSelectProject,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [project?.thumbnailUrl]);

  if (!project) return null;

  const updatedLabel = formatRepoDate(project.github?.pushedAt || project.updatedAt);

  return (
    <section
      id="featured"
      aria-labelledby="featured-heading"
      className="py-20 border-b border-rule bg-paper"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex items-center gap-2 mb-8">
          <Sparkle size={16} weight="fill" className="text-accent" aria-hidden="true" />
          <h2
            id="featured-heading"
            className="font-mono text-body uppercase tracking-widest text-muted"
          >
            Primary Showcase
          </h2>
        </div>

        <div className="bento-cell rounded-[var(--radius-card)] grid grid-cols-1 lg:grid-cols-12 gap-8 p-6 sm:p-10">
          {/* Details */}
          <div className="lg:col-span-7 flex flex-col justify-between min-w-0">
            <div>
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <span className="inline-flex items-center rounded-[var(--radius-control)] border border-rule-2 bg-paper-3 px-2.5 py-0.5 font-mono text-body font-medium text-ink uppercase tracking-wider">
                  Featured Repository
                </span>
                <span className="font-mono text-body text-muted">#{project.slug}</span>
              </div>

              <h3 className="mb-4">
                <button
                  type="button"
                  onClick={() => onSelectProject(project)}
                  className="text-left text-heading font-bold text-ink hover:text-ink-2 transition-colors cursor-pointer min-h-[44px] rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] break-words"
                >
                  {project.title}
                </button>
              </h3>

              <p className="text-body text-ink-2 leading-relaxed mb-6 max-w-[65ch]">
                {project.description || 'Public GitHub repository.'}
              </p>

              {/* GitHub Metadata Row */}
              {project.github && (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-6 font-mono text-body text-muted tabular-nums">
                  {project.github.language && (
                    <span className="inline-flex items-center gap-2 text-ink-2">
                      <span
                        className="h-2 w-2 rounded-full bg-accent"
                        aria-hidden="true"
                      />
                      {project.github.language}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Star size={14} weight="bold" aria-hidden="true" />
                    {project.github.stars}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <GitFork size={14} weight="bold" aria-hidden="true" />
                    {project.github.forks}
                  </span>
                  {updatedLabel && <span>Updated {updatedLabel}</span>}
                </div>
              )}

              {/* Tech Stack */}
              {project.techStack.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-8">
                  {project.techStack.map((tech) => (
                    <span
                      key={tech}
                      className="rounded-[var(--radius-control)] border border-rule bg-paper-3 px-2.5 py-1 font-mono text-body text-ink-2"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Action Links */}
            <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-rule">
              {project.liveUrl && (
                <a
                  href={project.liveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-control)] bg-accent px-4 py-2 text-body font-semibold text-accent-ink hover:bg-accent-hover transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                >
                  Live Deployment
                  <ArrowUpRight size={14} weight="bold" aria-hidden="true" />
                </a>
              )}

              {project.repoUrl && (
                <a
                  href={project.repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-control)] border border-rule bg-paper-3 px-4 py-2 text-body font-semibold text-ink hover:border-rule-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
                >
                  <GithubIcon className="h-3.5 w-3.5 text-ink-2" />
                  Repository
                </a>
              )}

              <button
                type="button"
                onClick={() => onSelectProject(project)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded px-2 text-body font-mono text-ink-2 hover:text-ink transition-colors ml-auto cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
              >
                Inspect Details
                <ArrowRight size={14} weight="bold" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Thumbnail Button */}
          <div className="lg:col-span-5 flex items-stretch">
            <button
              type="button"
              onClick={() => onSelectProject(project)}
              aria-label={`Inspect ${project.title} details`}
              className="group relative w-full overflow-hidden rounded-[var(--radius-card)] border border-rule bg-paper-3 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
            >
              <div className="relative aspect-video lg:aspect-auto lg:h-full w-full min-h-[200px] overflow-hidden">
                {project.thumbnailUrl && !imgFailed ? (
                  <img
                    src={project.thumbnailUrl}
                    alt={`${project.title} repository preview`}
                    loading="lazy"
                    decoding="async"
                    onError={() => setImgFailed(true)}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-paper-3 p-6 text-center">
                    <span className="font-display text-heading font-bold tracking-tight text-ink">
                      {getRepoMonogram(project.title)}
                    </span>
                    <span className="mt-2 font-mono text-body text-muted break-all">
                      {project.github?.fullName || project.title}
                    </span>
                  </div>
                )}
              </div>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
