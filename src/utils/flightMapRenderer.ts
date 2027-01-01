export type FlightMapTheme = 'vintage_atlas' | 'dark_radar' | 'ocean_blue' | 'minimal_ivory';
export type FlightMapAspect = '9:16' | '4:5' | '1:1' | '16:9';

export interface CityInfo {
  code: string;
  name: string;
  country: string;
  lat: number;
  lng: number;
}

export interface FlightMapConfig {
  fromCode: string;
  toCode: string;
  theme: FlightMapTheme;
  routeColor: string;
  aspect: FlightMapAspect;
  durationSec: number;
  showDistance: boolean;
  unit: 'km' | 'mi';
  titleText: string;
  showGrid: boolean;
  cameraFollow: boolean;
}

export const WORLD_CITIES: CityInfo[] = [
  {code: 'DEL', name: 'New Delhi', country: 'India', lat: 28.6139, lng: 77.209},
  {code: 'BOM', name: 'Mumbai', country: 'India', lat: 19.076, lng: 72.8777},
  {code: 'BLR', name: 'Bengaluru', country: 'India', lat: 12.9716, lng: 77.5946},
  {code: 'CCU', name: 'Kolkata', country: 'India', lat: 22.5726, lng: 88.3639},
  {code: 'HYD', name: 'Hyderabad', country: 'India', lat: 17.385, lng: 78.4867},
  {code: 'MAA', name: 'Chennai', country: 'India', lat: 13.0827, lng: 80.2707},
  {code: 'GOI', name: 'Goa', country: 'India', lat: 15.2993, lng: 74.124},
  {code: 'JAI', name: 'Jaipur', country: 'India', lat: 26.9124, lng: 75.7873},
  {code: 'PAT', name: 'Patna', country: 'India', lat: 25.5941, lng: 85.1376},
  {code: 'VNS', name: 'Varanasi', country: 'India', lat: 25.3176, lng: 82.9739},
  {code: 'LKO', name: 'Lucknow', country: 'India', lat: 26.8467, lng: 80.9462},
  {code: 'AMD', name: 'Ahmedabad', country: 'India', lat: 23.0225, lng: 72.5714},
  {code: 'SXR', name: 'Srinagar', country: 'India', lat: 34.0837, lng: 74.7973},
  {code: 'COK', name: 'Kochi', country: 'India', lat: 9.9312, lng: 76.2673},
  {code: 'IXC', name: 'Chandigarh', country: 'India', lat: 30.7333, lng: 76.7794},
  {code: 'GAU', name: 'Guwahati', country: 'India', lat: 26.1445, lng: 91.7362},
  {code: 'DXB', name: 'Dubai', country: 'UAE', lat: 25.2048, lng: 55.2708},
  {code: 'DOH', name: 'Doha', country: 'Qatar', lat: 25.2854, lng: 51.531},
  {code: 'SIN', name: 'Singapore', country: 'Singapore', lat: 1.3521, lng: 103.8198},
  {code: 'BKK', name: 'Bangkok', country: 'Thailand', lat: 13.7563, lng: 100.5018},
  {code: 'DPS', name: 'Bali', country: 'Indonesia', lat: -8.3405, lng: 115.092},
  {code: 'MLE', name: 'Maldives', country: 'Maldives', lat: 4.1755, lng: 73.5093},
  {code: 'KUL', name: 'Kuala Lumpur', country: 'Malaysia', lat: 3.139, lng: 101.6869},
  {code: 'LHR', name: 'London', country: 'UK', lat: 51.5074, lng: -0.1278},
  {code: 'CDG', name: 'Paris', country: 'France', lat: 48.8566, lng: 2.3522},
  {code: 'ZRH', name: 'Zurich', country: 'Switzerland', lat: 47.3769, lng: 8.5417},
  {code: 'FCO', name: 'Rome', country: 'Italy', lat: 41.9028, lng: 12.4964},
  {code: 'IST', name: 'Istanbul', country: 'Turkey', lat: 41.0082, lng: 28.9784},
  {code: 'AMS', name: 'Amsterdam', country: 'Netherlands', lat: 52.3676, lng: 4.9041},
  {code: 'HND', name: 'Tokyo', country: 'Japan', lat: 35.6762, lng: 139.6503},
  {code: 'ICN', name: 'Seoul', country: 'South Korea', lat: 37.5665, lng: 126.978},
  {code: 'JFK', name: 'New York', country: 'USA', lat: 40.7128, lng: -74.006},
  {code: 'LAX', name: 'Los Angeles', country: 'USA', lat: 34.0522, lng: -118.2437},
  {code: 'YYZ', name: 'Toronto', country: 'Canada', lat: 43.6532, lng: -79.3832},
  {code: 'SYD', name: 'Sydney', country: 'Australia', lat: -33.8688, lng: 151.2093},
  {code: 'CAI', name: 'Cairo', country: 'Egypt', lat: 30.0444, lng: 31.2357},
];

export const DEFAULT_FLIGHT_MAP_CONFIG: FlightMapConfig = {
  fromCode: 'DEL',
  toCode: 'DXB',
  theme: 'vintage_atlas',
  routeColor: '#D94646',
  aspect: '9:16',
  durationSec: 4,
  showDistance: true,
  unit: 'km',
  titleText: '',
  showGrid: true,
  cameraFollow: true,
};

export function getFlightMapDimensions(
  aspect: FlightMapAspect,
  target = 'preview',
): {width: number; height: number} {
  const hi = target === 'export';
  switch (aspect) {
    case '16:9':
      return hi ? {width: 1280, height: 720} : {width: 640, height: 360};
    case '1:1':
      return hi ? {width: 1080, height: 1080} : {width: 540, height: 540};
    case '4:5':
      return hi ? {width: 864, height: 1080} : {width: 480, height: 600};
    case '9:16':
    default:
      return hi ? {width: 720, height: 1280} : {width: 396, height: 704};
  }
}

// Simplified recognizable world landmass polygons [lng, lat]
const WORLD_POLYGONS: Array<Array<[number, number]>> = [
  // North America
  [
    [-168, 66], [-160, 71], [-136, 70], [-115, 72], [-95, 70], [-80, 62],
    [-64, 60], [-54, 52], [-66, 44], [-76, 36], [-81, 25], [-84, 30],
    [-97, 26], [-96, 19], [-87, 21], [-83, 10], [-78, 8], [-86, 12],
    [-95, 16], [-108, 22], [-114, 31], [-121, 35], [-125, 48], [-136, 56],
    [-152, 60], [-164, 56], [-168, 66],
  ],
  // Greenland
  [
    [-46, 60], [-36, 68], [-20, 74], [-22, 82], [-50, 82], [-66, 76], [-54, 66], [-46, 60],
  ],
  // South America
  [
    [-78, 9], [-68, 11], [-58, 7], [-50, 1], [-35, -6], [-39, -18],
    [-48, -26], [-54, -34], [-65, -43], [-68, -55], [-74, -52], [-73, -38],
    [-71, -18], [-81, -5], [-78, 9],
  ],
  // Europe
  [
    [-10, 36], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 54],
    [10, 58], [5, 62], [18, 70], [32, 70], [42, 66], [42, 50],
    [38, 45], [28, 41], [23, 37], [16, 40], [12, 44], [6, 43], [-2, 36], [-10, 36],
  ],
  // UK & Ireland
  [
    [-6, 50], [2, 51], [1, 55], [-3, 58], [-6, 57], [-7, 52], [-6, 50],
  ],
  // Africa
  [
    [-17, 15], [-13, 28], [-6, 36], [10, 37], [20, 32], [32, 31],
    [40, 18], [51, 11], [43, 2], [40, -14], [34, -26], [26, -34],
    [18, -34], [14, -20], [10, -4], [6, 4], [-5, 5], [-14, 10], [-17, 15],
  ],
  // Madagascar
  [
    [44, -25], [47, -25], [50, -14], [49, -12], [45, -16], [44, -25],
  ],
  // Asia + Middle East + India + SE Asia
  [
    [27, 41], [35, 36], [48, 30], [58, 22], [44, 13], [36, 28], [39, 42],
    [52, 46], [58, 52], [42, 66], [66, 72], [102, 74], [142, 71],
    [172, 66], [162, 55], [140, 50], [134, 42], [126, 35], [122, 30],
    [118, 22], [108, 18], [104, 10], [101, 2], [103, 1], [98, 12],
    [94, 21], [88, 22], [80, 14], [77, 8], [73, 16], [68, 23],
    [60, 25], [50, 30], [36, 36], [27, 41],
  ],
  // Japan
  [
    [130, 31], [136, 34], [141, 38], [145, 44], [141, 45], [136, 37], [130, 31],
  ],
  // Indonesia (Sumatra/Java/Borneo stylized)
  [
    [95, 5], [105, -6], [116, -8], [115, -6], [106, -4], [97, 3], [95, 5],
  ],
  [
    [109, -3], [118, -3], [119, 4], [114, 5], [109, 1], [109, -3],
  ],
  // Australia
  [
    [114, -22], [122, -16], [132, -12], [142, -11], [148, -18],
    [154, -28], [150, -37], [139, -36], [128, -32], [115, -34], [114, -22],
  ],
  // New Zealand
  [
    [168, -46], [174, -41], [178, -37], [173, -36], [168, -46],
  ],
];

const THEME_PALETTES: Record<
  FlightMapTheme,
  {
    ocean: string;
    oceanOuter: string;
    land: string;
    landStroke: string;
    grid: string;
    ink: string;
    mutedInk: string;
    cardBg: string;
    cardBorder: string;
    planeColor: string;
    vignette: string;
  }
> = {
  vintage_atlas: {
    ocean: '#E8DEC7',
    oceanOuter: '#D5C6A5',
    land: '#CBB893',
    landStroke: '#8F7A56',
    grid: 'rgba(115, 95, 62, 0.22)',
    ink: '#2C2217',
    mutedInk: '#6E5B42',
    cardBg: 'rgba(250, 245, 232, 0.94)',
    cardBorder: 'rgba(143, 122, 86, 0.45)',
    planeColor: '#2C2217',
    vignette: 'rgba(62, 46, 26, 0.28)',
  },
  dark_radar: {
    ocean: '#071620',
    oceanOuter: '#030B10',
    land: '#122C3B',
    landStroke: '#285A75',
    grid: 'rgba(56, 189, 248, 0.14)',
    ink: '#F8FAFC',
    mutedInk: '#94A3B8',
    cardBg: 'rgba(8, 22, 33, 0.88)',
    cardBorder: 'rgba(56, 189, 248, 0.35)',
    planeColor: '#FFFFFF',
    vignette: 'rgba(0, 0, 0, 0.45)',
  },
  ocean_blue: {
    ocean: '#0C4A6E',
    oceanOuter: '#082F49',
    land: '#E2E8F0',
    landStroke: '#94A3B8',
    grid: 'rgba(224, 242, 254, 0.16)',
    ink: '#FFFFFF',
    mutedInk: '#BAE6FD',
    cardBg: 'rgba(7, 41, 64, 0.9)',
    cardBorder: 'rgba(186, 230, 253, 0.35)',
    planeColor: '#FFFFFF',
    vignette: 'rgba(2, 16, 28, 0.42)',
  },
  minimal_ivory: {
    ocean: '#F8FAFC',
    oceanOuter: '#E2E8F0',
    land: '#E2E8F0',
    landStroke: '#CBD5E1',
    grid: 'rgba(15, 23, 42, 0.08)',
    ink: '#0F172A',
    mutedInk: '#64748B',
    cardBg: 'rgba(255, 255, 255, 0.95)',
    cardBorder: '#CBD5E1',
    planeColor: '#0F172A',
    vignette: 'rgba(15, 23, 42, 0.1)',
  },
};

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineDistanceKm(a: CityInfo, b: CityInfo): number {
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a.lat)) *
      Math.cos(toRad(b.lat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s)));
}

function projectMercator(lng: number, lat: number): {x: number; y: number} {
  const clampedLat = Math.max(-68, Math.min(76, lat));
  const x = (lng + 180) / 360;
  const latRad = toRad(clampedLat);
  const mercN = Math.log(Math.tan(Math.PI / 4 + latRad / 2));
  const y = 0.5 - mercN / (2 * Math.PI);
  return {x, y};
}

function interpolateGreatCircle(
  a: CityInfo,
  b: CityInfo,
  t: number,
): {lat: number; lng: number} {
  const lat1 = toRad(a.lat);
  const lng1 = toRad(a.lng);
  const lat2 = toRad(b.lat);
  const lng2 = toRad(b.lng);
  const d =
    2 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.pow(Math.sin((lat1 - lat2) / 2), 2) +
            Math.cos(lat1) * Math.cos(lat2) * Math.pow(Math.sin((lng1 - lng2) / 2), 2),
        ),
      ),
    );
  if (d < 0.0001) return {lat: a.lat, lng: a.lng};
  const A = Math.sin((1 - t) * d) / Math.sin(d);
  const B = Math.sin(t * d) / Math.sin(d);
  const x = A * Math.cos(lat1) * Math.cos(lng1) + B * Math.cos(lat2) * Math.cos(lng2);
  const y = A * Math.cos(lat1) * Math.sin(lng1) + B * Math.cos(lat2) * Math.sin(lng2);
  const z = A * Math.sin(lat1) + B * Math.sin(lat2);
  return {
    lat: toDeg(Math.atan2(z, Math.sqrt(x * x + y * y))),
    lng: toDeg(Math.atan2(y, x)),
  };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawAirplaneIcon(
  ctx: CanvasRenderingContext2D,
  size: number,
  fill: string,
  shadow: string,
) {
  ctx.save();
  ctx.shadowColor = shadow;
  ctx.shadowBlur = size * 0.45;
  ctx.shadowOffsetY = size * 0.16;
  ctx.fillStyle = fill;
  ctx.beginPath();
  // Pointing right (+X axis)
  ctx.moveTo(size * 0.95, 0);
  ctx.lineTo(size * 0.2, -size * 0.16);
  ctx.lineTo(-size * 0.15, -size * 0.88);
  ctx.lineTo(-size * 0.36, -size * 0.84);
  ctx.lineTo(-size * 0.14, -size * 0.16);
  ctx.lineTo(-size * 0.62, -size * 0.14);
  ctx.lineTo(-size * 0.82, -size * 0.44);
  ctx.lineTo(-size * 0.96, -size * 0.42);
  ctx.lineTo(-size * 0.84, 0);
  ctx.lineTo(-size * 0.96, size * 0.42);
  ctx.lineTo(-size * 0.82, size * 0.44);
  ctx.lineTo(-size * 0.62, size * 0.14);
  ctx.lineTo(-size * 0.14, size * 0.16);
  ctx.lineTo(-size * 0.36, size * 0.84);
  ctx.lineTo(-size * 0.15, size * 0.88);
  ctx.lineTo(size * 0.2, size * 0.16);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function renderFlightMapFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  progressRaw: number,
  config: FlightMapConfig,
) {
  const fromCity =
    WORLD_CITIES.find((c) => c.code === config.fromCode) || WORLD_CITIES[0];
  const toCity =
    WORLD_CITIES.find((c) => c.code === config.toCode) || WORLD_CITIES[16];
  const palette = THEME_PALETTES[config.theme] || THEME_PALETTES.vintage_atlas;

  // Smooth flight timeline: 0..0.14 takeoff focus, 0.14..0.82 cruise, 0.82..1.0 arrive hold
  const tRaw = Math.max(0, Math.min(1, progressRaw));
  const flightT = easeInOutCubic(Math.max(0, Math.min(1, (tRaw - 0.08) / 0.78)));

  const fromMerc = projectMercator(fromCity.lng, fromCity.lat);
  const toMerc = projectMercator(toCity.lng, toCity.lat);

  // Sample great-circle arc points in Mercator space
  const arcSteps = 80;
  const arcPts: Array<{x: number; y: number}> = [];
  let minX = Math.min(fromMerc.x, toMerc.x);
  let maxX = Math.max(fromMerc.x, toMerc.x);
  let minY = Math.min(fromMerc.y, toMerc.y);
  let maxY = Math.max(fromMerc.y, toMerc.y);

  for (let i = 0; i <= arcSteps; i++) {
    const gc = interpolateGreatCircle(fromCity, toCity, i / arcSteps);
    const p = projectMercator(gc.lng, gc.lat);
    // Keep longitudinal wrap coherent with start point
    if (p.x - fromMerc.x > 0.5) p.x -= 1;
    if (fromMerc.x - p.x > 0.5) p.x += 1;
    arcPts.push(p);
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }

  const spanX = Math.max(0.06, maxX - minX);
  const spanY = Math.max(0.06, maxY - minY);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  const padFracX = 0.24;
  const padFracY = 0.34;
  const fitScale = Math.min(
    (w * (1 - padFracX * 2)) / spanX,
    (h * (1 - padFracY * 2)) / spanY,
  );
  const baseScale = Math.max(Math.min(w, h) * 1.15, Math.min(w * 6.5, fitScale));

  const curIdxFloat = flightT * arcSteps;
  const curIdx0 = Math.floor(curIdxFloat);
  const curIdx1 = Math.min(arcSteps, curIdx0 + 1);
  const frac = curIdxFloat - curIdx0;
  const planeMercX = arcPts[curIdx0].x + (arcPts[curIdx1].x - arcPts[curIdx0].x) * frac;
  const planeMercY = arcPts[curIdx0].y + (arcPts[curIdx1].y - arcPts[curIdx0].y) * frac;

  // Gentle camera zoom-in & follow during flight
  const zoomCurve = config.cameraFollow
    ? 1 + 0.14 * Math.sin(flightT * Math.PI)
    : 1;
  const scale = baseScale * zoomCurve;
  const camX = config.cameraFollow ? midX * 0.72 + planeMercX * 0.28 : midX;
  const camY = config.cameraFollow ? midY * 0.72 + planeMercY * 0.28 : midY;

  const toScreen = (mx: number, my: number) => ({
    x: w / 2 + (mx - camX) * scale,
    y: h / 2 + (my - camY) * scale,
  });

  // Ocean background with soft radial warmth/depth
  const oceanGrad = ctx.createRadialGradient(
    w * 0.5,
    h * 0.45,
    w * 0.08,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.85,
  );
  oceanGrad.addColorStop(0, palette.ocean);
  oceanGrad.addColorStop(1, palette.oceanOuter);
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle lat/lng graticule lines
  if (config.showGrid) {
    ctx.save();
    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = Math.max(1, w * 0.002);
    for (let lng = -180; lng <= 180; lng += 15) {
      const sx = toScreen(projectMercator(lng, 0).x, 0.5).x;
      if (sx < -20 || sx > w + 20) continue;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.stroke();
    }
    for (let lat = -60; lat <= 75; lat += 15) {
      const sy = toScreen(0.5, projectMercator(0, lat).y).y;
      if (sy < -20 || sy > h + 20) continue;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw world polygons across wrap offsets (-1, 0, +1) so any route stays seamless
  ctx.save();
  ctx.fillStyle = palette.land;
  ctx.strokeStyle = palette.landStroke;
  ctx.lineWidth = Math.max(1, w * 0.0025);
  ctx.lineJoin = 'round';
  for (const offset of [-1, 0, 1]) {
    for (const poly of WORLD_POLYGONS) {
      ctx.beginPath();
      poly.forEach(([lng, lat], i) => {
        const m = projectMercator(lng, lat);
        const s = toScreen(m.x + offset, m.y);
        if (i === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();

  // Faint preview arc for full route
  ctx.save();
  ctx.beginPath();
  arcPts.forEach((p, idx) => {
    const s = toScreen(p.x, p.y);
    if (idx === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  ctx.strokeStyle = `${config.routeColor}44`;
  ctx.lineWidth = Math.max(2, w * 0.005);
  ctx.setLineDash([Math.max(4, w * 0.012), Math.max(5, w * 0.012)]);
  ctx.stroke();
  ctx.restore();

  // Animated bright route arc drawn up to the plane
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= curIdx0; i++) {
    const s = toScreen(arcPts[i].x, arcPts[i].y);
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  }
  const planeScreen = toScreen(planeMercX, planeMercY);
  ctx.lineTo(planeScreen.x, planeScreen.y);
  ctx.strokeStyle = config.routeColor;
  ctx.lineWidth = Math.max(3, w * 0.0075);
  ctx.lineCap = 'round';
  ctx.shadowColor = `${config.routeColor}88`;
  ctx.shadowBlur = Math.max(8, w * 0.02);
  ctx.stroke();
  ctx.restore();

  // Draw pulsing city markers + clean non-overlapping pill labels
  const drawCityPin = (
    city: CityInfo,
    pt: {x: number; y: number},
    isDest: boolean,
    pulsePhase: number,
  ) => {
    const s = toScreen(pt.x, pt.y);
    const pinR = Math.max(5, w * 0.014);
    const arrived = isDest ? flightT > 0.94 : true;
    const pulse = (pulsePhase % 1);

    if (arrived) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(s.x, s.y, pinR + pulse * pinR * 2.6, 0, Math.PI * 2);
      ctx.strokeStyle = config.routeColor;
      ctx.globalAlpha = (1 - pulse) * 0.65;
      ctx.lineWidth = Math.max(1.5, w * 0.003);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(s.x, s.y, pinR, 0, Math.PI * 2);
    ctx.fillStyle = config.routeColor;
    ctx.fill();
    ctx.lineWidth = Math.max(2, w * 0.005);
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.restore();

    // City code pill label clamped strictly inside canvas
    const labelFontSize = Math.max(11, Math.round(w * 0.032));
    ctx.save();
    ctx.font = `700 ${labelFontSize}px "Outfit", system-ui, sans-serif`;
    const labelText = `${city.name} (${city.code})`;
    const tw = ctx.measureText(labelText).width;
    const pw = tw + labelFontSize * 1.1;
    const ph = labelFontSize * 1.75;
    const safePad = w * 0.05;
    const pyOffset = isDest ? -ph - pinR - 6 : pinR + 8;
    const lx = Math.max(safePad, Math.min(w - safePad - pw, s.x - pw / 2));
    const ly = Math.max(safePad, Math.min(h - safePad - ph, s.y + pyOffset));

    drawRoundedRect(ctx, lx, ly, pw, ph, ph / 2);
    ctx.fillStyle = palette.cardBg;
    ctx.fill();
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = palette.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, lx + pw / 2, ly + ph / 2 + 0.5);
    ctx.restore();
  };

  const firstPt = arcPts[0];
  const lastPt = arcPts[arcSteps];
  drawCityPin(fromCity, firstPt, false, tRaw * 2.5);
  drawCityPin(toCity, lastPt, true, tRaw * 2.5 + 0.45);

  // Tangent heading for airplane rotation
  const prevIdx = Math.max(0, curIdx0 - 1);
  const nextIdx = Math.min(arcSteps, curIdx1);
  const pPrev = toScreen(arcPts[prevIdx].x, arcPts[prevIdx].y);
  const pNext = toScreen(arcPts[nextIdx].x, arcPts[nextIdx].y);
  const angle = Math.atan2(pNext.y - pPrev.y, pNext.x - pPrev.x);
  const planeSize = Math.max(16, Math.round(w * 0.048));

  ctx.save();
  ctx.translate(planeScreen.x, planeScreen.y);
  ctx.rotate(angle);
  drawAirplaneIcon(ctx, planeSize, palette.planeColor, 'rgba(0,0,0,0.35)');
  ctx.restore();

  // Top title badge (optional custom title)
  if (config.titleText.trim()) {
    const titleFs = Math.max(14, Math.round(w * 0.042));
    ctx.save();
    ctx.font = `800 ${titleFs}px "Outfit", system-ui, sans-serif`;
    const txt = config.titleText.trim().slice(0, 32);
    const tw = Math.min(w * 0.82, ctx.measureText(txt).width);
    const bw = tw + titleFs * 1.4;
    const bh = titleFs * 1.9;
    const bx = (w - bw) / 2;
    const by = h * 0.06;
    drawRoundedRect(ctx, bx, by, bw, bh, bh / 2);
    ctx.fillStyle = palette.cardBg;
    ctx.fill();
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = palette.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, w / 2, by + bh / 2 + 1, w * 0.8);
    ctx.restore();
  }

  // Bottom route & live distance odometer card
  if (config.showDistance) {
    const totalKm = haversineDistanceKm(fromCity, toCity);
    const shownVal =
      config.unit === 'mi'
        ? Math.round(totalKm * 0.621371 * flightT)
        : Math.round(totalKm * flightT);
    const estHours = totalKm / 780;
    const hrs = Math.floor(estHours);
    const mins = Math.max(15, Math.round((estHours - hrs) * 60));

    const cw = Math.min(w * 0.86, Math.round(w * 0.78));
    const ch = Math.max(54, Math.round(w * 0.145));
    const cx = (w - cw) / 2;
    const cy = h - ch - h * 0.065;

    ctx.save();
    drawRoundedRect(ctx, cx, cy, cw, ch, Math.round(ch * 0.28));
    ctx.fillStyle = palette.cardBg;
    ctx.fill();
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const codeFs = Math.max(13, Math.round(ch * 0.34));
    const metaFs = Math.max(10, Math.round(ch * 0.21));
    ctx.fillStyle = palette.ink;
    ctx.font = `800 ${codeFs}px "Outfit", system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${fromCity.code}  →  ${toCity.code}`, cx + cw * 0.07, cy + ch * 0.38);

    ctx.fillStyle = palette.mutedInk;
    ctx.font = `600 ${metaFs}px "JetBrains Mono", monospace`;
    ctx.fillText(`~${hrs > 0 ? `${hrs}h ` : ''}${mins}m flight`, cx + cw * 0.07, cy + ch * 0.72);

    ctx.fillStyle = config.routeColor;
    ctx.font = `800 ${codeFs}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(`${shownVal.toLocaleString()} ${config.unit}`, cx + cw * 0.93, cy + ch * 0.54);
    ctx.restore();
  }

  // Soft edge vignette
  const vig = ctx.createRadialGradient(
    w / 2,
    h / 2,
    Math.min(w, h) * 0.36,
    w / 2,
    h / 2,
    Math.max(w, h) * 0.76,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, palette.vignette);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}
