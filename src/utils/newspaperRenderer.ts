export type NewspaperShape = '9:16' | '4:5' | '1:1' | '16:9';
export type NewspaperSound = 'paper' | 'shutter' | 'click' | 'pop' | 'whoosh' | 'none';

export interface NewspaperMatchCutConfig {
  words: string;
  highlightColor: string;
  shape: NewspaperShape;
  lengthSec: 2 | 3 | 4 | 6;
  sound: NewspaperSound;
  speedPagesPerSec: number; // 4..24
  wordSize: number; // 0.8..2.5
  edgeBlur: number; // 0.0..1.6
  seed: number;
}

export function getNewspaperDimensions(
  shape: NewspaperShape,
  mode: 'preview' | 'export',
): {width: number; height: number} {
  if (mode === 'export') {
    if (shape === '9:16') return {width: 1080, height: 1920};
    if (shape === '4:5') return {width: 1080, height: 1350};
    if (shape === '16:9') return {width: 1920, height: 1080};
    return {width: 1080, height: 1080};
  }
  if (shape === '9:16') return {width: 360, height: 640};
  if (shape === '4:5') return {width: 400, height: 500};
  if (shape === '16:9') return {width: 560, height: 315};
  return {width: 420, height: 420};
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const HEADLINES = [
  'Committee to decide on',
  'HUM TRACED TO OLD REFRIG',
  'Town clock right again',
  'OFFICIALS CONFIRM REPORT',
  'SPECIAL EDITION TONIGHT',
  'Morning train delayed',
  'A quiet change in town',
  'Council meets over plans',
  'Late bulletin released',
  'Archive file rediscovered',
  'Notes from the second floor',
  'Local paper prints extra',
  'City hall awaits answer',
  'Mystery note at station',
  'Evening weather clears',
  'New details emerge late',
];

const LEAD_PHRASES = [
  'inside the strange world of',
  'Officials say',
  'disagree about',
  'heard of',
  'Reports confirm',
  'Nobody could explain',
  'was simply',
  'the matter of',
  'NOTICE: The',
  'late edition:',
  'according to minutes,',
  'A story called',
];

const TAIL_PHRASES = [
  'a timeline.',
  'confirmed.',
  'is back.',
  'until Monday.',
  'and about time.',
  'before noon.',
  'meeting was calm.',
  'was never seen.',
  'so the meeting moved.',
  'by early morning.',
  'in the old archive.',
  'for the third time.',
];

const FILLER_LINES = [
  'The original plan was found inside the back desk folder last week.',
  'Several witnesses stayed after the closing bell to share their notes.',
  'The bakery owner returned the lamp in front of the old post office.',
  'The matter has been passed to a smaller committee for review.',
  'Rain slowed the evening bus before skies cleared across the ridge.',
  'Nobody had expected the second notice to arrive so early today.',
  'The choir put up a small sign near the west courtyard entrance.',
  'Two neighbors agreed to keep the bench painted before Tuesday.',
  'After a brief pause the clerk turned back to the stamped ledger.',
  'The report noted quiet streets and warm light along the bridge.',
  'Further updates will follow once the morning edition is printed.',
  'A crowd gathered near the corner window waiting for the news.',
  'The town council put a short memo on the wooden bulletin board.',
  'Coffee cups lined the long table while editors checked the proof.',
  'Every page smelled faintly of fresh ink and folded cotton paper.',
  'By sunset the extra stack had been delivered to the station.',
];

const PAPER_TONES = [
  {base: '#EAE2CE', dark: '#D6CCB4', ink: '#1D1A15', muted: '#5B5346'},
  {base: '#E5DCC6', dark: '#CEC2A8', ink: '#1A1713', muted: '#554E41'},
  {base: '#EFE9D9', dark: '#DBD2BD', ink: '#211D18', muted: '#60584B'},
  {base: '#E2D8C1', dark: '#CBBFA5', ink: '#181512', muted: '#51493D'},
];

let grainCanvasCache: HTMLCanvasElement | null = null;
let snapCanvasCache: HTMLCanvasElement | null = null;
function getSnapCanvas(width: number, height: number): HTMLCanvasElement {
  if (!snapCanvasCache) {
    snapCanvasCache = document.createElement('canvas');
  }
  if (snapCanvasCache.width !== width || snapCanvasCache.height !== height) {
    snapCanvasCache.width = width;
    snapCanvasCache.height = height;
  }
  return snapCanvasCache;
}
function getGrainCanvas(): HTMLCanvasElement {
  if (grainCanvasCache) return grainCanvasCache;
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const gctx = c.getContext('2d');
  if (gctx) {
    const img = gctx.createImageData(160, 160);
    const r = seededRand(9091);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = r() > 0.5 ? 255 : 40;
      img.data[i] = v;
      img.data[i + 1] = v - 10;
      img.data[i + 2] = v - 22;
      img.data[i + 3] = Math.floor(r() * 18);
    }
    gctx.putImageData(img, 0, 0);
  }
  grainCanvasCache = c;
  return c;
}

function drawHalftonePhoto(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  pw: number,
  ph: number,
  rand: () => number,
  tone: {base: string; dark: string; ink: string; muted: string},
) {
  ctx.save();
  ctx.fillStyle = tone.dark;
  ctx.fillRect(x, y, pw, ph);

  // Subtle silhouette (portrait / building / sun)
  const kind = Math.floor(rand() * 3);
  ctx.fillStyle = 'rgba(28, 25, 20, 0.34)';
  if (kind === 0) {
    // Classic editorial portrait silhouette
    ctx.beginPath();
    ctx.arc(x + pw * 0.5, y + ph * 0.36, Math.min(pw, ph) * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + pw * 0.5, y + ph * 0.92, pw * 0.34, ph * 0.38, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  } else if (kind === 1) {
    // City skyline blocks
    const bars = 6;
    for (let i = 0; i < bars; i++) {
      const bw = pw / bars;
      const bh = ph * (0.28 + rand() * 0.52);
      ctx.fillRect(x + i * bw + 1, y + ph - bh, bw - 2, bh);
    }
  } else {
    // Circle stamp emblem
    ctx.beginPath();
    ctx.arc(x + pw * 0.58, y + ph * 0.55, Math.min(pw, ph) * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }

  // Halftone dot matrix overlay
  const step = Math.max(4, Math.round(Math.min(pw, ph) / 22));
  ctx.fillStyle = 'rgba(24, 21, 18, 0.16)';
  for (let dy = 0; dy < ph; dy += step) {
    for (let dx = 0; dx < pw; dx += step) {
      ctx.fillRect(x + dx, y + dy, Math.max(1, step * 0.32), Math.max(1, step * 0.32));
    }
  }

  ctx.strokeStyle = 'rgba(28, 24, 19, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, pw, ph);
  ctx.restore();
}

export function renderNewspaperMatchCutFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  pageIndex: number,
  config: NewspaperMatchCutConfig,
): void {
  const displayWords = (config.words.trim() || 'Your words').slice(0, 30);
  const rand = seededRand((pageIndex + 1) * 7919 + config.seed * 131 + 17);
  const tone = PAPER_TONES[Math.floor(rand() * PAPER_TONES.length)];

  const minDim = Math.min(width, height);
  const unit = width / 1080;
  const centerY = height * 0.5;
  const centerX = width * 0.5;

  // Slightly jittered paper origin so background flashes energetically while center word stays dead-still
  const jx = (rand() - 0.5) * width * 0.018;
  const jy = (rand() - 0.5) * height * 0.014;

  // Helper to draw a full newspaper page onto any target ctx
  const drawPageContent = (tctx: CanvasRenderingContext2D, includeHighlightWord: boolean) => {
    // Aged paper gradient base
    const bg = tctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, tone.base);
    bg.addColorStop(0.55, tone.dark);
    bg.addColorStop(1, tone.base);
    tctx.fillStyle = bg;
    tctx.fillRect(0, 0, width, height);

    // Paper grain texture overlay
    const grain = getGrainCanvas();
    const pattern = tctx.createPattern(grain, 'repeat');
    if (pattern) {
      tctx.save();
      tctx.globalAlpha = 0.72;
      tctx.fillStyle = pattern;
      tctx.fillRect(0, 0, width, height);
      tctx.restore();
    }

    // Subtle fold crease shadow
    const foldY = height * (0.28 + rand() * 0.44);
    const foldGrad = tctx.createLinearGradient(0, foldY - height * 0.04, 0, foldY + height * 0.04);
    foldGrad.addColorStop(0, 'rgba(60, 48, 34, 0)');
    foldGrad.addColorStop(0.5, 'rgba(60, 48, 34, 0.065)');
    foldGrad.addColorStop(1, 'rgba(60, 48, 34, 0)');
    tctx.fillStyle = foldGrad;
    tctx.fillRect(0, foldY - height * 0.04, width, height * 0.08);

    tctx.save();
    tctx.translate(jx, jy);

    // Anchor font size for the hero word
    const baseWordPx = Math.round(
      Math.max(20, Math.min(minDim * 0.14, (width * 0.048) * config.wordSize)),
    );
    tctx.font = `700 ${baseWordPx}px "Playfair Display", Georgia, serif`;
    const maxAllowedWordW = width * 0.56;
    const rawWordW = tctx.measureText(displayWords).width;
    const wordFit = rawWordW > maxAllowedWordW ? maxAllowedWordW / rawWordW : 1;
    const wordPx = Math.max(16, Math.round(baseWordPx * wordFit));

    // Newspaper columns & headlines above and below the center anchor strip
    const bodyPx = Math.max(10, Math.round(wordPx * 0.68));
    const lineStep = bodyPx * 1.62;
    const colGap = width * 0.05;
    const padX = width * 0.06;
    const colCount = width > height * 1.05 ? 3 : 2;
    const colW = (width - padX * 2 - colGap * (colCount - 1)) / colCount;

    // Optional bold headline strip above center
    const headlineAbove = rand() > 0.28;
    const headlineText = HEADLINES[Math.floor(rand() * HEADLINES.length)];
    const headlineY = centerY - wordPx * (1.55 + rand() * 1.6);

    if (headlineAbove && headlineY > height * 0.05) {
      tctx.save();
      const headPx = Math.round(Math.max(18, Math.min(width * 0.075, wordPx * (1.55 + rand() * 0.55))));
      const useSansHead = rand() > 0.45;
      tctx.font = useSansHead
        ? `900 ${headPx}px "Outfit", "Anton", sans-serif`
        : `800 ${headPx}px "Playfair Display", Georgia, serif`;
      tctx.fillStyle = tone.ink;
      tctx.textAlign = rand() > 0.5 ? 'left' : 'center';
      tctx.textBaseline = 'middle';
      tctx.fillText(
        useSansHead ? headlineText.toUpperCase() : headlineText,
        tctx.textAlign === 'left' ? padX : width / 2,
        headlineY,
      );
      tctx.strokeStyle = 'rgba(28, 24, 19, 0.28)';
      tctx.lineWidth = Math.max(1, 1.5 * unit);
      tctx.beginPath();
      tctx.moveTo(padX, headlineY + headPx * 0.62);
      tctx.lineTo(width - padX, headlineY + headPx * 0.62);
      tctx.stroke();
      tctx.restore();
    }

    // Halftone photo cutout placed randomly above or below the center line
    const showPhoto = rand() > 0.3;
    if (showPhoto) {
      const below = rand() > 0.42;
      const photoW = width * (0.34 + rand() * 0.28);
      const photoH = Math.min(height * 0.24, photoW * (0.68 + rand() * 0.28));
      const photoX =
        rand() > 0.5
          ? padX + rand() * (width - padX * 2 - photoW)
          : width - padX - photoW;
      const photoY = below
        ? centerY + wordPx * (1.35 + rand() * 0.9)
        : centerY - photoH - wordPx * (2.2 + rand() * 1.1);
      if (photoY > height * 0.04 && photoY + photoH < height * 0.96) {
        drawHalftonePhoto(tctx, photoX, photoY, photoW, photoH, rand, tone);
      }
    }

    // Fill authentic body text lines across columns (skipping the center highlight strip)
    tctx.font = `400 ${bodyPx}px "Cormorant Garamond", Georgia, serif`;
    tctx.fillStyle = tone.muted;
    tctx.textAlign = 'left';
    tctx.textBaseline = 'middle';

    const skipTop = centerY - wordPx * 1.1;
    const skipBot = centerY + wordPx * 1.1;

    for (let y = height * 0.05; y < height * 0.95; y += lineStep) {
      if (y > skipTop && y < skipBot) continue;
      if (headlineAbove && Math.abs(y - headlineY) < wordPx * 1.05) continue;

      for (let c = 0; c < colCount; c++) {
        if (rand() < 0.08) continue;
        const cx = padX + c * (colW + colGap);
        const rawLine = FILLER_LINES[Math.floor(rand() * FILLER_LINES.length)];
        // Fit line cleanly inside column width
        let txt = rawLine;
        while (txt.length > 10 && tctx.measureText(txt).width > colW) {
          txt = txt.slice(0, -1);
        }
        tctx.fillText(txt, cx, y);
      }
    }

    // Subtle thin column dividers
    tctx.strokeStyle = 'rgba(28, 24, 19, 0.12)';
    tctx.lineWidth = Math.max(0.75, unit);
    for (let c = 1; c < colCount; c++) {
      const lx = padX + c * colW + (c - 0.5) * colGap;
      tctx.beginPath();
      tctx.moveTo(lx, height * 0.04);
      tctx.lineTo(lx, height * 0.96);
      tctx.stroke();
    }

    tctx.restore();

    // Draw the horizontal anchor strip containing flanking context words + dead-still highlighted target word
    if (includeHighlightWord) {
      const lead = LEAD_PHRASES[Math.floor(rand() * LEAD_PHRASES.length)];
      const tail = TAIL_PHRASES[Math.floor(rand() * TAIL_PHRASES.length)];

      // Measure target word dead-center
      const isItalic = false;
      tctx.font = `${isItalic ? 'italic ' : ''}700 ${wordPx}px "Playfair Display", Georgia, serif`;
      const targetW = tctx.measureText(displayWords).width;
      const targetX = centerX - targetW / 2;

      // Subtle paper band backing behind center strip so context text reads super cleanly
      const bandH = wordPx * 1.55;
      tctx.fillStyle = tone.base;
      tctx.globalAlpha = 0.86;
      tctx.fillRect(0, centerY - bandH / 2, width, bandH);
      tctx.globalAlpha = 1;

      // Flanking newsprint text (left & right of the highlighted word, slightly jittered)
      const flankPx = Math.round(wordPx * 0.94);
      tctx.font = `400 ${flankPx}px "Cormorant Garamond", Georgia, serif`;
      tctx.fillStyle = tone.ink;
      tctx.textBaseline = 'middle';
      tctx.globalAlpha = 0.82;

      tctx.textAlign = 'right';
      tctx.fillText(lead, targetX - wordPx * 0.34 + jx * 0.25, centerY);

      tctx.textAlign = 'left';
      tctx.fillText(tail, targetX + targetW + wordPx * 0.34 + jx * 0.25, centerY);
      tctx.globalAlpha = 1;

      // Bright marker highlighter stroke right behind the dead-still word
      const padH = wordPx * 0.24;
      const padV = wordPx * 0.16;
      tctx.save();
      tctx.fillStyle = config.highlightColor || '#FDE047';
      tctx.globalAlpha = 0.94;
      const hx = targetX - padH;
      const hy = centerY - wordPx * 0.56 - padV * 0.4;
      const hw = targetW + padH * 2;
      const hh = wordPx * 1.12 + padV * 0.8;
      tctx.beginPath();
      tctx.roundRect(hx, hy, hw, hh, Math.max(3, wordPx * 0.1));
      tctx.fill();
      tctx.restore();

      // Dead-still bold serif target word anchored strictly at exact centerX / centerY
      tctx.save();
      tctx.font = `700 ${wordPx}px "Playfair Display", Georgia, serif`;
      tctx.fillStyle = '#141210';
      tctx.textAlign = 'center';
      tctx.textBaseline = 'middle';
      tctx.fillText(displayWords, centerX, centerY);
      tctx.restore();
    }
  };

  // Pass 1: Draw sharp page
  drawPageContent(ctx, true);

  // Pass 2: Realistic top/bottom edge blur depth-of-field (matches sample export!)
  if (config.edgeBlur > 0.05) {
    const blurAmt = Math.min(18, Math.round(config.edgeBlur * (minDim / 110)));
    if (blurAmt > 0) {
      // Top & bottom soft feathered cream-blur overlays (ultra-fast on mobile 60fps & export!)
      const topH = height * (0.28 + Math.min(0.14, config.edgeBlur * 0.08));
      const botH = height * (0.28 + Math.min(0.14, config.edgeBlur * 0.08));

      // Use native canvas blur on top/bottom bands via clip when available
      if (typeof document !== 'undefined') {
        const snap = document.createElement('canvas');
        snap.width = width;
        snap.height = height;
        const sctx = snap.getContext('2d');
        if (sctx) {
          sctx.drawImage(ctx.canvas, 0, 0, width, height);

          ctx.save();
          ctx.filter = `blur(${blurAmt}px)`;
          // Top strip
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, width, topH);
          ctx.clip();
          ctx.globalAlpha = Math.min(0.95, 0.52 + config.edgeBlur * 0.3);
          ctx.drawImage(snap, -blurAmt, -blurAmt, width + blurAmt * 2, height + blurAmt * 2);
          ctx.restore();

          // Bottom strip
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, height - botH, width, botH);
          ctx.clip();
          ctx.globalAlpha = Math.min(0.95, 0.52 + config.edgeBlur * 0.3);
          ctx.drawImage(snap, -blurAmt, -blurAmt, width + blurAmt * 2, height + blurAmt * 2);
          ctx.restore();

          ctx.restore();
        }
      }

      // Smooth vignette feather melting blur seamlessly into sharp center strip
      const topFade = ctx.createLinearGradient(0, 0, 0, topH * 1.15);
      topFade.addColorStop(0, 'rgba(30, 25, 19, 0.14)');
      topFade.addColorStop(0.55, 'rgba(234, 226, 206, 0.24)');
      topFade.addColorStop(1, 'rgba(234, 226, 206, 0)');
      ctx.fillStyle = topFade;
      ctx.fillRect(0, 0, width, topH * 1.15);

      const botFade = ctx.createLinearGradient(0, height, 0, height - botH * 1.15);
      botFade.addColorStop(0, 'rgba(30, 25, 19, 0.16)');
      botFade.addColorStop(0.55, 'rgba(234, 226, 206, 0.24)');
      botFade.addColorStop(1, 'rgba(234, 226, 206, 0)');
      ctx.fillStyle = botFade;
      ctx.fillRect(0, height - botH * 1.15, width, botH * 1.15);
    }
  }

  // Subtle corner vignette for rich analog film look
  const vig = ctx.createRadialGradient(
    centerX,
    centerY,
    minDim * 0.28,
    centerX,
    centerY,
    Math.max(width, height) * 0.72,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(20, 16, 12, 0.2)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
}
