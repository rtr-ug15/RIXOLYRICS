import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AudioWaveform} from 'lucide-react';
import {CaptionSegment} from '../types/editor';
import {getSegmentTimingMs, secToMs} from '../utils/syncTiming';

interface WaveformTimelineProps {
  peaks: number[];
  duration: number;
  currentTime: number;
  beatMarkers: number[];
  captions: CaptionSegment[];
  trackName?: string | null;
  syncOffsetMs?: number;
  onSeek: (targetSec: number) => void;
  onScrubStart?: () => void;
}

function formatTimecode(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export const WaveformTimeline: React.FC<WaveformTimelineProps> = ({
  peaks,
  duration,
  currentTime,
  beatMarkers,
  captions,
  trackName,
  syncOffsetMs = 0,
  onSeek,
  onScrubStart,
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draggingRef = useRef(false);
  const [boxWidth, setBoxWidth] = useState(360);

  const safeDuration = Math.max(1, duration);
  const progress = Math.max(0, Math.min(1, currentTime / safeDuration));

  const captionBands = useMemo(() => {
    const durMs = Math.max(1000, secToMs(safeDuration));
    return captions.map((seg) => {
      const {startTimeMs, endTimeMs} = getSegmentTimingMs(seg);
      const startRatio = Math.max(0, Math.min(1, (startTimeMs + syncOffsetMs) / durMs));
      const endRatio = Math.max(startRatio, Math.min(1, (endTimeMs + syncOffsetMs) / durMs));
      return {startRatio, endRatio};
    });
  }, [captions, safeDuration, syncOffsetMs]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 60) setBoxWidth(Math.round(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const height = 40;
    const width = Math.max(180, boxWidth);

    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const padX = 6;
    const innerW = Math.max(20, width - padX * 2);
    const centerY = height * 0.48;
    const maxBarHalfH = height * 0.36;

    // Subtle vocal phrase bands behind bars
    for (const band of captionBands) {
      const bx = padX + band.startRatio * innerW;
      const bw = Math.max(3, (band.endRatio - band.startRatio) * innerW);
      ctx.fillStyle = 'rgba(139, 92, 246, 0.08)';
      ctx.beginPath();
      ctx.roundRect(bx, 4, bw, height - 12, 4);
      ctx.fill();
    }

    // Center hairline
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, centerY);
    ctx.lineTo(width - padX, centerY);
    ctx.stroke();

    // Resample peaks cleanly to bar pitch (~4.5px per bar for sleek KineCut density)
    const targetBars = Math.max(44, Math.min(130, Math.floor(innerW / 4.2)));
    const barGap = innerW / targetBars;
    const barW = Math.max(2, Math.min(3, barGap * 0.56));
    const playX = padX + progress * innerW;

    const playedGrad = ctx.createLinearGradient(padX, 0, width - padX, 0);
    playedGrad.addColorStop(0, '#8B5CF6');
    playedGrad.addColorStop(1, '#06B6D4');

    const src = peaks.length > 0 ? peaks : [0.25, 0.5, 0.35, 0.65];

    for (let i = 0; i < targetBars; i++) {
      const ratio = i / Math.max(1, targetBars - 1);
      const srcIdx = Math.min(
        src.length - 1,
        Math.floor(ratio * (src.length - 1)),
      );
      const amp = Math.max(0.08, Math.min(1, src[srcIdx] || 0.2));
      const barH = Math.max(5, amp * maxBarHalfH * 2);
      const bx = padX + i * barGap + (barGap - barW) * 0.5;
      const by = centerY - barH * 0.5;

      const isPlayed = bx + barW * 0.5 <= playX;
      if (isPlayed) {
        ctx.fillStyle = playedGrad;
      } else {
        const insideCaption = captionBands.some(
          (b) => ratio >= b.startRatio && ratio <= b.endRatio,
        );
        ctx.fillStyle = insideCaption ? '#C4B5FD' : '#CBD5E1';
      }

      ctx.beginPath();
      ctx.roundRect(bx, by, barW, barH, barW * 0.5);
      ctx.fill();
    }

    // Beat markers along bottom rail
    for (const beatSec of beatMarkers) {
      const br = Math.max(0, Math.min(1, beatSec / safeDuration));
      const mx = padX + br * innerW;
      const isPassed = mx <= playX;
      ctx.fillStyle = isPassed ? '#06B6D4' : '#94A3B8';
      ctx.beginPath();
      ctx.arc(mx, height - 5, isPassed ? 2 : 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // KineCut-style crisp playhead needle + top cap
    ctx.strokeStyle = '#7C3AED';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(playX, 3);
    ctx.lineTo(playX, height - 2);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#7C3AED';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(playX, 6, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }, [boxWidth, peaks, progress, beatMarkers, captionBands, safeDuration]);

  const scrubFromClientX = useCallback(
    (clientX: number) => {
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const padX = 6;
      const innerW = Math.max(20, rect.width - padX * 2);
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left - padX) / innerW));
      onSeek(ratio * safeDuration);
    },
    [onSeek, safeDuration],
  );

  return (
    <div className="mt-1.5 rounded-xl bg-white border border-[#E2E8F0] px-2.5 py-1.5 shadow-xs select-none max-w-full overflow-hidden">
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-5 h-5 rounded-md bg-gradient-to-br from-[#F3E8FF] to-[#ECFEFF] border border-[#E2E8F0] flex items-center justify-center text-[#7C3AED] shrink-0">
            <AudioWaveform className="w-3 h-3" />
          </span>
          <span className="text-[11px] font-semibold text-[#0F172A] truncate">
            {trackName || 'Audio Track'}
          </span>
          {beatMarkers.length > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[9px] font-mono font-bold text-[#64748B] shrink-0">
              {beatMarkers.length} beats
            </span>
          )}
        </div>
        <span className="font-mono text-[10px] font-semibold tabular-nums text-[#7C3AED] shrink-0">
          {formatTimecode(currentTime)} / {formatTimecode(safeDuration)}
        </span>
      </div>

      <div
        ref={wrapRef}
        role="slider"
        tabIndex={0}
        aria-label="Audio waveform scrubber"
        aria-valuemin={0}
        aria-valuemax={Number(safeDuration.toFixed(2))}
        aria-valuenow={Number(currentTime.toFixed(2))}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          onScrubStart?.();
          scrubFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          scrubFromClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          if (!draggingRef.current) return;
          draggingRef.current = false;
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        className="w-full h-[40px] rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] cursor-pointer touch-none overflow-hidden"
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
    </div>
  );
};
