import React, { useEffect, useState } from 'react';
import { IProject } from '../../types';
import {
  ArrowUpRight,
  GitBranch,
  GitFork,
  Star,
  Terminal,
  X,
} from '@phosphor-icons/react';
import { GithubIcon } from '../common/Icons';

interface ProjectModalProps {
  project: IProject | null;
  onClose: () => void;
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

export const ProjectModal: React.FC<ProjectModalProps> = ({ project, onClose }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [project?.thumbnailUrl]);

  useEffect(() => {
    if (!project) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [project, onClose]);

  if (!project) return null;

  const updatedLabel = formatRepoDate(project.github?.pushedAt || project.updatedAt);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-modal-title"
        className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-[var(--radius-card)] border border-rule bg-paper-2 p-6 sm:p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close project details"
          className="absolute top-4 right-4 inline-flex h-11 w-11 items-center justify-center rounded-full border border-rule bg-paper-3 text-ink-2 hover:border-rule-2 hover:text-ink transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
        >
          <X size={18} weight="bold" aria-hidden="true" />
        </button>

        {/* Thumbnail */}
        <div className="rounded-[var(--radius-card)] overflow-hidden aspect-video border border-rule bg-paper-3 mb-6 mt-8 sm:mt-6">
          {project.thumbnailUrl && !imgFailed ? (
            <img
              src={project.thumbnailUrl}
              alt={`${project.title} repository preview`}
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
              <span className="font-display text-heading font-bold tracking-tight text-ink">
                {getRepoMonogram(project.title)}
              </span>
              <span className="mt-2 font-mono text-body text-muted">
                {project.github?.fullName || project.title}
              </span>
            </div>
          )}
        </div>

        {/* Header Details */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 font-mono text-body text-muted">
          <span>slug: {project.slug}</span>
          {project.isTop && (
            <span className="rounded-[var(--radius-control)] bg-accent px-2 py-0.5 text-body font-bold text-accent-ink uppercase">
              Featured
            </span>
          )}
          {project.github?.isFork && (
            <span className="rounded-[var(--radius-control)] border border-rule px-2 py-0.5 text-body text-ink-2 uppercase">
              Fork
            </span>
          )}
          {project.github?.isArchived && (
            <span className="rounded-[var(--radius-control)] border border-rule px-2 py-0.5 text-body text-muted uppercase">
              Archived
            </span>
          )}
        </div>

        <h3
          id="project-modal-title"
          className="text-heading font-bold text-ink mb-4 break-words"
        >
          {project.title}
        </h3>

        {/* GitHub Telemetry */}
        {project.github && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-5 pb-4 border-b border-rule font-mono text-body text-muted tabular-nums">
            {project.github.language && (
              <span className="inline-flex items-center gap-1.5 text-ink-2">
                <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
                {project.github.language}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Star size={14} weight="bold" aria-hidden="true" />
              {project.github.stars} stars
            </span>
            <span className="inline-flex items-center gap-1.5">
              <GitFork size={14} weight="bold" aria-hidden="true" />
              {project.github.forks} forks
            </span>
            <span className="inline-flex items-center gap-1.5">
              <GitBranch size={14} weight="bold" aria-hidden="true" />
              {project.github.defaultBranch}
            </span>
            {updatedLabel && <span>Updated {updatedLabel}</span>}
          </div>
        )}

        {/* Tech Stack */}
        {project.techStack.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-6">
            {project.techStack.map((tech) => (
              <span
                key={tech}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-rule bg-paper-3 px-2.5 py-1 font-mono text-body text-ink-2"
              >
                <Terminal size={12} weight="bold" className="text-muted" aria-hidden="true" />
                {tech}
              </span>
            ))}
          </div>
        )}

        {/* Description */}
        <div className="text-ink-2 text-body leading-relaxed mb-8 whitespace-pre-line">
          {project.description || 'Public GitHub repository.'}
        </div>

        {/* External Links */}
        <div className="flex flex-wrap items-center gap-3 pt-6 border-t border-rule">
          {project.liveUrl && (
            <a
              href={project.liveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-control)] bg-accent px-4 py-2 text-body font-semibold text-accent-ink hover:bg-accent-hover transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
            >
              Visit Live Deployment
              <ArrowUpRight size={14} weight="bold" aria-hidden="true" />
            </a>
          )}

          {project.repoUrl && (
            <a
              href={project.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-control)] border border-rule bg-paper-3 px-4 py-2 text-body font-semibold text-ink hover:border-rule-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
            >
              <GithubIcon className="h-3.5 w-3.5 text-ink-2" />
              Inspect Source Code
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            className="ml-auto inline-flex min-h-[44px] items-center rounded px-3 font-mono text-body text-ink-2 hover:text-ink transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
};
