import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import LetterSwapForward from '@/components/fancy/text/letter-swap-forward-anim';
import TextRotate from '@/components/fancy/text/text-rotate';
import { IProfile, IProject } from '@/types';
import './Hero.css';

export interface HeroSectionProps {
  profile: IProfile | null;
  topProject: IProject | null;
  projects: IProject[];
  loading: boolean;
  error: string | null;
  revealed?: boolean;
  fromIntro?: boolean;
  onReady?: () => void;
  onSelectProject: (project: IProject) => void;
  onRetry: () => void;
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
  onReady,
  onRetry,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef<boolean>(!revealed);
  const fromIntroRef = useRef<boolean>(fromIntro);
  const onReadyRef = useRef(onReady);
  const heroStartedRef = useRef<boolean>(false);
  const startHeroNowRef = useRef<(() => void) | null>(null);
  onReadyRef.current = onReady;
  pausedRef.current = !revealed;
  const [sceneError, setSceneError] = useState('');
  const [bioHovered, setBioHovered] = useState(false);

  useEffect(() => {
    pausedRef.current = !revealed;
    if (revealed && !heroStartedRef.current && startHeroNowRef.current) {
      startHeroNowRef.current();
    }
  }, [revealed]);

  // Pre-warm Hero quietly after MISTAKES finishes assembling so it is 100% painted before intro exits
  useEffect(() => {
    if (loading) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    setSceneError('');
    heroStartedRef.current = false;
    const stop = new AbortController();
    let timerId: number | null = null;

    const launch = () => {
      if (heroStartedRef.current || stop.signal.aborted) return;
      heroStartedRef.current = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      import('./heroScene')
        .then(({ startHero }) =>
          startHero(canvas, profile?.avatarUrl, stop.signal, {
            pausedRef,
            initialElapsed: fromIntroRef.current ? 2.4 : 0,
            onReady: () => {
              if (!stop.signal.aborted) {
                onReadyRef.current?.();
              }
            },
          })
        )
        .catch((err: unknown) => {
          if (!stop.signal.aborted) {
            setSceneError(err instanceof Error ? err.message : String(err));
            onReadyRef.current?.();
          }
        });
    };

    startHeroNowRef.current = launch;

    // 3-stage non-overlapping schedule:
    // 1) t = 800ms (idle): prefetch JS module + tier-sized image cache (0 GPU work)
    // 2) t = 3000ms: quietly build Hero WebGL in yielding slices so it finishes ~3.5s before reveal
    let prefetchTimerId: number | null = null;
    if (fromIntroRef.current && pausedRef.current) {
      prefetchTimerId = window.setTimeout(() => {
        if (stop.signal.aborted || heroStartedRef.current) return;
        import('./heroScene')
          .then(({ prefetchHeroAssets }) => {
            if (!stop.signal.aborted) prefetchHeroAssets(profile?.avatarUrl);
          })
          .catch(() => undefined);
      }, 800);
      timerId = window.setTimeout(launch, 3000);
    } else {
      launch();
    }

    return () => {
      startHeroNowRef.current = null;
      if (prefetchTimerId !== null) {
        window.clearTimeout(prefetchTimerId);
      }
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      stop.abort();
    };
  }, [loading, profile?.avatarUrl]);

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

  const avatarUrl = profile?.avatarUrl?.trim() || '';
  const portraitAlt = fullName
    ? `Portrait of ${fullName}`
    : 'Portrait of Zeeshan Tahir Alvi';
  const showPosterImg = Boolean(avatarUrl && (sceneError || !fromIntro));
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
            {...({ fetchpriority: 'high' } as React.ImgHTMLAttributes<HTMLImageElement>)}
            decoding="async"
          />
        )}
        <canvas
          key={avatarUrl || 'no-avatar'}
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

                {bioLines.length === 1 && <p className="role">{bioLines[0]}</p>}
                {bioLines.length > 1 && (
                  <div
                    className="role role-rotating"
                    onMouseEnter={() => setBioHovered(true)}
                    onMouseLeave={() => setBioHovered(false)}
                  >
                    <TextRotate
                      key={bioLines.join('\u0000')}
                      texts={bioLines}
                      as="span"
                      mainClassName="role-rotate-text"
                      splitBy="words"
                      staggerFrom="first"
                      staggerDuration={0.03}
                      initial={{ y: '100%', opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: '-120%', opacity: 0 }}
                      animatePresenceMode="wait"
                      splitLevelClassName="overflow-hidden pb-[0.08em]"
                      transition={{ type: 'spring', damping: 30, stiffness: 320 }}
                      rotationInterval={3200}
                      auto={revealed && !bioHovered}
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
