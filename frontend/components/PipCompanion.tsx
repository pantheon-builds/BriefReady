'use client';

import { useEffect, useRef, useState } from 'react';
import type { PetMode } from '@/types/brief';

interface PipCompanionProps {
  mode: PetMode;
  message: string | null;
  undo?: (() => void) | null;
  onDismissMessage?: () => void;
  tucked: boolean;
  errorTick: number;
  onToggleTuck: (tucked: boolean) => void;
  onClickPip: () => void;
}

export default function PipCompanion({
  mode,
  message,
  undo,
  onDismissMessage,
  tucked,
  errorTick,
  onToggleTuck,
  onClickPip,
}: PipCompanionProps) {
  const shellRef = useRef<HTMLButtonElement | null>(null);
  const eyeLRef = useRef<SVGCircleElement | null>(null);
  const eyeRRef = useRef<SVGCircleElement | null>(null);
  const [isAlert, setIsAlert] = useState(false);

  // Smoothly morph "!" badge into pulsing red dot after 1.4s on error
  useEffect(() => {
    if (mode !== 'error') {
      setIsAlert(false);
      return;
    }
    setIsAlert(true);
    const t = setTimeout(() => setIsAlert(false), 1400);
    return () => clearTimeout(t);
  }, [mode, errorTick]);

  // Subtle pointer eye tracking
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (tucked || !shellRef.current || !eyeLRef.current || !eyeRRef.current) return;
      const r = shellRef.current.getBoundingClientRect();
      const dx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / 240));
      const dy = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / 240));
      eyeLRef.current.setAttribute('cx', (26.5 + dx * 1.4).toFixed(2));
      eyeLRef.current.setAttribute('cy', (32.5 + dy * 1.2).toFixed(2));
      eyeRRef.current.setAttribute('cx', (37.5 + dx * 1.4).toFixed(2));
      eyeRRef.current.setAttribute('cy', (32.5 + dy * 1.2).toFixed(2));
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [tucked]);

  return (
    <div
      id="pet-dock"
      data-pet-state={mode}
      className={tucked ? 'is-tucked' : ''}
      role="status" aria-live="polite"
    >
      <div id="pet-bubble" className={message ? 'is-visible' : ''}>
        <span>{message || ''}</span>
        {message && undo && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              undo();
              onDismissMessage?.();
            }}
            className="ml-2 underline underline-offset-2 font-semibold text-[var(--confirmed)] hover:opacity-80 cursor-pointer"
          >
            Undo
          </button>
        )}
      </div>

      <button
        id="pet-wake-pill"
        type="button"
        onClick={() => onToggleTuck(false)}
        title="Wake Pip companion"
      >
        <span className="w-2 h-2 rounded-full bg-[var(--confirmed)]" />
        <span>Wake Pip</span>
      </button>

      <div id="pet-anchor">
        <button
          id="pet-tuck-btn"
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onToggleTuck(true);
          }}
          title="Hide Pip"
          aria-label="Hide Pip"
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>

        <span id="pet-status-dot" className={isAlert ? 'is-alert' : ''} aria-hidden="true">
          <span className="pet-bang">!</span>
        </span>

        <button
          id="pet-shell"
          ref={shellRef}
          type="button"
          onClick={onClickPip}
          aria-label="Pip scope companion — click for status"
        >
          <svg id="pet-svg" width="60" height="60" viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <g id="pet-svg-body" key={mode === 'error' ? `err-${errorTick}` : 'body'}>
              <ellipse cx="32" cy="56" rx="16" ry="3.5" fill="#000000" opacity="0.16" />
              <path d="M17 25L13 11L26 18Z" fill="var(--pet-fur)" stroke="var(--pet-rim)" strokeWidth="1.2" strokeLinejoin="round" />
              <path d="M17.5 22L15.5 14.5L23 18.5Z" fill="var(--pet-ear-inner)" />
              <path d="M47 25L51 11L38 18Z" fill="var(--pet-fur)" stroke="var(--pet-rim)" strokeWidth="1.2" strokeLinejoin="round" />
              <path d="M46.5 22L48.5 14.5L41 18.5Z" fill="var(--pet-ear-inner)" />
              <rect x="13" y="17" width="38" height="34" rx="16" fill="var(--pet-fur)" stroke="var(--pet-rim)" strokeWidth="1.35" />
              <rect x="18" y="24" width="28" height="22" rx="11" fill="var(--pet-face)" />
              <circle cx="22.5" cy="36.5" r="2.2" fill="var(--pet-cheek)" />
              <circle cx="41.5" cy="36.5" r="2.2" fill="var(--pet-cheek)" />
              <g id="pet-eyes">
                <circle ref={eyeLRef} cx="26.5" cy="32.5" r="2.5" fill="var(--pet-eye)" />
                <circle ref={eyeRRef} cx="37.5" cy="32.5" r="2.5" fill="var(--pet-eye)" />
                <circle cx="27.3" cy="31.7" r="0.85" fill="var(--pet-glint)" />
                <circle cx="38.3" cy="31.7" r="0.85" fill="var(--pet-glint)" />
              </g>
              <path id="pet-mouth" d="M29.5 37.5C30.4 39 33.6 39 34.5 37.5" stroke="var(--pet-eye)" strokeWidth="1.8" strokeLinecap="round" />
              <path id="pet-mouth-sad" d="M29.2 39.2C30.4 37.3 33.6 37.3 34.8 39.2" stroke="var(--pet-eye)" strokeWidth="1.8" strokeLinecap="round" opacity="0" />
              <g id="pet-sad-brows" opacity="0" stroke="var(--pet-eye)" strokeWidth="1.5" strokeLinecap="round">
                <path d="M23.5 29.2L28 27.8" />
                <path d="M40.5 29.2L36 27.8" />
              </g>
              {/* Sleepy expression (Dark Mode ON) */}
              <g id="pet-eyes-sleepy" opacity="0" stroke="var(--pet-eye)" strokeWidth="2" strokeLinecap="round" fill="none">
                <path d="M23.5 32.6Q26.5 35.4 29.5 32.6" />
                <path d="M34.5 32.6Q37.5 35.4 40.5 32.6" />
              </g>
              <ellipse id="pet-mouth-sleepy" cx="32" cy="38.4" rx="1.6" ry="2.1" fill="var(--pet-eye)" opacity="0" />
              {/* Decorative vector sleep glyphs retain their positions and animation IDs
                  without contributing visible text to the Pip button's accessible name. */}
              <g id="pet-zzz" opacity="0" aria-hidden="true" fill="none" stroke="#A5B4FC" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
                <path id="pet-zzz-1" d="M45 12h4l-4 4h4" />
                <path id="pet-zzz-2" d="M50 4h5l-5 6h5" />
                <path id="pet-zzz-3" d="M55 1h3.5l-3.5 3h3.5" />
              </g>
              {/* Sunlit expression (Light Mode ON) */}
              <g id="pet-sun-rays" opacity="0" stroke="#F59E0B" strokeWidth="1.9" strokeLinecap="round">
                <line x1="32" y1="4.5" x2="32" y2="9.5" />
                <line x1="21" y1="7" x2="23.8" y2="11" />
                <line x1="43" y1="7" x2="40.2" y2="11" />
                <line x1="12.5" y1="14" x2="16.5" y2="16.2" />
                <line x1="51.5" y1="14" x2="47.5" y2="16.2" />
              </g>
              <g id="pet-shades" opacity="0">
                <rect x="20.5" y="28.8" width="10.2" height="6.8" rx="2.6" fill="#0F172A" stroke="#F59E0B" strokeWidth="1.2" />
                <rect x="33.3" y="28.8" width="10.2" height="6.8" rx="2.6" fill="#0F172A" stroke="#F59E0B" strokeWidth="1.2" />
                <line x1="30.7" y1="31.8" x2="33.3" y2="31.8" stroke="#F59E0B" strokeWidth="1.4" />
                <line x1="22.8" y1="30.6" x2="25.2" y2="33.2" stroke="#FFFFFF" strokeWidth="1.15" strokeLinecap="round" opacity="0.85" />
                <line x1="35.6" y1="30.6" x2="38.0" y2="33.2" stroke="#FFFFFF" strokeWidth="1.15" strokeLinecap="round" opacity="0.85" />
              </g>
              <path id="pet-mouth-sunlit" d="M28.2 37.2C29.8 40.2 34.2 40.2 35.8 37.2" stroke="var(--pet-eye)" strokeWidth="2" strokeLinecap="round" fill="none" opacity="0" />
              {/* Crafted Winter Pip: ribbed knit beanie, perched alpine goggles, fluffy pom-pom, cozy striped scarf & breath puff */}
              <g id="pet-winter-gear" opacity="1">
                <defs>
                  <linearGradient id="pip-goggle-lens" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#38BDF8" />
                    <stop offset="52%" stopColor="#0284C7" />
                    <stop offset="100%" stopColor="#0F172A" />
                  </linearGradient>
                  <radialGradient id="pip-breath-grad" cx="45%" cy="45%" r="55%">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
                    <stop offset="65%" stopColor="#E2E8F0" stopOpacity="0.62" />
                    <stop offset="100%" stopColor="#CBD5E1" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <g id="pet-scarf-tail">
                  <path d="M18.2 44.2 L14.4 53.6 Q16.6 55.2 20.4 54.1 L23.0 44.6 Z" fill="var(--pet-scarf)" stroke="var(--pet-scarf-deep)" strokeWidth="0.85" strokeLinejoin="round" />
                  <path d="M16.2 48.6 L21.4 49.4" stroke="var(--pet-scarf-stripe)" strokeWidth="1.35" strokeLinecap="round" opacity="0.9" />
                  <path d="M15.4 51.3 L20.6 52.0" stroke="var(--pet-scarf-stripe)" strokeWidth="1.0" strokeLinecap="round" opacity="0.7" />
                  <line x1="15.0" y1="54.2" x2="14.3" y2="56.3" stroke="var(--pet-scarf-stripe)" strokeWidth="0.95" strokeLinecap="round" />
                  <line x1="17.2" y1="54.6" x2="16.8" y2="56.7" stroke="var(--pet-scarf-stripe)" strokeWidth="0.95" strokeLinecap="round" />
                  <line x1="19.5" y1="54.5" x2="19.4" y2="56.5" stroke="var(--pet-scarf-stripe)" strokeWidth="0.95" strokeLinecap="round" />
                </g>
                <path d="M17.2 42.6 Q32 48.2 46.8 42.6 Q47.4 46.1 45.4 47.2 Q32 52.0 18.6 47.2 Q16.6 46.1 17.2 42.6 Z" fill="var(--pet-scarf)" stroke="var(--pet-scarf-deep)" strokeWidth="0.9" />
                <path d="M21.4 45.6 Q32 49.2 42.6 45.6" stroke="var(--pet-scarf-stripe)" strokeWidth="1.15" strokeLinecap="round" fill="none" opacity="0.85" />
                <circle cx="20.4" cy="45.1" r="2.2" fill="var(--pet-scarf-deep)" opacity="0.5" />

                <path d="M20.4 19.6 C21.8 10.6, 42.2 10.6, 43.6 19.6 Z" fill="var(--pet-fur)" stroke="var(--pet-rim)" strokeWidth="1" />
                <path d="M24.2 13.8 C27.2 11.4, 36.8 11.4, 39.8 13.8" stroke="var(--pet-knit-hi)" strokeWidth="0.85" strokeLinecap="round" fill="none" />
                <path d="M22.2 15.8 Q32 13.9 41.8 15.8" stroke="var(--pet-ear-inner)" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.92" />
                <path d="M27.6 12.1 Q26.6 15.5 26.2 18.2" stroke="var(--pet-knit-hi)" strokeWidth="0.7" fill="none" />
                <path d="M32 11.5 L32 18.2" stroke="var(--pet-knit-hi)" strokeWidth="0.7" fill="none" />
                <path d="M36.4 12.1 Q37.4 15.5 37.8 18.2" stroke="var(--pet-knit-hi)" strokeWidth="0.7" fill="none" />

                <rect x="19.2" y="17.2" width="25.6" height="4.4" rx="2.1" fill="var(--pet-fur)" stroke="var(--pet-rim)" strokeWidth="0.95" />
                <line x1="23.2" y1="17.8" x2="23.2" y2="21.0" stroke="var(--pet-ear-inner)" strokeWidth="0.75" opacity="0.52" />
                <line x1="27.6" y1="17.8" x2="27.6" y2="21.0" stroke="var(--pet-ear-inner)" strokeWidth="0.75" opacity="0.52" />
                <line x1="32.0" y1="17.8" x2="32.0" y2="21.0" stroke="var(--pet-ear-inner)" strokeWidth="0.75" opacity="0.52" />
                <line x1="36.4" y1="17.8" x2="36.4" y2="21.0" stroke="var(--pet-ear-inner)" strokeWidth="0.75" opacity="0.52" />
                <line x1="40.8" y1="17.8" x2="40.8" y2="21.0" stroke="var(--pet-ear-inner)" strokeWidth="0.75" opacity="0.52" />

                <path d="M19.8 19.3 L22.2 19.3 M41.8 19.3 L44.2 19.3" stroke="var(--pet-goggle-rim)" strokeWidth="1.25" strokeLinecap="round" />
                <rect x="22.1" y="16.9" width="8.6" height="4.8" rx="2.2" fill="url(#pip-goggle-lens)" stroke="var(--pet-goggle-rim)" strokeWidth="1.05" />
                <rect x="33.3" y="16.9" width="8.6" height="4.8" rx="2.2" fill="url(#pip-goggle-lens)" stroke="var(--pet-goggle-rim)" strokeWidth="1.05" />
                <path d="M30.7 19.1 Q32 18.2 33.3 19.1" stroke="var(--pet-goggle-rim)" strokeWidth="1.25" fill="none" strokeLinecap="round" />
                <line className="goggle-lens-sheen" x1="24.0" y1="18.1" x2="25.8" y2="20.4" stroke="#E0F2FE" strokeWidth="1.05" strokeLinecap="round" opacity="0.58" />
                <line className="goggle-lens-sheen" x1="35.2" y1="18.1" x2="37.0" y2="20.4" stroke="#E0F2FE" strokeWidth="1.05" strokeLinecap="round" opacity="0.58" />

                <g id="pet-pom-pom">
                  <circle cx="30.2" cy="10.9" r="2.1" fill="#F1F5F9" />
                  <circle cx="33.8" cy="10.9" r="2.1" fill="#F1F5F9" />
                  <circle cx="32.0" cy="9.6" r="2.2" fill="#F8FAFC" />
                  <circle cx="32.0" cy="11.3" r="2.35" fill="#F4F4F0" stroke="#CBD5E1" strokeWidth="0.65" />
                  <circle cx="31.2" cy="10.3" r="0.85" fill="#FFFFFF" opacity="0.85" />
                </g>
              </g>
              <g id="pet-breath-puff">
                <circle cx="36.4" cy="38.2" r="2.1" fill="url(#pip-breath-grad)" />
                <circle cx="39.4" cy="37.0" r="2.7" fill="url(#pip-breath-grad)" opacity="0.88" />
                <circle cx="42.2" cy="36.2" r="1.8" fill="url(#pip-breath-grad)" opacity="0.72" />
              </g>
              <g id="pet-loupe" opacity={mode === 'working' ? 1 : 0}>
                <circle cx="46" cy="36" r="6.5" fill="var(--pet-face)" stroke="var(--pet-ear-inner)" strokeWidth="2" />
                <line x1="50.5" y1="40.5" x2="55" y2="45" stroke="var(--pet-ear-inner)" strokeWidth="2.4" strokeLinecap="round" />
              </g>
            </g>
          </svg>
        </button>
      </div>
    </div>
  );
}
