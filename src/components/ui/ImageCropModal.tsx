'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { getDictionary } from '@/lib/i18n';
import styles from './ImageCropModal.module.css';

interface ImageCropModalProps {
  open: boolean;
  imageSrc: string | null;
  aspect: number;
  shape: 'circle' | 'rect';
  title: string;
  isEn: boolean;
  onCancel: () => void;
  onConfirm: (blob: Blob) => void | Promise<void>;
}

interface ImageDimensions {
  width: number;
  height: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function computeDrawRect(
  img: ImageDimensions,
  canvasW: number,
  canvasH: number,
  zoom: number,
  panX: number,
  panY: number,
) {
  const baseScale = Math.max(canvasW / img.width, canvasH / img.height);
  const drawW = img.width * baseScale * zoom;
  const drawH = img.height * baseScale * zoom;
  const maxPanX = Math.max(0, (drawW - canvasW) / 2);
  const maxPanY = Math.max(0, (drawH - canvasH) / 2);
  const clampedX = clamp(panX, -maxPanX, maxPanX);
  const clampedY = clamp(panY, -maxPanY, maxPanY);
  const x = (canvasW - drawW) / 2 + clampedX;
  const y = (canvasH - drawH) / 2 + clampedY;
  return { x, y, drawW, drawH, maxPanX, maxPanY, clampedX, clampedY };
}

function ImageCropDialogBody({
  imageSrc,
  aspect,
  shape,
  title,
  isEn,
  onCancel,
  onConfirm,
}: Omit<ImageCropModalProps, 'open' | 'imageSrc'> & { imageSrc: string }) {
  const common = getDictionary(isEn ? 'en' : 'id').common;
  const canvasW = shape === 'circle' ? 320 : 480;
  const canvasH = Math.round(canvasW / aspect);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgElementRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);

  const [dims, setDims] = useState<ImageDimensions | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [exporting, setExporting] = useState(false);

  const layout = useMemo(() => {
    if (!dims) return null;
    return computeDrawRect(dims, canvasW, canvasH, zoom, pan.x, pan.y);
  }, [dims, canvasW, canvasH, zoom, pan.x, pan.y]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !exporting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exporting, onCancel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const imgEl = imgElementRef.current;
    if (!canvas || !imgEl || !layout) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvasW, canvasH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imgEl, layout.x, layout.y, layout.drawW, layout.drawH);
  }, [canvasW, canvasH, layout]);

  const handleImageLoad = (event: React.SyntheticEvent<HTMLImageElement>) => {
    const target = event.currentTarget;
    imgElementRef.current = target;
    if (target.naturalWidth > 0 && target.naturalHeight > 0) {
      setDims({ width: target.naturalWidth, height: target.naturalHeight });
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!layout || exporting) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startPanX: layout.clampedX,
      startPanY: layout.clampedY,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !dims) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const scaleFactor = canvasW / rect.width;
    const nextRawX = drag.startPanX + (event.clientX - drag.startClientX) * scaleFactor;
    const nextRawY = drag.startPanY + (event.clientY - drag.startClientY) * scaleFactor;
    const bounded = computeDrawRect(dims, canvasW, canvasH, zoom, nextRawX, nextRawY);
    setPan({ x: bounded.clampedX, y: bounded.clampedY });
  };

  const handlePointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  };

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = clamp(nextZoom, 1, 3);
    setZoom(clampedZoom);
    if (dims) {
      const bounded = computeDrawRect(dims, canvasW, canvasH, clampedZoom, pan.x, pan.y);
      setPan({ x: bounded.clampedX, y: bounded.clampedY });
    }
  };

  const handleApply = async () => {
    const imgEl = imgElementRef.current;
    if (!imgEl || !dims || exporting) return;
    setExporting(true);
    try {
      const outW = shape === 'circle' ? 512 : 1280;
      const outH = Math.round(outW / aspect);
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = outW;
      exportCanvas.height = outH;
      const ctx = exportCanvas.getContext('2d');
      if (!ctx) return;

      const scaleToExport = outW / canvasW;
      const exportRect = computeDrawRect(
        dims,
        outW,
        outH,
        zoom,
        pan.x * scaleToExport,
        pan.y * scaleToExport,
      );
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imgEl, exportRect.x, exportRect.y, exportRect.drawW, exportRect.drawH);

      const blob = await new Promise<Blob | null>((resolve) => {
        exportCanvas.toBlob(
          (webpBlob) => {
            if (webpBlob) {
              resolve(webpBlob);
              return;
            }
            exportCanvas.toBlob((pngBlob) => resolve(pngBlob), 'image/png');
          },
          'image/webp',
          0.92,
        );
      });

      if (blob) {
        await onConfirm(blob);
      }
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="crop-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !exporting) onCancel();
      }}
    >
      <div className={styles.dialog}>
        <div className={styles.header}>
          <h3 id="crop-modal-title" className={styles.title}>
            {title}
          </h3>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onCancel}
            disabled={exporting}
            aria-label={isEn ? 'Cancel crop' : 'Batalkan potong'}
          >
            ✕
          </button>
        </div>

        {/* Hidden source loader for canvas drawing */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageSrc}
          alt=""
          onLoad={handleImageLoad}
          onError={onCancel}
          className={styles.hiddenImg}
        />

        <div
          className={`${styles.stage} ${shape === 'circle' ? styles.stageSquare : styles.stageBanner}`}
          style={{ aspectRatio: `${aspect}` }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
        >
          <canvas ref={canvasRef} width={canvasW} height={canvasH} className={styles.canvas} />
          {shape === 'circle' ? (
            <div className={styles.circleGuide} aria-hidden="true" />
          ) : (
            <div className={styles.rectGuide} aria-hidden="true" />
          )}
        </div>

        <p className={styles.hint}>
          {isEn
            ? 'Drag image to reposition and adjust zoom below.'
            : 'Geser foto untuk mengatur posisi dan atur perbesaran di bawah.'}
        </p>

        <div className={styles.controlsRow}>
          <button
            type="button"
            className={styles.zoomStepBtn}
            disabled={exporting || zoom <= 1}
            onClick={() => handleZoomChange(zoom - 0.2)}
            aria-label={isEn ? 'Zoom out' : 'Perkecil'}
          >
            −
          </button>
          <input
            type="range"
            min={1}
            max={3}
            step={0.02}
            value={zoom}
            disabled={!dims || exporting}
            onChange={(e) => handleZoomChange(Number(e.target.value))}
            className={styles.slider}
            aria-label={isEn ? 'Zoom' : 'Perbesaran'}
          />
          <button
            type="button"
            className={styles.zoomStepBtn}
            disabled={exporting || zoom >= 3}
            onClick={() => handleZoomChange(zoom + 0.2)}
            aria-label={isEn ? 'Zoom in' : 'Perbesar'}
          >
            +
          </button>
          <button
            type="button"
            className={styles.resetBtn}
            disabled={exporting}
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
          >
            {common.reset}
          </button>
        </div>

        <div className={styles.footer}>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={onCancel}
            disabled={exporting}
          >
            {common.cancel}
          </button>
          <button
            type="button"
            className={styles.confirmBtn}
            onClick={handleApply}
            disabled={!dims || exporting}
          >
            {exporting
              ? isEn
                ? 'Processing...'
                : 'Memproses...'
              : isEn
                ? 'Apply & Upload'
                : 'Terapkan & Unggah'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ImageCropModal({
  open,
  imageSrc,
  aspect,
  shape,
  title,
  isEn,
  onCancel,
  onConfirm,
}: ImageCropModalProps) {
  if (!open || !imageSrc) return null;

  return (
    <ImageCropDialogBody
      key={imageSrc}
      imageSrc={imageSrc}
      aspect={aspect}
      shape={shape}
      title={title}
      isEn={isEn}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
