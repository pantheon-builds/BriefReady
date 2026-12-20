'use client';

import { useEffect, useRef, useState } from 'react';
import type { PetMode } from '@/types/brief';

interface PipCompanionProps {
  mode: PetMode;
  message: string | null;
  tucked: boolean;
  errorTick: number;
  onToggleTuck: (tucked: boolean) => void;
  onClickPip: () => void;
}

export default function PipCompanion({
  mode,
  message,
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
      aria-live="polite"
    >
      <div id="pet-bubble" className={message ? 'is-visible' : ''}>
        {message || ''}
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
