import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  INTRO_QUOTE,
  INTRO_ROWS,
  INTRO_TIMING,
  INTRO_WORD,
} from './intro/introData';
import type { HeroLoadReport } from './HeroSection';
import type { IntroSceneHandle } from './intro/introScene';
import './IntroPreloader.css';

const STALL_TIMEOUT_MS = 20000;

export interface IntroPreloaderProps {
  heroLoad: HeroLoadReport;
  onRetry: () => void;
  onRevealStart: () => void;
  onComplete: () => void;
}

export const IntroPreloader: React.FC<IntroPreloaderProps> = ({
  heroLoad,
  onRetry,
  onRevealStart,
  onComplete,
}) => {
  const isReady = heroLoad.status === 'ready';
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const retryBtnRef = useRef<HTMLButtonElement | null>(null);
  const sceneHandleRef = useRef<IntroSceneHandle | null>(null);
  const canExitRef = useRef<boolean>(isReady);
  canExitRef.current = isReady;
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
    canExitRef.current = isReady;
  }, [isReady]);

  const [useFallback, setUseFallback] = useState(false);
  const [activeFallbackRow, setActiveFallbackRow] = useState(-1);
  const [quoteFinished, setQuoteFinished] = useState(false);
  const [stalled, setStalled] = useState(false);

  const showFallback =
    !closingRef.current &&
    quoteFinished &&
    (heroLoad.status === 'error' || (stalled && heroLoad.status === 'loading'));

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

  // Keyboard Escape skip handler — strictly disabled until Hero resources are ready
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && canExitRef.current) {
        void handleExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleExit]);

  // 20s stall timer: never force-exits, only surfaces the fallback screen if Hero is still loading
  useEffect(() => {
    if (isReady) {
      setStalled(false);
      return;
    }
    const stallTimer = window.setTimeout(() => {
      if (!closingRef.current && !canExitRef.current) {
        setStalled(true);
      }
    }, STALL_TIMEOUT_MS);
    return () => window.clearTimeout(stallTimer);
  }, [isReady]);

  // Auto-exit smoothly once both the quote animation and Hero resources are ready
  useEffect(() => {
    if (quoteFinished && isReady && !closingRef.current) {
      sceneHandleRef.current?.notifyReady();
      void handleExit();
    }
  }, [quoteFinished, isReady, handleExit]);

  // Pause intro WebGL loop and move keyboard focus to Retry when fallback dialog appears
  useEffect(() => {
    if (!showFallback) return;
    sceneHandleRef.current?.pauseForFallback();
    const rafId = window.requestAnimationFrame(() => {
      retryBtnRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [showFallback]);

  // Lazily load & mount Three.js intro scene on a fresh canvas per lifecycle (StrictMode-safe)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    let cancelled = false;
    const canvas = document.createElement('canvas');
    canvas.className = 'intro-canvas';
    stage.replaceChildren(canvas);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    import('./intro/introScene')
      .then(({ startIntroScene }) => {
        if (cancelled) return;
        const handle = startIntroScene(canvas, {
          reducedMotion,
          canExitRef,
          onQuoteFinished: () => {
            if (!cancelled) {
              setQuoteFinished(true);
            }
          },
          onContextLost: () => {
            if (!cancelled) {
              sceneHandleRef.current?.dispose();
              sceneHandleRef.current = null;
              setUseFallback(true);
            }
          },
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
      sceneHandleRef.current?.dispose();
      sceneHandleRef.current = null;
      canvas.remove();
    };
  }, [emitRevealStart, finishAfterOverlayTransition]);

  // Drive CSS 3D fallback progression if WebGL could not start (still gated on Hero readiness)
  useEffect(() => {
    if (!useFallback) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timers: number[] = [];

    if (reducedMotion) {
      setActiveFallbackRow(INTRO_ROWS.length - 1);
      timers.push(
        window.setTimeout(() => {
          setQuoteFinished(true);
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
          setQuoteFinished(true);
        }, INTRO_TIMING.holdUntil * 1000)
      );
    }

    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [useFallback]);

  const isErrorState = heroLoad.status === 'error';
  const fallbackEyebrow = isErrorState ? 'SCENE UNAVAILABLE' : 'STILL LOADING';
  const fallbackTitle = isErrorState
    ? 'Hero resources could not load'
    : 'Taking longer than expected';
  const fallbackBody = isErrorState
    ? heroLoad.reason || 'A required profile, texture, or WebGL resource failed to load.'
    : 'The hero scene and profile assets are still connecting. You can wait, retry from the start, or continue to the portfolio now.';

  return (
    <div ref={overlayRef} className="intro-preloader">
      {!showFallback && (
        <p className="sr-only" role="status" aria-live="polite">
          {INTRO_QUOTE}
        </p>
      )}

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

      {showFallback && (
        <div
          className="intro-fallback-screen"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="intro-fallback-title"
          aria-describedby="intro-fallback-desc"
        >
          <div className="intro-fallback-card">
            <p className="intro-fallback-eyebrow">{fallbackEyebrow}</p>
            <h2 id="intro-fallback-title" className="intro-fallback-title">
              {fallbackTitle}
            </h2>
            <p id="intro-fallback-desc" className="intro-fallback-desc">
              {fallbackBody}
            </p>
            <div className="intro-fallback-actions">
              <button
                ref={retryBtnRef}
                type="button"
                className="intro-fallback-retry"
                onClick={onRetry}
              >
                Retry
              </button>
              <button
                type="button"
                className="intro-fallback-continue"
                onClick={() => void handleExit()}
              >
                Continue to portfolio
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
