import {FFmpeg} from '@ffmpeg/ffmpeg';
import {fetchFile, toBlobURL} from '@ffmpeg/util';
import {ensureGoogleFontLoaded, ensurePresetFontsLoaded} from '../data/googleFonts';
import {
  AspectRatio,
  AudioSettings,
  CaptionSegment,
  CaptionStyleConfig,
  ExportFps,
  ExportResolution,
  ScriptMode,
  StickerLayer,
  TimelineEffect,
  VideoClip,
} from '../types/editor';
import {getExportDimensions, renderEditorFrame} from '../utils/canvasRenderer';

export interface ExportProjectParams {
  projectTitle: string;
  aspectRatio: AspectRatio;
  scriptMode: ScriptMode;
  clips: VideoClip[];
  captions: CaptionSegment[];
  captionStyle: CaptionStyleConfig;
  effects: TimelineEffect[];
  stickers: StickerLayer[];
  audio: AudioSettings;
  duration: number;
  resolution: ExportResolution;
  fps: ExportFps;
  preferMp4: boolean;
  onProgress: (pct: number, message: string, stage: 'rendering_frames' | 'transcoding_mp4') => void;
}

export interface ExportResult {
  url: string;
  filename: string;
  usedFallbackWebm: boolean;
}

let cachedFfmpeg: FFmpeg | null = null;
let activeFfmpegProgressHandler: ((pct: number) => void) | null = null;
let ffmpegProgressBound = false;

function clampProgressPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

function resetFFmpegInstance() {
  if (cachedFfmpeg) {
    try {
      cachedFfmpeg.terminate();
    } catch {
      // ignore
    }
  }
  cachedFfmpeg = null;
  activeFfmpegProgressHandler = null;
  ffmpegProgressBound = false;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out.`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function getLoadedFFmpeg(): Promise<FFmpeg> {
  if (!cachedFfmpeg) {
    cachedFfmpeg = new FFmpeg();
  }
  if (!ffmpegProgressBound) {
    cachedFfmpeg.on('progress', ({progress}) => {
      if (!activeFfmpegProgressHandler) return;
      // MediaRecorder WebM blobs often omit duration metadata, causing FFmpeg
      // to emit negative, NaN, or huge (>1) progress ratios. Guard strictly.
      if (!Number.isFinite(progress) || progress < 0) return;
      const ratio = Math.min(1, Math.max(0, progress > 1 ? 0 : progress));
      const mapped = clampProgressPct(Math.min(99, 78 + Math.round(ratio * 21)));
      activeFfmpegProgressHandler(mapped);
    });
    ffmpegProgressBound = true;
  }
  if (cachedFfmpeg.loaded) return cachedFfmpeg;
  const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
  const loadPromise = (async () => {
    const [coreURL, wasmURL] = await Promise.all([
      toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
      toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
    ]);
    await cachedFfmpeg!.load({coreURL, wasmURL});
  })();
  await withTimeout(loadPromise, 20_000, 'FFmpeg.wasm load');
  return cachedFfmpeg;
}

export async function exportProjectVideo(
  params: ExportProjectParams,
): Promise<ExportResult> {
  const {
    projectTitle,
    aspectRatio,
    scriptMode,
    clips,
    captions,
    captionStyle,
    effects,
    stickers,
    audio,
    duration,
    resolution,
    fps,
    preferMp4,
    onProgress,
  } = params;

  await Promise.all([
    ensureGoogleFontLoaded(captionStyle.fontFamily),
    ensurePresetFontsLoaded(),
  ]);

  const {width, height} = getExportDimensions(aspectRatio, resolution);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize export canvas context.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const safeDuration =
    Number.isFinite(duration) && duration > 0 ? duration : 1;
  const safeOnProgress: ExportProjectParams['onProgress'] = (pct, message, stage) => {
    onProgress(clampProgressPct(pct), message, stage);
  };

  safeOnProgress(3, 'Preparing video & audio streams...', 'rendering_frames');

  // Preload media elements for export
  const mediaElements = new Map<string, HTMLVideoElement | HTMLImageElement>();
  const videoElements: HTMLVideoElement[] = [];

  for (const clip of clips) {
    if (
      clip.mediaKind === 'solid' ||
      !clip.sourceUrl ||
      clip.sourceUrl.startsWith('procedural://')
    ) {
      continue;
    }
    if (clip.mediaKind === 'image') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 4000);
        img.onload = () => {
          clearTimeout(timer);
          resolve();
        };
        img.onerror = () => {
          clearTimeout(timer);
          resolve();
        };
        img.src = clip.sourceUrl;
      });
      mediaElements.set(clip.id, img);
    } else {
      const vid = document.createElement('video');
      vid.crossOrigin = 'anonymous';
      vid.preload = 'auto';
      vid.playsInline = true;
      vid.muted = true; // We route audio separately if present
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 5000);
        vid.onloadeddata = () => {
          clearTimeout(timer);
          resolve();
        };
        vid.onerror = () => {
          clearTimeout(timer);
          resolve();
        };
        vid.src = clip.sourceUrl;
      });
      mediaElements.set(clip.id, vid);
      videoElements.push(vid);
    }
  }

  // Mix Audio (Original Clip Audio + BGM + Voice Enhance + Fades) via AudioContext
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  const audioCtx = new AudioCtx();
  await audioCtx.resume().catch(() => {});

  const dest = audioCtx.createMediaStreamDestination();
  const bgmGain = audioCtx.createGain();
  const origGain = audioCtx.createGain();
  origGain.gain.setValueAtTime(Math.max(0, audio.originalVolume), audioCtx.currentTime);

  // Optional Voice Enhancement chain (high-pass 90Hz + dynamics compressor)
  const highpass = audioCtx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = audio.voiceEnhance ? 90 : 20;

  const compressor = audioCtx.createDynamicsCompressor();
  compressor.threshold.value = audio.voiceEnhance ? -20 : 0;
  compressor.ratio.value = audio.voiceEnhance ? 4 : 1;

  origGain.connect(highpass);
  highpass.connect(compressor);
  compressor.connect(dest);
  bgmGain.connect(dest);

  // Decode original clip audio buffers so exported MP4/WebM keeps original audio in sample-accurate sync
  const decodedClipBuffers: Array<{
    clip: VideoClip;
    buffer: AudioBuffer;
  }> = [];
  for (const clip of clips) {
    if (
      clip.muted ||
      clip.volume <= 0 ||
      clip.mediaKind === 'image' ||
      clip.mediaKind === 'solid' ||
      clip.sourceUrl.startsWith('procedural://')
    ) {
      continue;
    }
    try {
      const res = await fetch(clip.sourceUrl);
      const buf = await res.arrayBuffer();
      const decoded = await audioCtx.decodeAudioData(buf);
      decodedClipBuffers.push({clip, buffer: decoded});
    } catch {
      // Clip has no audio track or unsupported codec
    }
  }

  let decodedBgmBuffer: AudioBuffer | null = null;
  if (audio.bgmUrl) {
    try {
      const res = await fetch(audio.bgmUrl);
      const buf = await res.arrayBuffer();
      decodedBgmBuffer = await audioCtx.decodeAudioData(buf);
    } catch {
      decodedBgmBuffer = null;
    }
  }

  // Unified sample-accurate schedule start (60ms lookahead so video/canvas/audio lock cleanly)
  const audioStartCtxTime = audioCtx.currentTime + 0.06;
  const activeAudioSources: AudioBufferSourceNode[] = [];

  for (const {clip, buffer} of decodedClipBuffers) {
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = Math.max(0.25, clip.playbackRate);
    const clipGain = audioCtx.createGain();
    clipGain.gain.setValueAtTime(Math.max(0, clip.volume), audioStartCtxTime);
    src.connect(clipGain);
    clipGain.connect(origGain);

    const trimStart = Math.max(0, Math.min(buffer.duration, clip.trimStart));
    const trimSpan = Math.max(0.05, Math.min(buffer.duration - trimStart, clip.trimEnd - trimStart));
    src.start(audioStartCtxTime + Math.max(0, clip.timelineStart), trimStart, trimSpan);
    activeAudioSources.push(src);
  }

  if (decodedBgmBuffer) {
    const bgmSource = audioCtx.createBufferSource();
    bgmSource.buffer = decodedBgmBuffer;
    bgmSource.loop = true;
    bgmSource.connect(bgmGain);

    const targetVol = Math.max(0.0001, audio.bgmVolume);
    if (audio.fadeInSec > 0) {
      bgmGain.gain.setValueAtTime(0.0001, audioStartCtxTime);
      bgmGain.gain.linearRampToValueAtTime(targetVol, audioStartCtxTime + audio.fadeInSec);
    } else {
      bgmGain.gain.setValueAtTime(targetVol, audioStartCtxTime);
    }
    if (audio.fadeOutSec > 0 && safeDuration > audio.fadeOutSec) {
      bgmGain.gain.setValueAtTime(
        targetVol,
        audioStartCtxTime + Math.max(0, safeDuration - audio.fadeOutSec),
      );
      bgmGain.gain.linearRampToValueAtTime(0.0001, audioStartCtxTime + safeDuration);
    }
    bgmSource.start(audioStartCtxTime);
    activeAudioSources.push(bgmSource);
  }

  // Capture Canvas + Mixed Audio Stream
  const canvasStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  // Prefer native MediaRecorder MP4 when the browser supports it (skips slow FFmpeg.wasm completely).
  // Otherwise prefer VP8 WebM so single-threaded FFmpeg.wasm decodes dramatically faster than VP9.
  const nativeMp4Mime =
    preferMp4 && typeof MediaRecorder.isTypeSupported === 'function'
      ? ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'].find((t) =>
          MediaRecorder.isTypeSupported(t),
        )
      : undefined;

  const isNativeMp4 = Boolean(nativeMp4Mime);
  const mimeType =
    nativeMp4Mime ??
    (MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
      ? 'video/webm;codecs=vp8,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm');

  // High bitrate (9 Mbps for 1080p @ 30fps) preserves razor-sharp kinetic typography edges
  const bitrate = resolution === '1080p' ? 9_000_000 : 4_500_000;

  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: bitrate,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  for (const clip of clips) {
    const el = mediaElements.get(clip.id);
    if (el instanceof HTMLVideoElement) {
      el.currentTime = clip.trimStart;
      el.playbackRate = Math.max(0.25, clip.playbackRate);
    }
  }

  // Pre-warm typography glyphs, bokeh sprites & vignette cache before recording starts
  renderEditorFrame({
    ctx,
    width,
    height,
    time: 0,
    timeMs: 0,
    aspectRatio,
    scriptMode,
    clips,
    captions,
    captionStyle,
    effects,
    stickers,
    beatMarkers: audio.beatMarkers,
    mediaElements,
    isExport: true,
  });

  let videosStarted = false;

  const webmBlob = await new Promise<Blob>((resolve) => {
    let settled = false;
    let stopFallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (stopFallbackTimer) clearTimeout(stopFallbackTimer);
      resolve(new Blob(chunks, {type: isNativeMp4 ? 'video/mp4' : 'video/webm'}));
    };

    recorder.onstop = finish;

    recorder.start(100);
    const startPerf = performance.now();
    const totalMs = Math.max(500, Math.round(safeDuration * 1000));
    const frameIntervalMs = 1000 / Math.max(15, fps);
    let lastDrawnMs = -frameIntervalMs;
    let lastReportedPct = -1;

    const drawLoop = () => {
      // Lock export clock strictly to AudioContext hardware clock when running (single source of truth)
      const audioElapsedSec =
        audioCtx.state === 'running'
          ? Math.max(0, audioCtx.currentTime - audioStartCtxTime)
          : Math.max(0, (performance.now() - startPerf) / 1000);
      const exactMs = Math.min(totalMs, Math.round(audioElapsedSec * 1000));
      const clampedSec = exactMs / 1000;

      if (!videosStarted && audioCtx.currentTime >= audioStartCtxTime - 0.01) {
        videosStarted = true;
        for (const vid of videoElements) {
          vid.play().catch(() => {});
        }
      }

      const shouldDrawFrame =
        lastDrawnMs < 0 || exactMs >= totalMs || exactMs - lastDrawnMs >= frameIntervalMs * 0.85;

      if (shouldDrawFrame) {
        lastDrawnMs = exactMs;

        // Keep any active <video> background synced within 45ms of hardware audio clock
        for (const clip of clips) {
          const el = mediaElements.get(clip.id);
          if (el instanceof HTMLVideoElement && el.readyState >= 2) {
            const expectedClipTime = Math.max(
              clip.trimStart,
              Math.min(
                clip.trimEnd,
                (clampedSec - clip.timelineStart) * Math.max(0.25, clip.playbackRate) +
                  clip.trimStart,
              ),
            );
            if (Math.abs(el.currentTime - expectedClipTime) > 0.045) {
              try {
                el.currentTime = expectedClipTime;
              } catch {
                // ignore
              }
            }
          }
        }

        const rawRatio = totalMs > 0 ? exactMs / totalMs : 0;
        const pct = clampProgressPct(Math.min(72, Math.max(5, Math.round(rawRatio * 72))));
        if (pct !== lastReportedPct) {
          lastReportedPct = pct;
          safeOnProgress(
            pct,
            `Compositing ${resolution.toUpperCase()} @ ${fps}fps (${clampedSec.toFixed(1)}s / ${safeDuration.toFixed(1)}s)`,
            'rendering_frames',
          );
        }

        renderEditorFrame({
          ctx,
          width,
          height,
          time: clampedSec,
          timeMs: exactMs,
          aspectRatio,
          scriptMode,
          clips,
          captions,
          captionStyle,
          effects,
          stickers,
          beatMarkers: audio.beatMarkers,
          mediaElements,
          isExport: true,
        });
      }

      if (exactMs < totalMs) {
        requestAnimationFrame(drawLoop);
      } else {
        if (recorder.state !== 'inactive') {
          recorder.stop();
          stopFallbackTimer = setTimeout(finish, 2500);
        } else {
          finish();
        }
      }
    };

    drawLoop();
  });

  for (const vid of videoElements) {
    vid.pause();
  }
  for (const src of activeAudioSources) {
    try {
      src.stop();
    } catch {
      // ignore
    }
  }
  await audioCtx.close().catch(() => {});

  const safeTitle =
    projectTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'kinecutter_reel';

  if (isNativeMp4) {
    safeOnProgress(100, 'MP4 render complete!', 'transcoding_mp4');
    return {
      url: URL.createObjectURL(webmBlob),
      filename: `${safeTitle}_${resolution}_${fps}fps.mp4`,
      usedFallbackWebm: false,
    };
  }

  if (!preferMp4) {
    safeOnProgress(100, 'WebM export ready!', 'transcoding_mp4');
    return {
      url: URL.createObjectURL(webmBlob),
      filename: `${safeTitle}_${resolution}_${fps}fps.webm`,
      usedFallbackWebm: false,
    };
  }

  // Transcode WebM -> MP4 via FFmpeg.wasm with stall watchdog so export never freezes at 86%
  let ffmpeg: FFmpeg | null = null;
  let maxTranscodePct = 78;
  let lastProgressAt = Date.now();
  let stallInterval: ReturnType<typeof setInterval> | null = null;
  let totalTimeout: ReturnType<typeof setTimeout> | null = null;
  let aborted = false;

  try {
    safeOnProgress(76, 'Loading FFmpeg.wasm MP4 encoder...', 'transcoding_mp4');
    ffmpeg = await getLoadedFFmpeg();
    lastProgressAt = Date.now();
    activeFfmpegProgressHandler = (mapped) => {
      if (aborted) return;
      if (mapped > maxTranscodePct) {
        maxTranscodePct = mapped;
        lastProgressAt = Date.now();
        safeOnProgress(mapped, 'Converting to universal MP4...', 'transcoding_mp4');
      }
    };

    await withTimeout(
      ffmpeg.writeFile('input.webm', await fetchFile(webmBlob)),
      15_000,
      'FFmpeg file write',
    );
    safeOnProgress(80, 'Converting to universal MP4...', 'transcoding_mp4');

    const maxTotalMs = Math.min(55_000, Math.max(25_000, Math.round(safeDuration * 2800)));
    const execWithWatchdog = new Promise<number>((resolve, reject) => {
      stallInterval = setInterval(() => {
        if (Date.now() - lastProgressAt > 12_000) {
          aborted = true;
          reject(new Error('FFmpeg MP4 conversion stalled; falling back to WebM.'));
        }
      }, 1000);
      totalTimeout = setTimeout(() => {
        aborted = true;
        reject(new Error('FFmpeg MP4 conversion timed out; falling back to WebM.'));
      }, maxTotalMs);

      const ffmpegTargetKbps = resolution === '1080p' ? '9000k' : '4500k';
      const ffmpegMinKbps = resolution === '1080p' ? '8000k' : '4000k';
      const ffmpegMaxKbps = resolution === '1080p' ? '10000k' : '5000k';

      ffmpeg!
        .exec([
          '-i',
          'input.webm',
          '-threads',
          '1',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-tune',
          'zerolatency',
          '-b:v',
          ffmpegTargetKbps,
          '-minrate',
          ffmpegMinKbps,
          '-maxrate',
          ffmpegMaxKbps,
          '-bufsize',
          '18000k',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-movflags',
          '+faststart',
          '-y',
          'output.mp4',
        ])
        .then(resolve, reject);
    });

    const exitCode = await execWithWatchdog;
    if (exitCode !== 0) {
      throw new Error(`FFmpeg exited with code ${exitCode}.`);
    }

    const data = await withTimeout(
      ffmpeg.readFile('output.mp4'),
      10_000,
      'FFmpeg file read',
    );
    const mp4Bytes =
      data instanceof Uint8Array
        ? new Uint8Array(data)
        : new TextEncoder().encode(String(data));
    if (mp4Bytes.byteLength === 0) {
      throw new Error('Empty MP4 output produced.');
    }
    const mp4Blob = new Blob([mp4Bytes], {type: 'video/mp4'});
    safeOnProgress(100, 'MP4 render complete!', 'transcoding_mp4');
    return {
      url: URL.createObjectURL(mp4Blob),
      filename: `${safeTitle}_${resolution}_${fps}fps.mp4`,
      usedFallbackWebm: false,
    };
  } catch {
    // Terminate stalled/failed worker so subsequent exports start clean,
    // and deliver the recorded high-quality WebM immediately at 100%.
    resetFFmpegInstance();
    safeOnProgress(
      100,
      'Saved high-quality WebM (MP4 encoder timed out — download ready)',
      'transcoding_mp4',
    );
    return {
      url: URL.createObjectURL(webmBlob),
      filename: `${safeTitle}_${resolution}_${fps}fps.webm`,
      usedFallbackWebm: true,
    };
  } finally {
    if (stallInterval) clearInterval(stallInterval);
    if (totalTimeout) clearTimeout(totalTimeout);
    activeFfmpegProgressHandler = null;
    if (!aborted && ffmpeg && cachedFfmpeg === ffmpeg) {
      await ffmpeg.deleteFile('input.webm').catch(() => {});
      await ffmpeg.deleteFile('output.mp4').catch(() => {});
    }
  }
}
