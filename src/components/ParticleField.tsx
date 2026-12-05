import { useEffect, useRef } from 'react';

interface ParticleFieldProps {
  primaryColor: string;
  secondaryColor: string;
  burstKey: number;
  landKey: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  useSecondary: boolean;
  phase: number;
  twinkleSpeed: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r, g, b];
    }
  }
  return [129, 140, 248];
}

/** Pre-render a soft glow sprite once per color change (20x faster than per-frame createRadialGradient) */
function createGlowSprite(rgb: [number, number, number]): HTMLCanvasElement {
  const size = 32;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const sctx = sprite.getContext('2d');
  if (!sctx) return sprite;

  const half = size / 2;
  const grad = sctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.32, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.72)`);
  grad.addColorStop(1, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, size, size);
  return sprite;
}

export function ParticleField({
  primaryColor,
  secondaryColor,
  burstKey,
  landKey,
}: ParticleFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spritesRef = useRef<{
    primary: HTMLCanvasElement | null;
    secondary: HTMLCanvasElement | null;
    primaryRgb: [number, number, number];
    secondaryRgb: [number, number, number];
  }>({
    primary: null,
    secondary: null,
    primaryRgb: hexToRgb(primaryColor),
    secondaryRgb: hexToRgb(secondaryColor),
  });

  const warpRef = useRef<{ phase: 'idle' | 'pull' | 'explode'; timer: number }>({
    phase: 'idle',
    timer: 0,
  });
  const rippleRef = useRef<number>(0);

  useEffect(() => {
    const rgbA = hexToRgb(primaryColor);
    const rgbB = hexToRgb(secondaryColor);
    spritesRef.current.primaryRgb = rgbA;
    spritesRef.current.secondaryRgb = rgbB;
    spritesRef.current.primary = createGlowSprite(rgbA);
    spritesRef.current.secondary = createGlowSprite(rgbB);
  }, [primaryColor, secondaryColor]);

  useEffect(() => {
    if (burstKey <= 1) return;
    warpRef.current = { phase: 'pull', timer: 1 };
  }, [burstKey]);

  useEffect(() => {
    if (landKey <= 1) return;
    rippleRef.current = 1;
  }, [landKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    if (!spritesRef.current.primary) {
      spritesRef.current.primary = createGlowSprite(spritesRef.current.primaryRgb);
      spritesRef.current.secondary = createGlowSprite(spritesRef.current.secondaryRgb);
    }

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const count = width < 768 ? 30 : 54;
    const particles: Particle[] = Array.from({ length: count }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.34,
      vy: -0.14 - Math.random() * 0.34,
      size: 1.2 + Math.random() * 2.2,
      alpha: 0.22 + Math.random() * 0.52,
      useSecondary: idx % 3 === 0,
      phase: Math.random() * Math.PI * 2,
      twinkleSpeed: 0.012 + Math.random() * 0.018,
    }));

    window.addEventListener('resize', resize);

    let rafId = 0;

    const tick = () => {
      if (document.hidden) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height * 0.46;

      const warp = warpRef.current;
      if (warp.phase === 'pull') {
        warp.timer -= 0.085;
        if (warp.timer <= 0) {
          warp.phase = 'explode';
          warp.timer = 1;
          for (const p of particles) {
            const dx = p.x - cx;
            const dy = p.y - cy;
            const dist = Math.hypot(dx, dy) || 1;
            const boost = 5.5 + Math.random() * 8;
            p.vx = (dx / dist) * boost;
            p.vy = (dy / dist) * boost;
          }
        }
      } else if (warp.phase === 'explode') {
        warp.timer -= 0.032;
        if (warp.timer <= 0) {
          warp.phase = 'idle';
          warp.timer = 0;
        }
      }

      const ripple = rippleRef.current;
      if (ripple > 0) {
        rippleRef.current = Math.max(0, ripple - 0.05);
      }

      const spriteA = spritesRef.current.primary;
      const spriteB = spritesRef.current.secondary;
      const rgbA = spritesRef.current.primaryRgb;
      const rgbB = spritesRef.current.secondaryRgb;

      for (const p of particles) {
        p.phase += p.twinkleSpeed;

        if (warp.phase === 'pull') {
          p.vx = (p.vx + (cx - p.x) * 0.012) * 0.88;
          p.vy = (p.vy + (cy - p.y) * 0.012) * 0.88;
        } else if (warp.phase === 'explode') {
          p.vx *= 0.935;
          p.vy *= 0.935;
        } else {
          p.vx *= 0.985;
          p.vy = p.vy * 0.985 - 0.004;
          if (Math.abs(p.vx) < 0.07) {
            p.vx += Math.sin(p.phase) * 0.01;
          }
          if (p.vy > -0.14) {
            p.vy -= 0.007;
          }
          if (ripple > 0.45) {
            const dx = p.x - cx;
            const dy = p.y - cy;
            const dist = Math.hypot(dx, dy) || 1;
            if (dist < Math.min(width, height) * 0.48) {
              p.vx += (dx / dist) * 0.28;
              p.vy += (dy / dist) * 0.28;
            }
          }
        }

        const prevX = p.x;
        const prevY = p.y;
        p.x += p.vx;
        p.y += p.vy;

        if (p.x < -20) p.x = width + 20;
        if (p.x > width + 20) p.x = -20;
        if (p.y < -20) p.y = height + 20;
        if (p.y > height + 20) p.y = -20;

        const twinkle = 0.55 + 0.45 * Math.sin(p.phase);
        const drawAlpha = Math.min(0.9, p.alpha * twinkle * (warp.phase !== 'idle' ? 1.4 : 1));
        const speed = Math.hypot(p.vx, p.vy);

        if (speed > 2.4) {
          const rgb = p.useSecondary ? rgbB : rgbA;
          ctx.beginPath();
          ctx.moveTo(prevX - p.vx * 2, prevY - p.vy * 2);
          ctx.lineTo(p.x, p.y);
          ctx.strokeStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${drawAlpha * 0.8})`;
          ctx.lineWidth = p.size * 0.9;
          ctx.lineCap = 'round';
          ctx.stroke();
        }

        const sprite = p.useSecondary ? spriteB : spriteA;
        if (sprite) {
          const drawSize = p.size * (warp.phase !== 'idle' ? 8.2 : 6.4);
          ctx.globalAlpha = drawAlpha;
          ctx.drawImage(sprite, p.x - drawSize / 2, p.y - drawSize / 2, drawSize, drawSize);
        }
      }

      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="particle-field-canvas" aria-hidden="true" />;
}
