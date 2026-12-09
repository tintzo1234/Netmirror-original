export function extractGoogleDriveId(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed.includes('drive.google.com') && !trimmed.includes('drive.usercontent.google.com')) {
    return null;
  }

  const pathMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (pathMatch?.[1]) return pathMatch[1];

  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (queryMatch?.[1]) return queryMatch[1];

  return null;
}

export function isGoogleDriveUrl(url?: string | null): boolean {
  return Boolean(extractGoogleDriveId(url));
}

export function getGoogleDriveEmbedUrl(url?: string | null): string | null {
  const id = extractGoogleDriveId(url);
  if (!id) return null;
  return `https://drive.google.com/file/d/${id}/preview`;
}

export function getDownloadUrl(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  const driveId = extractGoogleDriveId(rawUrl);
  if (driveId) {
    return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveId)}&export=download&confirm=t`;
  }
  return rawUrl.trim();
}