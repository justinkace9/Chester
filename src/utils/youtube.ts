const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extracts a validated 11-character YouTube video ID from standard watch, short,
 * embed, Shorts, or bare-ID inputs. Returns null for unsupported or malformed URLs.
 */
export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (VIDEO_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    return VIDEO_ID_REGEX.test(seg) ? seg : null;
  }

  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    if (parsed.pathname === '/watch') {
      const v = parsed.searchParams.get('v') ?? '';
      return VIDEO_ID_REGEX.test(v) ? v : null;
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 2 && (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live')) {
      const candidate = parts[1];
      return VIDEO_ID_REGEX.test(candidate) ? candidate : null;
    }
  }

  return null;
}

export function buildYouTubeEmbedUrl(youtubeId: string): string {
  const safeId = VIDEO_ID_REGEX.test(youtubeId) ? youtubeId : '';
  return `https://www.youtube-nocookie.com/embed/${safeId}?rel=0&modestbranding=1`;
}

export function buildYouTubeThumbnailUrl(youtubeId: string): string {
  const safeId = VIDEO_ID_REGEX.test(youtubeId) ? youtubeId : '';
  return `https://i.ytimg.com/vi/${safeId}/hqdefault.jpg`;
}
