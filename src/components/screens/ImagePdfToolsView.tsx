import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  FileImage,
  FileText,
  ImagePlus,
  Loader2,
  RotateCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {PDFDocument, PageSizes} from 'pdf-lib';

type ImagePdfTab = 'image_compress' | 'images_to_pdf';
type TargetImageFormat = 'image/jpeg' | 'image/png' | 'image/webp';
type PdfPagePreset = 'fit' | 'a4_portrait' | 'a4_landscape' | 'letter';
type PdfMarginPreset = 'none' | 'small' | 'normal';

interface LoadedSourceImage {
  file: File;
  objectUrl: string;
  width: number;
  height: number;
}

interface ConvertedImageResult {
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

interface PdfImageItem {
  id: string;
  file: File;
  objectUrl: string;
  width: number;
  height: number;
  rotationDeg: 0 | 90 | 180 | 270;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatExtension(mime: TargetImageFormat): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

function stripExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode selected image file.'));
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: TargetImageFormat,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(`Browser could not encode ${formatExtension(mime).toUpperCase()} image.`));
          return;
        }
        resolve(blob);
      },
      mime,
      mime === 'image/png' ? undefined : quality,
    );
  });
}

export const ImagePdfToolsView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ImagePdfTab>('image_compress');

  // --- Tab 1: Image Converter & Compressor ---
  const singleFileInputRef = useRef<HTMLInputElement>(null);
  const [sourceImage, setSourceImage] = useState<LoadedSourceImage | null>(null);
  const [targetFormat, setTargetFormat] = useState<TargetImageFormat>('image/webp');
  const [qualityPct, setQualityPct] = useState<number>(82);
  const [scalePct, setScalePct] = useState<number>(100);
  const [jpgFillBg, setJpgFillBg] = useState<'#ffffff' | '#000000'>('#ffffff');
  const [convertingImg, setConvertingImg] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const [convertedResult, setConvertedResult] =
    useState<ConvertedImageResult | null>(null);

  const sourceUrlRef = useRef<string | null>(null);
  const convertedUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
      if (convertedUrlRef.current) URL.revokeObjectURL(convertedUrlRef.current);
    };
  }, []);

  const handleSingleImageFile = useCallback(async (file: File) => {
    setImgError(null);
    const nextUrl = URL.createObjectURL(file);
    try {
      const img = await loadHtmlImage(nextUrl);
      if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
      sourceUrlRef.current = nextUrl;
      setSourceImage({
        file,
        objectUrl: nextUrl,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
      });
    } catch (err) {
      URL.revokeObjectURL(nextUrl);
      setImgError(err instanceof Error ? err.message : 'Failed to load image.');
    }
  }, []);

  // Re-encode automatically in browser memory whenever settings change
  useEffect(() => {
    if (!sourceImage) return;
    let cancelled = false;
    setConvertingImg(true);
    setImgError(null);

    const timer = window.setTimeout(async () => {
      try {
        const img = await loadHtmlImage(sourceImage.objectUrl);
        if (cancelled) return;

        const outWidth = Math.max(
          1,
          Math.round((sourceImage.width * scalePct) / 100),
        );
        const outHeight = Math.max(
          1,
          Math.round((sourceImage.height * scalePct) / 100),
        );

        const canvas = document.createElement('canvas');
        canvas.width = outWidth;
        canvas.height = outHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D context unavailable.');

        if (targetFormat === 'image/jpeg') {
          ctx.fillStyle = jpgFillBg;
          ctx.fillRect(0, 0, outWidth, outHeight);
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, outWidth, outHeight);

        const blob = await canvasToBlob(canvas, targetFormat, qualityPct / 100);
        if (cancelled) return;

        const url = URL.createObjectURL(blob);
        if (convertedUrlRef.current) URL.revokeObjectURL(convertedUrlRef.current);
        convertedUrlRef.current = url;

        setConvertedResult({
          blob,
          url,
          width: outWidth,
          height: outHeight,
        });
      } catch (err) {
        if (!cancelled) {
          setImgError(err instanceof Error ? err.message : 'Image conversion failed.');
        }
      } finally {
        if (!cancelled) setConvertingImg(false);
      }
    }, 100);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sourceImage, targetFormat, qualityPct, scalePct, jpgFillBg]);

  const savingsInfo = React.useMemo(() => {
    if (!sourceImage || !convertedResult) return null;
    const orig = sourceImage.file.size;
    const next = convertedResult.blob.size;
    const diffPct = Math.round(((orig - next) / Math.max(1, orig)) * 100);
    return {orig, next, diffPct};
  }, [sourceImage, convertedResult]);

  // --- Tab 2: Images to PDF Converter ---
  const pdfFilesInputRef = useRef<HTMLInputElement>(null);
  const [pdfItems, setPdfItems] = useState<PdfImageItem[]>([]);
  const [pdfPagePreset, setPdfPagePreset] = useState<PdfPagePreset>('a4_portrait');
  const [pdfMarginPreset, setPdfMarginPreset] = useState<PdfMarginPreset>('small');
  const [pdfQualityPct, setPdfQualityPct] = useState<number>(85);
  const [pdfFileName, setPdfFileName] = useState<string>('kinecutter-images');
  const [buildingPdf, setBuildingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [generatedPdf, setGeneratedPdf] = useState<{
    url: string;
    sizeBytes: number;
    pageCount: number;
    filename: string;
  } | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const pdfItemsRef = useRef<PdfImageItem[]>([]);
  const generatedPdfUrlRef = useRef<string | null>(null);

  useEffect(() => {
    pdfItemsRef.current = pdfItems;
  }, [pdfItems]);

  useEffect(() => {
    return () => {
      for (const item of pdfItemsRef.current) {
        URL.revokeObjectURL(item.objectUrl);
      }
      if (generatedPdfUrlRef.current) {
        URL.revokeObjectURL(generatedPdfUrlRef.current);
      }
    };
  }, []);

  const appendPdfFiles = useCallback(async (fileList: FileList | File[]) => {
    setPdfError(null);
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      setPdfError('Please choose image files (JPG, PNG, or WebP).');
      return;
    }

    const loaded: PdfImageItem[] = [];
    for (const file of files) {
      const objectUrl = URL.createObjectURL(file);
      try {
        const img = await loadHtmlImage(objectUrl);
        loaded.push({
          id: `pdf_img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          file,
          objectUrl,
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
          rotationDeg: 0,
        });
      } catch {
        URL.revokeObjectURL(objectUrl);
      }
    }

    if (loaded.length === 0) {
      setPdfError('Could not decode any of the selected images.');
      return;
    }

    setPdfItems((prev) => [...prev, ...loaded]);
    if (generatedPdfUrlRef.current) {
      URL.revokeObjectURL(generatedPdfUrlRef.current);
      generatedPdfUrlRef.current = null;
      setGeneratedPdf(null);
    }
  }, []);

  const movePdfItem = (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= pdfItems.length) return;
    setPdfItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      return copy;
    });
  };

  const rotatePdfItem = (index: number) => {
    setPdfItems((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {...item, rotationDeg: ((item.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270}
          : item,
      ),
    );
  };

  const removePdfItem = (index: number) => {
    setPdfItems((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.objectUrl);
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const clearPdfItems = () => {
    for (const item of pdfItems) {
      URL.revokeObjectURL(item.objectUrl);
    }
    setPdfItems([]);
    if (generatedPdfUrlRef.current) {
      URL.revokeObjectURL(generatedPdfUrlRef.current);
      generatedPdfUrlRef.current = null;
    }
    setGeneratedPdf(null);
    setPdfError(null);
  };

  const handleBuildPdf = async () => {
    if (pdfItems.length === 0 || buildingPdf) return;
    setBuildingPdf(true);
    setPdfError(null);

    try {
      const pdfDoc = await PDFDocument.create();
      const marginPt =
        pdfMarginPreset === 'none' ? 0 : pdfMarginPreset === 'small' ? 24 : 48;

      for (const item of pdfItems) {
        const img = await loadHtmlImage(item.objectUrl);
        const swapped = item.rotationDeg === 90 || item.rotationDeg === 270;
        const rawW = swapped ? item.height : item.width;
        const rawH = swapped ? item.width : item.height;

        // Clamp absurdly huge 12K photos cleanly down to 2800px max edge for reliable browser RAM
        const maxEdge = 2800;
        const downScale = Math.min(1, maxEdge / Math.max(1, rawW, rawH));
        const canvasW = Math.max(1, Math.round(rawW * downScale));
        const canvasH = Math.max(1, Math.round(rawH * downScale));

        const canvas = document.createElement('canvas');
        canvas.width = canvasW;
        canvas.height = canvasH;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D context unavailable while preparing PDF.');

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvasW, canvasH);
        ctx.save();
        ctx.translate(canvasW / 2, canvasH / 2);
        ctx.rotate((item.rotationDeg * Math.PI) / 180);
        const drawW = swapped ? canvasH : canvasW;
        const drawH = swapped ? canvasW : canvasH;
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();

        const usePng = pdfQualityPct >= 99;
        const blob = await canvasToBlob(
          canvas,
          usePng ? 'image/png' : 'image/jpeg',
          pdfQualityPct / 100,
        );
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const embedded = usePng
          ? await pdfDoc.embedPng(bytes)
          : await pdfDoc.embedJpg(bytes);

        let pageW: number;
        let pageH: number;
        if (pdfPagePreset === 'fit') {
          pageW = embedded.width + marginPt * 2;
          pageH = embedded.height + marginPt * 2;
        } else if (pdfPagePreset === 'a4_portrait') {
          [pageW, pageH] = PageSizes.A4;
        } else if (pdfPagePreset === 'a4_landscape') {
          pageW = PageSizes.A4[1];
          pageH = PageSizes.A4[0];
        } else {
          [pageW, pageH] = PageSizes.Letter;
        }

        const page = pdfDoc.addPage([pageW, pageH]);
        const availW = Math.max(10, pageW - marginPt * 2);
        const availH = Math.max(10, pageH - marginPt * 2);
        const fitScale = Math.min(availW / embedded.width, availH / embedded.height);
        const renderW = embedded.width * fitScale;
        const renderH = embedded.height * fitScale;
        const x = (pageW - renderW) / 2;
        const y = (pageH - renderH) / 2;

        page.drawImage(embedded, {
          x,
          y,
          width: renderW,
          height: renderH,
        });
      }

      const pdfBytes = await pdfDoc.save();
      const safeBytes = new Uint8Array(pdfBytes.byteLength);
      safeBytes.set(pdfBytes);
      const pdfBlob = new Blob([safeBytes], {type: 'application/pdf'});
      const url = URL.createObjectURL(pdfBlob);

      if (generatedPdfUrlRef.current) URL.revokeObjectURL(generatedPdfUrlRef.current);
      generatedPdfUrlRef.current = url;

      const cleanBase =
        pdfFileName.trim().replace(/[^a-zA-Z0-9._-]+/g, '-') || 'kinecutter-images';
      const downloadName = cleanBase.toLowerCase().endsWith('.pdf')
        ? cleanBase
        : `${cleanBase}.pdf`;

      setGeneratedPdf({
        url,
        sizeBytes: pdfBlob.size,
        pageCount: pdfItems.length,
        filename: downloadName,
      });

      const a = document.createElement('a');
      a.href = url;
      a.download = downloadName;
      a.click();
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Failed to create PDF.');
    } finally {
      setBuildingPdf(false);
    }
  };

  return (
    <div className="space-y-5 text-sm">
      {/* Segmented Tool Switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F3F4F6]">
        <button
          type="button"
          onClick={() => setActiveTab('image_compress')}
          className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 whitespace-nowrap ${
            activeTab === 'image_compress'
              ? 'bg-white text-[#0F172A] border border-[#E5E7EB]'
              : 'text-[#6B7280] hover:text-[#0F172A]'
          }`}
        >
          <FileImage className="w-4 h-4 shrink-0" />
          <span>Convert &amp; Compress</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('images_to_pdf')}
          className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 whitespace-nowrap ${
            activeTab === 'images_to_pdf'
              ? 'bg-white text-[#0F172A] border border-[#E5E7EB]'
              : 'text-[#6B7280] hover:text-[#0F172A]'
          }`}
        >
          <FileText className="w-4 h-4 shrink-0" />
          <span>Images to PDF</span>
        </button>
      </div>

      {/* Quiet Privacy Line (zero pills, zero server upload) */}
      <div className="flex items-center justify-between text-xs text-[#6B7280] border-b border-[#E5E7EB] pb-3">
        <span>100% browser processing · Zero server upload</span>
        {activeTab === 'images_to_pdf' && pdfItems.length > 0 && (
          <span className="font-mono tabular-nums text-[#374151]">
            {pdfItems.length} {pdfItems.length === 1 ? 'page' : 'pages'}
          </span>
        )}
      </div>

      {/* TAB 1: IMAGE CONVERTER & COMPRESSOR */}
      {activeTab === 'image_compress' && (
        <div className="space-y-5">
          <input
            ref={singleFileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleSingleImageFile(file);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file && file.type.startsWith('image/')) {
                handleSingleImageFile(file);
              }
            }}
          >
            <button
              type="button"
              onClick={() => singleFileInputRef.current?.click()}
              className="w-full py-9 px-6 rounded-2xl border border-dashed border-[#D1D5DB] bg-[#F9FAFB] hover:border-[#7C3AED] hover:bg-[#F5F3FF]/40 flex flex-col items-center gap-2 transition-colors duration-150"
            >
              <Upload className="w-6 h-6 text-[#7C3AED]" />
              <span className="font-display font-semibold text-base text-[#0F172A]">
                {sourceImage ? 'Choose another image' : 'Choose an image'}
              </span>
              <span className="text-xs text-[#6B7280]">
                {sourceImage
                  ? `${sourceImage.file.name} · ${sourceImage.width}×${sourceImage.height}`
                  : 'JPG, PNG, or WebP'}
              </span>
            </button>
          </div>

          {imgError && (
            <p className="text-xs text-rose-700 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">
              {imgError}
            </p>
          )}

          {sourceImage && (
            <div className="space-y-5">
              {/* Target Format Selector */}
              <div className="space-y-2">
                <span className="text-xs font-medium text-[#374151] block">
                  Output Format
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F3F4F6]">
                  {(
                    [
                      {mime: 'image/jpeg', label: 'JPG'},
                      {mime: 'image/png', label: 'PNG'},
                      {mime: 'image/webp', label: 'WebP'},
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.mime}
                      type="button"
                      onClick={() => setTargetFormat(opt.mime)}
                      className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors duration-150 ${
                        targetFormat === opt.mime
                          ? 'bg-white text-[#0F172A] border border-[#E5E7EB]'
                          : 'text-[#6B7280] hover:text-[#0F172A]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quality & Resolution Sliders */}
              <div className="space-y-4 pt-1">
                {targetFormat !== 'image/png' ? (
                  <label className="block space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#374151]">
                        Compression Quality
                      </span>
                      <span className="font-mono tabular-nums text-[#6B7280]">
                        {qualityPct}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      step={1}
                      value={qualityPct}
                      onChange={(e) => setQualityPct(Number(e.target.value))}
                      className="w-full"
                    />
                  </label>
                ) : (
                  <p className="text-xs text-[#6B7280]">
                    PNG uses lossless encoding. Use Resize Scale below to shrink file size.
                  </p>
                )}

                <label className="block space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#374151]">
                      Resize Scale
                    </span>
                    <span className="font-mono tabular-nums text-[#6B7280]">
                      {scalePct}% ({Math.max(1, Math.round((sourceImage.width * scalePct) / 100))}×
                      {Math.max(1, Math.round((sourceImage.height * scalePct) / 100))})
                    </span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    step={5}
                    value={scalePct}
                    onChange={(e) => setScalePct(Number(e.target.value))}
                    className="w-full"
                  />
                </label>

                {targetFormat === 'image/jpeg' && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-[#374151]">
                      Transparent Background Fill
                    </span>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F3F4F6]">
                      <button
                        type="button"
                        onClick={() => setJpgFillBg('#ffffff')}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                          jpgFillBg === '#ffffff'
                            ? 'bg-white text-[#0F172A] border border-[#E5E7EB]'
                            : 'text-[#6B7280]'
                        }`}
                      >
                        White
                      </button>
                      <button
                        type="button"
                        onClick={() => setJpgFillBg('#000000')}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                          jpgFillBg === '#000000'
                            ? 'bg-white text-[#0F172A] border border-[#E5E7EB]'
                            : 'text-[#6B7280]'
                        }`}
                      >
                        Black
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Preview & Size Diff */}
              <div className="rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 space-y-3">
                <div className="flex items-center justify-center min-h-[160px] max-h-[260px] overflow-hidden rounded-xl bg-white border border-[#E5E7EB]">
                  {convertedResult ? (
                    <img
                      src={convertedResult.url}
                      alt="Converted preview"
                      className="max-h-[250px] max-w-full object-contain"
                    />
                  ) : (
                    <Loader2 className="w-5 h-5 animate-spin text-[#7C3AED]" />
                  )}
                </div>

                {savingsInfo && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#374151]">
                    <span className="font-mono tabular-nums">
                      {formatBytes(savingsInfo.orig)} →{' '}
                      <strong className="text-[#0F172A]">
                        {formatBytes(savingsInfo.next)}
                      </strong>
                    </span>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        savingsInfo.diffPct > 0
                          ? 'text-emerald-700'
                          : 'text-[#6B7280]'
                      }`}
                    >
                      {savingsInfo.diffPct > 0
                        ? `${savingsInfo.diffPct}% smaller`
                        : savingsInfo.diffPct === 0
                          ? 'Same size'
                          : `${Math.abs(savingsInfo.diffPct)}% larger`}
                    </span>
                  </div>
                )}
              </div>

              {/* Download Action */}
              {convertedResult && (
                <a
                  href={convertedResult.url}
                  download={`${stripExtension(sourceImage.file.name)}.${formatExtension(targetFormat)}`}
                  className="w-full h-12 rounded-xl tf-gradient-bg text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 transition-opacity duration-150"
                >
                  {convertingImg ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    Download {formatExtension(targetFormat).toUpperCase()} ({formatBytes(convertedResult.blob.size)})
                  </span>
                </a>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: IMAGES TO PDF CONVERTER */}
      {activeTab === 'images_to_pdf' && (
        <div className="space-y-5">
          <input
            ref={pdfFilesInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            multiple
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                appendPdfFiles(e.target.files);
              }
              e.target.value = '';
            }}
            className="hidden"
          />

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                appendPdfFiles(e.dataTransfer.files);
              }
            }}
          >
            <button
              type="button"
              onClick={() => pdfFilesInputRef.current?.click()}
              className="w-full py-8 px-6 rounded-2xl border border-dashed border-[#D1D5DB] bg-[#F9FAFB] hover:border-[#7C3AED] hover:bg-[#F5F3FF]/40 flex flex-col items-center gap-2 transition-colors duration-150"
            >
              <ImagePlus className="w-6 h-6 text-[#7C3AED]" />
              <span className="font-display font-semibold text-base text-[#0F172A]">
                {pdfItems.length > 0 ? 'Add more images' : 'Select multiple images'}
              </span>
              <span className="text-xs text-[#6B7280]">
                JPG, PNG, or WebP · Reorder pages below
              </span>
            </button>
          </div>

          {pdfError && (
            <p className="text-xs text-rose-700 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">
              {pdfError}
            </p>
          )}

          {pdfItems.length > 0 && (
            <div className="space-y-5">
              {/* Page Order List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#374151]">
                    Page Order ({pdfItems.length})
                  </span>
                  <button
                    type="button"
                    onClick={clearPdfItems}
                    className="text-xs font-medium text-rose-600 hover:underline py-1 px-2"
                  >
                    Clear All
                  </button>
                </div>

                <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                  {pdfItems.map((item, idx) => (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={() => setDragIndex(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIndex !== null && dragIndex !== idx) {
                          setPdfItems((prev) => {
                            const copy = [...prev];
                            const [moved] = copy.splice(dragIndex, 1);
                            copy.splice(idx, 0, moved);
                            return copy;
                          });
                        }
                        setDragIndex(null);
                      }}
                      className="rounded-xl border border-[#E5E7EB] bg-white p-2.5 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="w-6 text-center font-mono tabular-nums text-xs font-semibold text-[#6B7280] shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <img
                          src={item.objectUrl}
                          alt={item.file.name}
                          style={{transform: `rotate(${item.rotationDeg}deg)`}}
                          className="w-11 h-11 rounded-lg object-cover border border-[#E5E7EB] shrink-0 transition-transform duration-150"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#0F172A] truncate">
                            {item.file.name}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-[#6B7280]">
                            {item.width}×{item.height} · {formatBytes(item.file.size)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => rotatePdfItem(idx)}
                          aria-label={`Rotate ${item.file.name}`}
                          title="Rotate 90°"
                          className="w-10 h-10 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] hover:bg-[#F3F4F6] text-[#374151] inline-flex items-center justify-center"
                        >
                          <RotateCw className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePdfItem(idx, -1)}
                          aria-label={`Move ${item.file.name} up`}
                          title="Move up"
                          className="w-10 h-10 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] hover:bg-[#F3F4F6] disabled:opacity-35 text-[#374151] inline-flex items-center justify-center"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === pdfItems.length - 1}
                          onClick={() => movePdfItem(idx, 1)}
                          aria-label={`Move ${item.file.name} down`}
                          title="Move down"
                          className="w-10 h-10 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] hover:bg-[#F3F4F6] disabled:opacity-35 text-[#374151] inline-flex items-center justify-center"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removePdfItem(idx)}
                          aria-label={`Remove ${item.file.name}`}
                          title="Remove"
                          className="w-10 h-10 rounded-lg text-rose-600 hover:bg-rose-500/10 inline-flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* PDF Settings */}
              <div className="pt-4 border-t border-[#E5E7EB] space-y-4">
                <div className="space-y-2">
                  <span className="text-xs font-medium text-[#374151] block">
                    Page Size
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-[#F3F4F6]">
                    {(
                      [
                        {id: 'a4_portrait', label: 'A4 Portrait'},
                        {id: 'a4_landscape', label: 'A4 Landscape'},
                        {id: 'fit', label: 'Fit Image'},
                        {id: 'letter', label: 'Letter'},
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPdfPagePreset(opt.id)}
                        className={`min-h-[38px] px-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors duration-150 ${
                          pdfPagePreset === opt.id
                            ? 'bg-white text-[#0F172A] border border-[#E5E7EB]'
                            : 'text-[#6B7280] hover:text-[#0F172A]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#374151] block">
                      Page Margin
                    </span>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F3F4F6]">
                      {(
                        [
                          {id: 'none', label: 'None'},
                          {id: 'small', label: 'Small'},
                          {id: 'normal', label: 'Normal'},
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setPdfMarginPreset(m.id)}
                          className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors duration-150 ${
                            pdfMarginPreset === m.id
                              ? 'bg-white text-[#0F172A] border border-[#E5E7EB]'
                              : 'text-[#6B7280] hover:text-[#0F172A]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="space-y-2 block">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#374151]">
                        PDF Image Quality
                      </span>
                      <span className="font-mono tabular-nums text-[#6B7280]">
                        {pdfQualityPct}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={45}
                      max={100}
                      step={5}
                      value={pdfQualityPct}
                      onChange={(e) => setPdfQualityPct(Number(e.target.value))}
                      className="w-full"
                    />
                  </label>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#374151] block">
                    PDF File Name
                  </span>
                  <input
                    type="text"
                    value={pdfFileName}
                    onChange={(e) => setPdfFileName(e.target.value)}
                    placeholder="kinecutter-images"
                    className="w-full h-11 rounded-xl border border-[#E5E7EB] bg-white px-3 text-sm text-[#0F172A] outline-none focus:border-[#7C3AED]"
                  />
                </label>
              </div>

              {/* Generate & Download PDF */}
              <button
                type="button"
                disabled={buildingPdf}
                onClick={handleBuildPdf}
                className="w-full h-12 rounded-xl tf-gradient-bg text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 transition-opacity duration-150"
              >
                {buildingPdf ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Building PDF...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Create &amp; Download PDF ({pdfItems.length} pages)</span>
                  </>
                )}
              </button>

              {generatedPdf && (
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0 text-xs">
                    <div className="font-semibold text-[#0F172A] truncate">
                      {generatedPdf.filename}
                    </div>
                    <div className="text-[#6B7280] font-mono tabular-nums mt-0.5">
                      {generatedPdf.pageCount} pages · {formatBytes(generatedPdf.sizeBytes)}
                    </div>
                  </div>
                  <a
                    href={generatedPdf.url}
                    download={generatedPdf.filename}
                    className="h-10 px-4 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F3F4F6] text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Save Again</span>
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
