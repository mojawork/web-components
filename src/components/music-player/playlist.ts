/**
 * Playlist parsing for `<mwork-music-player>`.
 *
 * The `tracks` prop accepts a real string array (property binding) or a plain
 * string attribute: a JSON array (`'["a.mp3","b.mp3"]'`) or a comma/newline
 * separated list (`"a.mp3, b.mp3"`).
 */
export function parseTracks(value: string[] | string | null | undefined): string[] {
  if (value == null) return [];
  if (Array.isArray(value)) return clean(value);

  const text = value.trim();
  if (text === '') return [];
  if (text.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed)) return clean(parsed);
    } catch {
      // fall through to the separator-based parsing
    }
  }
  return clean(text.split(/[\n,]/));
}

/** Trim entries, drop empties and anything that is not a string. */
function clean(entries: unknown[]): string[] {
  return entries
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '');
}

/** Short human-readable label for a track URL (file name without extension). */
export function trackLabel(url: string, index: number): string {
  const base = url.split(/[?#]/)[0].split('/').pop() ?? '';
  const name = base.replace(/\.[a-z0-9]+$/i, '');
  if (name === '') return `Track ${index + 1}`;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}
