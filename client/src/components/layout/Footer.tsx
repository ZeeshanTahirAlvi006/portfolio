import React, { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { ISocialLink } from '../../types';

interface FooterProps {
  socialLinks?: ISocialLink[];
  fullName?: string;
}

export const Footer: React.FC<FooterProps> = ({ socialLinks, fullName }) => {
  const [isHealthy, setIsHealthy] = useState<boolean | null>(null);

  useEffect(() => {
    api
      .getHealth()
      .then((res) => setIsHealthy(res.status === 'ok'))
      .catch(() => setIsHealthy(false));
  }, []);

  return (
    <footer className="w-full border-t border-neutral-900 bg-black py-12 px-4 sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 md:flex-row text-body text-neutral-500">
        <div className="flex flex-col items-center gap-2 md:items-start">
          <p className="font-mono">
            &copy; {new Date().getFullYear()} {fullName || 'Zeeshan'}.
          </p>
          <div className="flex items-center gap-2 font-mono text-body">
            <span
              className={`h-2 w-2 rounded-full ${isHealthy === true
                ? 'bg-emerald-400 animate-pulse'
                : isHealthy === false
                  ? 'bg-rose-500'
                  : 'bg-neutral-600'
                }`}
            />
            <span>
              {isHealthy === true
                ? 'API is active'
                : isHealthy === false
                  ? 'API is sleeping'
                  : 'Probing API...'}
            </span>
          </div>
        </div>

        {socialLinks && socialLinks.length > 0 && (
          <div className="flex items-center gap-6 font-mono text-body">
            {socialLinks.map((link) => (
              <a
                key={link.platform}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="capitalize hover:text-white transition-colors"
              >
                {link.platform}
              </a>
            ))}
          </div>
        )}
      </div>
    </footer>
  );
};
