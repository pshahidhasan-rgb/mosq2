import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme, useThemedStyles } from '../src/context/ThemeContext';
import type { Palette } from '../src/constants/palettes';
import { useApp } from '../src/context/AppContext';
import { validateCouponCode } from '../src/services/api';
import type { CouponValidationResult } from '../src/types/superapp';

const PLANS = [
  { id: 'annual', name: 'NoorPath Pro Annual', basePrice: 39.99, unit: '/ yr', sub: 'Just $3.33/month', badge: 'BEST VALUE • SAVE 33%' },
  { id: 'monthly', name: 'NoorPath Pro Monthly', basePrice: 4.99, unit: '/ mo', sub: 'Cancel anytime', badge: null },
  { id: 'lifetime', name: 'Ummah Lifetime Supporter', basePrice: 79.99, unit: 'once', sub: 'Includes Sadaqah Jariyah mosque funding', badge: 'ONE-TIME' },
];

const BENEFITS = [
  ['shield-checkmark-outline', '100% Ad-Free Reading across Hadith, Books & Library'],
  ['mic-outline', 'Unlimited “NoorPath Live Translate” Personal Mic Live Translation'],
  ['school-outline', 'Unlimited AI Scholar (“AI Mufti” Research Companion) with citations'],
  ['chatbubbles-outline', 'Unlimited Explore Islam Debates + Dawah Practice Coach Simulator'],
  ['scan-outline', 'Unlimited AI Camera Halal Ingredient Label & E-Number Scans'],
  ['bookmark-outline', 'Full Offline Archive, AI Khutbah Summaries & Family Quizzes'],
];

export default function PaywallScreen() {
  const { colors: COLORS } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const { entitlement, preferences, activatePro, switchToFree } = useApp();

  const [selectedPlan, setSelectedPlan] = useState('annual');
  const [couponInput, setCouponInput] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<CouponValidationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const applyCoupon = useCallback(
    async (rawCode?: string) => {
      const code = (rawCode ?? couponInput).trim().toUpperCase();
      if (!code) {
        setCouponError('Enter a partner or coupon code.');
        return;
      }
      setCouponLoading(true);
      setCouponError('');
      try {
        const res = await validateCouponCode(preferences.serverUrl, code, selectedPlan);
        if (!res.valid) {
          setAppliedCoupon(null);
          setCouponError(res.error || 'Invalid or inactive coupon code.');
        } else {
          setCouponInput(res.code);
          setAppliedCoupon(res);
          setCouponError('');
        }
      } catch {
        setCouponError('Could not verify coupon right now. Check connection.');
      } finally {
        setCouponLoading(false);
      }
    },
    [couponInput, preferences.serverUrl, selectedPlan]
  );

  // Auto-apply deep-linked coupon code (e.g. noorpath://paywall?code=NOOR10)
  useEffect(() => {
    const incomingCode = typeof params.code === 'string' ? params.code.trim().toUpperCase() : '';
    if (incomingCode && !entitlement.isPro && !appliedCoupon) {
      setCouponInput(incomingCode);
      applyCoupon(incomingCode);
    }
  }, [params.code, entitlement.isPro]); // eslint-disable-line react-hooks/exhaustive-deps

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponError('');
  };

  const getPlanPricing = (plan: (typeof PLANS)[number]) => {
    const discounted = appliedCoupon?.pricingByPlan?.[plan.id];
    if (appliedCoupon?.valid && discounted) {
      return {
        original: `$${discounted.originalPrice.toFixed(2)}`,
        final: `$${discounted.finalPrice.toFixed(2)}`,
        finalLabel: `$${discounted.finalPrice.toFixed(2)} ${plan.unit}`,
        discountPct: discounted.discountPercent,
        hasDiscount: true,
      };
    }
    return {
      original: `$${plan.basePrice.toFixed(2)}`,
      final: `$${plan.basePrice.toFixed(2)}`,
      finalLabel: `$${plan.basePrice.toFixed(2)} ${plan.unit}`,
      discountPct: 0,
      hasDiscount: false,
    };
  };

  const activePlanObj = PLANS.find((p) => p.id === selectedPlan) || PLANS[0];
  const activePricing = getPlanPricing(activePlanObj);

  const handleActivate = async (planId: string) => {
    setBusy(true);
    setNotice('');
    try {
      const ent = await activatePro(planId, appliedCoupon?.valid ? appliedCoupon.code : undefined);
      if (ent.appliedCoupon?.code) {
        setNotice(
          `NoorPath Pro activated with ${ent.appliedCoupon.discountPercent}% OFF (code ${ent.appliedCoupon.code})! All ads are hidden & unlimited AI features are unlocked.`
        );
      } else {
        setNotice('NoorPath Pro activated! All ads are now hidden & unlimited AI features are unlocked.');
      }
    } catch (err: any) {
      setNotice(err?.message || 'Could not reach server to activate plan. Please check connection.');
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchFree = async () => {
    setBusy(true);
    setNotice('');
    try {
      await switchToFree();
      setAppliedCoupon(null);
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

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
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
          {entitlement.isPro && entitlement.appliedCoupon?.code && (
            <View style={styles.activeCouponPill}>
              <Ionicons name="pricetag" size={13} color={COLORS.bg} />
              <Text style={styles.activeCouponPillText}>
                Code {entitlement.appliedCoupon.code} • {entitlement.appliedCoupon.discountPercent}% Off
                {entitlement.appliedCoupon.affiliateName ? ` (${entitlement.appliedCoupon.affiliateName})` : ''}
              </Text>
            </View>
          )}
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

        {/* Partner / Coupon Code Card (10% Discount) */}
        {!entitlement.isPro && (
          <View style={styles.couponCard}>
            <View style={styles.couponHeader}>
              <Ionicons name="pricetag-outline" size={16} color={COLORS.goldLight} />
              <Text style={styles.couponTitle}>Have a Partner Coupon Code? (10% Off)</Text>
            </View>

            {appliedCoupon?.valid ? (
              <View style={styles.couponAppliedRow}>
                <View style={styles.couponAppliedInfo}>
                  <Ionicons name="checkmark-circle" size={18} color={COLORS.emeraldLight} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.couponAppliedText}>
                      {appliedCoupon.discountPercent}% OFF applied — {appliedCoupon.code}
                    </Text>
                    {!!appliedCoupon.affiliateName && (
                      <Text style={styles.couponPartnerSub}>
                        Partner: {appliedCoupon.affiliateName}
                      </Text>
                    )}
                  </View>
                </View>
                <TouchableOpacity style={styles.removeCouponBtn} onPress={removeCoupon}>
                  <Text style={styles.removeCouponText}>Remove</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.couponInputRow}>
                <TextInput
                  style={styles.couponInput}
                  value={couponInput}
                  onChangeText={(t) => {
                    setCouponInput(t.toUpperCase());
                    if (couponError) setCouponError('');
                  }}
                  placeholder="Enter code (e.g. NOOR10)"
                  placeholderTextColor={COLORS.textSubtle}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={() => applyCoupon()}
                />
                <TouchableOpacity
                  style={[styles.applyBtn, couponLoading && { opacity: 0.65 }]}
                  onPress={() => applyCoupon()}
                  disabled={couponLoading}
                >
                  {couponLoading ? (
                    <ActivityIndicator size="small" color={COLORS.bg} />
                  ) : (
                    <Text style={styles.applyBtnText}>Apply</Text>
                  )}
                </TouchableOpacity>
              </View>
            )}

            {!!couponError && <Text style={styles.couponErrorText}>{couponError}</Text>}
          </View>
        )}

        {/* Plan Selector */}
        <View style={styles.planList}>
          {PLANS.map((plan) => {
            const active = selectedPlan === plan.id;
            const pricing = getPlanPricing(plan);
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
                    {pricing.hasDiscount && (
                      <View style={styles.discountBadge}>
                        <Text style={styles.discountBadgeText}>{pricing.discountPct}% OFF</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.planSub}>{plan.sub}</Text>
                </View>
                <View style={styles.priceCol}>
                  {pricing.hasDiscount && (
                    <Text style={styles.originalPrice}>{pricing.original}</Text>
                  )}
                  <Text style={[styles.planPrice, pricing.hasDiscount && styles.discountedPrice]}>
                    {pricing.finalLabel}
                  </Text>
                </View>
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
              <Text style={styles.ctaText}>
                {activePricing.hasDiscount
                  ? `Activate Pro — ${activePricing.discountPct}% Off (${activePricing.final} ${activePlanObj.unit})`
                  : `Activate Pro (${activePricing.finalLabel})`}
              </Text>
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
          Testing mode unlocks Pro on this device immediately and records any applied partner coupon code in the NoorPath Affiliate Dashboard so you can verify both Ad-Free Pro, 10% discounts, and affiliate tracking before connecting store billing.
        </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles = (COLORS: Palette) => StyleSheet.create({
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
    backgroundColor: 'COLORS.fillSubtle',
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
  activeCouponPill: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.goldLight,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  activeCouponPillText: { fontSize: 11.5, fontWeight: '800', color: COLORS.bg },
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
  couponCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.35)',
    borderRadius: 15,
    padding: 13,
    gap: 9,
  },
  couponHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  couponTitle: { fontSize: 13, fontWeight: '700', color: COLORS.goldLight },
  couponInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  couponInput: {
    flex: 1,
    backgroundColor: 'COLORS.fillSubtle',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 1,
  },
  applyBtn: {
    backgroundColor: COLORS.emerald,
    borderRadius: 11,
    paddingHorizontal: 16,
    paddingVertical: 11,
    minWidth: 74,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnText: { color: COLORS.bg, fontSize: 13.5, fontWeight: '800' },
  couponAppliedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: COLORS.emeraldMuted,
    borderWidth: 1,
    borderColor: COLORS.emerald,
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  couponAppliedInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  couponAppliedText: { color: COLORS.emeraldLight, fontSize: 13, fontWeight: '800' },
  couponPartnerSub: { color: COLORS.textSecondary, fontSize: 11.5, marginTop: 1 },
  removeCouponBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'COLORS.fillStrong',
  },
  removeCouponText: { color: COLORS.text, fontSize: 11.5, fontWeight: '700' },
  couponErrorText: { color: '#f87171', fontSize: 12, fontWeight: '600' },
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
  discountBadge: { backgroundColor: COLORS.emerald, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  discountBadgeText: { fontSize: 9.5, fontWeight: '800', color: COLORS.bg },
  planSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  priceCol: { alignItems: 'flex-end' },
  originalPrice: {
    fontSize: 11.5,
    color: COLORS.textSubtle,
    textDecorationLine: 'line-through',
    fontWeight: '600',
  },
  planPrice: { fontSize: 14.5, fontWeight: '800', color: COLORS.goldLight },
  discountedPrice: { color: COLORS.emeraldLight },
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
  ctaText: { color: COLORS.bg, fontSize: 15, fontWeight: '800' },
  downgradeBtn: {
    backgroundColor: 'COLORS.fillSubtle',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  downgradeText: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  footnote: { fontSize: 11.5, color: COLORS.textSubtle, textAlign: 'center', lineHeight: 16.5 },
});
