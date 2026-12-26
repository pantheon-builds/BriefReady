'use client';

import { useEffect, useRef } from 'react';
import { mountWinterPromptEngine } from '@/lib/winterEngine';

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
  activeRef.current = active;
  winterRef.current = winterEnabled;

  useEffect(() => {
    const destroy = mountWinterPromptEngine({
      getActive: () => activeRef.current,
      getWinterEnabled: () => winterRef.current,
    });
    return () => {
      if (typeof destroy === 'function') destroy();
    };
  }, []);

  return null;
}
