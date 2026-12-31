import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import type { Palette } from '../../src/constants/palettes';
import { useApp } from '../../src/context/AppContext';
import { calculateZakat } from '../../src/utils/zakatCalculator';

export default function ZakatCalculatorScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { madhhab, updateMadhhab } = useApp();
  const activeSchool = madhhab === 'general' ? 'hanafi' : madhhab;

  const [nisabBasis, setNisabBasis] = useState<'silver' | 'gold'>(
    activeSchool === 'hanafi' ? 'silver' : 'gold'
  );
  const [cash, setCash] = useState('5000');
  const [goldGrams, setGoldGrams] = useState('0');
  const [silverGrams, setSilverGrams] = useState('0');
  const [investments, setInvestments] = useState('2000');
  const [businessInventory, setBusinessInventory] = useState('0');
  const [crypto, setCrypto] = useState('0');
  const [debts, setDebts] = useState('500');
  const [goldPrice, setGoldPrice] = useState('85');
  const [silverPrice, setSilverPrice] = useState('1.05');

  const n = (val: string) => parseFloat(val) || 0;

  const result = useMemo(
    () =>
      calculateZakat({
        cash: n(cash),
        goldGrams: n(goldGrams),
        silverGrams: n(silverGrams),
        investments: n(investments),
        businessInventory: n(businessInventory),
        crypto: n(crypto),
        receivables: 0,
        debts: n(debts),
        goldPricePerGram: n(goldPrice),
        silverPricePerGram: n(silverPrice),
        nisabBasis,
        madhhab: activeSchool,
      }),
    [activeSchool, businessInventory, cash, crypto, debts, goldGrams, goldPrice, investments, nisabBasis, silverGrams, silverPrice]
  );

  const renderField = (label: string, value: string, onChange: (v: string) => void) => (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        keyboardType="decimal-pad"
        value={value}
        onChangeText={onChange}
        placeholder="0"
        placeholderTextColor={COLORS.textSubtle}
      />
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Transparent Zakat Calculator</Text>
          <Text style={styles.sub}>Zero black-box math — exact step-by-step formula</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Result Summary Banner */}
        <View style={styles.resultCard}>
          <Text style={styles.resultTag}>
            {result.isZakatDue ? 'ZAKAT DUE (2.5%)' : 'BELOW NISAB — NO ZAKAT DUE'}
          </Text>
          <Text style={styles.resultVal}>${result.zakatPayable.toLocaleString(undefined, { minimumFractionDigits: 2 })}</Text>
          <Text style={styles.resultMeta}>
            Net Wealth: ${result.netZakatableWealth.toLocaleString()} • Nisab ({nisabBasis}): ${result.nisabThreshold.toLocaleString()}
          </Text>
        </View>

        {/* Madhhab & Nisab Selector */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow}>
          {(['hanafi', 'shafii', 'maliki', 'hanbali'] as const).map((sc) => (
            <TouchableOpacity
              key={sc}
              style={[styles.pill, activeSchool === sc && styles.pillActive]}
              onPress={() => {
                updateMadhhab(sc);
                setNisabBasis(sc === 'hanafi' ? 'silver' : 'gold');
              }}
            >
              <Text style={[styles.pillText, activeSchool === sc && styles.pillTextActive]}>
                {sc.charAt(0).toUpperCase() + sc.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={styles.nisabRow}>
          <TouchableOpacity
            style={[styles.nisabBtn, nisabBasis === 'silver' && styles.pillActive]}
            onPress={() => setNisabBasis('silver')}
          >
            <Text style={[styles.pillText, nisabBasis === 'silver' && styles.pillTextActive]}>
              Silver Nisab (612.36g)
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.nisabBtn, nisabBasis === 'gold' && styles.pillActive]}
            onPress={() => setNisabBasis('gold')}
          >
            <Text style={[styles.pillText, nisabBasis === 'gold' && styles.pillTextActive]}>
              Gold Nisab (87.48g)
            </Text>
          </TouchableOpacity>
        </View>

        {/* Asset Inputs */}
        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Assets & Debts (in your currency)</Text>
          <View style={styles.grid}>
            {renderField('Cash & Bank Savings', cash, setCash)}
            {renderField('Stocks / Investments', investments, setInvestments)}
            {renderField('Gold Owned (grams)', goldGrams, setGoldGrams)}
            {renderField('Silver Owned (grams)', silverGrams, setSilverGrams)}
            {renderField('Business Inventory', businessInventory, setBusinessInventory)}
            {renderField('Crypto Value', crypto, setCrypto)}
            {renderField('Immediate Debts (−)', debts, setDebts)}
            {renderField('Gold $/g Price', goldPrice, setGoldPrice)}
            {renderField('Silver $/g Price', silverPrice, setSilverPrice)}
          </View>
        </View>

        {/* Transparent Step-by-Step Formula Breakdown */}
        <View style={styles.formulaCard}>
          <Text style={styles.sectionTitle}>Exact Formula Breakdown</Text>
          {result.formulaSteps.map((step, i) => (
            <Text key={i} style={styles.stepText}>
              {i + 1}. {step}
            </Text>
          ))}
          <Text style={styles.madhhabNote}>{result.madhhabNote}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'COLORS.fillSubtle',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16.5, fontWeight: '800', color: COLORS.text },
  sub: { fontSize: 11.5, color: COLORS.textMuted },
  content: { padding: 14, gap: 12, paddingBottom: 34 },
  resultCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: COLORS.gold,
    borderRadius: 18,
    padding: 18,
    alignItems: 'center',
    gap: 4,
  },
  resultTag: { fontSize: 11, fontWeight: '800', color: COLORS.goldLight, letterSpacing: 0.6 },
  resultVal: { fontSize: 32, fontWeight: '800', color: COLORS.text },
  resultMeta: { fontSize: 12, color: COLORS.textMuted, textAlign: 'center' },
  pillRow: { gap: 7 },
  pill: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  pillActive: { backgroundColor: COLORS.emeraldMuted, borderColor: COLORS.emerald },
  pillText: { fontSize: 12.5, fontWeight: '700', color: COLORS.textMuted },
  pillTextActive: { color: COLORS.emeraldLight },
  nisabRow: { flexDirection: 'row', gap: 8 },
  nisabBtn: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  formCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  sectionTitle: { fontSize: 14.5, fontWeight: '800', color: COLORS.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  field: { width: '48%' },
  fieldLabel: { fontSize: 11.5, color: COLORS.textMuted, marginBottom: 4, fontWeight: '600' },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: COLORS.text,
    fontSize: 14,
  },
  formulaCard: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 16,
    padding: 14,
    gap: 6,
  },
  stepText: { fontSize: 12.5, color: COLORS.textSecondary, lineHeight: 19 },
  madhhabNote: { fontSize: 12, color: COLORS.emeraldLight, marginTop: 6, lineHeight: 18 },
});
