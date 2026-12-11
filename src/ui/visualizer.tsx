'use client';

import { useEffect, useRef } from 'react';
import { idleFrame, type AudioFrame } from '@/core/audio-graph';
import { player } from '@/core/player';
import { useArtworkImage } from './track-artwork';
import type { Track } from '@/core/model';
import type { VisualizerStyle } from '@/core/themes';
import { isNewVisualizer } from '@/core/visualizer-registry';
import { useActiveVisualizer } from '@/core/visualizer-settings';
import { createStereoMeter, visualizerAnalyser } from './visualizer-audio';
import { createVisualizerPainter } from './visualizer-renderers';

const ring = Math.PI * 2;

export function paint(ctx: CanvasRenderingContext2D, w: number, h: number, mode: VisualizerStyle, time: number,
  frame: AudioFrame, color: string, image?: HTMLImageElement, compact = false) {
  ctx.clearRect(0, 0, w, h);
  const ready = frame !== idleFrame;
  const beat = frame.metrics.pulse;
  const value = (i: number, count: number) => {
    if (!ready) return .18 + .29 * Math.abs(Math.sin(3 + i * .55)) * (.3 + .7 * Math.sin(Math.PI * i / count));
    const index = Math.min(frame.spectrum.length - 1, Math.floor(1 + (i / count) ** 2.35 * 230));
    return Math.max(.05, frame.spectrum[index] / 255);
  };
  const center = [w / 2, h / 2];
  if (!compact) {
    const light = ctx.createRadialGradient(center[0],center[1],3,center[0],center[1],Math.max(w,h)*.62);
    light.addColorStop(0, color + '33'); light.addColorStop(1, color + '00');
    ctx.fillStyle = light; ctx.fillRect(0,0,w,h);
  }
  switch (mode) {
    case 'Spectrum Bars': {
      const count = compact ? 49 : Math.min(95, Math.floor(w / 8));
      const step = w / count;
      const gradient = ctx.createLinearGradient(0, h * .15, 0, h * .86);
      gradient.addColorStop(0, '#f5ddff');
      gradient.addColorStop(.39, color);
      gradient.addColorStop(1, color + '47');
      ctx.fillStyle = gradient;
      const baseline = compact ? h * .90 : h * .80;
      for (let i = 0; i < count; i++) {
        const v = value(i, count);
        const a = Math.max(2, v * (compact ? h * .64 : h * .62));
        const width = Math.max(1.2, step * (compact ? .42 : .63));
        const left = step * i + (step - width) * .5;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(left, baseline - a, width, a, Math.min(width, 2));
        else ctx.rect(left, baseline - a, width, a);
        ctx.fill();
        if (!compact) {
          ctx.globalAlpha = .19;
          ctx.fillRect(left, baseline + 3, width, a * .18);
          ctx.globalAlpha = 1;
        }
      }
      break;
    }
    case 'Circular Nebula': {
      const count = 100;
      const size = Math.min(w, h) * .27;
      for (let i = 0; i < count; i++) {
        const point = i / count * ring + time * .12;
        const x = Math.cos(point), y = Math.sin(point);
        const distance = size * (1 + value(i, count) * .74);
        ctx.strokeStyle = i % 5 === 0 ? '#ffe9ff' : color;
        ctx.globalAlpha = .44 + value(i, count) * .54;
        ctx.lineWidth = compact ? 1 : 2;
        ctx.beginPath();
        ctx.moveTo(center[0] + x * size, center[1] + y * size);
        ctx.lineTo(center[0] + x * distance, center[1] + y * distance);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      break;
    }
    case 'Frutiger Liquid': {
      for (let layer = 0; layer < 5; layer++) {
        ctx.beginPath();
        for (let i = 0; i <= 120; i++) {
          const x = w * i / 120;
          const wave = (value(i, 120) + .30) * Math.sin(i / 14 + layer * .68 + time * (1.1 + layer * .15));
          const y = h * (.51 + .037 * layer + wave * .24);
          if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.lineTo(w,h); ctx.lineTo(0,h); ctx.closePath();
        const water = ctx.createLinearGradient(0, h * .2, 0, h);
        water.addColorStop(0,color + '80'); water.addColorStop(.55,color + '44'); water.addColorStop(1,color + '0b');
        ctx.fillStyle = water;
        ctx.fill();
        ctx.strokeStyle = layer === 0 ? '#e1faff' : color + 'ba';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      break;
    }
    case 'Gothic Candle': {
      const count = compact ? 16 : 53;
      for (let i = 0; i < count; i++) {
        const x = w * (((Math.sin(i * 437.1) * 3911.7) % 1 + 1) % 1);
        const life = (i * .128 + time * (.09 + (i % 5) * .02)) % 1;
        const y = h * (1 - life) + Math.sin(i + time) * value(i, count) * h * .16;
        const size = Math.max(1.1, h * (compact ? .04 : .015) * (1 - life));
        ctx.beginPath();
        ctx.shadowBlur = 8 + beat * 13;
        ctx.shadowColor = color;
        ctx.globalAlpha = (1 - life) * (.4 + value(i,count) * .58);
        ctx.fillStyle = i % 4 === 0 ? '#ffad64' : color;
        ctx.arc(x,y,size,0,ring);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
      break;
    }
    case 'Retro Oscilloscope': {
      ctx.strokeStyle = color + '23';
      ctx.lineWidth = 1;
      for (let i = 1; i < 10; i++) {
        ctx.beginPath(); ctx.moveTo(w * i / 10, 0); ctx.lineTo(w * i / 10, h); ctx.stroke();
      }
      for (let i = 1; i < 6; i++) {
        ctx.beginPath(); ctx.moveTo(0,h*i/6); ctx.lineTo(w,h*i/6); ctx.stroke();
      }
      ctx.strokeStyle = color;
      ctx.shadowBlur = 12;
      ctx.shadowColor = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= 512; i++) {
        const y = h * (.5 + (ready ? (128 - frame.wave[i * 3]) / 142 : .10 * Math.sin(i / 33) * Math.sin(i / 19)));
        if (!i) ctx.moveTo(0,y); else ctx.lineTo(i*w/512,y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
      break;
    }
    case 'Album Art Kaleidoscope': {
      const size = Math.min(w,h) * (.57 + beat * .064);
      for (let i = 0; i < 12; i++) {
        ctx.save();
        ctx.translate(center[0],center[1]);
        ctx.rotate(i * ring / 12 + time * .13);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-size * .27, -size); ctx.lineTo(size*.27, -size); ctx.closePath();
        ctx.clip();
        if (image?.naturalWidth) {
          ctx.scale(i % 2 === 0 ? 1 : -1, 1);
          ctx.drawImage(image, -size * .65, -size * (.69 + .19 * value(i, 12)), size * 1.30, size * 1.30);
        } else {
          const light = ctx.createLinearGradient(0,0,3,-size);
          light.addColorStop(0, color); light.addColorStop(.45, color + '50'); light.addColorStop(1, '#00000000');
          ctx.fillStyle = light; ctx.fillRect(-size, -size, size * 2, size);
        }
        ctx.restore();
      }
      break;
    }
  }
}

export function Visualizer({ mode: themeMode, accent, track, playing, compact = false }: {
  mode: VisualizerStyle; accent: string; track: Track; playing: boolean; compact?: boolean;
}) {
  const mode = useActiveVisualizer(themeMode);
  const ref = useRef<HTMLCanvasElement>(null);
  const usesArtwork = mode === 'Album Art Kaleidoscope' || mode === 'Vinyl Groove & Tonearm';
  const { url, fallback, retry } = useArtworkImage({ track }, usesArtwork);
  const coverUrl = usesArtwork ? url || fallback : undefined;
  const inputs = useRef({ accent, coverUrl, retry, playing });
  const update = useRef<() => void>(undefined);

  useEffect(() => {
    inputs.current = { accent, coverUrl, retry, playing };
    update.current?.();
  }, [accent, coverUrl, retry, playing]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const mobile = matchMedia('(max-width: 767px)').matches;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const modern = isNewVisualizer(mode);
    const advanced = modern ? createVisualizerPainter(mode) : undefined;
    const interval = modern ? 15.5 : mobile ? 1000 / 24 : 1000 / 30;
    const maxRatio = modern ? 1.5 : compact || mobile ? 1.25 : 1.75;
    let width = 0, height = 0, frameId = 0, last = -Infinity, previousTime = 0, elapsed = 0;
    let onScreen = false, disposed = false;
    let artworkUrl: string | undefined, artwork: HTMLImageElement | undefined;
    let analyser: AnalyserNode | undefined;
    let stereo: ReturnType<typeof createStereoMeter> | undefined;

    function releaseMeter() {
      stereo?.dispose();
      stereo = undefined;
    }

    function releaseArtwork() {
      if (artwork) { artwork.onload = null; artwork.onerror = null; }
      artwork = undefined;
    }

    function syncArtwork() {
      const target = inputs.current.coverUrl;
      if (target === artworkUrl) return;
      releaseArtwork();
      artworkUrl = target;
      if (!target) return;
      const image = new Image();
      artwork = image;
      image.referrerPolicy = 'no-referrer';
      image.onload = repaint;
      image.onerror = () => inputs.current.retry();
      image.src = target;
    }

    function draw(now: number) {
      frameId = 0;
      if (disposed || !onScreen || document.hidden || !width || !height) { releaseMeter(); return; }
      const state = inputs.current;
      const animated = state.playing && !motion.matches;
      if (now - last >= interval) {
        last = now;
        const delta = animated && previousTime ? Math.min(.05, (now - previousTime) / 1000) : 0;
        previousTime = animated ? now : 0;
        elapsed += delta;
        const frame = animated ? player.frame() : idleFrame;
        if (advanced) {
          if (frame !== idleFrame) analyser ??= visualizerAnalyser();
          if (mode === 'Dual Analog VU Meters' && frame !== idleFrame && analyser) stereo ??= createStereoMeter(analyser);
          else releaseMeter();
          const duration = mode === 'Vinyl Groove & Tonearm' ? player.getSnapshot().duration : 0;
          const progress = duration > 0 ? Math.min(1, player.getPosition() / duration) : 0;
          advanced({
            ctx: ctx!, width, height, color: state.accent, time: elapsed, delta, frame, compact, progress,
            binHz: analyser ? analyser.context.sampleRate / analyser.fftSize : 48000 / 2048,
            artwork, stereo: stereo?.read(),
          });
        } else {
          paint(ctx!, width, height, mode as VisualizerStyle, animated ? now / 1000 : 0, frame, state.accent, artwork, compact);
        }
      }
      if (animated) frameId = requestAnimationFrame(draw);
    }

    function repaint() {
      cancelAnimationFrame(frameId);
      last = -Infinity;
      previousTime = 0;
      if (onScreen && !document.hidden) syncArtwork();
      draw(performance.now());
    }

    const observer = new ResizeObserver(([entry]) => {
      const bounds = entry.contentRect;
      const ratio = Math.min(maxRatio, devicePixelRatio || 1);
      const backingWidth = Math.round(bounds.width * ratio);
      const backingHeight = Math.round(bounds.height * ratio);
      if (bounds.width === width && bounds.height === height &&
        backingWidth === canvas.width && backingHeight === canvas.height) return;
      width = bounds.width;
      height = bounds.height;
      if (width > 0 && height > 0) {
        canvas.width = backingWidth;
        canvas.height = backingHeight;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      }
      repaint();
    });
    const intersection = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      repaint();
    });
    update.current = repaint;
    observer.observe(canvas);
    intersection.observe(canvas);
    document.addEventListener('visibilitychange', repaint);
    motion.addEventListener('change', repaint);

    return () => {
      disposed = true;
      update.current = undefined;
      releaseArtwork();
      releaseMeter();
      observer.disconnect();
      intersection.disconnect();
      cancelAnimationFrame(frameId);
      document.removeEventListener('visibilitychange', repaint);
      motion.removeEventListener('change', repaint);
    };
  }, [mode, compact]);

  return <canvas ref={ref} className="visual-canvas" aria-label={mode + ' audio visualization'} role="img"/>;
}
