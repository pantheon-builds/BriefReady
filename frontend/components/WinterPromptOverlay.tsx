'use client';

import { useEffect, useRef } from 'react';

interface WinterPromptOverlayProps {
  active: boolean;
  winterEnabled: boolean;
}

export default function WinterPromptOverlay({
  active,
  winterEnabled,
}: WinterPromptOverlayProps) {
  const activeRef = useRef(active);
  const winterRef = useRef(winterEnabled);
  const syncRef = useRef<(() => void) | null>(null);
  activeRef.current = active;
  winterRef.current = winterEnabled;

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let disposed = false;
    let loading = false;
    let scheduled = 0;
    let destroy: (() => void) | undefined;
    let refresh: (() => void) | undefined;
    const shouldMount = () => !disposed && activeRef.current && winterRef.current
      && !motion.matches && !document.hidden;

    const sync = () => {
      scheduled = 0;
      if (disposed) return;
      if (destroy) {
        refresh?.();
        return;
      }
      if (loading || !shouldMount()) return;
      loading = true;
      // Keep Three.js out of the initial entry bundle; users who disable
      // winter or prefer reduced motion never need its WebGL renderer.
      void import('@/lib/winterEngine').then(({ mountWinterPromptEngine }) => {
        if (!shouldMount()) return;
        destroy = mountWinterPromptEngine({
          getActive: () => activeRef.current,
          getWinterEnabled: () => winterRef.current,
          onRefresh: (fn) => { refresh = fn; },
        });
      }).catch(() => {
        // Decorative effects must not block the brief workflow if loading fails.
      }).finally(() => { loading = false; });
    };

    const schedule = () => {
      if (!disposed && !scheduled) scheduled = requestAnimationFrame(sync);
    };
    syncRef.current = schedule;
    // Let parent hydration restore saved winter preferences before importing.
    schedule();
    motion.addEventListener('change', schedule);
    document.addEventListener('visibilitychange', schedule);

    return () => {
      disposed = true;
      syncRef.current = null;
      if (scheduled) cancelAnimationFrame(scheduled);
      motion.removeEventListener('change', schedule);
      document.removeEventListener('visibilitychange', schedule);
      destroy?.();
    };
  }, []);

  useEffect(() => { syncRef.current?.(); }, [active, winterEnabled]);

  return null;
}
