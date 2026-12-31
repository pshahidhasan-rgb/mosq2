export interface SuggestableItem {
  id: string;
  type: 'quran' | 'hadith' | 'book';
  title: string;
  arabicTitle?: string;
  subtitle: string;
  badge: string;
}

export interface SuggestableShelf {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  icon: string;
  items: SuggestableItem[];
}

export const INTEREST_TO_SHELVES: Record<string, string[]> = {
  quran_tafsir: ['quran'],
  hadith: ['hadith'],
  fiqh: ['fiqh'],
  aqeedah: ['aqeedah'],
  seerah: ['seerah'],
  tazkiyah: ['tazkiyah'],
  history: ['seerah'],
  family: ['tazkiyah'],
  arabic: ['quran'],
  explore: ['explore'],
};

export function getPreferredShelfIds(interests: string[]): string[] {
  const out: string[] = [];
  for (const interest of interests || []) {
    const mapped = INTEREST_TO_SHELVES[interest] || [];
    for (const sid of mapped) {
      if (!out.includes(sid)) out.push(sid);
    }
  }
  return out;
}

export function buildSuggestions(
  shelves: SuggestableShelf[],
  interests: string[],
  madhhab: string = 'general',
  limit = 6
): SuggestableItem[] {
  if (!Array.isArray(shelves) || shelves.length === 0 || !Array.isArray(interests) || interests.length === 0) {
    return [];
  }
  const preferred = getPreferredShelfIds(interests);
  const byId = new Map(shelves.map((s) => [s.id, s]));
  const picked: SuggestableItem[] = [];
  const seen = new Set<string>();

  const addItem = (item: SuggestableItem | undefined) => {
    if (!item || picked.length >= limit) return;
    const key = `${item.type}:${item.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    picked.push(item);
  };

  for (const sid of preferred) {
    const shelf = byId.get(sid);
    if (!shelf || !shelf.items || shelf.items.length === 0) continue;

    if (sid === 'fiqh' && madhhab && madhhab !== 'general') {
      const match = shelf.items.find((it) => `${it.id} ${it.title}`.toLowerCase().includes(madhhab.toLowerCase()));
      if (match) {
        addItem(match);
        continue;
      }
    }
    addItem(shelf.items[0]);
  }

  // Second pass to fill remaining slots cleanly
  if (picked.length < limit) {
    for (const sid of preferred) {
      const shelf = byId.get(sid);
      if (!shelf || !shelf.items) continue;
      for (const item of shelf.items) {
        addItem(item);
        if (picked.length >= limit) break;
      }
      if (picked.length >= limit) break;
    }
  }

  return picked;
}

export function reorderShelvesByInterests<T extends { id: string; order: number }>(
  shelves: T[],
  interests: string[]
): T[] {
  if (!Array.isArray(interests) || interests.length === 0) return shelves;
  const preferred = getPreferredShelfIds(interests);
  const rank = (id: string) => {
    const idx = preferred.indexOf(id);
    return idx === -1 ? 999 : idx;
  };
  return [...shelves].sort((a, b) => {
    const ra = rank(a.id);
    const rb = rank(b.id);
    if (ra !== rb) return ra - rb;
    return a.order - b.order;
  });
}
