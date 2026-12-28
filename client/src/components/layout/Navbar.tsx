import React from 'react';
import { ArrowUpRight } from '@phosphor-icons/react';

interface NavbarProps {
  fullName?: string;
  resumeUrl?: string;
}

export const Navbar: React.FC<NavbarProps> = ({ fullName, resumeUrl }) => {
  const displayName = fullName || 'Portfolio';
  const initials = fullName
    ? fullName
        .split(' ')
        .map((part) => part[0])
        .filter(Boolean)
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : '/';

  const linkClass =
    'inline-flex min-h-[44px] items-center rounded px-1 text-body font-medium text-[#A1A1AA] transition-colors hover:text-[#FAFAFA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]';

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#242429]/80 bg-black/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <a
          href="#about"
          aria-label={fullName ? `${fullName} home` : 'Portfolio home'}
          className="group inline-flex min-h-[44px] shrink-0 items-center gap-2.5 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[#242429] bg-[#141417] font-mono text-body font-bold text-[#FAFAFA] transition-colors group-hover:border-[#DC2626]">
            {initials}
          </span>
          <span className="hidden sm:inline font-mono text-body tracking-wide text-[#A1A1AA] transition-colors group-hover:text-[#FAFAFA]">
            {displayName}
          </span>
        </a>

        <nav aria-label="Primary navigation" className="flex items-center gap-3 sm:gap-7">
          <a href="#about" className={linkClass}>
            About
          </a>
          <a href="#featured" className={linkClass}>
            Featured
          </a>
          <a href="#projects" className={linkClass}>
            Projects
          </a>
          {resumeUrl && (
            <a
              href={resumeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`${linkClass} gap-1 whitespace-nowrap`}
            >
              Resume
              <ArrowUpRight size={14} weight="bold" aria-hidden="true" />
            </a>
          )}
        </nav>
      </div>
    </header>
  );
};
