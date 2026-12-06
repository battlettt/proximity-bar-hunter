import React from 'react';
import {
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  CANONICAL_SKUS,
  formatMoney,
  formatVerdictLabel,
} from '../core/engine';
import type {
  AreaPriceStats,
  CurrencyCode,
  PriceVerdict,
  RankedVenue,
} from '../core/engine';
import { COLORS } from '../theme';

type NearbyBarsScreenProps = {
  venues: RankedVenue[];
  stats: AreaPriceStats;
  selectedSkuId: number;
  sortBy: 'distance' | 'price';
  currency: CurrencyCode;
  onSelectSku: (skuId: number) => void;
  onChangeSort: (next: 'distance' | 'price') => void;
  onSelectVenueForReport: (venueId: string) => void;
};

function badgeColors(verdict: PriceVerdict): { bg: string; fg: string } {
  switch (verdict) {
    case 'deal':
      return { bg: COLORS.dealSoft, fg: COLORS.deal };
    case 'tourist_trap':
      return { bg: COLORS.trapSoft, fg: COLORS.trap };
    case 'fair':
      return { bg: COLORS.fairSoft, fg: COLORS.fair };
    case 'unpriced':
      return { bg: COLORS.unpricedSoft, fg: COLORS.unpriced };
  }
}

export function NearbyBarsScreen({
  venues,
  stats,
  selectedSkuId,
  sortBy,
  currency,
  onSelectSku,
  onChangeSort,
  onSelectVenueForReport,
}: NearbyBarsScreenProps) {
  const renderItem = ({ item }: { item: RankedVenue }) => {
    const colors = badgeColors(item.verdict);
    const deltaLabel =
      item.deltaPct == null
        ? ''
        : `${item.deltaPct >= 0 ? '+' : ''}${Math.round(item.deltaPct * 100)}% vs median`;

    return (
      <TouchableOpacity
        style={styles.venueCard}
        onPress={() => onSelectVenueForReport(item.id)}
        activeOpacity={0.8}
      >
        <View style={styles.venueTop}>
          <View style={styles.venueTitleWrap}>
            <Text style={styles.venueName}>{item.name}</Text>
            <Text style={styles.venueMeta}>
              {item.distanceM}m · {item.walkMinutes} min walk
              {item.address ? ` · ${item.address}` : ''}
            </Text>
          </View>
          <View style={styles.priceColumn}>
            <Text style={[styles.venuePrice, item.isCheapest && styles.cheapestPrice]}>
              {item.priceMinor != null ? formatMoney(item.priceMinor, item.currency) : '--'}
            </Text>
            {item.isCheapest ? <Text style={styles.cheapestTag}>CHEAPEST</Text> : null}
          </View>
        </View>

        <View style={styles.venueBottom}>
          <View style={[styles.badge, { backgroundColor: colors.bg }]}>
            <Text style={[styles.badgeText, { color: colors.fg }]}>
              {formatVerdictLabel(item.verdict)}
            </Text>
          </View>
          {deltaLabel ? <Text style={styles.deltaText}>{deltaLabel}</Text> : null}
          <Text style={[styles.freshnessText, item.isStale && styles.staleText]}>
            {item.reportCount === 0
              ? 'Tap to report'
              : `${item.reportCount} ${item.reportCount === 1 ? 'report' : 'reports'} · ${item.ageDays ?? 0}d ago${item.isStale ? ' (stale)' : ''}`}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.controlsWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.skuBar}>
          {CANONICAL_SKUS.map((sku) => {
            const active = sku.id === selectedSkuId;
            return (
              <TouchableOpacity
                key={sku.id}
                style={[styles.skuPill, active && styles.skuPillActive]}
                onPress={() => onSelectSku(sku.id)}
              >
                <Text style={[styles.skuPillText, active && styles.skuPillTextActive]}>
                  {sku.shortName}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.spreadCard}>
          <View style={styles.spreadCell}>
            <Text style={styles.spreadLabel}>CHEAPEST</Text>
            <Text style={[styles.spreadValue, { color: COLORS.deal }]}>
              {stats.minMinor != null ? formatMoney(stats.minMinor, currency) : '--'}
            </Text>
          </View>
          <View style={styles.spreadCell}>
            <Text style={styles.spreadLabel}>MEDIAN</Text>
            <Text style={styles.spreadValue}>
              {stats.medianMinor != null ? formatMoney(Math.round(stats.medianMinor), currency) : '--'}
            </Text>
          </View>
          <View style={styles.spreadCell}>
            <Text style={styles.spreadLabel}>TRAP CUTOFF</Text>
            <Text style={[styles.spreadValue, { color: COLORS.trap }]}>
              {stats.trapThresholdMinor != null ? formatMoney(stats.trapThresholdMinor, currency) : '--'}
            </Text>
          </View>
        </View>

        <View style={styles.sortRow}>
          <Text style={styles.resultCount}>{venues.length} venues within 1.5 km</Text>
          <View style={styles.sortButtons}>
            <TouchableOpacity
              style={[styles.sortBtn, sortBy === 'distance' && styles.sortBtnActive]}
              onPress={() => onChangeSort('distance')}
            >
              <Text style={[styles.sortBtnText, sortBy === 'distance' && styles.sortBtnTextActive]}>
                Nearest
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.sortBtn, sortBy === 'price' && styles.sortBtnActive]}
              onPress={() => onChangeSort('price')}
            >
              <Text style={[styles.sortBtnText, sortBy === 'price' && styles.sortBtnTextActive]}>
                Cheapest
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <FlatList
        data={venues}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  controlsWrap: { padding: 16, paddingBottom: 8, gap: 12 },
  skuBar: { flexGrow: 0 },
  skuPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: 8,
  },
  skuPillActive: { backgroundColor: COLORS.accentSoft, borderColor: COLORS.accent },
  skuPillText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  skuPillTextActive: { color: COLORS.accent },
  spreadCard: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  spreadCell: { flex: 1, alignItems: 'center' },
  spreadLabel: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 0.7 },
  spreadValue: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '800', marginTop: 4 },
  sortRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  resultCount: { color: COLORS.textSecondary, fontSize: 12 },
  sortButtons: { flexDirection: 'row', gap: 6 },
  sortBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sortBtnActive: { backgroundColor: COLORS.surfaceRaised, borderColor: COLORS.accent },
  sortBtnText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  sortBtnTextActive: { color: COLORS.accent },
  listContent: { padding: 16, paddingTop: 6, gap: 10, paddingBottom: 32 },
  venueCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },
  venueTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  venueTitleWrap: { flex: 1 },
  venueName: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '700' },
  venueMeta: { color: COLORS.textSecondary, fontSize: 12, marginTop: 3 },
  priceColumn: { alignItems: 'flex-end' },
  venuePrice: { color: COLORS.textPrimary, fontSize: 20, fontWeight: '800' },
  cheapestPrice: { color: COLORS.deal },
  cheapestTag: { color: COLORS.deal, fontSize: 10, fontWeight: '800', letterSpacing: 0.6, marginTop: 2 },
  venueBottom: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  deltaText: { color: COLORS.textSecondary, fontSize: 12 },
  freshnessText: { color: COLORS.textMuted, fontSize: 11, marginLeft: 'auto' },
  staleText: { color: COLORS.accent },
});
