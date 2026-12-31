import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import type { Palette } from '../constants/palettes';
import { useApp } from '../context/AppContext';
import { fetchHalalAds } from '../services/api';
import type { HalalNativeAd } from '../types/superapp';

const DEFAULT_FALLBACK_AD: HalalNativeAd = {
  id: 'default_pro',
  sponsor: 'NoorPath Pro',
  tag: 'Sponsored • Ad-Free Upgrade',
  headline: 'Enjoy an Ad-Free Library & Unlimited AI Scholar, Debate & Voice Translation',
  body: 'Ethical, privacy-first Islamic technology — zero inappropriate ads or tracking.',
  cta: 'Go Ad-Free',
  url: 'noorpath://paywall',
  placements: ['home', 'library', 'hadith', 'book'],
};

interface HalalNativeAdCardProps {
  placement: 'home' | 'library' | 'hadith' | 'book' | 'ai';
  indexSeed?: number;
}

export function HalalNativeAdCard({ placement, indexSeed = 0 }: HalalNativeAdCardProps) {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { entitlement, preferences } = useApp();
  const [ad, setAd] = useState<HalalNativeAd>(DEFAULT_FALLBACK_AD);

  useEffect(() => {
    if (!entitlement.showAds || entitlement.isPro) return;
    let active = true;
    fetchHalalAds(preferences.serverUrl, placement)
      .then((list) => {
        if (!active || !list.length) return;
        setAd(list[indexSeed % list.length]);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [entitlement.isPro, entitlement.showAds, indexSeed, placement, preferences.serverUrl]);

  // Completely disappear for NoorPath Pro subscribers!
  if (entitlement.isPro || !entitlement.showAds) {
    return null;
  }

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.tagPill}>
          <Ionicons name="shield-checkmark-outline" size={12} color={COLORS.emeraldLight} />
          <Text style={styles.tagText}>{ad.tag}</Text>
        </View>
        <TouchableOpacity onPress={() => router.push('/paywall')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={styles.removeAdsText}>Remove ads</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.sponsor}>{ad.sponsor}</Text>
      <Text style={styles.headline}>{ad.headline}</Text>
      <Text style={styles.body}>{ad.body}</Text>

      <TouchableOpacity
        style={styles.ctaBtn}
        activeOpacity={0.82}
        onPress={() => router.push('/paywall')}
      >
        <Text style={styles.ctaText}>{ad.cta}</Text>
        <Ionicons name="arrow-forward" size={14} color={COLORS.emeraldLight} />
      </TouchableOpacity>
    </View>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
  card: {
    backgroundColor: 'rgba(13, 34, 25, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.18)',
    borderStyle: 'dashed',
    borderRadius: 14,
    padding: 13,
    marginVertical: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  tagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  tagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.emeraldLight,
  },
  removeAdsText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.goldLight,
  },
  sponsor: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.textSubtle,
    marginBottom: 2,
  },
  headline: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.text,
    lineHeight: 19,
  },
  body: {
    fontSize: 12.5,
    color: COLORS.textMuted,
    lineHeight: 17.5,
    marginTop: 3,
  },
  ctaBtn: {
    marginTop: 9,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.emeraldMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  ctaText: {
    color: COLORS.emeraldLight,
    fontSize: 12,
    fontWeight: '800',
  },
});
