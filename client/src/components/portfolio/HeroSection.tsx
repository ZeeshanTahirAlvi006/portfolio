import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig, useReducedMotion } from 'motion/react';
import LetterSwapForward from '@/components/fancy/text/letter-swap-forward-anim';
import TextRotate from '@/components/fancy/text/text-rotate';
import { IProfile, IProject } from '@/types';
import './Hero.css';

export type HeroLoadStatus = 'loading' | 'ready' | 'error';

export interface HeroLoadReport {
  status: HeroLoadStatus;
  reason?: string;
}

export interface HeroSectionProps {
  profile: IProfile | null;
  topProject: IProject | null;
  projects: IProject[];
  loading: boolean;
  error: string | null;
  revealed?: boolean;
  fromIntro?: boolean;
  retryNonce?: number;
  onLoadStatusChange?: (report: HeroLoadReport) => void;
  onSelectProject: (project: IProject) => void;
  onRetry: () => void;
}

function waitForHeroFonts(timeoutMs = 4000): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document) || !document.fonts?.ready) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timerId);
      resolve();
    };
    const timerId = window.setTimeout(finish, timeoutMs);
    document.fonts.ready.then(finish, finish);
  });
}

function splitNameLines(fullName: string): [string, string] {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return [parts[0] || '', ''];
  return [parts[0], parts.slice(1).join(' ')];
}

function formatPlatformLabel(platform: string): string {
  const key = platform.trim().toLowerCase();
  if (key === 'github') return 'GitHub';
  if (key === 'linkedin') return 'LinkedIn';
  if (key === 'instagram') return 'Instagram';
  if (key === 'twitter' || key === 'x') return 'X';
  if (key === 'youtube') return 'YouTube';
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  profile,
  loading,
  error,
  revealed = true,
  fromIntro = false,
  retryNonce = 0,
  onLoadStatusChange,
  onRetry,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef<boolean>(!revealed);
  const fromIntroRef = useRef<boolean>(fromIntro);
  const introStartedAtRef = useRef<number>(performance.now());
  const onLoadStatusChangeRef = useRef(onLoadStatusChange);
  const heroStartedRef = useRef<boolean>(false);
  const startHeroNowRef = useRef<(() => void) | null>(null);
  onLoadStatusChangeRef.current = onLoadStatusChange;
  pausedRef.current = !revealed;
  const [sceneError, setSceneError] = useState('');
  const [posterFailed, setPosterFailed] = useState(false);
  const [bioHovered, setBioHovered] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  const hasProfile = Boolean(profile);
  const avatarUrl = profile?.avatarUrl?.trim() || '';

  useEffect(() => {
    introStartedAtRef.current = performance.now();
  }, [retryNonce]);

  useEffect(() => {
    setPosterFailed(false);
  }, [avatarUrl, retryNonce]);

  useEffect(() => {
    pausedRef.current = !revealed;
    if (revealed && !heroStartedRef.current && startHeroNowRef.current) {
      startHeroNowRef.current();
    }
  }, [revealed]);

  // Immediately warm the heroScene chunk and wood texture at t = 0 in parallel with getProfile()
  useEffect(() => {
    if (!fromIntroRef.current) return;
    let cancelled = false;
    import('./heroScene')
      .then(({ prefetchHeroAssets }) => {
        if (!cancelled) prefetchHeroAssets();
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [retryNonce]);

  // Strict readiness pipeline: Profile API + wood/portrait textures + first painted WebGL frame + capped fonts
  useEffect(() => {
    if (loading) {
      onLoadStatusChangeRef.current?.({ status: 'loading' });
      return;
    }

    if (!hasProfile) {
      onLoadStatusChangeRef.current?.({
        status: 'error',
        reason: error || 'Unable to load portfolio profile.',
      });
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      onLoadStatusChangeRef.current?.({
        status: 'error',
        reason: 'Hero canvas element is unavailable.',
      });
      return;
    }

    setSceneError('');
    heroStartedRef.current = false;
    onLoadStatusChangeRef.current?.({ status: 'loading' });
    const stop = new AbortController();
    let timerId: number | null = null;

    if (avatarUrl) {
      import('./heroScene')
        .then(({ prefetchHeroAssets }) => {
          if (!stop.signal.aborted) prefetchHeroAssets(avatarUrl);
        })
        .catch(() => undefined);
    }

    const fontsReady = waitForHeroFonts(4000);

    const launch = () => {
      if (heroStartedRef.current || stop.signal.aborted) return;
      heroStartedRef.current = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }

      const scenePainted = import('./heroScene').then(
        ({ startHero }) =>
          new Promise<void>((resolve, reject) => {
            if (stop.signal.aborted) {
              resolve();
              return;
            }
            const onAbort = () => resolve();
            stop.signal.addEventListener('abort', onAbort, { once: true });
            startHero(canvas, avatarUrl || undefined, stop.signal, {
              pausedRef,
              initialElapsed: fromIntroRef.current ? 2.4 : 0,
              strictPortrait: true,
              onReady: () => {
                stop.signal.removeEventListener('abort', onAbort);
                resolve();
              },
            }).catch((err: unknown) => {
              stop.signal.removeEventListener('abort', onAbort);
              reject(err);
            });
          })
      );

      Promise.all([scenePainted, fontsReady])
        .then(() => {
          if (!stop.signal.aborted) {
            onLoadStatusChangeRef.current?.({ status: 'ready' });
          }
        })
        .catch((err: unknown) => {
          if (!stop.signal.aborted) {
            const reason =
              err instanceof Error && err.message
                ? err.message
                : 'Hero 3D scene failed to initialize.';
            setSceneError(reason);
            onLoadStatusChangeRef.current?.({ status: 'error', reason });
          }
        });
    };

    startHeroNowRef.current = launch;

    if (fromIntroRef.current && pausedRef.current) {
      const elapsed = performance.now() - introStartedAtRef.current;
      const delayMs = Math.max(0, 1200 - elapsed);
      if (delayMs === 0) {
        launch();
      } else {
        timerId = window.setTimeout(launch, delayMs);
      }
    } else {
      launch();
    }

    return () => {
      startHeroNowRef.current = null;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      stop.abort();
    };
  }, [loading, hasProfile, avatarUrl, error, retryNonce]);

  const fullName = profile?.fullName?.trim() || '';
  const [firstLine, secondLine] = splitNameLines(fullName);

  const bioLines = useMemo(() => {
    const items = (profile?.bioItems || [])
      .map((item) => item.trim())
      .filter(Boolean);
    if (items.length > 0) return items;
    const singleBio = profile?.bio?.trim();
    if (singleBio) return [singleBio];
    const headline = profile?.headline?.trim();
    if (headline) return [headline];
    return [];
  }, [profile?.bioItems, profile?.bio, profile?.headline]);

  const primaryRoleLine = bioLines[0] || profile?.headline?.trim() || '';

  const portraitAlt = fullName
    ? `Portrait of ${fullName}`
    : 'Portrait of Zeeshan Tahir Alvi';
  const showPosterImg = Boolean(avatarUrl && !posterFailed && (sceneError || !fromIntro));
  const resumeUrl = profile?.resumeUrl?.trim() || '';
  const socialLinks = (profile?.socialLinks || []).map((link) => ({
    label: formatPlatformLabel(link.platform),
    url: link.url,
  }));

  const heroClassName = !revealed
    ? 'hero hero-pre-reveal'
    : fromIntro
      ? 'hero in hero-from-intro'
      : 'hero in';

  return (
    <MotionConfig reducedMotion="user">
      <section
        id="about"
        aria-labelledby="hero-heading"
        className={heroClassName}
      >
        {showPosterImg && (
          <img
            className="poster"
            src={avatarUrl}
            alt={portraitAlt}
            onError={() => setPosterFailed(true)}
            {...({ fetchpriority: 'high' } as React.ImgHTMLAttributes<HTMLImageElement>)}
            decoding="async"
          />
        )}
        <canvas
          key={`${avatarUrl || 'no-avatar'}-${retryNonce}`}
          ref={canvasRef}
          role={!showPosterImg && avatarUrl ? 'img' : undefined}
          aria-label={!showPosterImg && avatarUrl ? portraitAlt : undefined}
          aria-hidden={showPosterImg || !avatarUrl ? true : undefined}
        />

        <div className="hero-stage">
          <div className="copy">
          {!loading && !profile && error ? (
            <div className="copy-head">
              <h1 id="hero-heading" className="hero-error-title">
                <span>
                  <b>Profile unavailable</b>
                </span>
              </h1>
              <p className="role">{error}</p>
              <div className="act">
                <button type="button" className="go hero-retry-btn" onClick={onRetry}>
                  Retry
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="copy-head">
                {fullName && (
                  <h1 id="hero-heading" aria-label={fullName}>
                    <span>
                      <b>{firstLine}</b>
                    </span>
                    {secondLine && (
                      <span>
                        <b>{secondLine}</b>
                      </span>
                    )}
                  </h1>
                )}

                {primaryRoleLine && (prefersReducedMotion || bioLines.length <= 1) && (
                  <p className="role min-h-[1.5rem] overflow-hidden">{primaryRoleLine}</p>
                )}
                {!prefersReducedMotion && bioLines.length > 1 && (
                  <div
                    className="role role-rotating min-h-[1.5rem] overflow-hidden"
                    onMouseEnter={() => setBioHovered(true)}
                    onMouseLeave={() => setBioHovered(false)}
                  >
                    <span className="role-sizer" aria-hidden="true">
                      {bioLines.map((line, idx) => (
                        <span key={idx} className="role-sizer-item">
                          {line}
                        </span>
                      ))}
                    </span>
                    <TextRotate
                      key={bioLines.join('\u0000')}
                      texts={bioLines}
                      as="span"
                      mainClassName="role-rotate-text"
                      splitBy="lines"
                      staggerDuration={0}
                      initial={{ y: 8, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: -8, opacity: 0 }}
                      animatePresenceMode="wait"
                      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                      rotationInterval={3000}
                      auto={revealed && !bioHovered}
                      layout={false}
                    />
                  </div>
                )}
              </div>

              {profile && (
                <div className="act">
                  <a className="go" href="#projects">
                    <LetterSwapForward
                      label="View selected work"
                      reverse={false}
                      staggerDuration={0.018}
                      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </a>
                  {resumeUrl && (
                    <a
                      className="cv"
                      href={resumeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <LetterSwapForward
                        label="Read resume"
                        reverse={false}
                        staggerDuration={0.018}
                        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </a>
                  )}
                </div>
              )}
            </>
          )}
          </div>
        </div>

        <footer className="hero-footer" aria-label="Portfolio links">
          <a href="#projects">Explore the project archive</a>
          {socialLinks.map((link) => (
            <a
              key={`${link.label}-${link.url}`}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {link.label}
            </a>
          ))}
        </footer>

        {sceneError && import.meta.env.DEV && (
          <p className="why">3D did not start: {sceneError}</p>
        )}
      </section>
    </MotionConfig>
  );
};
