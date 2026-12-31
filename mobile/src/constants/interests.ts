export interface ReadingInterestOption {
  id: string;
  labelKey: string;
  icon: string;
}

export const READING_INTERESTS: ReadingInterestOption[] = [
  { id: 'quran_tafsir', labelKey: 'interests.quran_tafsir', icon: 'book-outline' },
  { id: 'hadith', labelKey: 'interests.hadith', icon: 'library-outline' },
  { id: 'fiqh', labelKey: 'interests.fiqh', icon: 'scale-outline' },
  { id: 'aqeedah', labelKey: 'interests.aqeedah', icon: 'shield-checkmark-outline' },
  { id: 'seerah', labelKey: 'interests.seerah', icon: 'compass-outline' },
  { id: 'tazkiyah', labelKey: 'interests.tazkiyah', icon: 'heart-outline' },
  { id: 'history', labelKey: 'interests.history', icon: 'time-outline' },
  { id: 'family', labelKey: 'interests.family', icon: 'people-outline' },
  { id: 'arabic', labelKey: 'interests.arabic', icon: 'language-outline' },
  { id: 'explore', labelKey: 'interests.explore', icon: 'chatbubbles-outline' },
];
