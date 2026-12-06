import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  BOUNDARY_RADIUS_M,
  CANONICAL_SKUS,
  CORELOCATION_MAX_REGIONS,
  FENCE_LIMIT,
  FENCE_RADIUS_M,
  formatMoney,
} from '../core/engine';
import type {
  AlertPayload,
  CurrencyCode,
  FenceBudgetStatus,
  GeofenceCandidate,
} from '../core/engine';
import { COLORS } from '../theme';

type HuntScreenProps = {
  huntActive: boolean;
  permissionStatus: 'unknown' | 'granted' | 'denied';
  selectedSkuId: number;
  capMinor: number;
  currency: CurrencyCode;
  budget: FenceBudgetStatus;
  armedVenues: Array<GeofenceCandidate & { distanceM: number }>;
  lastAlert: AlertPayload | null;
  rearmCount: number;
  onToggleHunt: (nextValue: boolean) => void;
  onSelectSku: (skuId: number) => void;
  onAdjustCap: (deltaMinor: number) => void;
  onSimulateEnterCheapest: () => void;
  onSimulateBoundaryExit: () => void;
};

export function HuntScreen({
  huntActive,
  permissionStatus,
  selectedSkuId,
  capMinor,
  currency,
  budget,
  armedVenues,
  lastAlert,
  rearmCount,
  onToggleHunt,
  onSelectSku,
  onAdjustCap,
  onSimulateEnterCheapest,
  onSimulateBoundaryExit,
}: HuntScreenProps) {
  const venuePct = (budget.armedVenues / CORELOCATION_MAX_REGIONS) * 100;
  const boundaryPct = (budget.boundaryFences / CORELOCATION_MAX_REGIONS) * 100;
  const quickSkus = CANONICAL_SKUS;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.heroCard}>
        <View style={styles.heroHeader}>
          <View style={styles.heroCopy}>
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: huntActive ? COLORS.deal : COLORS.textMuted },
                ]}
              />
              <Text style={styles.statusText}>
                {huntActive ? 'HUNT MODE ARMED' : 'HUNT MODE IDLE'}
              </Text>
            </View>
            <Text style={styles.heroTitle}>Pocket Buzz Geofencing</Text>
            <Text style={styles.heroSubtitle}>
              Arms the {FENCE_LIMIT} nearest venues under your cap ({FENCE_RADIUS_M}m trigger) plus
              1 boundary fence ({BOUNDARY_RADIUS_M}m re-arm) while sleeping between streets.
            </Text>
          </View>
          <Switch
            value={huntActive}
            onValueChange={onToggleHunt}
            trackColor={{ false: COLORS.border, true: COLORS.deal }}
            thumbColor={COLORS.textPrimary}
            accessibilityLabel="Toggle Hunt Mode"
          />
        </View>

        {permissionStatus === 'denied' ? (
          <View style={styles.warningBanner}>
            <Text style={styles.warningText}>
              Background location permission was denied. Enable "Always" location access in system
              settings to receive pocket alerts.
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.sectionLabel}>CORELOCATION REGION BUDGET</Text>
          <Text style={styles.budgetCounter}>
            {budget.totalRegistered} / {budget.maxRegions} slots
          </Text>
        </View>

        <View style={styles.budgetBarTrack}>
          <View style={[styles.budgetVenueFill, { width: `${venuePct}%` }]} />
          <View style={[styles.budgetBoundaryFill, { width: `${boundaryPct}%` }]} />
        </View>

        <View style={styles.budgetLegendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendSwatch, { backgroundColor: COLORS.deal }]} />
            <Text style={styles.legendText}>Venues: {budget.armedVenues}/{FENCE_LIMIT}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendSwatch, { backgroundColor: COLORS.accent }]} />
            <Text style={styles.legendText}>Boundary: {budget.boundaryFences}/1</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendSwatch, { backgroundColor: COLORS.border }]} />
            <Text style={styles.legendText}>Spare: {budget.reserveSlots}</Text>
          </View>
        </View>

        <View style={styles.metricStrip}>
          <View style={styles.metricBox}>
            <Text style={styles.metricValue}>{budget.fenceRadiusM}m</Text>
            <Text style={styles.metricLabel}>Trigger radius</Text>
          </View>
          <View style={styles.metricBox}>
            <Text style={styles.metricValue}>{budget.boundaryRadiusM}m</Text>
            <Text style={styles.metricLabel}>Boundary re-arm</Text>
          </View>
          <View style={styles.metricBox}>
            <Text style={styles.metricValue}>{budget.droppedByCap}</Text>
            <Text style={styles.metricLabel}>Deferred by cap</Text>
          </View>
          <View style={styles.metricBox}>
            <Text style={styles.metricValue}>{rearmCount}</Text>
            <Text style={styles.metricLabel}>Re-arms</Text>
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionLabel}>DRINK & MAX PRICE CAP</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.skuScroll}>
          {quickSkus.map((sku) => {
            const active = sku.id === selectedSkuId;
            return (
              <TouchableOpacity
                key={sku.id}
                onPress={() => onSelectSku(sku.id)}
                style={[styles.skuChip, active && styles.skuChipActive]}
              >
                <Text style={[styles.skuChipText, active && styles.skuChipTextActive]}>
                  {sku.shortName}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.capRow}>
          <TouchableOpacity style={styles.capButton} onPress={() => onAdjustCap(-25)}>
            <Text style={styles.capButtonText}>-25p</Text>
          </TouchableOpacity>
          <View style={styles.capDisplay}>
            <Text style={styles.capValue}>{formatMoney(capMinor, currency)}</Text>
            <Text style={styles.capCaption}>Alert when under cap</Text>
          </View>
          <TouchableOpacity style={styles.capButton} onPress={() => onAdjustCap(25)}>
            <Text style={styles.capButtonText}>+25p</Text>
          </TouchableOpacity>
        </View>
      </View>

      {lastAlert ? (
        <View style={styles.alertPreviewCard}>
          <Text style={styles.sectionLabel}>LATEST POCKET ALERT</Text>
          <Text style={styles.alertTitle}>{lastAlert.title}</Text>
          <Text style={styles.alertBody}>{lastAlert.body}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.sectionLabel}>FIELD TEST CONTROLS</Text>
        <View style={styles.simRow}>
          <TouchableOpacity
            style={[styles.simButton, !huntActive && styles.simButtonDisabled]}
            disabled={!huntActive}
            onPress={onSimulateEnterCheapest}
          >
            <Text style={styles.simButtonText}>Simulate Walk-In</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.simButton, !huntActive && styles.simButtonDisabled]}
            disabled={!huntActive}
            onPress={onSimulateBoundaryExit}
          >
            <Text style={styles.simButtonText}>Simulate 1km Exit</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.sectionLabel}>ARMED VENUES ({armedVenues.length})</Text>
          <Text style={styles.cardSubtle}>Nearest {FENCE_LIMIT} max</Text>
        </View>
        {armedVenues.length === 0 ? (
          <Text style={styles.emptyText}>
            Toggle Hunt Mode on to register nearby venues under {formatMoney(capMinor, currency)}.
          </Text>
        ) : (
          armedVenues.slice(0, 8).map((v) => (
            <View key={v.id} style={styles.armedRow}>
              <View style={styles.armedInfo}>
                <Text style={styles.armedName}>{v.name}</Text>
                <Text style={styles.armedMeta}>{v.distanceM}m away</Text>
              </View>
              <Text style={styles.armedPrice}>
                {v.priceMinor != null ? formatMoney(v.priceMinor, v.currency ?? currency) : '--'}
              </Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  heroCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  heroHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  heroCopy: { flex: 1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  heroTitle: { color: COLORS.textPrimary, fontSize: 20, fontWeight: '700', marginBottom: 4 },
  heroSubtitle: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 18 },
  warningBanner: {
    marginTop: 12,
    backgroundColor: COLORS.trapSoft,
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.trap,
  },
  warningText: { color: COLORS.textPrimary, fontSize: 12, lineHeight: 17 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
  },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  budgetCounter: { color: COLORS.textPrimary, fontSize: 13, fontWeight: '700' },
  budgetBarTrack: {
    height: 12,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceRaised,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  budgetVenueFill: { height: '100%', backgroundColor: COLORS.deal },
  budgetBoundaryFill: { height: '100%', backgroundColor: COLORS.accent },
  budgetLegendRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendSwatch: { width: 8, height: 8, borderRadius: 2 },
  legendText: { color: COLORS.textSecondary, fontSize: 12 },
  metricStrip: { flexDirection: 'row', gap: 8 },
  metricBox: {
    flex: 1,
    backgroundColor: COLORS.surfaceRaised,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  metricValue: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '700' },
  metricLabel: { color: COLORS.textMuted, fontSize: 10, marginTop: 2, textAlign: 'center' },
  skuScroll: { flexGrow: 0 },
  skuChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: COLORS.surfaceRaised,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: 8,
  },
  skuChipActive: { backgroundColor: COLORS.accentSoft, borderColor: COLORS.accent },
  skuChipText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '600' },
  skuChipTextActive: { color: COLORS.accent },
  capRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  capButton: {
    backgroundColor: COLORS.surfaceRaised,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  capButtonText: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '700' },
  capDisplay: { alignItems: 'center' },
  capValue: { color: COLORS.textPrimary, fontSize: 24, fontWeight: '800' },
  capCaption: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  alertPreviewCard: {
    backgroundColor: COLORS.dealSoft,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.deal,
    gap: 4,
  },
  alertTitle: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '800' },
  alertBody: { color: COLORS.textPrimary, fontSize: 13 },
  simRow: { flexDirection: 'row', gap: 10 },
  simButton: {
    flex: 1,
    backgroundColor: COLORS.surfaceRaised,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.accent,
    paddingVertical: 11,
    alignItems: 'center',
  },
  simButtonDisabled: { opacity: 0.45, borderColor: COLORS.border },
  simButtonText: { color: COLORS.accent, fontSize: 13, fontWeight: '700' },
  cardSubtle: { color: COLORS.textMuted, fontSize: 11 },
  emptyText: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 18 },
  armedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  armedInfo: { flex: 1 },
  armedName: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '600' },
  armedMeta: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  armedPrice: { color: COLORS.deal, fontSize: 16, fontWeight: '800' },
});
