import {renderProceduralBackdrop} from '../data/sampleProjects';
import {
  AspectRatio,
  CaptionSegment,
  CaptionStyleConfig,
  CaptionWord,
  SafeZoneMode,
  ScriptMode,
  StickerLayer,
  TimelineEffect,
  VideoClip,
} from '../types/editor';
import {
  EMOTIONAL_KEYWORDS,
  POETIC_STOP_WORDS,
  getSegmentTimingMs,
  getWordTimingMs,
  isTimeInRangeMs,
  secToMs,
} from './syncTiming';

export interface RenderFrameInput {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  time: number;
  timeMs?: number;
  aspectRatio: AspectRatio;
  scriptMode: ScriptMode;
  clips: VideoClip[];
  captions: CaptionSegment[];
  captionStyle: CaptionStyleConfig;
  effects: TimelineEffect[];
  stickers: StickerLayer[];
  beatMarkers: number[];
  mediaElements: Map<string, HTMLVideoElement | HTMLImageElement>;
  safeZoneMode?: SafeZoneMode;
  showGuides?: {snapX: boolean; snapY: boolean} | null;
  isExport?: boolean;
}

export function getExportDimensions(
  aspectRatio: AspectRatio,
  resolution: '720p' | '1080p',
): {width: number; height: number} {
  const shortSide = resolution === '1080p' ? 1080 : 720;
  if (aspectRatio === '9:16') {
    return {width: shortSide, height: Math.round((shortSide * 16) / 9)};
  }
  if (aspectRatio === '16:9') {
    return {width: Math.round((shortSide * 16) / 9), height: shortSide};
  }
  return {width: shortSide, height: shortSide};
}

function drawCoverMedia(
  ctx: CanvasRenderingContext2D,
  el: HTMLVideoElement | HTMLImageElement,
  canvasW: number,
  canvasH: number,
) {
  const srcW =
    el instanceof HTMLVideoElement ? el.videoWidth || canvasW : el.naturalWidth || canvasW;
  const srcH =
    el instanceof HTMLVideoElement ? el.videoHeight || canvasH : el.naturalHeight || canvasH;
  if (!srcW || !srcH) return;

  const scale = Math.max(canvasW / srcW, canvasH / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const dx = (canvasW - drawW) / 2;
  const dy = (canvasH - drawH) / 2;
  ctx.drawImage(el, dx, dy, drawW, drawH);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawNewspaperMatchCut(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  effect: TimelineEffect,
  progress: number,
  drawLiveInset: () => void,
) {
  const cfg = effect.newspaper || {
    paperName: 'THE DAILY CHRONICLE',
    dateLabel: 'EDITION · 2026',
    headline: 'PLOT TWIST GOES VIRAL',
    subhead: 'Your word stays still while newspaper pages flash around it.',
    highlightPhrase: 'PLOT TWIST',
    highlightColor: '#FACC15',
    paperTone: 'vintage',
  };

  const enter = Math.min(1, progress * 4);
  const exit = progress > 0.84 ? Math.max(0, (1 - progress) / 0.16) : 1;
  const alpha = Math.min(enter, exit) * (0.7 + effect.intensity * 0.3);

  ctx.save();
  ctx.globalAlpha = alpha;

  const isVintage = cfg.paperTone === 'vintage';
  const paperBg = isVintage ? '#E9DFC9' : '#F4F4F0';
  const ink = '#171512';
  const mutedInk = '#524B40';

  const cardW = w * 0.84;
  const cardH = h * 0.62;
  const cardX = (w - cardW) / 2;
  const cardY = (h - cardH) / 2 - h * 0.04;

  ctx.translate(w / 2, cardY + cardH / 2);
  ctx.rotate((-1.8 * Math.PI) / 180);
  ctx.scale(0.95 + 0.05 * enter, 0.95 + 0.05 * enter);
  ctx.translate(-w / 2, -(cardY + cardH / 2));

  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = w * 0.04;
  ctx.shadowOffsetY = h * 0.012;
  ctx.fillStyle = paperBg;
  ctx.fillRect(cardX, cardY, cardW, cardH);
  ctx.shadowBlur = 0;

  const pad = cardW * 0.065;
  let curY = cardY + pad * 1.05;

  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `800 ${Math.round(w * 0.036)}px "Playfair Display", Georgia, serif`;
  ctx.fillText(cfg.paperName.toUpperCase(), w / 2, curY);
  curY += w * 0.045;

  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1.5, w * 0.0025);
  ctx.beginPath();
  ctx.moveTo(cardX + pad, curY);
  ctx.lineTo(cardX + cardW - pad, curY);
  ctx.stroke();

  ctx.fillStyle = mutedInk;
  ctx.font = `600 ${Math.round(w * 0.017)}px "JetBrains Mono", monospace`;
  ctx.fillText(cfg.dateLabel, w / 2, curY + w * 0.01);
  curY += w * 0.038;

  ctx.beginPath();
  ctx.moveTo(cardX + pad, curY);
  ctx.lineTo(cardX + cardW - pad, curY);
  ctx.stroke();
  curY += w * 0.02;

  const headFontSize = Math.round(w * 0.045);
  ctx.font = `900 ${headFontSize}px "Playfair Display", Georgia, serif`;
  const words = cfg.headline.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  const maxHeadW = cardW - pad * 2;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxHeadW && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);

  const swipeProgress = Math.min(1, Math.max(0, (progress - 0.1) * 2.8));
  const hlLower = cfg.highlightPhrase.trim().toLowerCase();

  for (const l of lines.slice(0, 3)) {
    const lw = ctx.measureText(l).width;
    const lx = w / 2 - lw / 2;
    const matchesHighlight =
      hlLower && l.toLowerCase().includes(hlLower.split(' ')[0]);

    if (matchesHighlight && swipeProgress > 0) {
      ctx.fillStyle = cfg.highlightColor;
      ctx.globalAlpha = alpha * 0.8;
      ctx.fillRect(lx - 5, curY - 2, (lw + 10) * swipeProgress, headFontSize * 1.08);
      ctx.globalAlpha = alpha;
    }
    ctx.fillStyle = ink;
    ctx.fillText(l, w / 2, curY);
    curY += headFontSize * 1.15;
  }

  curY += w * 0.014;
  ctx.fillStyle = mutedInk;
  ctx.font = `500 ${Math.round(w * 0.022)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(cfg.subhead.slice(0, 56), w / 2, curY);
  curY += w * 0.036;

  const photoH = Math.max(h * 0.1, cardY + cardH - curY - pad);
  const photoW = cardW - pad * 2;
  if (photoH > 32) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(cardX + pad, curY, photoW, photoH);
    ctx.clip();
    drawLiveInset();
    ctx.restore();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.5, w * 0.0022);
    ctx.strokeRect(cardX + pad, curY, photoW, photoH);
  }

  ctx.restore();
}

function drawAnimatedFlightMap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  effect: TimelineEffect,
  progress: number,
) {
  const cfg = effect.flightMap || {
    fromLabel: 'DEL · Delhi',
    fromX: 0.72,
    fromY: 0.56,
    toLabel: 'DXB · Dubai',
    toX: 0.28,
    toY: 0.36,
    routeColor: '#3B82F6',
    showCoordinates: true,
    theme: 'dark_radar',
  };

  const enter = Math.min(1, progress * 5);
  const exit = progress > 0.88 ? Math.max(0, (1 - progress) / 0.12) : 1;
  const alpha = Math.min(enter, exit) * (0.7 + effect.intensity * 0.3);

  const mapW = w * 0.86;
  const mapH = h * 0.48;
  const mapX = (w - mapW) / 2;
  const mapY = (h - mapH) / 2 - h * 0.05;
  const isDark = cfg.theme === 'dark_radar';

  ctx.save();
  ctx.globalAlpha = alpha;
  drawRoundedRect(ctx, mapX, mapY, mapW, mapH, w * 0.025);
  ctx.fillStyle = isDark ? 'rgba(7, 13, 29, 0.94)' : 'rgba(235, 226, 206, 0.95)';
  ctx.fill();
  ctx.strokeStyle = isDark ? 'rgba(59, 130, 246, 0.55)' : 'rgba(92, 74, 48, 0.45)';
  ctx.lineWidth = Math.max(1.5, w * 0.0025);
  ctx.stroke();
  ctx.clip();

  ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.14)' : 'rgba(92, 74, 48, 0.14)';
  ctx.lineWidth = 1;
  for (let gx = mapX; gx <= mapX + mapW; gx += mapW / 8) {
    ctx.beginPath();
    ctx.moveTo(gx, mapY);
    ctx.lineTo(gx, mapY + mapH);
    ctx.stroke();
  }
  for (let gy = mapY; gy <= mapY + mapH; gy += mapH / 6) {
    ctx.beginPath();
    ctx.moveTo(mapX, gy);
    ctx.lineTo(mapX + mapW, gy);
    ctx.stroke();
  }

  ctx.fillStyle = isDark ? 'rgba(59, 130, 246, 0.18)' : 'rgba(181, 161, 128, 0.42)';
  ctx.beginPath();
  ctx.ellipse(mapX + mapW * 0.28, mapY + mapH * 0.44, mapW * 0.18, mapH * 0.24, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(mapX + mapW * 0.72, mapY + mapH * 0.54, mapW * 0.21, mapH * 0.26, 0.25, 0, Math.PI * 2);
  ctx.fill();

  const p0x = mapX + mapW * cfg.fromX;
  const p0y = mapY + mapH * cfg.fromY;
  const p2x = mapX + mapW * cfg.toX;
  const p2y = mapY + mapH * cfg.toY;
  const cx = (p0x + p2x) / 2;
  const cy = Math.min(p0y, p2y) - mapH * 0.26;

  ctx.save();
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.22)' : 'rgba(23,21,18,0.22)';
  ctx.lineWidth = Math.max(2, w * 0.003);
  ctx.beginPath();
  ctx.moveTo(p0x, p0y);
  ctx.quadraticCurveTo(cx, cy, p2x, p2y);
  ctx.stroke();
  ctx.restore();

  const flyT = Math.min(1, Math.max(0, (progress - 0.08) / 0.76));
  const steps = Math.max(2, Math.floor(flyT * 42));
  ctx.strokeStyle = cfg.routeColor;
  ctx.lineWidth = Math.max(3, w * 0.005);
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = (i / 42) * 1;
    const x = (1 - t) * (1 - t) * p0x + 2 * (1 - t) * t * cx + t * t * p2x;
    const y = (1 - t) * (1 - t) * p0y + 2 * (1 - t) * t * cy + t * t * p2y;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  const drawPin = (px: number, py: number, label: string) => {
    ctx.fillStyle = cfg.routeColor;
    ctx.beginPath();
    ctx.arc(px, py, w * 0.011, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = `700 ${Math.round(w * 0.022)}px "JetBrains Mono", monospace`;
    const tw = ctx.measureText(label).width;
    const boxW = tw + w * 0.03;
    const boxH = w * 0.038;
    const bx = Math.max(mapX + 10, Math.min(mapX + mapW - boxW - 10, px - boxW / 2));
    const by = py + w * 0.022;
    drawRoundedRect(ctx, bx, by, boxW, boxH, 6);
    ctx.fillStyle = isDark ? 'rgba(6, 19, 17, 0.94)' : 'rgba(23, 21, 18, 0.9)';
    ctx.fill();
    ctx.fillStyle = '#ECFDF5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + boxW / 2, by + boxH / 2);
  };

  drawPin(p0x, p0y, cfg.fromLabel);
  drawPin(p2x, p2y, cfg.toLabel);

  const planeX =
    (1 - flyT) * (1 - flyT) * p0x + 2 * (1 - flyT) * flyT * cx + flyT * flyT * p2x;
  const planeY =
    (1 - flyT) * (1 - flyT) * p0y + 2 * (1 - flyT) * flyT * cy + flyT * flyT * p2y;
  const dx = 2 * (1 - flyT) * (cx - p0x) + 2 * flyT * (p2x - cx);
  const dy = 2 * (1 - flyT) * (cy - p0y) + 2 * flyT * (p2y - cy);
  const angle = Math.atan2(dy, dx);

  ctx.save();
  ctx.translate(planeX, planeY);
  ctx.rotate(angle);
  const s = w * 0.025;
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = cfg.routeColor;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(s, 0);
  ctx.lineTo(-s * 0.55, -s * 0.72);
  ctx.lineTo(-s * 0.2, 0);
  ctx.lineTo(-s * 0.55, s * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

export function renderEditorFrame(input: RenderFrameInput): void {
  const {
    ctx,
    width: w,
    height: h,
    time,
    timeMs,
    scriptMode,
    clips,
    captions,
    captionStyle,
    effects,
    stickers,
    beatMarkers,
    mediaElements,
    safeZoneMode = 'none',
    showGuides = null,
    isExport = false,
  } = input;

  const exactTimeMs =
    typeof timeMs === 'number' && Number.isFinite(timeMs)
      ? Math.max(0, Math.round(timeMs))
      : secToMs(time);

  ctx.save();
  ctx.clearRect(0, 0, w, h);

  const activeClip =
    clips.find((c) => {
      const dur = (c.trimEnd - c.trimStart) / Math.max(0.25, c.playbackRate);
      return time >= c.timelineStart && time <= c.timelineStart + dur;
    }) || clips[0];

  const activeEffects = effects.filter((e) => time >= e.start && time <= e.end);
  const shakeFx = activeEffects.find((e) => e.type === 'camera_shake');
  const zoomFx = activeEffects.find((e) => e.type === 'beat_zoom');
  const glitchFx = activeEffects.find((e) => e.type === 'glitch');
  const blurFx = activeEffects.find((e) => e.type === 'blur_transition');
  const newsFx = activeEffects.find((e) => e.type === 'newspaper_match_cut');
  const mapFx = activeEffects.find((e) => e.type === 'flight_map');

  let scale = 1;
  if (zoomFx) {
    const nearestBeat = beatMarkers.reduce(
      (min, b) => Math.min(min, Math.abs(b - time)),
      99,
    );
    const beatPulse = nearestBeat < 0.35 ? Math.exp(-nearestBeat * 10) : 0;
    const progress = (time - zoomFx.start) / Math.max(0.1, zoomFx.end - zoomFx.start);
    scale =
      1 +
      zoomFx.intensity * (0.14 * Math.sin(progress * Math.PI) + 0.12 * beatPulse);
  }

  let offsetX = 0;
  let offsetY = 0;
  if (shakeFx) {
    const amp = w * 0.018 * shakeFx.intensity;
    offsetX = Math.sin(time * 52) * amp;
    offsetY = Math.cos(time * 47) * amp;
  }

  const drawVideoContent = () => {
    if (!activeClip) {
      ctx.fillStyle = captionStyle.canvasBgColor || '#FFF5F8';
      ctx.fillRect(0, 0, w, h);
      return;
    }
    if (activeClip.mediaKind === 'solid' || activeClip.sourceUrl.startsWith('procedural://')) {
      const solid = activeClip.solidColor || captionStyle.canvasBgColor;
      if (solid && activeClip.mediaKind === 'solid') {
        ctx.fillStyle = solid;
        ctx.fillRect(0, 0, w, h);
        return;
      }
      const tplId = activeClip.sourceUrl.replace('procedural://', '');
      renderProceduralBackdrop(ctx, w, h, time, tplId, solid);
      return;
    }
    const el = mediaElements.get(activeClip.id);
    if (el) {
      drawCoverMedia(ctx, el, w, h);
    } else {
      ctx.fillStyle = captionStyle.canvasBgColor || '#070D1D';
      ctx.fillRect(0, 0, w, h);
    }
  };

  ctx.save();
  if (blurFx) {
    const prog = (time - blurFx.start) / Math.max(0.1, blurFx.end - blurFx.start);
    const px = Math.round(Math.sin(prog * Math.PI) * 18 * blurFx.intensity);
    if (px > 0) ctx.filter = `blur(${px}px)`;
  }
  ctx.translate(w / 2 + offsetX, h / 2 + offsetY);
  ctx.scale(scale, scale);
  ctx.translate(-w / 2, -h / 2);
  drawVideoContent();
  ctx.restore();

  // Soft blush-pink bokeh or warm ivory editorial canvas with subtle drifting dots
  const isLightCanvas =
    !activeClip ||
    activeClip.mediaKind === 'solid' ||
    activeClip.sourceUrl.startsWith('procedural://');
  if (
    isLightCanvas &&
    (captionStyle.presetId === 'editorial_shayari' ||
      captionStyle.presetId === 'kinecut_ivory' ||
      captionStyle.presetId === 'stanza_staircase' ||
      captionStyle.presetId === 'editorial' ||
      captionStyle.presetId === 'cinematic' ||
      captionStyle.presetId === 'romantic' ||
      captionStyle.presetId === 'warm_minimalist' ||
      captionStyle.presetId === 'peach_bloom' ||
      captionStyle.presetId === 'blush_story' ||
      captionStyle.presetId === 'poetic_verse')
  ) {
    drawEditorialAtmosphere(
      ctx,
      w,
      h,
      time,
      captionStyle.canvasBgColor || '#FFF5F8',
      captionStyle.activeWordColor || '#BE0E54',
      captionStyle.presetId === 'kinecut_ivory' ||
        captionStyle.presetId === 'stanza_staircase',
    );
  }

  if (glitchFx) {
    const jitter = Math.sin(time * 68) * w * 0.025 * glitchFx.intensity;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = `rgba(255, 0, 85, ${0.15 * glitchFx.intensity})`;
    ctx.fillRect(jitter, h * 0.28, w, h * 0.06);
    ctx.fillStyle = `rgba(56, 189, 248, ${0.18 * glitchFx.intensity})`;
    ctx.fillRect(-jitter, h * 0.56, w, h * 0.045);
    ctx.restore();
  }

  if (newsFx) {
    const prog = (time - newsFx.start) / Math.max(0.1, newsFx.end - newsFx.start);
    drawNewspaperMatchCut(ctx, w, h, newsFx, prog, drawVideoContent);
  }
  if (mapFx) {
    const prog = (time - mapFx.start) / Math.max(0.1, mapFx.end - mapFx.start);
    drawAnimatedFlightMap(ctx, w, h, mapFx, prog);
  }

  // Stickers
  for (const st of stickers) {
    if (time < st.start || time > st.end) continue;
    const prog = Math.min(1, (time - st.start) * 4);
    const popScale = 0.75 + 0.25 * prog;
    ctx.save();
    ctx.translate(st.x * w, st.y * h);
    ctx.rotate((st.rotation * Math.PI) / 180);
    ctx.scale(st.scale * popScale, st.scale * popScale);

    if (st.kind === 'emoji') {
      ctx.font = `${Math.round(w * 0.12)}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.content, 0, 0);
    } else if (st.kind === 'badge') {
      const fSize = Math.round(w * 0.036);
      ctx.font = `800 ${fSize}px "${st.fontFamily || 'Outfit'}", sans-serif`;
      const tw = ctx.measureText(st.content).width;
      const bw = tw + w * 0.07;
      const bh = fSize * 1.9;
      drawRoundedRect(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
      ctx.fillStyle = st.bgColor || '#2563EB';
      ctx.fill();
      ctx.fillStyle = st.color || '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.content, 0, 1);
    } else {
      const fSize = Math.round(w * 0.045);
      ctx.font = `800 ${fSize}px "${st.fontFamily || 'Outfit'}", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = Math.max(4, fSize * 0.15);
      ctx.lineJoin = 'round';
      ctx.strokeText(st.content, 0, 0);
      ctx.fillStyle = st.color || '#FFFFFF';
      ctx.fillText(st.content, 0, 0);
    }
    ctx.restore();
  }

  // Exact Millisecond Word-by-Word Captions (single source of truth: audioTimeMs - syncOffsetMs)
  const syncOffsetMs = Math.round((captionStyle.audioSyncOffset ?? 0) * 1000);
  const captionTimeMs = exactTimeMs - syncOffsetMs;
  const lastCaption =
    captions.length > 0
      ? captions.reduce((latest, cur) =>
          getSegmentTimingMs(cur).endTimeMs >= getSegmentTimingMs(latest).endTimeMs
            ? cur
            : latest,
        )
      : undefined;
  let activeCaption = captions.find((c) => {
    const {startTimeMs, endTimeMs} = getSegmentTimingMs(c);
    return isTimeInRangeMs(captionTimeMs, startTimeMs, endTimeMs);
  });
  let isHoldingLast = false;
  if (!activeCaption && lastCaption) {
    const lastTiming = getSegmentTimingMs(lastCaption);
    if (captionTimeMs >= lastTiming.endTimeMs) {
      activeCaption = lastCaption;
      isHoldingLast = true;
    }
  }
  if (activeCaption) {
    const isLastScene = lastCaption === activeCaption;
    const segT = getSegmentTimingMs(activeCaption);
    const effectiveCaptionTimeMs = isHoldingLast ? segT.endTimeMs : captionTimeMs;
    const sceneDurationMs = Math.max(450, segT.endTimeMs - segT.startTimeMs);
    const sceneAgeMs = Math.max(0, effectiveCaptionTimeMs - segT.startTimeMs);
    const sceneRemainMs = Math.max(0, segT.endTimeMs - effectiveCaptionTimeMs);
    const sceneProgress = isHoldingLast ? 1 : clamp01(sceneAgeMs / sceneDurationMs);

    // Smooth fade-in and fade-out synced to Deepgram word timestamps
    const fadeInMs = Math.min(360, Math.max(180, sceneDurationMs * 0.22));
    const fadeOutMs = Math.min(320, Math.max(160, sceneDurationMs * 0.2));
    const enterP = isHoldingLast ? 1 : easeOutQuart(Math.min(1, sceneAgeMs / fadeInMs));
    const exitP =
      isLastScene || isHoldingLast
        ? 1
        : sceneRemainMs < fadeOutMs
          ? easeOutCubic(Math.max(0, sceneRemainMs / fadeOutMs))
          : 1;
    const sceneAlpha = Math.min(enterP, exitP);
    const floatOffsetY = isHoldingLast
      ? 0
      : (1 - enterP) * h * 0.016 - (1 - exitP) * h * 0.012;
    const enterScale = isHoldingLast ? 1 : 0.965 + 0.035 * easeOutCubic(Math.min(1, sceneAgeMs / fadeInMs));
    const breathScale = 0.992 + 0.018 * (0.5 - 0.5 * Math.cos(Math.PI * sceneProgress));
    const sceneCamScale = enterScale * breathScale;
    const anchorCenterX = w / 2;
    const anchorCenterY = h * 0.5;

    ctx.save();
    ctx.globalAlpha = sceneAlpha;
    ctx.translate(anchorCenterX, anchorCenterY + floatOffsetY);
    ctx.scale(sceneCamScale, sceneCamScale);
    ctx.translate(-anchorCenterX, -anchorCenterY);
    renderCaptionOverlay(
      ctx,
      w,
      h,
      effectiveCaptionTimeMs,
      activeCaption,
      captionStyle,
      scriptMode,
    );
    ctx.restore();
  }

  if (!isExport) {
    if (safeZoneMode !== 'none') {
      ctx.save();
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.52)';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(w * 0.06, h * 0.1, w * 0.88, h * 0.72);
      ctx.restore();
    }
    if (showGuides) {
      ctx.save();
      ctx.strokeStyle = '#3B82F6';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      if (showGuides.snapX) {
        ctx.beginPath();
        ctx.moveTo(w / 2, 0);
        ctx.lineTo(w / 2, h);
        ctx.stroke();
      }
      if (showGuides.snapY) {
        ctx.beginPath();
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  ctx.restore();
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutQuart(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 4);
}

function easeOutBack(t: number, overshoot = 1.55): number {
  const x = clamp01(t);
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + overshoot * Math.pow(x - 1, 2);
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const BOKEH_SPRITE_CACHE = new Map<string, HTMLCanvasElement>();
let LIGHT_VIGNETTE_CACHE: HTMLCanvasElement | null = null;

function getBokehSprite(r: number, g: number, b: number, withRim = false): HTMLCanvasElement | null {
  const key = `${r},${g},${b},${withRim ? 'rim' : 'soft'}`;
  const cached = BOKEH_SPRITE_CACHE.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const size = 160;
  const half = size / 2;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return null;

  if (withRim) {
    const grad = octx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.28)`);
    grad.addColorStop(0.62, `rgba(${r}, ${g}, ${b}, 0.48)`);
    grad.addColorStop(0.78, `rgba(255, 240, 246, 0.85)`);
    grad.addColorStop(0.86, `rgba(${r}, ${g}, ${b}, 0.55)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    octx.fillStyle = grad;
    octx.fillRect(0, 0, size, size);
  } else {
    const grad = octx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.92)`);
    grad.addColorStop(0.42, `rgba(${r}, ${g}, ${b}, 0.46)`);
    grad.addColorStop(0.76, `rgba(${r}, ${g}, ${b}, 0.14)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    octx.fillStyle = grad;
    octx.fillRect(0, 0, size, size);
  }

  BOKEH_SPRITE_CACHE.set(key, off);
  return off;
}

function getLightVignetteSprite(): HTMLCanvasElement | null {
  if (LIGHT_VIGNETTE_CACHE) return LIGHT_VIGNETTE_CACHE;
  if (typeof document === 'undefined') return null;
  const size = 256;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return null;

  const vignette = octx.createRadialGradient(
    size * 0.5,
    size * 0.48,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.78,
  );
  vignette.addColorStop(0, 'rgba(255, 255, 255, 0.36)');
  vignette.addColorStop(0.65, 'rgba(255, 255, 255, 0)');
  vignette.addColorStop(1, 'rgba(190, 24, 93, 0.055)');
  octx.fillStyle = vignette;
  octx.fillRect(0, 0, size, size);

  LIGHT_VIGNETTE_CACHE = off;
  return off;
}

interface PresetPairingRule {
  baseFont: string;
  heroFont: string;
  heroWeight?: number;
  heroUppercase?: boolean;
  heroItalic?: boolean;
  heroScaleBoost?: number;
  heroPillColor?: string;
  heroPillTextColor?: string;
  supportFont?: string;
  supportItalic?: boolean;
  supportScaleBoost?: number;
}

function drawEditorialAtmosphere(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  time: number,
  bgColor: string,
  accentColor: string,
  minimalIvory = false,
): void {
  const hex = bgColor.replace('#', '');
  const r = hex.length === 6 ? parseInt(hex.slice(0, 2), 16) : 255;
  const g = hex.length === 6 ? parseInt(hex.slice(2, 4), 16) : 245;
  const b = hex.length === 6 ? parseInt(hex.slice(4, 6), 16) : 248;
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

  ctx.save();
  if (minimalIvory) {
    const ivoryWash = ctx.createLinearGradient(0, 0, w, h);
    ivoryWash.addColorStop(0, bgColor || '#FAF8F3');
    ivoryWash.addColorStop(0.55, '#FBF9F4');
    ivoryWash.addColorStop(1, '#F5F1E8');
    ctx.fillStyle = ivoryWash;
    ctx.fillRect(0, 0, w, h);

    // Subtle soft drifting grey-warm dots like KineCut Project_46
    const minDim = Math.min(w, h);
    for (let i = 0; i < 8; i++) {
      const seed = i * 2.17 + 0.9;
      const dx = ((i * 0.173 + 0.11) % 0.88 + 0.06) * w + Math.sin(time * 0.32 + seed) * w * 0.025;
      const dy = ((i * 0.291 + 0.15) % 0.82 + 0.09) * h + Math.cos(time * 0.28 + seed) * h * 0.022;
      const rad = minDim * (0.016 + (i % 3) * 0.008);
      const sprite = getBokehSprite(186, 180, 168, false);
      if (sprite) {
        ctx.globalAlpha = 0.2 + 0.07 * Math.sin(time * 0.7 + seed);
        ctx.drawImage(sprite, dx - rad, dy - rad, rad * 2, rad * 2);
      }
    }
    ctx.restore();
    return;
  }

  if (luma >= 0.55) {
    // Soft blush-ivory to petal-pink wash for a luminous editorial feel
    const wash = ctx.createLinearGradient(0, 0, w, h);
    wash.addColorStop(0, '#FFF5F8');
    wash.addColorStop(0.5, '#FDECF2');
    wash.addColorStop(1, '#FCE7F3');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);

    // Subtle soft center spotlight so centered typography pops with crisp legibility
    const centerGlow = ctx.createRadialGradient(
      w * 0.5,
      h * 0.48,
      Math.min(w, h) * 0.04,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.56,
    );
    centerGlow.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
    centerGlow.addColorStop(0.58, 'rgba(255, 247, 250, 0.25)');
    centerGlow.addColorStop(1, 'rgba(244, 114, 182, 0.08)');
    ctx.fillStyle = centerGlow;
    ctx.fillRect(0, 0, w, h);

    const vig = getLightVignetteSprite();
    if (vig) {
      ctx.globalAlpha = 0.6;
      ctx.drawImage(vig, 0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  }

  // Multi-layered glowing pink bokeh circles with gentle breathing drift
  const minDim = Math.min(w, h);
  const pinkPalette: Array<[number, number, number]> = [
    [244, 114, 182], // rose pink
    [251, 182, 206], // pastel blush
    [236, 72, 153],  // vibrant pink glow
    [249, 168, 212], // sakura pink
    [253, 164, 175], // soft petal rose
  ];

  const hasValidAccent = Boolean(accentColor && /^#[0-9a-f]{6}$/i.test(accentColor));
  const accentRgb: [number, number, number] | null = hasValidAccent
    ? [
        parseInt(accentColor.slice(1, 3), 16),
        parseInt(accentColor.slice(3, 5), 16),
        parseInt(accentColor.slice(5, 7), 16),
      ]
    : null;

  // Ambient large soft washes around the perimeter
  const ambientOrbs = [
    {x: 0.14, y: 0.2, rad: 0.3, speed: 0.28, colorIdx: 0, alpha: 0.22},
    {x: 0.86, y: 0.18, rad: 0.26, speed: 0.32, colorIdx: 3, alpha: 0.24},
    {x: 0.82, y: 0.82, rad: 0.34, speed: 0.24, colorIdx: 1, alpha: 0.26},
    {x: 0.16, y: 0.8, rad: 0.28, speed: 0.29, colorIdx: 4, alpha: 0.22},
    {x: 0.5, y: 0.12, rad: 0.22, speed: 0.35, colorIdx: 2, alpha: 0.12},
    {x: 0.52, y: 0.88, rad: 0.24, speed: 0.27, colorIdx: 0, alpha: 0.14},
  ];
  ambientOrbs.forEach((orb, idx) => {
    const seed = idx * 2.13 + 0.7;
    const ox = w * orb.x + Math.sin(time * orb.speed + seed) * (w * 0.045);
    const oy = h * orb.y + Math.cos(time * orb.speed * 0.85 + seed) * (h * 0.04);
    const rad = minDim * orb.rad;
    const [pr, pg, pb] = pinkPalette[orb.colorIdx % pinkPalette.length];
    const sprite = getBokehSprite(pr, pg, pb, false);
    if (sprite) {
      ctx.globalAlpha = orb.alpha * (0.85 + 0.15 * Math.sin(time * 0.7 + seed));
      ctx.drawImage(sprite, ox - rad, oy - rad, rad * 2, rad * 2);
    }
  });

  // Crisp glowing lens-bokeh circles with delicate rim highlight
  const isLandscape = w > h;
  const cols = isLandscape ? 4 : 3;
  const rows = isLandscape ? 3 : 4;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const i = row * cols + col;
      const seed = i * 1.731 + 0.41;
      const driftX = Math.sin(time * 0.42 + seed * 2.3) * (cellW * 0.14);
      const driftY = Math.cos(time * 0.38 + seed * 1.9) * (cellH * 0.12);
      const jitterX = Math.sin(seed * 4.1) * (cellW * 0.24);
      const jitterY = Math.cos(seed * 3.7) * (cellH * 0.24);

      const bx = (col + 0.5) * cellW + jitterX + driftX;
      const by = (row + 0.5) * cellH + jitterY + driftY;
      // Keep direct center lighter so lyric text stays super legible
      const distCenter = Math.hypot((bx - w * 0.5) / w, (by - h * 0.5) / h);
      const centerFade = distCenter < 0.24 ? 0.48 : 1;

      const radius = minDim * (0.048 + (i % 4) * 0.02);
      const pulse = 0.78 + 0.22 * Math.sin(time * 0.95 + seed * 3.1);
      const withRim = i % 2 === 0;
      const baseAlpha = (luma >= 0.55 ? (withRim ? 0.22 : 0.17) : 0.13) * pulse * centerFade;
      const [pr, pg, pb] =
        i % 5 === 2 && accentRgb ? accentRgb : pinkPalette[i % pinkPalette.length];

      const sprite = getBokehSprite(pr, pg, pb, withRim);
      if (sprite) {
        ctx.globalAlpha = baseAlpha;
        ctx.drawImage(sprite, bx - radius, by - radius, radius * 2, radius * 2);
      }
    }
  }
  ctx.restore();
}

function pickEditorialHeroIndex(words: CaptionWord[], scriptMode: ScriptMode): number {
  if (words.length === 0) return -1;
  const cleanToken = (wd: CaptionWord) =>
    (scriptMode === 'devanagari' ? wd.devanagariWord : wd.hinglishWord)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '');
  const isContentWord = (wd: CaptionWord) => {
    const raw = cleanToken(wd);
    return raw.length >= 2 && !POETIC_STOP_WORDS.has(raw);
  };
  const isInterior = (idx: number) => words.length < 3 || (idx > 0 && idx < words.length - 1);

  // First honor explicit user star / sizeMultiplier emphasis so starred words always render BIG
  const explicitIndices = words
    .map((wd, idx) => (wd.isKeyword || (wd.sizeMultiplier ?? 2.0) >= 2.45 ? idx : -1))
    .filter((idx) => idx >= 0);

  if (explicitIndices.length === 1) {
    return explicitIndices[0];
  }
  if (explicitIndices.length > 1) {
    const mid = (words.length - 1) / 2;
    let bestExplicit = explicitIndices[0];
    let bestExplicitScore = -999;
    for (const idx of explicitIndices) {
      const wd = words[idx];
      const raw = cleanToken(wd);
      const latin = wd.hinglishWord.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      const isEmotional = EMOTIONAL_KEYWORDS.has(raw) || EMOTIONAL_KEYWORDS.has(latin);
      const mult = wd.sizeMultiplier ?? 3.4;
      const score = mult * 100 + (isEmotional ? 45 : 0) - Math.abs(idx - mid) * 4;
      if (score > bestExplicitScore) {
        bestExplicitScore = score;
        bestExplicit = idx;
      }
    }
    return bestExplicit;
  }

  // Fallback automatic scoring when no word is explicitly starred
  let bestIdx = -1;
  let bestScore = -999;
  words.forEach((wd, idx) => {
    const raw = cleanToken(wd);
    const latin = wd.hinglishWord.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const isStop = !raw || POETIC_STOP_WORDS.has(raw) || POETIC_STOP_WORDS.has(latin);
    const isEmotional = EMOTIONAL_KEYWORDS.has(raw) || EMOTIONAL_KEYWORDS.has(latin);
    const interiorBonus = isInterior(idx) ? 26 : 0;

    const score =
      (isEmotional ? 320 : 0) +
      (isStop ? -220 : 120) +
      interiorBonus +
      Math.min(raw.length, 14) * 3;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });

  if (bestIdx !== -1) return bestIdx;
  const fallbackIdx = words.findIndex((wd) => isContentWord(wd));
  return fallbackIdx !== -1 ? fallbackIdx : Math.floor(words.length / 2);
}

const PRESET_PAIRING_RULES: Record<string, PresetPairingRule> = {
  editorial_shayari: {
    baseFont: 'Playfair Display',
    heroFont: 'Outfit',
    heroWeight: 900,
    heroUppercase: true,
    heroScaleBoost: 1.68,
    supportFont: 'Cormorant Garamond',
    supportItalic: true,
    supportScaleBoost: 0.9,
  },
  kinecut_ivory: {
    baseFont: 'Playfair Display',
    heroFont: 'Outfit',
    heroWeight: 900,
    heroUppercase: true,
    heroScaleBoost: 1.75,
    supportFont: 'Cormorant Garamond',
    supportItalic: true,
    supportScaleBoost: 0.88,
  },
  stanza_staircase: {
    baseFont: 'Outfit',
    heroFont: 'Outfit',
    heroWeight: 900,
    heroUppercase: true,
    heroScaleBoost: 1.65,
    supportFont: 'Outfit',
    supportItalic: false,
    supportScaleBoost: 0.92,
  },
  editorial: {
    baseFont: 'Playfair Display',
    heroFont: 'Anton',
    heroWeight: 800,
    heroUppercase: true,
    heroScaleBoost: 1.56,
    supportFont: 'Cormorant Garamond',
    supportItalic: true,
    supportScaleBoost: 0.92,
  },
  cinematic: {
    baseFont: 'Cormorant Garamond',
    heroFont: 'Anton',
    heroWeight: 800,
    heroUppercase: true,
    heroScaleBoost: 1.3,
    supportFont: 'Cormorant Garamond',
    supportItalic: true,
    supportScaleBoost: 0.96,
  },
  luxe_gold: {
    baseFont: 'Playfair Display',
    heroFont: 'Playfair Display',
    heroWeight: 800,
    heroUppercase: true,
    heroScaleBoost: 1.18,
    supportFont: 'Outfit',
    supportItalic: false,
    supportScaleBoost: 0.88,
  },
  neon_nights: {
    baseFont: 'Outfit',
    heroFont: 'Dancing Script',
    heroWeight: 700,
    heroUppercase: false,
    heroScaleBoost: 1.26,
    supportFont: 'Outfit',
    supportScaleBoost: 0.94,
  },
  romantic: {
    baseFont: 'Kalam',
    heroFont: 'Dancing Script',
    heroWeight: 700,
    heroUppercase: false,
    heroScaleBoost: 1.22,
    supportFont: 'Cormorant Garamond',
    supportItalic: true,
    supportScaleBoost: 0.94,
  },
  elegant_reveal: {
    baseFont: 'Playfair Display',
    heroFont: 'Outfit',
    heroWeight: 800,
    heroUppercase: true,
    heroScaleBoost: 1.16,
    supportFont: 'Cormorant Garamond',
    supportItalic: true,
    supportScaleBoost: 0.95,
  },
  viral_split: {
    baseFont: 'Anton',
    heroFont: 'Anton',
    heroWeight: 800,
    heroUppercase: true,
    heroScaleBoost: 1.22,
    supportFont: 'Plus Jakarta Sans',
    supportScaleBoost: 0.88,
  },
  blush_story: {
    baseFont: 'Poppins',
    heroFont: 'Playfair Display',
    heroWeight: 800,
    heroItalic: true,
    heroScaleBoost: 1.18,
    supportFont: 'Plus Jakarta Sans',
    supportScaleBoost: 0.94,
  },
  poetic_verse: {
    baseFont: 'Rozha One',
    heroFont: 'Playfair Display',
    heroWeight: 700,
    heroScaleBoost: 1.15,
    supportFont: 'Plus Jakarta Sans',
    supportScaleBoost: 0.92,
  },
  mix_type: {
    baseFont: 'Playfair Display',
    heroFont: 'Anton',
    heroWeight: 800,
    heroUppercase: true,
    heroScaleBoost: 1.18,
    heroPillColor: '#064E3B',
    heroPillTextColor: '#FFFFFF',
    supportFont: 'Playfair Display',
    supportScaleBoost: 0.95,
  },
  peach_bloom: {
    baseFont: 'Cormorant Garamond',
    heroFont: 'Anton',
    heroWeight: 800,
    heroUppercase: true,
    heroScaleBoost: 1.16,
    supportFont: 'Dancing Script',
    supportScaleBoost: 0.96,
  },
  shayari: {
    baseFont: 'Kalam',
    heroFont: 'Playfair Display',
    heroWeight: 700,
    heroItalic: true,
    heroScaleBoost: 1.14,
    supportFont: 'Kalam',
    supportScaleBoost: 0.96,
  },
  filmy: {
    baseFont: 'Playfair Display',
    heroFont: 'Anton',
    heroWeight: 800,
    heroUppercase: true,
    heroScaleBoost: 1.2,
    supportFont: 'Playfair Display',
    supportScaleBoost: 0.94,
  },
  night_diary: {
    baseFont: 'Teko',
    heroFont: 'Anton',
    heroWeight: 800,
    heroUppercase: true,
    heroScaleBoost: 1.12,
    supportFont: 'Teko',
    supportScaleBoost: 0.96,
  },
};

function drawTextWithTracking(
  ctx: CanvasRenderingContext2D,
  text: string,
  trackingPx: number,
  mode: 'stroke' | 'fill',
) {
  if (Math.abs(trackingPx) < 0.35 || text.length <= 1 || DEVANAGARI_RE.test(text)) {
    if (mode === 'stroke') ctx.strokeText(text, 0, 0);
    else ctx.fillText(text, 0, 0);
    return;
  }

  const chars = Array.from(text);
  const charWidths = chars.map((ch) => ctx.measureText(ch).width);
  const totalW =
    charWidths.reduce((a, b) => a + b, 0) + trackingPx * (chars.length - 1);
  let x = -totalW / 2;

  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    if (mode === 'stroke') ctx.strokeText(chars[i], x, 0);
    else ctx.fillText(chars[i], x, 0);
    x += charWidths[i] + trackingPx;
  }
  ctx.textAlign = prevAlign;
}

function measureTextWithTracking(
  ctx: CanvasRenderingContext2D,
  text: string,
  trackingPx: number,
): number {
  if (Math.abs(trackingPx) < 0.35 || text.length <= 1 || DEVANAGARI_RE.test(text)) {
    return ctx.measureText(text).width;
  }
  const chars = Array.from(text);
  const sum = chars.reduce((acc, ch) => acc + ctx.measureText(ch).width, 0);
  return sum + trackingPx * (chars.length - 1);
}

function renderCaptionOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeMs: number,
  caption: CaptionSegment,
  style: CaptionStyleConfig,
  scriptMode: ScriptMode,
) {
  const scaleFactor = w / 1080;
  const safePadX = w * 0.1;
  const baseFontSize = Math.max(18, Math.round(style.fontSize * scaleFactor));
  const maxLineW = Math.max(
    w * 0.45,
    Math.min(w - safePadX * 2, w * Math.min(0.8, style.maxWidthPct || 0.8)),
  );
  const segTimingMs = getSegmentTimingMs(caption);

  const words: CaptionWord[] =
    caption.words.length > 0
      ? caption.words
      : (scriptMode === 'devanagari' ? caption.devanagariText : caption.hinglishText)
          .split(/\s+/)
          .filter(Boolean)
          .map((txt, idx, arr) => {
            const spanMs = Math.max(200, segTimingMs.endTimeMs - segTimingMs.startTimeMs);
            const perMs = spanMs / arr.length;
            const wsMs = Math.round(segTimingMs.startTimeMs + idx * perMs);
            const weMs = Math.round(segTimingMs.startTimeMs + (idx + 1) * perMs);
            return {
              id: `fallback_${idx}`,
              hinglishWord: txt,
              devanagariWord: txt,
              startTimeMs: wsMs,
              endTimeMs: weMs,
              start: wsMs / 1000,
              end: weMs / 1000,
              isKeyword: false,
              sizeMultiplier: 2.0,
              emoji: '',
            };
          });

  if (words.length === 0) return;

  // Use dedicated 3–4 line multi-color staircase renderer matching Drive reference style
  if (!style.backgroundEnabled && style.presetId === 'stanza_staircase') {
    renderStaircaseBoldOverlay(ctx, w, h, timeMs, caption, words, style, scriptMode);
    return;
  }

  // Use dedicated 3-tier KineCut kinetic magazine layout for editorial & romantic presets
  if (
    !style.backgroundEnabled &&
    style.captionLines >= 2 &&
    (style.presetId === 'editorial_shayari' ||
      style.presetId === 'kinecut_ivory' ||
      style.presetId === 'editorial' ||
      style.presetId === 'cinematic' ||
      style.presetId === 'romantic' ||
      style.presetId === 'blush_story' ||
      style.presetId === 'poetic_verse' ||
      style.presetId === 'peach_bloom' ||
      style.presetId === 'elegant_reveal')
  ) {
    renderEditorialMagazineOverlay(ctx, w, h, timeMs, caption, words, style, scriptMode);
    return;
  }

  const pairing = PRESET_PAIRING_RULES[style.presetId];
  const usePresetPairing = Boolean(pairing && pairing.baseFont === style.fontFamily);
  const smartHeroIdx = pickEditorialHeroIndex(words, scriptMode);
  const hasExplicitHero = words.some((wd) => wd.isKeyword || (wd.sizeMultiplier ?? 2.0) >= 2.45);
  const fallbackHeroIdx = !hasExplicitHero && words.length >= 2 ? smartHeroIdx : -1;

  const letterSpacingPx = style.letterSpacing * scaleFactor;
  const baseSpaceW =
    baseFontSize * (style.wordGapEnabled ? 0.34 : 0.24) +
    Math.max(0, letterSpacingPx * 0.5);

  interface MeasuredWord {
    text: string;
    width: number;
    fontSize: number;
    fontFamily: string;
    fontWeight: number;
    italic: boolean;
    isHero: boolean;
    heroPillColor?: string;
    heroPillTextColor?: string;
    word: CaptionWord;
  }

  const rawMeasured: MeasuredWord[] = words.map((word, idx) => {
    const raw =
      scriptMode === 'devanagari' ? word.devanagariWord : word.hinglishWord;
    const isDevanagari = DEVANAGARI_RE.test(raw);
    const isHero =
      Boolean(word.isKeyword) ||
      (word.sizeMultiplier ?? 2.0) >= 2.45 ||
      idx === fallbackHeroIdx;

    let wordFamily = style.fontFamily;
    let wordWeight: number = style.fontWeight;
    let wordItalic = style.italic;
    let uppercase = style.uppercase;
    let boost = 1;
    let heroPillColor: string | undefined;
    let heroPillTextColor: string | undefined;

    if (usePresetPairing && pairing && !isDevanagari) {
      if (isHero) {
        wordFamily = pairing.heroFont;
        wordWeight = pairing.heroWeight ?? Math.max(700, style.fontWeight);
        if (pairing.heroUppercase !== undefined) uppercase = pairing.heroUppercase;
        if (pairing.heroItalic !== undefined) wordItalic = pairing.heroItalic;
        boost = pairing.heroScaleBoost ?? 1.45;
        heroPillColor = pairing.heroPillColor;
        heroPillTextColor = pairing.heroPillTextColor;
      } else if (pairing.supportFont) {
        wordFamily = pairing.supportFont;
        if (pairing.supportItalic !== undefined && !style.italic) {
          wordItalic = pairing.supportItalic;
        }
        boost = pairing.supportScaleBoost ?? 0.88;
      }
    } else if (isHero) {
      boost = 1.38;
    }

    // Devanagari ligatures break if synthetic italic is forced
    if (isDevanagari) {
      wordItalic = false;
      wordFamily = style.fontFamily;
    }

    const text = uppercase && !isDevanagari ? raw.toUpperCase() : raw;
    const mult = (word.sizeMultiplier || 2.0) / 2.0;
    const wordFontSize = Math.round(
      baseFontSize * Math.max(0.72, Math.min(2.75, mult * boost)),
    );
    const italicPrefix = wordItalic ? 'italic ' : '';
    ctx.font = `${italicPrefix}${wordWeight} ${wordFontSize}px "${wordFamily}", "Noto Sans Devanagari", sans-serif`;

    const measuredW = measureTextWithTracking(ctx, text, letterSpacingPx);
    const pillPadX = heroPillColor ? wordFontSize * 0.28 : 0;

    return {
      text,
      width: measuredW + pillPadX * 2,
      fontSize: wordFontSize,
      fontFamily: wordFamily,
      fontWeight: wordWeight,
      italic: wordItalic,
      isHero,
      heroPillColor,
      heroPillTextColor,
      word,
    };
  });

  // Balanced & overflow-safe line breaking
  const requestedLines = Math.max(1, style.captionLines);
  const buildWrappedLines = (
    items: MeasuredWord[],
    maxLines: number,
    spW: number,
  ): MeasuredWord[][] => {
    if (maxLines === 1) return [items];

    const totalSingleW =
      items.reduce((acc, it) => acc + it.width, 0) +
      Math.max(0, items.length - 1) * spW;

    if (totalSingleW <= maxLineW * 0.92 && items.length <= 3) {
      return [items];
    }

    const idealLineCount = Math.min(
      maxLines,
      Math.max(2, Math.ceil(totalSingleW / (maxLineW * 0.88))),
    );
    const targetLineW = Math.min(
      maxLineW,
      Math.max(...items.map((it) => it.width), (totalSingleW / idealLineCount) * 1.14),
    );

    const out: MeasuredWord[][] = [];
    let curLine: MeasuredWord[] = [];
    let curW = 0;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const nextW = curLine.length === 0 ? item.width : curW + spW + item.width;
      const canWrapMore = out.length < maxLines - 1;
      const exceedsHard = nextW > maxLineW && curLine.length > 0;
      const exceedsBalanced = nextW > targetLineW && curLine.length > 0;

      if (canWrapMore && (exceedsHard || (exceedsBalanced && items.length - i >= 1))) {
        out.push(curLine);
        curLine = [item];
        curW = item.width;
      } else {
        curLine.push(item);
        curW = nextW;
      }
    }
    if (curLine.length > 0) out.push(curLine);
    return out;
  };

  let lines = buildWrappedLines(rawMeasured, requestedLines, baseSpaceW);
  const measureWidest = (lns: MeasuredWord[][], spW: number) =>
    Math.max(
      ...lns.map(
        (ln) =>
          ln.reduce((acc, it) => acc + it.width, 0) +
          Math.max(0, ln.length - 1) * spW,
      ),
      baseFontSize,
    );

  let widestRawW = measureWidest(lines, baseSpaceW);
  // If user selected 2+ lines and a packed line still overflows badly (< 0.68 scale), allow 1 extra line for readability
  if (requestedLines >= 2 && widestRawW > maxLineW / 0.68 && rawMeasured.length >= 4) {
    lines = buildWrappedLines(rawMeasured, requestedLines + 1, baseSpaceW);
    widestRawW = measureWidest(lines, baseSpaceW);
  }

  const effectiveLineHeight = Math.max(1.08, style.lineHeight || 1.24);
  const rawLineHeights = lines.map(
    (ln) => Math.max(...ln.map((it) => it.fontSize)) * effectiveLineHeight,
  );
  const rawTotalH = rawLineHeights.reduce((a, b) => a + b, 0);

  const scaleHeadroom =
    style.animation === 'pop' ||
    style.animation === 'bounce' ||
    style.motionEntrance === 'pop'
      ? 1.16
      : 1.05;
  const strokeBleed = (style.strokeWidth || 0) * scaleFactor * 2.5;
  const italicOverhang = lines.some((ln) => ln.some((it) => it.italic))
    ? baseFontSize * 0.14
    : 0;
  const hasAnyPopEmoji = Boolean(
    (style.autoEmojiPop || style.autoEmojiLevel !== 'off') &&
      (words.some((wd) => wd.emoji) || caption.suggestedEmoji),
  );
  const rawEmojiReserve = hasAnyPopEmoji ? baseFontSize * 1.15 : 0;
  const effectiveWidestW =
    (widestRawW + (lines.length === 1 ? rawEmojiReserve : 0)) * scaleHeadroom +
    strokeBleed +
    italicOverhang;

  const widthFitScale = effectiveWidestW > maxLineW ? maxLineW / effectiveWidestW : 1;
  const heightLimit = h * 0.68;
  const heightFitScale = rawTotalH > heightLimit ? heightLimit / rawTotalH : 1;
  const fitScale = Math.max(0.24, Math.min(1, widthFitScale, heightFitScale));

  const spaceW = baseSpaceW * fitScale;
  const scaledLetterSpacing = letterSpacingPx * fitScale;
  const scaledLines: MeasuredWord[][] = lines.map((ln) =>
    ln.map((it) => ({
      ...it,
      fontSize: Math.max(10, Math.round(it.fontSize * fitScale)),
      width: it.width * fitScale,
    })),
  );

  const lineHeights = scaledLines.map(
    (ln) => Math.max(...ln.map((it) => it.fontSize)) * effectiveLineHeight,
  );
  const totalTextH = lineHeights.reduce((a, b) => a + b, 0);
  const maxMeasuredLineW = measureWidest(scaledLines, spaceW);
  const centerX = w / 2;
  const centerY = h * 0.5;

  const activeWordObj = words.find((wd) => {
    const wt = getWordTimingMs(wd);
    return isTimeInRangeMs(timeMs, wt.startTimeMs, wt.endTimeMs);
  });
  const popEmoji =
    (style.autoEmojiPop || style.autoEmojiLevel !== 'off') &&
    (activeWordObj?.emoji || caption.suggestedEmoji);

  // Measure inline emoji so it sits cleanly next to the text on the same line (never above)
  const inlineEmojiSize = Math.round(baseFontSize * fitScale * 0.92);
  const inlineEmojiGap = Math.round(spaceW * 0.95);
  let inlineEmojiW = 0;
  if (popEmoji) {
    ctx.save();
    ctx.font = `${inlineEmojiSize}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
    inlineEmojiW = ctx.measureText(popEmoji).width;
    ctx.restore();
  }
  const bgContentW = Math.max(
    maxMeasuredLineW,
    popEmoji && scaledLines.length === 1
      ? maxMeasuredLineW + inlineEmojiGap + inlineEmojiW
      : maxMeasuredLineW,
  );

  if (style.backgroundEnabled) {
    const px = style.backgroundPaddingX * scaleFactor * fitScale;
    const py = style.backgroundPaddingY * scaleFactor * fitScale;
    const bx = centerX - bgContentW / 2 - px;
    const by = centerY - totalTextH / 2 - py;
    const bw = bgContentW + px * 2;
    const bh = totalTextH + py * 2;
    ctx.save();
    ctx.globalAlpha = style.backgroundOpacity;
    ctx.fillStyle = style.backgroundColor;
    drawRoundedRect(ctx, bx, by, bw, bh, style.backgroundRadius * scaleFactor);
    ctx.fill();
    ctx.restore();
  }

  let runningY = centerY - totalTextH / 2;

  scaledLines.forEach((ln, lineIdx) => {
    const lh = lineHeights[lineIdx];
    const rowY = runningY + lh / 2;
    runningY += lh;

    const isLastLine = lineIdx === scaledLines.length - 1;
    const showInlineEmoji = Boolean(popEmoji && isLastLine);
    const wordsOnlyW =
      ln.reduce((acc, it) => acc + it.width, 0) +
      Math.max(0, ln.length - 1) * spaceW;
    const lineW = wordsOnlyW + (showInlineEmoji ? inlineEmojiGap + inlineEmojiW : 0);
    let cursorX = Math.max(safePadX, Math.min(w - safePadX - lineW, centerX - lineW / 2));

    // Inline emoji will be drawn right after the loop at `cursorX`
    const drawInlineEmojiAt = showInlineEmoji ? cursorX + wordsOnlyW + inlineEmojiGap : -1;

    for (const item of ln) {
      const wd = item.word;
      const {startTimeMs: wdStartMs, endTimeMs: wdEndMs} = getWordTimingMs(wd);
      const speedMult =
        style.motionSpeed === 'fast'
          ? 1.5
          : style.motionSpeed === 'slow'
            ? 0.65
            : 1.0;
      const wordDurationMs = Math.max(80, wdEndMs - wdStartMs);
      const isActive = isTimeInRangeMs(timeMs, wdStartMs, wdEndMs);
      const isSpoken = timeMs > wdEndMs;
      const elapsedInWordMs = Math.max(0, timeMs - wdStartMs);
      const elapsedInWordSec = elapsedInWordMs / 1000;
      const progress = isActive
        ? clamp01((timeMs - wdStartMs) / wordDurationMs)
        : isSpoken
          ? 1
          : 0;
      // Smooth tail decay so scale & offset settle over ~170ms instead of snapping in 1 frame
      const activeDecay = isActive
        ? 1
        : isSpoken
          ? Math.max(0, 1 - easeOutCubic((timeMs - wdEndMs) / (175 / speedMult)))
          : 0;

      if (
        (style.animation === 'typewriter' || style.motionRevealMode === 'reveal') &&
        timeMs < wdStartMs
      ) {
        cursorX += item.width + spaceW;
        continue;
      }

      let wordScale = 1;
      let wordOffsetY = 0;
      let wordAlpha = 1;

      if (style.motionRevealMode === 'dim_others' && timeMs < wdStartMs) {
        wordAlpha = 0.44;
      } else if (style.motionRevealMode === 'fade' && timeMs < wdStartMs) {
        wordAlpha = 0.3;
      } else if (style.motionRevealMode === 'reveal' && (isActive || isSpoken)) {
        const revFade = easeOutQuart(elapsedInWordMs / (155 / speedMult));
        wordAlpha *= revFade;
      }

      if (style.motionEntrance === 'slide_up' && (isActive || isSpoken)) {
        const p = easeOutQuart(elapsedInWordSec * 5.0 * speedMult);
        wordOffsetY += (1 - p) * 18 * scaleFactor;
      } else if (style.motionEntrance === 'fade' && (isActive || isSpoken)) {
        const p = easeOutQuart(elapsedInWordSec * 4.5 * speedMult);
        wordAlpha *= 0.28 + 0.72 * p;
      } else if (style.motionEntrance === 'pop' && (isActive || isSpoken) && elapsedInWordMs < 260) {
        const p = easeOutBack(elapsedInWordMs / (230 / speedMult), 1.45);
        wordScale *= 0.86 + 0.14 * p;
      }

      if (style.animation === 'pop' && (isActive || activeDecay > 0)) {
        const entryT = clamp01(elapsedInWordMs / (210 / speedMult));
        const springP = easeOutBack(entryT, 1.65);
        const emphasis = 0.08 * clamp01(elapsedInWordMs / (130 / speedMult)) * activeDecay;
        wordScale = 0.88 + 0.12 * springP + emphasis;
        wordOffsetY -= 3.5 * scaleFactor * clamp01(entryT * 1.4) * activeDecay;
      } else if (style.animation === 'bounce' && (isActive || activeDecay > 0)) {
        const bounceArc = Math.sin(clamp01(progress) * Math.PI) * activeDecay;
        wordOffsetY -= 12 * scaleFactor * bounceArc;
        wordScale = 1 + 0.1 * bounceArc;
      } else if (style.animation === 'slide') {
        const slideP = easeOutQuart(elapsedInWordSec * 5.2 * speedMult);
        if (timeMs < wdStartMs) {
          wordAlpha = Math.min(wordAlpha, 0.36);
        } else {
          wordOffsetY += (1 - slideP) * 16 * scaleFactor;
          wordScale *= 1 + 0.045 * Math.sin(clamp01(progress) * Math.PI) * activeDecay;
        }
      } else if (style.animation === 'fade') {
        wordAlpha =
          timeMs < wdStartMs
            ? Math.min(wordAlpha, 0.36)
            : 0.36 + 0.64 * easeOutQuart(elapsedInWordSec * 4.5 * speedMult);
        wordScale *= 1 + 0.04 * Math.sin(clamp01(progress) * Math.PI) * activeDecay;
      } else if (style.animation === 'karaoke' && (isActive || activeDecay > 0)) {
        wordScale *= 1 + 0.05 * Math.sin(clamp01(progress) * Math.PI) * activeDecay;
      }

      let fillStyle: string | CanvasGradient = wd.wordColor || style.textColor;
      if (style.gradientEnabled && !wd.wordColor) {
        const grad = ctx.createLinearGradient(
          cursorX,
          rowY - item.fontSize / 2,
          cursorX + item.width,
          rowY + item.fontSize / 2,
        );
        grad.addColorStop(0, style.gradientStart);
        grad.addColorStop(1, style.gradientEnd);
        fillStyle = grad;
      }

      if (style.animation === 'karaoke') {
        if (isSpoken) fillStyle = wd.wordColor || style.activeWordColor;
      } else if (isActive) {
        fillStyle = wd.wordColor || style.activeWordColor;
      } else if (style.autoKeywordHighlight && wd.isKeyword && !wd.wordColor) {
        fillStyle = style.keywordColor;
      }

      ctx.save();
      ctx.globalAlpha = wordAlpha;
      const wordCenterX = cursorX + item.width / 2;
      ctx.translate(wordCenterX, rowY + wordOffsetY);
      ctx.scale(wordScale, wordScale);

      const italicPrefix = item.italic ? 'italic ' : '';
      ctx.font = `${italicPrefix}${item.fontWeight} ${item.fontSize}px "${item.fontFamily}", "Noto Sans Devanagari", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Optional editorial pill highlight for mixed typography presets (e.g., Mix Type)
      if (item.heroPillColor && !style.backgroundEnabled) {
        const pillW = item.width;
        const pillH = item.fontSize * 1.26;
        ctx.save();
        ctx.fillStyle = isActive ? style.activeWordColor : item.heroPillColor;
        drawRoundedRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, item.fontSize * 0.2);
        ctx.fill();
        ctx.restore();
        fillStyle = item.heroPillTextColor || '#FFFFFF';
      }

      if (style.shadowEnabled) {
        if (style.shadowType === 'hard') {
          ctx.shadowColor = 'rgba(0,0,0,0.95)';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetX = 4 * scaleFactor * fitScale;
          ctx.shadowOffsetY = 4 * scaleFactor * fitScale;
        } else if (style.shadowType === '3d' || style.shadowType === 'block') {
          const depth = style.shadowType === 'block' ? 6 : 4;
          ctx.fillStyle = style.strokeColor || '#000000';
          for (let d = depth; d >= 1; d--) {
            ctx.save();
            ctx.translate(d * scaleFactor * fitScale, d * scaleFactor * fitScale);
            drawTextWithTracking(ctx, item.text, scaledLetterSpacing, 'fill');
            ctx.restore();
          }
        } else if (style.shadowBlur > 0) {
          ctx.shadowColor =
            isActive && (style.presetId === 'neon_nights' || style.presetId === 'filmy')
              ? style.activeWordColor
              : style.shadowColor;
          ctx.shadowBlur =
            (isActive ? style.shadowBlur * 1.25 : style.shadowBlur) *
            scaleFactor *
            fitScale;
          ctx.shadowOffsetX = style.shadowOffsetX * scaleFactor * fitScale;
          ctx.shadowOffsetY = style.shadowOffsetY * scaleFactor * fitScale;
        }
      }

      if (style.strokeWidth > 0 && !item.heroPillColor) {
        ctx.strokeStyle = style.strokeColor;
        ctx.lineWidth = style.strokeWidth * scaleFactor * fitScale * 2;
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        drawTextWithTracking(ctx, item.text, scaledLetterSpacing, 'stroke');
      }

      ctx.fillStyle = fillStyle;
      drawTextWithTracking(ctx, item.text, scaledLetterSpacing, 'fill');

      if (style.animation === 'karaoke' && isActive && progress > 0 && progress < 1) {
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.shadowColor = 'transparent';
        ctx.beginPath();
        ctx.rect(
          -item.width / 2 - item.fontSize * 0.15,
          -item.fontSize,
          (item.width + item.fontSize * 0.3) * progress,
          item.fontSize * 2,
        );
        ctx.clip();
        ctx.fillStyle = wd.wordColor || style.activeWordColor;
        drawTextWithTracking(ctx, item.text, scaledLetterSpacing, 'fill');
        ctx.restore();
      }

      ctx.restore();
      cursorX += item.width + spaceW;
    }

    // Draw inline emoji on the exact same baseline/row, properly centered vertically
    if (showInlineEmoji && popEmoji && drawInlineEmojiAt >= 0) {
      const emojiProg = clamp01(((timeMs - segTimingMs.startTimeMs) / 1000) * 5);
      const popScale = 0.85 + 0.15 * easeOutBack(emojiProg, 1.5);
      ctx.save();
      ctx.translate(drawInlineEmojiAt + inlineEmojiW / 2, rowY);
      ctx.scale(popScale, popScale);
      ctx.font = `${inlineEmojiSize}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(popEmoji, 0, 0);
      ctx.restore();
    }
  });
}

function renderEditorialMagazineOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeMs: number,
  caption: CaptionSegment,
  words: CaptionWord[],
  style: CaptionStyleConfig,
  scriptMode: ScriptMode,
): void {
  const isLandscape = w >= h * 1.15;
  const isIvory = style.presetId === 'kinecut_ivory';
  const scaleBase = isLandscape ? h / 1080 : w / 1080;
  const safePadX = w * 0.08;
  const maxBlockW = Math.max(
    w * 0.54,
    Math.min(w - safePadX * 2, w * Math.min(0.88, Math.max(0.84, style.maxWidthPct || 0.84))),
  );

  const heroIdx = pickEditorialHeroIndex(words, scriptMode);
  const leadWords = heroIdx > 0 ? words.slice(0, heroIdx) : [];
  const heroWord = words[heroIdx] || words[0];
  const tailWords = heroIdx >= 0 && heroIdx < words.length - 1 ? words.slice(heroIdx + 1) : [];

  const getText = (wd: CaptionWord) =>
    (scriptMode === 'devanagari' ? wd.devanagariWord : wd.hinglishWord).trim();

  const pairing = PRESET_PAIRING_RULES[style.presetId];
  const heroRaw = getText(heroWord);
  const heroIsDev = DEVANAGARI_RE.test(heroRaw);
  const useUppercaseHero = pairing?.heroUppercase ?? true;
  const heroDisplay = heroIsDev || !useUppercaseHero ? heroRaw : heroRaw.toUpperCase();
  const heroFontFamily = heroIsDev
    ? 'Noto Sans Devanagari'
    : pairing?.heroFont || (isIvory || style.presetId === 'editorial_shayari' ? 'Outfit' : 'Anton');
  const heroWeight =
    pairing?.heroWeight ?? (isIvory || style.presetId === 'editorial_shayari' ? 900 : 800);
  const heroItalicPrefix = !heroIsDev && pairing?.heroItalic ? 'italic ' : '';

  const hasInlineEmoji = Boolean(
    (style.autoEmojiPop || style.autoEmojiLevel !== 'off') && caption.suggestedEmoji,
  );
  const inlineEmojiReserve = hasInlineEmoji ? Math.round(108 * scaleBase) : 0;

  // KineCut-faithful MASSIVE hero sizing: honors BOTH style.fontSize slider AND per-word sizeMultiplier
  const fontSliderScale = Math.max(0.68, Math.min(1.85, (style.fontSize || 64) / 58));
  const wordSizeBoost = Math.max(
    0.85,
    Math.min(1.45, (heroWord.sizeMultiplier || 3.6) / 3.4),
  );
  const rawHeroSize = Math.round(
    (isLandscape ? 210 : 182) * scaleBase * fontSliderScale * wordSizeBoost,
  );
  ctx.font = `${heroItalicPrefix}${heroWeight} ${rawHeroSize}px "${heroFontFamily}", "Noto Sans Devanagari", sans-serif`;
  const heroTrackPx = heroIsDev
    ? 0
    : isIvory || style.presetId === 'editorial_shayari'
      ? -rawHeroSize * 0.015
      : rawHeroSize * 0.01;
  const measuredHeroW = measureTextWithTracking(ctx, heroDisplay, heroTrackPx);
  const heroOvershootPad = 1.07;
  const effectiveHeroW = measuredHeroW * heroOvershootPad + rawHeroSize * 0.04;
  const heroMaxW = Math.max(120 * scaleBase, maxBlockW - inlineEmojiReserve);
  const heroFit = effectiveHeroW > heroMaxW ? heroMaxW / effectiveHeroW : 1;
  const heroSize = Math.max(Math.round(34 * scaleBase), Math.round(rawHeroSize * heroFit));
  const scaledHeroTrack = heroTrackPx * heroFit;

  // Keep supporting italic serif crisp & distinctly smaller (~1/3 hero size) for dramatic 3× contrast
  const supportFontSize = Math.max(
    Math.round(28 * scaleBase),
    Math.round(Math.min(isLandscape ? 60 : 54, Math.max(heroSize * 0.34, 42 * scaleBase * Math.min(1.25, fontSliderScale)))),
  );
  const supportFontFamily =
    scriptMode === 'devanagari'
      ? 'Noto Sans Devanagari'
      : pairing?.supportFont || 'Cormorant Garamond';
  const supportItalic =
    scriptMode !== 'devanagari' && (pairing?.supportItalic ?? true);

  const wrapSupportWords = (arr: CaptionWord[]): CaptionWord[][] => {
    if (arr.length === 0) return [];
    const pref = supportItalic ? 'italic ' : '';
    ctx.font = `${pref}600 ${supportFontSize}px "${supportFontFamily}", "Noto Sans Devanagari", sans-serif`;
    const spW = supportFontSize * 0.28;
    const rows: CaptionWord[][] = [];
    let cur: CaptionWord[] = [];
    let curW = 0;
    for (const wd of arr) {
      const txt = getText(wd);
      const ww = ctx.measureText(txt).width;
      if (cur.length > 0 && curW + spW + ww > maxBlockW && rows.length < 2) {
        rows.push(cur);
        cur = [wd];
        curW = ww;
      } else {
        cur.push(wd);
        curW += (cur.length === 1 ? 0 : spW) + ww;
      }
    }
    if (cur.length > 0) rows.push(cur);
    return rows;
  };

  const leadRows = wrapSupportWords(leadWords);
  const tailRows = wrapSupportWords(tailWords);

  const supportLineH = supportFontSize * 1.26;
  const heroBlockH = heroSize * 1.04;
  const accentGap = isIvory ? Math.round(6 * scaleBase) : Math.round(14 * scaleBase);
  const blockGapTop = leadRows.length > 0 ? Math.round(10 * scaleBase) : 0;
  const blockGapBottom = tailRows.length > 0 ? Math.round(16 * scaleBase) : 0;

  const totalH =
    leadRows.length * supportLineH +
    blockGapTop +
    heroBlockH +
    accentGap +
    blockGapBottom +
    tailRows.length * supportLineH;

  const anchorX = w * (typeof style.positionX === 'number' ? Math.max(0.2, Math.min(0.8, style.positionX)) : 0.5);
  const centerY = h * (typeof style.positionY === 'number' ? Math.max(0.2, Math.min(0.8, style.positionY)) : 0.5);
  const topY = centerY - totalH / 2;

  const speedMult =
    style.motionSpeed === 'fast' ? 1.45 : style.motionSpeed === 'slow' ? 0.72 : 1.0;

  const renderSupportRow = (row: CaptionWord[], rowY: number, isTail: boolean) => {
    const pref = supportItalic ? 'italic ' : '';
    ctx.font = `${pref}600 ${supportFontSize}px "${supportFontFamily}", "Noto Sans Devanagari", sans-serif`;
    const spBase = supportFontSize * 0.28;
    const rawWidths = row.map((wd) => ctx.measureText(getText(wd)).width);
    const rawTotalW =
      rawWidths.reduce((a, b) => a + b, 0) + Math.max(0, row.length - 1) * spBase;
    const italicPad = supportItalic ? supportFontSize * 0.14 : 0;
    const rowScale =
      rawTotalW + italicPad > maxBlockW ? maxBlockW / (rawTotalW + italicPad) : 1;
    const rowFontSize = Math.max(Math.round(16 * scaleBase), Math.round(supportFontSize * rowScale));
    const spW = spBase * rowScale;
    const widths = rawWidths.map((rw) => rw * rowScale);
    const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, row.length - 1) * spW;
    let cx = anchorX - totalW / 2;

    row.forEach((wd, i) => {
      const wt = getWordTimingMs(wd);
      const isActive = isTimeInRangeMs(timeMs, wt.startTimeMs, wt.endTimeMs);
      const isSpoken = timeMs > wt.endTimeMs;
      const elapsedMs = timeMs - wt.startTimeMs;
      const started = elapsedMs >= -40;
      const p = started ? easeOutQuart(((elapsedMs + 40) / 230) * speedMult) : 0;
      const wordSpan = Math.max(90, wt.endTimeMs - wt.startTimeMs);
      const activeProg = isActive ? clamp01(elapsedMs / wordSpan) : 0;
      const activeDecay = isActive
        ? 1
        : isSpoken
          ? Math.max(0, 1 - easeOutCubic((timeMs - wt.endTimeMs) / (155 / speedMult)))
          : 0;

      // Progressive KineCut reveal: hide unspoken words in 'reveal', keep super subtle 0.18 in 'fade'
      const baseUnspokenAlpha =
        style.motionRevealMode === 'reveal'
          ? 0
          : style.motionRevealMode === 'all'
            ? 0.92
            : 0.18;
      const alpha = started
        ? baseUnspokenAlpha + (1 - baseUnspokenAlpha) * p
        : baseUnspokenAlpha;
      if (alpha <= 0.01) {
        cx += widths[i] + spW;
        return;
      }

      const glideY = started ? (1 - p) * 14 * scaleBase : 14 * scaleBase;
      const pulseScale = 1 + 0.045 * Math.sin(activeProg * Math.PI) * activeDecay;
      const wordCenterX = cx + widths[i] / 2;

      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(wordCenterX, rowY + (style.motionRevealMode === 'all' ? 0 : glideY));
      ctx.scale(pulseScale, pulseScale);
      ctx.font = `${pref}600 ${rowFontSize}px "${supportFontFamily}", "Noto Sans Devanagari", sans-serif`;
      ctx.fillStyle = isTail ? style.textColor || '#2C2621' : style.textColor || '#1C1714';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(getText(wd), 0, 0);
      ctx.restore();

      cx += widths[i] + spW;
    });
  };

  let cursorY = topY;

  // Tier 1: Crisp italic supporting line above hero keyword
  for (const r of leadRows) {
    renderSupportRow(r, cursorY + supportLineH / 2, false);
    cursorY += supportLineH;
  }
  cursorY += blockGapTop;

  // Tier 2: MASSIVE bold hero keyword with silky damped spring & subtle vertical lift
  const heroTiming = getWordTimingMs(heroWord);
  const heroElapsedMs = timeMs - heroTiming.startTimeMs;
  const heroActive = isTimeInRangeMs(timeMs, heroTiming.startTimeMs, heroTiming.endTimeMs);
  const heroDecay = heroActive
    ? 1
    : timeMs > heroTiming.endTimeMs
      ? Math.max(0, 1 - easeOutCubic((timeMs - heroTiming.endTimeMs) / (210 / speedMult)))
      : 0;
  const heroStarted = heroElapsedMs >= -70;
  const heroEntryT = heroStarted ? clamp01(((heroElapsedMs + 70) / 290) * speedMult) : 0;
  const heroPreAlpha =
    style.motionRevealMode === 'reveal'
      ? 0
      : style.motionRevealMode === 'all'
        ? 0.96
        : 0.22;
  const heroScale = heroStarted
    ? 0.8 + 0.2 * easeOutBack(heroEntryT, 1.32) + 0.035 * heroDecay * clamp01(heroEntryT * 1.4)
    : 0.88;
  const heroAlpha = heroStarted
    ? heroPreAlpha + (1 - heroPreAlpha) * easeOutQuart(heroEntryT)
    : heroPreAlpha;
  const heroOffsetY = heroStarted
    ? (1 - easeOutQuart(heroEntryT)) * 20 * scaleBase
    : 20 * scaleBase;
  const heroColor = heroWord.wordColor || style.activeWordColor || '#BE0E54';

  ctx.font = `${heroItalicPrefix}${heroWeight} ${heroSize}px "${heroFontFamily}", "Noto Sans Devanagari", sans-serif`;
  let effectiveHeroSize = heroSize;
  let effectiveHeroTrack = scaledHeroTrack;
  let finalHeroW = measureTextWithTracking(ctx, heroDisplay, effectiveHeroTrack);
  let inlineEmojiSize = Math.round(effectiveHeroSize * 0.62);
  let inlineEmojiGap = hasInlineEmoji ? Math.round(effectiveHeroSize * 0.2) : 0;
  let inlineEmojiActualW = 0;
  if (hasInlineEmoji && caption.suggestedEmoji) {
    ctx.save();
    ctx.font = `${inlineEmojiSize}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
    inlineEmojiActualW = ctx.measureText(caption.suggestedEmoji).width;
    ctx.restore();
  }
  const extraEmojiW = hasInlineEmoji ? inlineEmojiGap + inlineEmojiActualW : 0;
  if (finalHeroW * heroOvershootPad + extraEmojiW > maxBlockW) {
    const shrink = maxBlockW / (finalHeroW * heroOvershootPad + extraEmojiW);
    effectiveHeroSize = Math.max(
      Math.round(28 * scaleBase),
      Math.floor(effectiveHeroSize * shrink * 0.98),
    );
    effectiveHeroTrack = effectiveHeroTrack * shrink;
    inlineEmojiSize = Math.round(effectiveHeroSize * 0.62);
    inlineEmojiGap = hasInlineEmoji ? Math.round(effectiveHeroSize * 0.2) : 0;
    ctx.font = `${heroItalicPrefix}${heroWeight} ${effectiveHeroSize}px "${heroFontFamily}", "Noto Sans Devanagari", sans-serif`;
    finalHeroW = measureTextWithTracking(ctx, heroDisplay, effectiveHeroTrack);
    if (hasInlineEmoji && caption.suggestedEmoji) {
      ctx.save();
      ctx.font = `${inlineEmojiSize}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      inlineEmojiActualW = ctx.measureText(caption.suggestedEmoji).width;
      ctx.restore();
    }
  }
  const heroCenterY = cursorY + heroBlockH / 2;
  const heroCenterX = anchorX;

  if (heroAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= heroAlpha;
    ctx.translate(heroCenterX, heroCenterY + (style.motionRevealMode === 'all' ? 0 : heroOffsetY));
    ctx.scale(heroScale, heroScale);
    ctx.font = `${heroItalicPrefix}${heroWeight} ${effectiveHeroSize}px "${heroFontFamily}", "Noto Sans Devanagari", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = heroColor;
    if (!isIvory) {
      ctx.shadowColor = heroDecay > 0 ? `${heroColor}44` : `${heroColor}22`;
      ctx.shadowBlur = Math.round((16 + 10 * heroDecay) * scaleBase);
      ctx.shadowOffsetY = Math.round(4 * scaleBase);
    }
    drawTextWithTracking(ctx, heroDisplay, effectiveHeroTrack, 'fill');
    ctx.restore();
  }

  // Inline emoji placed neatly right of the centered hero word
  if (hasInlineEmoji && caption.suggestedEmoji && heroAlpha > 0.01) {
    const emojiX = Math.min(
      w - safePadX - inlineEmojiActualW / 2,
      heroCenterX + finalHeroW / 2 + inlineEmojiGap + inlineEmojiActualW / 2,
    );
    const ep = heroStarted ? easeOutBack(heroEntryT, 1.5) : 0.85;
    ctx.save();
    ctx.globalAlpha *= heroAlpha;
    ctx.translate(emojiX, heroCenterY + (style.motionRevealMode === 'all' ? 0 : heroOffsetY));
    ctx.scale(0.85 + 0.15 * ep, 0.85 + 0.15 * ep);
    ctx.font = `${inlineEmojiSize}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(caption.suggestedEmoji, 0, 0);
    ctx.restore();
  }

  // Centered horizontal accent line on editorial blush (kept pure & ultra-clean on kinecut_ivory)
  if (!isIvory) {
    const barProgress = heroStarted
      ? easeOutQuart(((heroElapsedMs + 30) / 360) * speedMult)
      : style.motionRevealMode === 'reveal'
        ? 0
        : 0.4;
    const barMaxW = Math.min(maxBlockW * 0.72, Math.max(140 * scaleBase, finalHeroW * 0.88));
    const barW = barMaxW * barProgress;
    const barH = Math.max(2, Math.round(2.6 * scaleBase));
    const barY = cursorY + heroBlockH + Math.round(4 * scaleBase);
    const barX = anchorX - barW / 2;

    if (barW > 4) {
      ctx.save();
      ctx.globalAlpha *= Math.min(1, heroAlpha * 0.9);
      const barGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
      barGrad.addColorStop(0, `${heroColor}18`);
      barGrad.addColorStop(0.22, heroColor);
      barGrad.addColorStop(0.5, '#F472B6');
      barGrad.addColorStop(0.78, heroColor);
      barGrad.addColorStop(1, `${heroColor}18`);
      ctx.fillStyle = barGrad;
      drawRoundedRect(ctx, barX, barY, barW, barH, barH / 2);
      ctx.fill();
      ctx.restore();
    }
  }

  cursorY += heroBlockH + accentGap + blockGapBottom;

  // Tier 3: Crisp follow-up italic subtitle line below hero keyword
  for (const r of tailRows) {
    renderSupportRow(r, cursorY + supportLineH / 2, true);
    cursorY += supportLineH;
  }
}

function renderStaircaseBoldOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeMs: number,
  caption: CaptionSegment,
  words: CaptionWord[],
  style: CaptionStyleConfig,
  scriptMode: ScriptMode,
): void {
  const isLandscape = w >= h * 1.15;
  const scaleBase = isLandscape ? h / 1080 : w / 1080;
  const safePadX = w * 0.085;
  const maxBlockW = Math.max(w * 0.56, Math.min(w - safePadX * 2, w * 0.84));
  const getText = (wd: CaptionWord) =>
    (scriptMode === 'devanagari' ? wd.devanagariWord : wd.hinglishWord).trim();

  const heroIdx = pickEditorialHeroIndex(words, scriptMode);

  // Choose a secondary contrast word in forest green (or user gradientStart) distinct from hero
  const stairFillers = new Set([
    'hai', 'hain', 'ho', 'tha', 'thi', 'the', 'ka', 'ki', 'ke', 'ko',
    'se', 'ne', 'me', 'mein', 'pe', 'par', 'aur', 'ek', 'toh', 'bhi',
    'na', 'ye', 'yeh', 'wo', 'woh', 'a', 'an', 'the', 'is', 'in', 'on', 'to', 'of',
  ]);
  let secondaryIdx = -1;
  let bestSecScore = -1;
  words.forEach((wd, idx) => {
    if (idx === heroIdx) return;
    const raw = getText(wd).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    if (!raw) return;
    const score = (stairFillers.has(raw) ? 0 : 10) + Math.min(8, raw.length);
    if (score > bestSecScore) {
      bestSecScore = score;
      secondaryIdx = idx;
    }
  });
  if (words.length < 3) secondaryIdx = -1;

  // Build 2..4 diagonal staircase rows so the layout stays crisp for any scene word count
  interface StairToken {
    word: CaptionWord;
    role: 'hero' | 'secondary' | 'lead_italic' | 'bold';
  }
  const tokens: StairToken[] = words.map((word, idx) => {
    const clean = getText(word).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    let role: StairToken['role'] = 'bold';
    if (idx === heroIdx) role = 'hero';
    else if (idx === secondaryIdx) role = 'secondary';
    else if (
      words.length >= 4 &&
      (idx === words.length - 1 || (idx === 0 && stairFillers.has(clean)))
    ) {
      role = 'lead_italic';
    }
    return {word, role};
  });

  const rows: StairToken[][] = [];
  if (tokens.length <= 2) {
    tokens.forEach((t) => rows.push([t]));
  } else if (tokens.length === 3) {
    if (heroIdx === 1) {
      rows.push([tokens[0]], [tokens[1]], [tokens[2]]);
    } else if (heroIdx === 0) {
      rows.push([tokens[0]], [tokens[1], tokens[2]]);
    } else {
      rows.push([tokens[0], tokens[1]], [tokens[2]]);
    }
  } else {
    let cur: StairToken[] = [];
    for (const tk of tokens) {
      if (tk.role === 'hero') {
        if (cur.length > 0) {
          rows.push(cur);
          cur = [];
        }
        rows.push([tk]);
      } else {
        cur.push(tk);
        if (cur.length >= 2 && rows.length < 3) {
          rows.push(cur);
          cur = [];
        }
      }
    }
    if (cur.length > 0) rows.push(cur);
  }

  const fontSliderScale = Math.max(0.68, Math.min(1.65, (style.fontSize || 68) / 64));
  const boldBaseSize = Math.round((isLandscape ? 88 : 82) * scaleBase * fontSliderScale);
  const heroTargetSize = Math.round(boldBaseSize * 1.62);
  const secTargetSize = Math.round(boldBaseSize * 1.18);
  const italicTargetSize = Math.round(boldBaseSize * 0.66);

  const inkColor = style.textColor || '#171717';
  const heroColor = words[heroIdx]?.wordColor || style.activeWordColor || '#BE185D';
  const secColor = style.gradientStart || '#166534';
  const boldFont = style.fontFamily || 'Outfit';
  const speedMult =
    style.motionSpeed === 'fast' ? 1.45 : style.motionSpeed === 'slow' ? 0.72 : 1.0;

  interface MeasuredStairWord {
    token: StairToken;
    display: string;
    fontStr: string;
    fontSize: number;
    width: number;
    color: string;
    trackPx: number;
  }
  interface MeasuredStairRow {
    items: MeasuredStairWord[];
    totalW: number;
    rowH: number;
  }

  const measuredRows: MeasuredStairRow[] = rows.map((row) => {
    const pre = row.map((tk) => {
      const raw = getText(tk.word);
      const isDev = DEVANAGARI_RE.test(raw);
      const isItalic = !isDev && tk.role === 'lead_italic';
      const baseSz =
        tk.role === 'hero'
          ? heroTargetSize
          : tk.role === 'secondary'
            ? secTargetSize
            : isItalic
              ? italicTargetSize
              : boldBaseSize;
      const display = isDev || isItalic ? raw : raw.toUpperCase();
      const family = isDev
        ? 'Noto Sans Devanagari'
        : isItalic
          ? 'Cormorant Garamond'
          : boldFont;
      const weight = isItalic ? 600 : 900;
      const trackPx = isDev ? 0 : tk.role === 'hero' ? -baseSz * 0.018 : -baseSz * 0.01;
      ctx.font = `${isItalic ? 'italic ' : ''}${weight} ${baseSz}px "${family}", "Noto Sans Devanagari", sans-serif`;
      const width = measureTextWithTracking(ctx, display, trackPx);
      const color =
        tk.word.wordColor ||
        (tk.role === 'hero'
          ? heroColor
          : tk.role === 'secondary'
            ? secColor
            : inkColor);
      return {tk, display, isItalic, family, weight, baseSz, width, color, trackPx};
    });

    const spRatio = 0.28;
    const avgSz = pre.reduce((a, b) => a + b.baseSz, 0) / Math.max(1, pre.length);
    const rawGap = avgSz * spRatio;
    const rawRowW =
      pre.reduce((a, b) => a + b.width, 0) + Math.max(0, pre.length - 1) * rawGap;
    const fitScale = rawRowW > maxBlockW ? maxBlockW / rawRowW : 1;

    const items: MeasuredStairWord[] = pre.map((p) => {
      const fs = Math.max(Math.round(24 * scaleBase), Math.round(p.baseSz * fitScale));
      const trackPx = p.trackPx * fitScale;
      const fontStr = `${p.isItalic ? 'italic ' : ''}${p.weight} ${fs}px "${p.family}", "Noto Sans Devanagari", sans-serif`;
      ctx.font = fontStr;
      return {
        token: p.tk,
        display: p.display,
        fontStr,
        fontSize: fs,
        width: measureTextWithTracking(ctx, p.display, trackPx),
        color: p.color,
        trackPx,
      };
    });
    const gap = avgSz * spRatio * fitScale;
    const totalW =
      items.reduce((a, b) => a + b.width, 0) + Math.max(0, items.length - 1) * gap;
    const maxFs = Math.max(...items.map((it) => it.fontSize));
    return {items, totalW, rowH: maxFs * 1.12};
  });

  const rowGap = Math.round(8 * scaleBase);
  const totalBlockH =
    measuredRows.reduce((s, r) => s + r.rowH, 0) +
    Math.max(0, measuredRows.length - 1) * rowGap;

  const anchorX =
    w * (typeof style.positionX === 'number' ? Math.max(0.25, Math.min(0.75, style.positionX)) : 0.5);
  const centerY =
    h * (typeof style.positionY === 'number' ? Math.max(0.2, Math.min(0.8, style.positionY)) : 0.5);

  const hasEmoji = Boolean(
    (style.autoEmojiPop || style.autoEmojiLevel !== 'off') && caption.suggestedEmoji,
  );
  let cursorY = centerY - totalBlockH / 2;

  measuredRows.forEach((row, rIdx) => {
    const frac = measuredRows.length <= 1 ? 0.5 : rIdx / (measuredRows.length - 1);
    const maxSlack = Math.max(0, maxBlockW - row.totalW);
    // Diagonal editorial staircase progression bounded tightly inside [safePadX, w - safePadX]
    const desiredLeft =
      anchorX - maxBlockW / 2 + frac * maxSlack * 0.85;
    let cx = Math.max(safePadX, Math.min(w - safePadX - row.totalW, desiredLeft));
    const spW =
      row.items.length > 1
        ? (row.totalW - row.items.reduce((s, it) => s + it.width, 0)) / (row.items.length - 1)
        : 0;
    const rowMidY = cursorY + row.rowH / 2;

    row.items.forEach((item) => {
      const wt = getWordTimingMs(item.token.word);
      const elapsed = timeMs - wt.startTimeMs;
      const started = elapsed >= -50;
      const prog = started ? easeOutQuart(((elapsed + 50) / 260) * speedMult) : 0;
      const isActive = isTimeInRangeMs(timeMs, wt.startTimeMs, wt.endTimeMs);
      const isSpoken = timeMs > wt.endTimeMs;
      const decay = isActive
        ? 1
        : isSpoken
          ? Math.max(0, 1 - easeOutCubic((timeMs - wt.endTimeMs) / (170 / speedMult)))
          : 0;

      const baseAlpha =
        style.motionRevealMode === 'reveal'
          ? 0
          : style.motionRevealMode === 'all'
            ? 0.94
            : 0.18;
      const alpha = started ? baseAlpha + (1 - baseAlpha) * prog : baseAlpha;
      if (alpha > 0.01) {
        const slideY =
          style.motionRevealMode === 'all'
            ? 0
            : (1 - prog) * (item.token.role === 'hero' ? 18 : 12) * scaleBase;
        const popScale =
          item.token.role === 'hero'
            ? 0.88 + 0.12 * easeOutBack(clamp01(prog), 1.28) + 0.03 * decay
            : 1 + 0.035 * decay;
        ctx.save();
        ctx.globalAlpha *= alpha;
        ctx.translate(cx + item.width / 2, rowMidY + slideY);
        ctx.scale(popScale, popScale);
        ctx.font = item.fontStr;
        ctx.fillStyle = item.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        drawTextWithTracking(ctx, item.display, item.trackPx, 'fill');
        ctx.restore();

        if (hasEmoji && item.token.role === 'hero' && caption.suggestedEmoji) {
          const emSz = Math.round(item.fontSize * 0.56);
          const emX = Math.min(
            w - safePadX - emSz * 0.4,
            cx + item.width + emSz * 0.55,
          );
          ctx.save();
          ctx.globalAlpha *= alpha;
          ctx.font = `${emSz}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(caption.suggestedEmoji, emX, rowMidY + slideY);
          ctx.restore();
        }
      }
      cx += item.width + spW;
    });

    cursorY += row.rowH + rowGap;
  });
}
