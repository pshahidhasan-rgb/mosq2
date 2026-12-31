import React from 'react';
import { Alert, FlatList, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getLanguageOption } from '../src/constants/languages';
import { useTheme, useThemedStyles } from '../src/context/ThemeContext';
import type { Palette } from '../src/constants/palettes';
import { useApp } from '../src/context/AppContext';
import { formatSavedDate } from '../src/utils/segmentHelpers';

export default function SavedScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { savedKhutbahs, deleteSavedKhutbah } = useApp();

  const confirmDelete = (id: string, mosqueName: string) => {
    if (Platform.OS === 'web') {
      deleteSavedKhutbah(id);
      return;
    }
    Alert.alert('Remove Saved Khutbah?', `Delete saved notes for ${mosqueName}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteSavedKhutbah(id) },
    ]);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
          <Ionicons name="chevron-back" size={20} color={COLORS.emeraldLight} />
          <Text style={{ color: COLORS.emeraldLight, fontSize: 13.5, fontWeight: '700' }}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Saved Khutbahs</Text>
        <Text style={styles.subtitle}>Read offline anytime with scripture references</Text>
      </View>

      {savedKhutbahs.length === 0 ? (
        <View style={styles.emptyBox}>
          <View style={styles.emptyIcon}>
            <Ionicons name="bookmark-outline" size={34} color={COLORS.emeraldLight} />
          </View>
          <Text style={styles.emptyTitle}>No Saved Khutbahs Yet</Text>
          <Text style={styles.emptyBody}>
            While listening to a live Khutbah, tap the bookmark icon in the header to save all translated cards and references offline.
          </Text>
        </View>
      ) : (
        <FlatList
          data={savedKhutbahs}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const lang = getLanguageOption(item.language);
            const refCount = item.segments.filter((s) => Boolean(s.reference)).length;
            return (
              <TouchableOpacity
                style={styles.card}
                activeOpacity={0.82}
                onPress={() =>
                  router.push({
                    pathname: '/saved/[id]',
                    params: { id: item.id },
                  })
                }
              >
                <View style={styles.cardTop}>
                  <View style={styles.pillRow}>
                    <View style={styles.pill}>
                      <Text style={styles.pillText}>
                        {lang.flag} {lang.name}
                      </Text>
                    </View>
                    <View style={styles.pill}>
                      <Text style={styles.pillText}>{item.segments.length} cards</Text>
                    </View>
                    {refCount > 0 && (
                      <View style={[styles.pill, styles.pillGold]}>
                        <Text style={[styles.pillText, styles.pillTextGold]}>
                          {refCount} scripture
                        </Text>
                      </View>
                    )}
                  </View>

                  <TouchableOpacity
                    onPress={() => confirmDelete(item.id, item.mosqueName)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons name="trash-outline" size={18} color={COLORS.textMuted} />
                  </TouchableOpacity>
                </View>

                <Text style={styles.mosqueName}>{item.mosqueName}</Text>
                <Text style={styles.savedDate}>{formatSavedDate(item.savedAt)}</Text>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.text,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  emptyIcon: {
    width: 68,
    height: 68,
    borderRadius: 20,
    backgroundColor: COLORS.emeraldMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.text,
  },
  emptyBody: {
    fontSize: 13.5,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  listContent: {
    padding: 16,
    gap: 12,
  },
  card: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 15,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  pill: {
    backgroundColor: COLORS.emeraldMuted,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  pillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.emeraldLight,
  },
  pillGold: {
    backgroundColor: COLORS.goldMuted,
  },
  pillTextGold: {
    color: COLORS.goldLight,
  },
  mosqueName: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLORS.text,
  },
  savedDate: {
    fontSize: 12.5,
    color: COLORS.textMuted,
    marginTop: 4,
  },
});
