import {
  AspectRatio,
  CaptionSegment,
  TimelineEffect,
} from '../types/editor';

export interface SampleTemplateSpec {
  id: string;
  title: string;
  subtitle: string;
  duration: number;
  aspectRatio: AspectRatio;
  palette: [string, string, string];
  presetId: string;
  captions: CaptionSegment[];
  effects: TimelineEffect[];
  beatMarkers: number[];
}

export const SAMPLE_TEMPLATES: SampleTemplateSpec[] = [
  {
    id: 'hinglish_poetry_sample',
    title: 'Uski Har Ek Yaad (Hinglish)',
    subtitle: '0:12 · Hinglish Poetry · 3 Scenes',
    duration: 12,
    aspectRatio: '16:9',
    palette: ['#FFF5F8', '#FDECF2', '#DB2777'],
    presetId: 'editorial_shayari',
    beatMarkers: [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5, 10.5],
    captions: [
      {
        id: 'kc_scene_1',
        start: 0.2,
        end: 3.5,
        hinglishText: 'uski har ek yaad mein sukoon',
        devanagariText: 'उसकी हर एक याद में सुकून',
        suggestedEmoji: '',
        words: [
          {id: 'kw1', hinglishWord: 'uski', devanagariWord: 'उसकी', start: 0.2, end: 0.7, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'kw2', hinglishWord: 'har', devanagariWord: 'हर', start: 0.7, end: 1.15, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'kw3', hinglishWord: 'ek', devanagariWord: 'एक', start: 1.15, end: 1.65, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'kw4', hinglishWord: 'yaad', devanagariWord: 'याद', start: 1.65, end: 2.35, isKeyword: true, sizeMultiplier: 3.4, emoji: ''},
          {id: 'kw5', hinglishWord: 'mein', devanagariWord: 'में', start: 2.35, end: 2.8, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'kw6', hinglishWord: 'sukoon', devanagariWord: 'सुकून', start: 2.8, end: 3.5, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
        ],
      },
      {
        id: 'kc_scene_2',
        start: 3.7,
        end: 7.6,
        hinglishText: 'hoti hai pehli mulaqaat ki tarah',
        devanagariText: 'होती है पहली मुलाक़ात की तरह',
        suggestedEmoji: '',
        words: [
          {id: 'kw7', hinglishWord: 'hoti', devanagariWord: 'होती', start: 3.7, end: 4.3, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'kw8', hinglishWord: 'hai', devanagariWord: 'है', start: 4.3, end: 4.8, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'kw9', hinglishWord: 'pehli', devanagariWord: 'पहली', start: 4.8, end: 5.5, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'kw10', hinglishWord: 'mulaqaat', devanagariWord: 'मुलाक़ात', start: 5.5, end: 6.4, isKeyword: true, sizeMultiplier: 3.4, emoji: ''},
          {id: 'kw11', hinglishWord: 'ki', devanagariWord: 'की', start: 6.4, end: 6.9, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'kw12', hinglishWord: 'tarah', devanagariWord: 'तरह', start: 6.9, end: 7.6, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
        ],
      },
      {
        id: 'kc_scene_3',
        start: 7.8,
        end: 11.4,
        hinglishText: 'mohabbat hoti hai dil se',
        devanagariText: 'मोहब्बत होती है दिल से',
        suggestedEmoji: '',
        words: [
          {id: 'kw13', hinglishWord: 'mohabbat', devanagariWord: 'मोहब्बत', start: 7.8, end: 8.7, isKeyword: true, sizeMultiplier: 3.4, emoji: ''},
          {id: 'kw14', hinglishWord: 'hoti', devanagariWord: 'होती', start: 8.7, end: 9.3, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'kw15', hinglishWord: 'hai', devanagariWord: 'है', start: 9.3, end: 9.8, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'kw16', hinglishWord: 'dil', devanagariWord: 'दिल', start: 9.8, end: 10.6, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'kw17', hinglishWord: 'se', devanagariWord: 'से', start: 10.6, end: 11.4, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
        ],
      },
    ],
    effects: [],
  },
  {
    id: 'creator_hook_reel',
    title: 'Viral Creator Hook (9:16)',
    subtitle: '0:10 · Hinglish · Newspaper Match Cut',
    duration: 10,
    aspectRatio: '16:9',
    palette: ['#FFF5F8', '#FDECF2', '#DB2777'],
    presetId: 'editorial_shayari',
    beatMarkers: [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5],
    captions: [
      {
        id: 'vh_1',
        start: 0.2,
        end: 3.2,
        hinglishText: 'Bhai ye AI trick viral kar degi',
        devanagariText: 'भाई ये AI ट्रिक वायरल कर देगी',
        suggestedEmoji: '🔥',
        words: [
          {id: 'vhw1', hinglishWord: 'Bhai', devanagariWord: 'भाई', start: 0.2, end: 0.7, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'vhw2', hinglishWord: 'ye', devanagariWord: 'ये', start: 0.7, end: 1.0, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'vhw3', hinglishWord: 'AI', devanagariWord: 'AI', start: 1.0, end: 1.5, isKeyword: true, sizeMultiplier: 3.5, emoji: '⚡'},
          {id: 'vhw4', hinglishWord: 'trick', devanagariWord: 'ट्रिक', start: 1.5, end: 2.0, isKeyword: false, sizeMultiplier: 2.2, emoji: ''},
          {id: 'vhw5', hinglishWord: 'viral', devanagariWord: 'वायरल', start: 2.0, end: 2.6, isKeyword: true, sizeMultiplier: 3.7, emoji: '🔥'},
          {id: 'vhw6', hinglishWord: 'kar degi', devanagariWord: 'कर देगी', start: 2.6, end: 3.2, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
        ],
      },
      {
        id: 'vh_2',
        start: 3.4,
        end: 6.8,
        hinglishText: 'Newspaper cut aur flight map free mein',
        devanagariText: 'न्यूज़पेपर कट और फ़्लाइट मैप फ्री में',
        suggestedEmoji: '📰',
        words: [
          {id: 'vhw7', hinglishWord: 'Newspaper', devanagariWord: 'न्यूज़पेपर', start: 3.4, end: 4.1, isKeyword: true, sizeMultiplier: 3.4, emoji: '📰'},
          {id: 'vhw8', hinglishWord: 'cut', devanagariWord: 'कट', start: 4.1, end: 4.5, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'vhw9', hinglishWord: 'aur', devanagariWord: 'और', start: 4.5, end: 4.8, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'vhw10', hinglishWord: 'flight map', devanagariWord: 'फ़्लाइट मैप', start: 4.8, end: 5.7, isKeyword: true, sizeMultiplier: 3.4, emoji: '✈️'},
          {id: 'vhw11', hinglishWord: 'free mein', devanagariWord: 'फ्री में', start: 5.7, end: 6.8, isKeyword: true, sizeMultiplier: 2.8, emoji: ''},
        ],
      },
    ],
    effects: [
      {
        id: 'fx_news_sample',
        type: 'newspaper_match_cut',
        label: 'Newspaper Match Cut',
        start: 3.4,
        end: 5.4,
        intensity: 0.9,
        newspaper: {
          paperName: 'THE DAILY CREATOR',
          dateLabel: 'EDITION · 2026',
          headline: 'PLOT TWIST GOES VIRAL',
          subhead: 'Your word stays still while newspaper pages flash around it.',
          highlightPhrase: 'PLOT TWIST',
          highlightColor: '#FACC15',
          paperTone: 'vintage',
        },
      },
    ],
  },
  {
    id: 'travel_flight_vlog',
    title: 'Delhi → Dubai Flight Map',
    subtitle: '0:09 · 16:9 · Animated Route Map',
    duration: 9,
    aspectRatio: '16:9',
    palette: ['#FFF5F8', '#FDECF2', '#DB2777'],
    presetId: 'editorial_shayari',
    beatMarkers: [0.8, 2.2, 3.6, 5.0, 6.4, 7.8],
    captions: [
      {
        id: 'tf_1',
        start: 0.4,
        end: 4.5,
        hinglishText: 'Delhi se Dubai tak ka safar shuru',
        devanagariText: 'दिल्ली से दुबई तक का सफ़र शुरू',
        suggestedEmoji: '✈️',
        words: [
          {id: 'tfw1', hinglishWord: 'Delhi', devanagariWord: 'दिल्ली', start: 0.4, end: 1.2, isKeyword: true, sizeMultiplier: 3.5, emoji: '📍'},
          {id: 'tfw2', hinglishWord: 'se', devanagariWord: 'से', start: 1.2, end: 1.6, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
          {id: 'tfw3', hinglishWord: 'Dubai', devanagariWord: 'दुबई', start: 1.6, end: 2.5, isKeyword: true, sizeMultiplier: 3.7, emoji: '✈️'},
          {id: 'tfw4', hinglishWord: 'safar', devanagariWord: 'सफ़र', start: 2.5, end: 3.5, isKeyword: false, sizeMultiplier: 2.2, emoji: ''},
          {id: 'tfw5', hinglishWord: 'shuru', devanagariWord: 'शुरू', start: 3.5, end: 4.5, isKeyword: false, sizeMultiplier: 2.0, emoji: ''},
        ],
      },
    ],
    effects: [
      {
        id: 'fx_map_sample',
        type: 'flight_map',
        label: 'Flight Map',
        start: 0.5,
        end: 4.5,
        intensity: 0.95,
        flightMap: {
          fromLabel: 'DEL · Delhi',
          fromX: 0.72,
          fromY: 0.56,
          toLabel: 'DXB · Dubai',
          toX: 0.28,
          toY: 0.36,
          routeColor: '#3B82F6',
          showCoordinates: true,
          theme: 'dark_radar',
        },
      },
    ],
  },
];

const PROCEDURAL_ORB_CACHE = new Map<string, HTMLCanvasElement>();

function getProceduralOrbSprite(hexColor: string): HTMLCanvasElement | null {
  const cached = PROCEDURAL_ORB_CACHE.get(hexColor);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;
  const size = 160;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return null;
  const half = size / 2;
  const radial = octx.createRadialGradient(half, half, 2, half, half, half);
  radial.addColorStop(0, `${hexColor}38`);
  radial.addColorStop(0.5, `${hexColor}16`);
  radial.addColorStop(1, `${hexColor}00`);
  octx.fillStyle = radial;
  octx.fillRect(0, 0, size, size);
  PROCEDURAL_ORB_CACHE.set(hexColor, off);
  return off;
}

export function renderProceduralBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number,
  templateId: string,
  solidColor?: string,
): void {
  if (solidColor) {
    ctx.fillStyle = solidColor;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  const spec =
    SAMPLE_TEMPLATES.find((s) => s.id === templateId) || SAMPLE_TEMPLATES[0];
  const [c1, c2, c3] = spec.palette;

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, c1);
  grad.addColorStop(0.55, c2);
  grad.addColorStop(1, '#050914');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const orb = getProceduralOrbSprite(c3);
  const r = Math.max(width, height) * 0.36;
  for (let i = 0; i < 3; i++) {
    const cx = width * (0.25 + 0.5 * Math.sin(t * (0.4 + i * 0.14) + i));
    const cy = height * (0.25 + 0.5 * Math.cos(t * (0.35 + i * 0.12) + i));
    if (orb) {
      ctx.drawImage(orb, cx - r, cy - r, r * 2, r * 2);
    } else {
      const radial = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      radial.addColorStop(0, `${c3}33`);
      radial.addColorStop(1, 'transparent');
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, width, height);
    }
  }
}
