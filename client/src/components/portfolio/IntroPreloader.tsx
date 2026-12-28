import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  INTRO_QUOTE,
  INTRO_ROWS,
  INTRO_TIMING,
  INTRO_WORD,
} from './intro/introData';
import type { IntroSceneHandle } from './intro/introScene';
import './IntroPreloader.css';

export interface IntroPreloaderProps {
  heroReady?: boolean;
  onRevealStart: () => void;
  onComplete: () => void;
}

export const IntroPreloader: React.FC<IntroPreloaderProps> = ({
  heroReady = true,
  onRevealStart,
  onComplete,
}) => {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const sceneHandleRef = useRef<IntroSceneHandle | null>(null);
  const canExitRef = useRef<boolean>(heroReady);
  canExitRef.current = heroReady;
  const prevHtmlOverflowRef = useRef<string>('');
  const prevBodyOverflowRef = useRef<string>('');
  const closingRef = useRef(false);
  const revealedRef = useRef(false);
  const completedRef = useRef(false);

  const onRevealStartRef = useRef(onRevealStart);
  const onCompleteRef = useRef(onComplete);
  onRevealStartRef.current = onRevealStart;
  onCompleteRef.current = onComplete;

  useEffect(() => {
    canExitRef.current = heroReady;
  }, [heroReady]);

  const [useFallback, setUseFallback] = useState(false);
  const [activeFallbackRow, setActiveFallbackRow] = useState(-1);

  const releaseBodyScroll = useCallback(() => {
    document.documentElement.style.overflow = prevHtmlOverflowRef.current;
    document.body.style.overflow = prevBodyOverflowRef.current;
  }, []);

  const emitRevealStart = useCallback(() => {
    if (revealedRef.current) return;
    revealedRef.current = true;
    releaseBodyScroll();
    onRevealStartRef.current();
  }, [releaseBodyScroll]);

  const emitComplete = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  }, []);

  const finishAfterOverlayTransition = useCallback(async () => {
    const el = overlayRef.current;
    if (el) {
      el.setAttribute('data-closing', '');
      const animations = el.getAnimations();
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise<void>((resolve) => window.setTimeout(resolve, 900)),
        ]);
      }
    }
    emitComplete();
  }, [emitComplete]);

  const handleExit = useCallback(async () => {
    if (closingRef.current) return;
    closingRef.current = true;

    const el = overlayRef.current;
    if (el) {
      el.setAttribute('data-closing', '');
    }
    emitRevealStart();
    sceneHandleRef.current?.skip();

    await finishAfterOverlayTransition();
  }, [emitRevealStart, finishAfterOverlayTransition]);

  // Body & root scroll lock while preloader is mounted
  useEffect(() => {
    prevHtmlOverflowRef.current = document.documentElement.style.overflow;
    prevBodyOverflowRef.current = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      releaseBodyScroll();
    };
  }, [releaseBodyScroll]);

  // Keyboard Escape skip handler
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void handleExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleExit]);

  // Lazily load & mount Three.js intro scene on a fresh canvas per lifecycle (StrictMode-safe)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    let cancelled = false;
    const canvas = document.createElement('canvas');
    canvas.className = 'intro-canvas';
    stage.replaceChildren(canvas);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const failsafe = window.setTimeout(() => {
      void handleExit();
    }, 12500);

    import('./intro/introScene')
      .then(({ startIntroScene }) => {
        if (cancelled) return;
        const handle = startIntroScene(canvas, {
          reducedMotion,
          canExitRef,
          onRevealStart: () => {
            if (closingRef.current) return;
            closingRef.current = true;
            overlayRef.current?.setAttribute('data-closing', '');
            emitRevealStart();
            void finishAfterOverlayTransition();
          },
          onComplete: () => {
            closingRef.current = true;
            emitRevealStart();
            void finishAfterOverlayTransition();
          },
        });
        if (cancelled) {
          handle.dispose();
          return;
        }
        sceneHandleRef.current = handle;
      })
      .catch((err) => {
        if (cancelled) return;
        if (import.meta.env.DEV) {
          console.error('[IntroPreloader] WebGL intro failed:', err);
        }
        setUseFallback(true);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(failsafe);
      sceneHandleRef.current?.dispose();
      sceneHandleRef.current = null;
      canvas.remove();
    };
  }, [emitRevealStart, finishAfterOverlayTransition, handleExit]);

  // Drive CSS 3D fallback progression if WebGL could not start
  useEffect(() => {
    if (!useFallback) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timers: number[] = [];

    if (reducedMotion) {
      setActiveFallbackRow(INTRO_ROWS.length - 1);
      timers.push(
        window.setTimeout(() => {
          void handleExit();
        }, INTRO_TIMING.reducedMotionHold * 1000)
      );
    } else {
      INTRO_TIMING.rowHighlightStarts.forEach((sec, idx) => {
        timers.push(
          window.setTimeout(() => {
            setActiveFallbackRow(idx);
          }, sec * 1000)
        );
      });
      timers.push(
        window.setTimeout(() => {
          void handleExit();
        }, INTRO_TIMING.holdUntil * 1000)
      );
    }

    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [handleExit, useFallback]);

  return (
    <div
      ref={overlayRef}
      className="intro-preloader"
      role="status"
      aria-live="polite"
      aria-label="Loading portfolio"
    >
      <p className="sr-only">{INTRO_QUOTE}</p>

      {!useFallback ? (
        <div ref={stageRef} className="intro-stage" aria-hidden="true" />
      ) : (
        <div className="intro-fallback" aria-hidden="true">
          {INTRO_ROWS.map((row) => {
            const isRowActive = activeFallbackRow >= row.index;
            const hl = new Set(row.highlights);
            return (
              <div key={row.index} className="intro-fallback-row">
                {INTRO_WORD.split('').map((ch, col) => {
                  const isLit = isRowActive && hl.has(col);
                  const isDim = isRowActive && !hl.has(col);
                  return (
                    <span
                      key={col}
                      className={`intro-fallback-char${isLit ? ' is-lit' : ''}${isDim ? ' is-dim' : ''}`}
                    >
                      {ch}
                    </span>
                  );
                })}
                {row.punctuation && (
                  <span
                    className={`intro-fallback-punct${isRowActive ? ' is-visible' : ''}${row.punctuationAccent ? ' is-accent' : ' is-ink'}`}
                  >
                    {row.punctuation}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
