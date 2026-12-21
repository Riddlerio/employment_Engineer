import { Chapter, ChapterSchema, ManifestSchema, Scenario } from './schema';

const OTA_CACHE_KEY = 'hotfix_tycoon_ota_chapters_v1';
const OTA_VERSION_KEY = 'hotfix_tycoon_ota_version_v1';
const OTA_MANIFEST_URL =
  (import.meta.env.VITE_OTA_MANIFEST_URL as string | undefined)?.trim() || '';

const bundledModules = import.meta.glob('../../chapters/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, unknown>;

let cachedChapters: Chapter[] | null = null;

function extractFileName(filePath: string): string {
  const parts = filePath.split('/');
  return parts[parts.length - 1] ?? filePath;
}

function loadBundledChapters(): Chapter[] {
  const parsed: Chapter[] = [];
  const seenIds = new Set<string>();

  for (const [path, raw] of Object.entries(bundledModules)) {
    const fileName = extractFileName(path);
    if (fileName.startsWith('_') || fileName === 'manifest.json') continue;

    const result = ChapterSchema.safeParse(raw);
    if (!result.success) {
      console.error(`[otaLoader] Invalid bundled chapter "${fileName}":`, result.error.flatten());
      continue;
    }
    if (!seenIds.has(result.data.id)) {
      seenIds.add(result.data.id);
      parsed.push(result.data);
    }
  }

  return parsed.sort((a, b) => a.order - b.order);
}

function readCachedOtaChapters(): Chapter[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(OTA_CACHE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown[];
    if (!Array.isArray(arr)) return [];
    const valid: Chapter[] = [];
    for (const item of arr) {
      const res = ChapterSchema.safeParse(item);
      if (res.success) valid.push(res.data);
    }
    return valid;
  } catch {
    return [];
  }
}

function mergeChapters(bundled: Chapter[], remote: Chapter[]): Chapter[] {
  const byId = new Map<string, Chapter>();
  for (const ch of bundled) byId.set(ch.id, ch);
  for (const ch of remote) byId.set(ch.id, ch);
  return Array.from(byId.values()).sort((a, b) => a.order - b.order);
}

/**
 * Synchronous initial load: merges bundled chapters + locally cached OTA chapters.
 */
export function loadChapters(): Chapter[] {
  if (cachedChapters) return cachedChapters;
  const bundled = loadBundledChapters();
  const cachedOta = readCachedOtaChapters();
  cachedChapters = mergeChapters(bundled, cachedOta);
  return cachedChapters;
}

/**
 * Async OTA sync on boot:
 * Fetches manifest.json (if VITE_OTA_MANIFEST_URL is configured), compares version,
 * downloads updated/new chXX_*.json files, validates with Zod, and caches locally.
 */
export async function syncOtaChapters(): Promise<{ updated: boolean; chapters: Chapter[] }> {
  const current = loadChapters();
  if (!OTA_MANIFEST_URL || typeof fetch === 'undefined') {
    return { updated: false, chapters: current };
  }

  try {
    const res = await fetch(OTA_MANIFEST_URL, { cache: 'no-store' });
    if (!res.ok) return { updated: false, chapters: current };

    const manifestParsed = ManifestSchema.safeParse(await res.json());
    if (!manifestParsed.success) return { updated: false, chapters: current };

    const manifest = manifestParsed.data;
    const localVersion = window.localStorage.getItem(OTA_VERSION_KEY);
    if (localVersion === manifest.version) {
      return { updated: false, chapters: current };
    }

    const baseUrl = OTA_MANIFEST_URL.slice(0, OTA_MANIFEST_URL.lastIndexOf('/') + 1);
    const downloaded: Chapter[] = [];

    for (const entry of manifest.chapters) {
      try {
        const chRes = await fetch(`${baseUrl}${entry.file}`, { cache: 'no-store' });
        if (!chRes.ok) continue;
        const chParsed = ChapterSchema.safeParse(await chRes.json());
        if (chParsed.success) downloaded.push(chParsed.data);
      } catch {
        // Keep partial/bundled resilience
      }
    }

    if (downloaded.length > 0) {
      window.localStorage.setItem(OTA_CACHE_KEY, JSON.stringify(downloaded));
      window.localStorage.setItem(OTA_VERSION_KEY, manifest.version);
      cachedChapters = mergeChapters(loadBundledChapters(), downloaded);
      return { updated: true, chapters: cachedChapters };
    }
  } catch {
    // Offline fallback silently uses bundled + cached chapters
  }

  return { updated: false, chapters: current };
}

export function getAllScenarios(chapters: Chapter[] = loadChapters()): Array<{
  chapter: Chapter;
  scenario: Scenario;
}> {
  const list: Array<{ chapter: Chapter; scenario: Scenario }> = [];
  for (const chapter of chapters) {
    for (const scenario of chapter.scenarios) {
      list.push({ chapter, scenario });
    }
  }
  return list;
}

export function getBossScenarios(chapter: Chapter): Scenario[] {
  const byId = new Map(chapter.scenarios.map((s) => [s.id, s]));
  return chapter.boss.scenario_ids
    .map((id) => byId.get(id))
    .filter((s): s is Scenario => Boolean(s));
}
