import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS } from '../src/constants/theme';
import { useApp } from '../src/context/AppContext';

const PLANS = [
  { id: 'annual', name: 'NoorPath Pro Annual', price: '$39.99 / yr', sub: 'Just $3.33/month', badge: 'BEST VALUE • SAVE 33%' },
  { id: 'monthly', name: 'NoorPath Pro Monthly', price: '$4.99 / mo', sub: 'Cancel anytime', badge: null },
  { id: 'lifetime', name: 'Ummah Lifetime Supporter', price: '$79.99 once', sub: 'Includes Sadaqah Jariyah mosque funding', badge: 'ONE-TIME' },
];

const BENEFITS = [
  ['shield-checkmark-outline', '100% Ad-Free Reading across Hadith, Books & Library'],
  ['mic-outline', '300 mins/month “Tarjam Anywhere” Personal Mic Live Translation'],
  ['school-outline', 'Unlimited AI Scholar (“AI Mufti” Research Companion) with citations'],
  ['chatbubbles-outline', 'Unlimited Explore Islam Debates + Dawah Practice Coach Simulator'],
  ['scan-outline', 'Unlimited AI Camera Halal Ingredient Label & E-Number Scans'],
  ['bookmark-outline', 'Full Offline Archive, AI Khutbah Summaries & Family Quizzes'],
];

export default function PaywallScreen() {
  const router = useRouter();
  const { entitlement, activatePro, switchToFree } = useApp();
  const [selectedPlan, setSelectedPlan] = useState('annual');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const handleActivate = async (planId: string) => {
    setBusy(true);
    setNotice('');
    try {
      await activatePro(planId);
      setNotice('NoorPath Pro activated! All ads are now hidden & unlimited AI features are unlocked.');
    } catch {
      setNotice('Could not reach server to activate plan. Please check connection.');
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchFree = async () => {
    setBusy(true);
    setNotice('');
    try {
      await switchToFree();
      setNotice('Switched back to Free tier (with respectful Halal reading ads & daily quotas).');
    } catch {
      setNotice('Could not update tier right now.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.closeBtn} onPress={() => router.back()}>
          <Ionicons name="close" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <Text style={styles.topLabel}>NoorPath Membership</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <LinearGradient
          colors={['#10b981', '#065f46', '#0e291e']}
          style={styles.heroCard}
        >
          <View style={styles.crownCircle}>
            <Ionicons name="diamond" size={28} color={COLORS.goldLight} />
          </View>
          <Text style={styles.heroTitle}>
            {entitlement.isPro ? 'You Are on NoorPath Pro' : 'Upgrade to NoorPath Pro'}
          </Text>
          <Text style={styles.heroSub}>
            Basic Prayer Times, Qibla, Mosque QR & Qur’an stay FREE forever. Pro powers AI compute, voice translation & an ad-free sanctuary.
          </Text>
        </LinearGradient>

        {/* Benefit Checklist */}
        <View style={styles.benefitsCard}>
          {BENEFITS.map(([icon, text]) => (
            <View key={text} style={styles.benefitRow}>
              <Ionicons name={icon as any} size={18} color={COLORS.emeraldLight} />
              <Text style={styles.benefitText}>{text}</Text>
            </View>
          ))}
        </View>

        {/* Plan Selector */}
        <View style={styles.planList}>
          {PLANS.map((plan) => {
            const active = selectedPlan === plan.id;
            return (
              <TouchableOpacity
                key={plan.id}
                style={[styles.planCard, active && styles.planCardActive]}
                onPress={() => setSelectedPlan(plan.id)}
              >
                <View style={{ flex: 1 }}>
                  <View style={styles.planTitleRow}>
                    <Text style={styles.planName}>{plan.name}</Text>
                    {plan.badge && (
                      <View style={styles.planBadge}>
                        <Text style={styles.planBadgeText}>{plan.badge}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.planSub}>{plan.sub}</Text>
                </View>
                <Text style={styles.planPrice}>{plan.price}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {!!notice && (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        )}

        {!entitlement.isPro ? (
          <TouchableOpacity
            style={styles.ctaBtn}
            onPress={() => handleActivate(selectedPlan)}
            disabled={busy}
          >
            {busy ? (
              <ActivityIndicator color={COLORS.bg} />
            ) : (
              <Text style={styles.ctaText}>Activate Pro (Preview Unlock)</Text>
            )}
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.downgradeBtn}
            onPress={handleSwitchFree}
            disabled={busy}
          >
            <Text style={styles.downgradeText}>
              {busy ? 'Switching…' : 'Switch Back to Free Tier (Test Ads & Quotas)'}
            </Text>
          </TouchableOpacity>
        )}

        <Text style={styles.footnote}>
          Testing mode unlocks Pro on this device immediately so you can verify both Ad-Free Pro and Ad-Supported Free experiences before connecting App Store / Google Play / RevenueCat billing.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topLabel: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  content: { padding: 16, paddingBottom: 32, gap: 14 },
  heroCard: { borderRadius: 20, padding: 20, alignItems: 'center', gap: 8 },
  crownCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(7,21,16,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { fontSize: 22, fontWeight: '800', color: '#fff', textAlign: 'center' },
  heroSub: { fontSize: 13, color: 'rgba(255,255,255,0.85)', textAlign: 'center', lineHeight: 19 },
  benefitsCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 15,
    gap: 11,
  },
  benefitRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  benefitText: { flex: 1, color: COLORS.textSecondary, fontSize: 13.5, lineHeight: 19 },
  planList: { gap: 9 },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    borderRadius: 15,
    padding: 14,
    gap: 10,
  },
  planCardActive: { borderColor: COLORS.gold, backgroundColor: 'rgba(245,158,11,0.1)' },
  planTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  planName: { fontSize: 14.5, fontWeight: '800', color: COLORS.text },
  planBadge: { backgroundColor: COLORS.gold, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  planBadgeText: { fontSize: 9.5, fontWeight: '800', color: COLORS.bg },
  planSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  planPrice: { fontSize: 14.5, fontWeight: '800', color: COLORS.goldLight },
  noticeBox: {
    backgroundColor: COLORS.emeraldMuted,
    borderWidth: 1,
    borderColor: COLORS.emerald,
    borderRadius: 12,
    padding: 11,
  },
  noticeText: { color: COLORS.emeraldLight, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  ctaBtn: {
    backgroundColor: COLORS.gold,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
  },
  ctaText: { color: COLORS.bg, fontSize: 15.5, fontWeight: '800' },
  downgradeBtn: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  downgradeText: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  footnote: { fontSize: 11.5, color: COLORS.textSubtle, textAlign: 'center', lineHeight: 16.5 },
});
