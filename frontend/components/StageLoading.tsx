'use client';

interface StageLoadingProps {
  active: boolean;
  stepText: string;
  elapsedSec: string;
  isBursting: boolean;
}

export default function StageLoading({ active, stepText, elapsedSec, isBursting }: StageLoadingProps) {
  return (
    <section
      id="stage-loading"
      className={`stage-panel ${
        active ? 'stage-active' : 'stage-hidden'
      } flex-1 flex flex-col items-center justify-center px-6 py-20`}
    >
      <div className="flex flex-col items-center text-center">
        <div
          id="loader-ring-wrap"
          className={`relative w-20 h-20 flex items-center justify-center mb-6 ${
            isBursting ? 'is-bursting' : ''
          }`}
        >
          <svg width="80" height="80" viewBox="0 0 80 80" fill="none">
            <circle className="ring-1" cx="40" cy="40" r="34" stroke="var(--confirmed)" strokeWidth="1.25" strokeOpacity="0.45" />
            <circle className="ring-2" cx="40" cy="40" r="23" stroke="var(--confirmed)" strokeWidth="1.5" strokeOpacity="0.7" />
            <circle className="ring-3" cx="40" cy="40" r="11" stroke="var(--confirmed)" strokeWidth="2" />
            <circle cx="40" cy="40" r="3.5" fill="var(--confirmed)" />
          </svg>
        </div>
        <div className="flex items-center gap-2.5">
          <p id="loader-step-text" className="shimmer-text text-[15px] font-medium tracking-tight">
            {stepText}
          </p>
          <span id="loader-timer" className="font-mono-code text-[11.5px] text-[var(--ink-muted)] tabular-nums">
            {elapsedSec}s
          </span>
        </div>
        <p className="mt-1.5 text-[12.5px] mobile-read-13 text-[var(--ink-muted)]">
          Checking every confirmed claim against exact verbatim quotes
        </p>
      </div>
    </section>
  );
}
