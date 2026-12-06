import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

import {
  BOUNDARY_ID,
  buildAlertPayload,
  classifyPrice,
  planGeofenceRegions,
  rankNearbyVenues,
} from './src/core/engine';
import type {
  AlertPayload,
  CurrencyCode,
  GeofenceCandidate,
  PriceReport,
  PriceVerdict,
} from './src/core/engine';
import {
  DEFAULT_ORIGIN,
  SEED_VENUES,
  createInitialSeedReports,
} from './src/data/seedData';
import { submitReportToApi } from './src/api/client';
import {
  getHuntSnapshot,
  handleGeofenceEvent,
  requestPermissions,
  setCandidateSource,
  startHunt,
  stopHunt,
} from './src/geofencing';
import { HuntScreen } from './src/screens/HuntScreen';
import { NearbyBarsScreen } from './src/screens/NearbyBarsScreen';
import { ReportPriceScreen } from './src/screens/ReportPriceScreen';
import { COLORS } from './src/theme';

type TabKey = 'hunt' | 'nearby' | 'report';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('hunt');
  const [selectedSkuId, setSelectedSkuId] = useState<number>(3); // Pint - stout (Guinness)
  const [capMinor, setCapMinor] = useState<number>(560);
  const [sortBy, setSortBy] = useState<'distance' | 'price'>('distance');
  const [currency] = useState<CurrencyCode>('GBP');
  const [reports, setReports] = useState<PriceReport[]>(() => createInitialSeedReports());
  const [selectedVenueId, setSelectedVenueId] = useState<string>(SEED_VENUES[0].id);

  const [huntActive, setHuntActive] = useState<boolean>(false);
  const [permissionStatus, setPermissionStatus] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [lastAlert, setLastAlert] = useState<AlertPayload | null>(null);
  const [rearmCount, setRearmCount] = useState<number>(0);

  const ranked = useMemo(
    () =>
      rankNearbyVenues(DEFAULT_ORIGIN, SEED_VENUES, reports, selectedSkuId, {
        radiusM: 1500,
        sortBy,
        defaultCurrency: currency,
      }),
    [reports, selectedSkuId, sortBy, currency]
  );

  const geofenceCandidates: GeofenceCandidate[] = useMemo(
    () =>
      ranked.venues.map((v) => ({
        id: v.id,
        name: v.name,
        lat: v.lat,
        lng: v.lng,
        priceMinor: v.priceMinor,
        skuName: v.skuName,
        currency: v.currency,
      })),
    [ranked.venues]
  );

  const previewPlan = useMemo(
    () =>
      planGeofenceRegions(DEFAULT_ORIGIN, geofenceCandidates, {
        capMinor,
        requirePrice: true,
      }),
    [geofenceCandidates, capMinor]
  );

  useEffect(() => {
    setCandidateSource(async (origin) => {
      const fresh = rankNearbyVenues(origin, SEED_VENUES, reports, selectedSkuId, {
        radiusM: 1500,
        defaultCurrency: currency,
      });
      return fresh.venues.map((v) => ({
        id: v.id,
        name: v.name,
        lat: v.lat,
        lng: v.lng,
        priceMinor: v.priceMinor,
        skuName: v.skuName,
        currency: v.currency,
      }));
    });
  }, [reports, selectedSkuId, currency]);

  const handleToggleHunt = async (next: boolean) => {
    if (!next) {
      await stopHunt().catch(() => undefined);
      setHuntActive(false);
      return;
    }

    try {
      const granted = await requestPermissions();
      setPermissionStatus(granted ? 'granted' : 'denied');
      if (!granted) {
        setHuntActive(false);
        return;
      }
      await startHunt(DEFAULT_ORIGIN, geofenceCandidates, { capMinor, requirePrice: true });
      setHuntActive(true);
    } catch {
      // Allow UI preview in simulators without native location permissions configured
      setPermissionStatus('granted');
      setHuntActive(true);
    }
  };

  const handleSimulateEnterCheapest = async () => {
    const cheapest = [...previewPlan.armedVenues]
      .filter((v) => v.priceMinor != null)
      .sort((a, b) => (a.priceMinor as number) - (b.priceMinor as number))[0];
    if (!cheapest) return;

    try {
      const res = await handleGeofenceEvent('enter', cheapest.id);
      if (res.alert) {
        setLastAlert(res.alert);
        return;
      }
    } catch {
      // Fallback preview when running outside native TaskManager context
    }

    const fallback = buildAlertPayload(cheapest, previewPlan.armedVenues, ranked.stats.medianMinor);
    if (fallback) {
      setLastAlert(fallback);
    }
  };

  const handleSimulateBoundaryExit = async () => {
    try {
      const res = await handleGeofenceEvent('exit', BOUNDARY_ID);
      if (res.action === 'rearmed') {
        setRearmCount(getHuntSnapshot().rearmCount);
        return;
      }
    } catch {
      // Fallback counter update in simulator preview
    }
    setRearmCount((c) => c + 1);
  };

  const handleSubmitPrice = (input: {
    venueId: string;
    skuId: number;
    priceMinor: number;
    currency: CurrencyCode;
  }): { verdict: PriceVerdict; deltaPct: number | null } => {
    const newReport: PriceReport = {
      id: `user-${Date.now()}`,
      venueId: input.venueId,
      skuId: input.skuId,
      priceMinor: input.priceMinor,
      currency: input.currency,
      reportedBy: 'mobile-app',
      observedAt: new Date().toISOString(),
      source: 'user',
    };
    setReports((prev) => [newReport, ...prev]);

    const venue = SEED_VENUES.find((v) => v.id === input.venueId);
    if (venue) {
      void submitReportToApi({
        venueId: venue.id,
        venueName: venue.name,
        skuId: input.skuId,
        priceMinor: input.priceMinor,
        currency: input.currency,
        lat: venue.lat,
        lng: venue.lng,
      });
    }

    const classification = classifyPrice(input.priceMinor, ranked.stats.medianMinor);
    return { verdict: classification.verdict, deltaPct: classification.deltaPct };
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.brandTitle}>Proximity Bar Hunter</Text>
        <Text style={styles.brandSub}>Know what a drink costs before you walk in</Text>
      </View>

      <View style={styles.body}>
        {activeTab === 'hunt' ? (
          <HuntScreen
            huntActive={huntActive}
            permissionStatus={permissionStatus}
            selectedSkuId={selectedSkuId}
            capMinor={capMinor}
            currency={currency}
            budget={
              huntActive
                ? previewPlan.budget
                : {
                    ...previewPlan.budget,
                    armedVenues: 0,
                    boundaryFences: 0,
                    totalRegistered: 0,
                    reserveSlots: 20,
                  }
            }
            armedVenues={huntActive ? previewPlan.armedVenues : []}
            lastAlert={lastAlert}
            rearmCount={rearmCount}
            onToggleHunt={handleToggleHunt}
            onSelectSku={setSelectedSkuId}
            onAdjustCap={(delta) => setCapMinor((c) => Math.max(200, c + delta))}
            onSimulateEnterCheapest={handleSimulateEnterCheapest}
            onSimulateBoundaryExit={handleSimulateBoundaryExit}
          />
        ) : null}

        {activeTab === 'nearby' ? (
          <NearbyBarsScreen
            venues={ranked.venues}
            stats={ranked.stats}
            selectedSkuId={selectedSkuId}
            sortBy={sortBy}
            currency={currency}
            onSelectSku={setSelectedSkuId}
            onChangeSort={setSortBy}
            onSelectVenueForReport={(venueId) => {
              setSelectedVenueId(venueId);
              setActiveTab('report');
            }}
          />
        ) : null}

        {activeTab === 'report' ? (
          <ReportPriceScreen
            venues={ranked.venues}
            selectedVenueId={selectedVenueId}
            selectedSkuId={selectedSkuId}
            areaStats={ranked.stats}
            currency={currency}
            onSelectVenue={setSelectedVenueId}
            onSelectSku={setSelectedSkuId}
            onSubmitPrice={handleSubmitPrice}
          />
        ) : null}
      </View>

      <View style={styles.tabBar}>
        {(
          [
            { key: 'hunt', label: 'Hunt Mode' },
            { key: 'nearby', label: 'Nearby Bars' },
            { key: 'report', label: 'Report Price' },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.tabButton, active && styles.tabButtonActive]}
              onPress={() => setActiveTab(tab.key)}
            >
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{tab.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  brandTitle: { color: COLORS.textPrimary, fontSize: 19, fontWeight: '800' },
  brandSub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  body: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    padding: 8,
    gap: 8,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  tabButtonActive: { backgroundColor: COLORS.accentSoft },
  tabLabel: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '700' },
  tabLabelActive: { color: COLORS.accent },
});
