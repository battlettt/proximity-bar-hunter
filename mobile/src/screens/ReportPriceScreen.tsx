import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  CANONICAL_SKUS,
  classifyPrice,
  formatMoney,
  formatVerdictLabel,
  getSkuById,
  validatePricePlausibility,
} from '../core/engine';
import type {
  AreaPriceStats,
  CurrencyCode,
  PriceVerdict,
  RankedVenue,
} from '../core/engine';
import { COLORS } from '../theme';

type ReportPriceScreenProps = {
  venues: RankedVenue[];
  selectedVenueId: string;
  selectedSkuId: number;
  areaStats: AreaPriceStats;
  currency: CurrencyCode;
  onSelectVenue: (venueId: string) => void;
  onSelectSku: (skuId: number) => void;
  onSubmitPrice: (input: {
    venueId: string;
    skuId: number;
    priceMinor: number;
    currency: CurrencyCode;
  }) => { verdict: PriceVerdict; deltaPct: number | null };
};

export function ReportPriceScreen({
  venues,
  selectedVenueId,
  selectedSkuId,
  areaStats,
  currency,
  onSelectVenue,
  onSelectSku,
  onSubmitPrice,
}: ReportPriceScreenProps) {
  const activeSku = getSkuById(selectedSkuId) ?? CANONICAL_SKUS[0];
  const [priceText, setPriceText] = useState<string>(
    ((areaStats.medianMinor ?? activeSku.baselineMinorGbp) / 100).toFixed(2)
  );
  const [lastReceipt, setLastReceipt] = useState<{
    venueName: string;
    skuName: string;
    priceMinor: number;
    verdict: PriceVerdict;
    deltaPct: number | null;
  } | null>(null);

  const parsedMinor = useMemo(() => {
    const cleaned = priceText.replace(/[^0-9.]/g, '');
    const parsed = Number.parseFloat(cleaned);
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return Math.round(parsed * 100);
  }, [priceText]);

  const plausibility = useMemo(() => {
    if (parsedMinor == null) return { plausible: true, warning: null };
    return validatePricePlausibility(parsedMinor, selectedSkuId, currency);
  }, [parsedMinor, selectedSkuId, currency]);

  const livePreview = useMemo(() => {
    if (parsedMinor == null) return null;
    return classifyPrice(parsedMinor, areaStats.medianMinor);
  }, [parsedMinor, areaStats.medianMinor]);

  const nudgePrice = (deltaMinor: number) => {
    const current = parsedMinor ?? activeSku.baselineMinorGbp;
    const next = Math.max(50, current + deltaMinor);
    setPriceText((next / 100).toFixed(2));
  };

  const handleSubmit = () => {
    if (parsedMinor == null || !selectedVenueId) return;
    const venue = venues.find((v) => v.id === selectedVenueId);
    const result = onSubmitPrice({
      venueId: selectedVenueId,
      skuId: selectedSkuId,
      priceMinor: parsedMinor,
      currency,
    });
    setLastReceipt({
      venueName: venue?.name ?? 'Selected bar',
      skuName: activeSku.shortName,
      priceMinor: parsedMinor,
      verdict: result.verdict,
      deltaPct: result.deltaPct,
    });
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.stepLabel}>TAP 1 OF 2 · PICK BAR</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
          {venues.map((venue) => {
            const active = venue.id === selectedVenueId;
            return (
              <TouchableOpacity
                key={venue.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => onSelectVenue(venue.id)}
              >
                <Text style={[styles.chipTitle, active && styles.chipTitleActive]}>
                  {venue.name}
                </Text>
                <Text style={styles.chipSub}>{venue.distanceM}m</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.card}>
        <Text style={styles.stepLabel}>TAP 2 OF 2 · PICK DRINK</Text>
        <View style={styles.skuGrid}>
          {CANONICAL_SKUS.map((sku) => {
            const active = sku.id === selectedSkuId;
            return (
              <TouchableOpacity
                key={sku.id}
                style={[styles.skuTile, active && styles.skuTileActive]}
                onPress={() => {
                  onSelectSku(sku.id);
                  setPriceText((sku.baselineMinorGbp / 100).toFixed(2));
                }}
              >
                <Text style={[styles.skuTileText, active && styles.skuTileTextActive]}>
                  {sku.shortName}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.priceHeader}>
          <Text style={styles.stepLabel}>ENTER PRICE ({currency})</Text>
          {livePreview ? (
            <Text style={styles.previewVerdict}>
              {formatVerdictLabel(livePreview.verdict)}
              {livePreview.deltaPct != null
                ? ` (${livePreview.deltaPct >= 0 ? '+' : ''}${Math.round(livePreview.deltaPct * 100)}%)`
                : ''}
            </Text>
          ) : null}
        </View>

        <View style={styles.inputRow}>
          <Text style={styles.currencyPrefix}>{currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '£'}</Text>
          <TextInput
            value={priceText}
            onChangeText={setPriceText}
            keyboardType="decimal-pad"
            placeholder="5.20"
            placeholderTextColor={COLORS.textMuted}
            style={styles.priceInput}
          />
        </View>

        <View style={styles.nudgeRow}>
          {[-50, -10, 10, 50].map((delta) => (
            <TouchableOpacity
              key={delta}
              style={styles.nudgeButton}
              onPress={() => nudgePrice(delta)}
            >
              <Text style={styles.nudgeText}>{delta > 0 ? `+${delta}p` : `${delta}p`}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {!plausibility.plausible && plausibility.warning ? (
          <View style={styles.warningBox}>
            <Text style={styles.warningText}>{plausibility.warning}</Text>
          </View>
        ) : null}

        <TouchableOpacity
          style={[styles.submitButton, parsedMinor == null && styles.submitButtonDisabled]}
          disabled={parsedMinor == null}
          onPress={handleSubmit}
        >
          <Text style={styles.submitText}>
            Log {activeSku.shortName} {parsedMinor != null ? formatMoney(parsedMinor, currency) : ''}
          </Text>
        </TouchableOpacity>
      </View>

      {lastReceipt ? (
        <View style={styles.receiptCard}>
          <Text style={styles.stepLabel}>PRICE LOGGED (APPEND-ONLY)</Text>
          <Text style={styles.receiptHeadline}>
            {lastReceipt.venueName}: {formatMoney(lastReceipt.priceMinor, currency)}
          </Text>
          <Text style={styles.receiptDetail}>
            {lastReceipt.skuName} · {formatVerdictLabel(lastReceipt.verdict)}
            {lastReceipt.deltaPct != null
              ? ` (${lastReceipt.deltaPct >= 0 ? '+' : ''}${Math.round(lastReceipt.deltaPct * 100)}% vs local median)`
              : ''}
          </Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
  },
  stepLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  chipRow: { flexGrow: 0 },
  chip: {
    backgroundColor: COLORS.surfaceRaised,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: 8,
  },
  chipActive: { backgroundColor: COLORS.accentSoft, borderColor: COLORS.accent },
  chipTitle: { color: COLORS.textPrimary, fontSize: 13, fontWeight: '700' },
  chipTitleActive: { color: COLORS.accent },
  chipSub: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  skuGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  skuTile: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceRaised,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  skuTileActive: { backgroundColor: COLORS.accentSoft, borderColor: COLORS.accent },
  skuTileText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  skuTileTextActive: { color: COLORS.accent },
  priceHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  previewVerdict: { color: COLORS.accent, fontSize: 12, fontWeight: '700' },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceRaised,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
  },
  currencyPrefix: { color: COLORS.textSecondary, fontSize: 28, fontWeight: '700', marginRight: 6 },
  priceInput: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 32,
    fontWeight: '800',
    paddingVertical: 12,
  },
  nudgeRow: { flexDirection: 'row', gap: 8 },
  nudgeButton: {
    flex: 1,
    backgroundColor: COLORS.surfaceRaised,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 9,
    alignItems: 'center',
  },
  nudgeText: { color: COLORS.textPrimary, fontSize: 13, fontWeight: '700' },
  warningBox: {
    backgroundColor: COLORS.accentSoft,
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.accent,
  },
  warningText: { color: COLORS.textPrimary, fontSize: 12, lineHeight: 17 },
  submitButton: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  submitButtonDisabled: { opacity: 0.4 },
  submitText: { color: COLORS.bg, fontSize: 15, fontWeight: '800' },
  receiptCard: {
    backgroundColor: COLORS.dealSoft,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.deal,
    gap: 4,
  },
  receiptHeadline: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '800' },
  receiptDetail: { color: COLORS.textPrimary, fontSize: 13 },
});
