'use client';

import { useEffect, useRef } from 'react';
import type { AppStage } from '@/types/brief';

export type ParticlePhase = 'idle' | 'charge' | 'burst';

interface Particle {
  hx: number;
  hy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phaseX: number;
  phaseY: number;
  speedX: number;
  speedY: number;
  driftX: number;
  driftY: number;
  r: number;
  accent: 'teal' | 'amber' | 'neutral';
  alpha: number;
}

interface ParticleCanvasProps {
  stage: AppStage;
  phase: ParticlePhase;
  burstTick: number;
}

export default function ParticleCanvas({ stage, phase, burstTick }: ParticleCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const stageRef = useRef<AppStage>(stage);
  const phaseRef = useRef<ParticlePhase>(phase);
  const startLoopRef = useRef<(() => void) | null>(null);
  const pointerRef = useRef({ x: -9999, y: -9999, active: false });

  stageRef.current = stage;
  phaseRef.current = phase;

  useEffect(() => {
    if (stage !== 'studio') startLoopRef.current?.();
  }, [stage]);

  const getLoaderCenter = () => {
    const canvas = canvasRef.current;
    const ring = document.getElementById('loader-ring-wrap');
    if (ring && canvas) {
      const r = ring.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        const cr = canvas.getBoundingClientRect();
        return {
          cx: r.left + r.width * 0.5 - cr.left,
          cy: r.top + r.height * 0.5 - cr.top,
        };
      }
    }
    return { cx: window.innerWidth * 0.5, cy: window.innerHeight * 0.5 };
  };

  useEffect(() => {
    if (burstTick === 0) return;
    const { cx, cy } = getLoaderCenter();
    for (const p of particlesRef.current) {
      const angle = Math.atan2(p.y - cy, p.x - cx) + (Math.random() - 0.5) * 0.45;
      const speed = 13 + Math.random() * 16;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
    }
  }, [burstTick]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let rafId: number | null = null;

    const initParticles = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const cols = w < 640 ? 7 : w < 1024 ? 10 : 13;
      const rows = h < 640 ? 6 : 8;
      const cellW = w / cols;
      const cellH = h / rows;
      const next: Particle[] = [];

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const hx = (c + 0.14 + Math.random() * 0.72) * cellW;
          const hy = (r + 0.14 + Math.random() * 0.72) * cellH;
          const pick = Math.random();
          next.push({
            hx,
            hy,
            x: hx,
            y: hy,
            vx: 0,
            vy: 0,
            phaseX: Math.random() * Math.PI * 2,
            phaseY: Math.random() * Math.PI * 2,
            speedX: 0.00045 + Math.random() * 0.00055,
            speedY: 0.00045 + Math.random() * 0.00055,
            driftX: 12 + Math.random() * 18,
            driftY: 12 + Math.random() * 18,
            r: 1.15 + Math.random() * 1.45,
            accent: pick < 0.16 ? 'teal' : pick < 0.26 ? 'amber' : 'neutral',
            alpha: 0.24 + Math.random() * 0.34,
          });
        }
      }
      particlesRef.current = next;
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initParticles();
    };

    const tick = (nowTs: number) => {
      rafId = null;
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (stageRef.current === 'studio' || motionQuery.matches || document.hidden) {
        ctx.clearRect(0, 0, w, h);
        return;
      }

      const isDark = document.documentElement.classList.contains('dark');
      ctx.clearRect(0, 0, w, h);

      const { cx, cy } =
        phaseRef.current === 'charge' ? getLoaderCenter() : { cx: w * 0.5, cy: h * 0.5 };
      const repelR = 145;

      for (const p of particlesRef.current) {
        if (phaseRef.current === 'charge') {
          const dx = cx - p.x;
          const dy = cy - p.y;
          const dist = Math.max(Math.hypot(dx, dy), 1);
          const pull = dist > 36 ? 0.042 : -0.015;
          p.vx += dx * pull + (-dy / dist) * 0.55;
          p.vy += dy * pull + (dx / dist) * 0.55;
          p.vx *= 0.84;
          p.vy *= 0.84;
          p.x += p.vx;
          p.y += p.vy;
        } else if (phaseRef.current === 'burst') {
          p.vx *= 0.94;
          p.vy *= 0.94;
          p.x += p.vx;
          p.y += p.vy;
        } else {
          const targetX = p.hx + Math.sin(nowTs * p.speedX + p.phaseX) * p.driftX;
          const targetY = p.hy + Math.cos(nowTs * p.speedY + p.phaseY) * p.driftY;
          p.vx += (targetX - p.x) * 0.022;
          p.vy += (targetY - p.y) * 0.022;

          if (pointerRef.current.active) {
            const dx = p.x - pointerRef.current.x;
            const dy = p.y - pointerRef.current.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0.1 && dist < repelR) {
              const force = (1 - dist / repelR) * 1.35;
              p.vx += (dx / dist) * force;
              p.vy += (dy / dist) * force;
            }
          }
          p.vx *= 0.86;
          p.vy *= 0.86;
          p.x += p.vx;
          p.y += p.vy;
        }

        const lightBoost = !isDark && phaseRef.current === 'burst' ? 1.35 : 1;
        const a = Math.min(1, p.alpha * lightBoost);
        if (p.accent === 'teal') {
          ctx.fillStyle = isDark
            ? `rgba(52, 211, 153, ${a * 0.95})`
            : `rgba(15, 118, 110, ${Math.min(1, a * 0.92)})`;
        } else if (p.accent === 'amber') {
          ctx.fillStyle = isDark
            ? `rgba(217, 164, 65, ${a * 0.85})`
            : `rgba(180, 83, 9, ${Math.min(1, a * 0.8)})`;
        } else {
          ctx.fillStyle = isDark
            ? `rgba(228, 228, 231, ${a * 0.45})`
            : `rgba(18, 18, 16, ${Math.min(1, a * (phaseRef.current === 'burst' ? 0.52 : 0.35))})`;
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, !isDark && phaseRef.current === 'burst' ? p.r * 1.12 : p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (!rafId && !motionQuery.matches && !document.hidden && stageRef.current !== 'studio') {
        rafId = requestAnimationFrame(tick);
      }
    };

    startLoopRef.current = startLoop;

    const onMove = (e: PointerEvent) => {
      pointerRef.current = { x: e.clientX, y: e.clientY, active: true };
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) {
        pointerRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, active: true };
      }
    };
    const onLeave = () => {
      pointerRef.current.active = false;
    };

    resize();
    startLoop();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('pointerleave', onLeave);
    window.addEventListener('touchend', onLeave);

    const onVisibility=()=>{if(document.hidden){if(rafId)cancelAnimationFrame(rafId);rafId=null;}else startLoop();};
    const onMotionChange = () => {
      if (motionQuery.matches) {
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = null;
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      } else startLoop();
    };
    motionQuery.addEventListener('change', onMotionChange);
    document.addEventListener('visibilitychange',onVisibility);
    return () => {
      motionQuery.removeEventListener('change', onMotionChange);
      document.removeEventListener('visibilitychange',onVisibility);
      if (rafId) cancelAnimationFrame(rafId);
      startLoopRef.current = null;
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('touchend', onLeave);
    };
  }, []);

  return (
    <canvas
      id="luma-canvas"
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0"
    />
  );
}
