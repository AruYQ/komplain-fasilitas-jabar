/**
 * Download a report photo to the user's device.
 *
 * Report photos are served same-origin via /api/media (private bucket
 * bridge), so a plain <a download> to the storage URL either navigates
 * away or is ignored cross-origin. Fetching the bytes and saving a blob
 * works on desktop Chrome/Firefox and mobile Safari/Chrome alike.
 * Legacy external URLs may refuse the fetch (CORS); then we fall back to
 * opening the photo in a new tab so the user can long-press/save it.
 */

export function downloadFileName(title: string, mimeType?: string): string {
  const slug =
    title
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'laporan';
  const ext =
    mimeType === 'image/png'
      ? 'png'
      : mimeType === 'image/jpeg'
        ? 'jpg'
        : mimeType === 'image/webp'
          ? 'webp'
          : 'webp';
  return `komplain-jabar-${slug}.${ext}`;
}

export type DownloadImageResult = 'downloaded' | 'opened-tab';

export async function downloadImage(url: string, title: string): Promise<DownloadImageResult> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'same-origin' });
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
    return 'opened-tab';
  }
  if (!response.ok) {
    throw new Error(`download_failed_${response.status}`);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = downloadFileName(title, blob.type);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  }
  return 'downloaded';
}
