/**
 * Demo seed data for the Expo mobile app and offline mode.
 *
 * Uses fictional venue names centred around Central London so no real business
 * receives a synthetic price. Includes 22 venues (exceeding the 18-fence limit)
 * so the CoreLocation 18+1 budget cap is visible immediately.
 */
import type { Coordinates, PriceReport, VenueRecord } from '../core/engine';

export const DEFAULT_ORIGIN: Coordinates = {
  lat: 51.5136,
  lng: -0.1365,
};

export const SEED_VENUES: VenueRecord[] = [
  { id: 'v-01', name: 'The Crown & Anchor', lat: 51.5139, lng: -0.1358, address: '14 Berwick St', category: 'pub' },
  { id: 'v-02', name: 'The Brass Compass', lat: 51.5144, lng: -0.1372, address: '8 Noel St', category: 'pub' },
  { id: 'v-03', name: 'O\'Malley\'s Cellar', lat: 51.5129, lng: -0.1352, address: '22 Old Compton St', category: 'pub' },
  { id: 'v-04', name: 'The Velvet Peacock', lat: 51.5132, lng: -0.1381, address: '51 Wardour St', category: 'cocktail' },
  { id: 'v-05', name: 'Red Lion Taproom', lat: 51.5148, lng: -0.1349, address: '3 Poland St', category: 'craft' },
  { id: 'v-06', name: 'The Copper Still', lat: 51.5122, lng: -0.1369, address: '19 Frith St', category: 'pub' },
  { id: 'v-07', name: 'The Gilded Swan', lat: 51.5151, lng: -0.1384, address: '90 Oxford St', category: 'hotel' },
  { id: 'v-08', name: 'Duke of Mercer', lat: 51.5125, lng: -0.1338, address: '7 Greek St', category: 'pub' },
  { id: 'v-09', name: 'The Shipwright Arms', lat: 51.5142, lng: -0.1329, address: '40 Dean St', category: 'pub' },
  { id: 'v-10', name: 'Lantern & Barrel', lat: 51.5117, lng: -0.1355, address: '11 Shaftesbury Ave', category: 'pub' },
  { id: 'v-11', name: 'The Iron Kettle', lat: 51.5157, lng: -0.1361, address: '27 Great Marlborough St', category: 'craft' },
  { id: 'v-12', name: 'Hops & Ledger', lat: 51.5134, lng: -0.1397, address: '6 Carnaby St', category: 'craft' },
  { id: 'v-13', name: 'The Sovereign Vault', lat: 51.5113, lng: -0.1386, address: '33 Brewer St', category: 'hotel' },
  { id: 'v-14', name: 'Three Bells Tavern', lat: 51.5159, lng: -0.1339, address: '12 Rathbone Pl', category: 'pub' },
  { id: 'v-15', name: 'The Fox & Measure', lat: 51.5119, lng: -0.1322, address: '54 Charing Cross Rd', category: 'pub' },
  { id: 'v-16', name: 'St. Giles Alehouse', lat: 51.5162, lng: -0.1318, address: '5 Denmark St', category: 'pub' },
  { id: 'v-17', name: 'The Regent Lounge', lat: 51.5127, lng: -0.1411, address: '108 Regent St', category: 'hotel' },
  { id: 'v-18', name: 'The Old Foundry', lat: 51.5168, lng: -0.1352, address: '42 Newman St', category: 'pub' },
  { id: 'v-19', name: 'Marquis of Bloomsbury', lat: 51.5171, lng: -0.1327, address: '18 Percy St', category: 'pub' },
  { id: 'v-20', name: 'The Silver Tankard', lat: 51.5105, lng: -0.1342, address: '9 Lisle St', category: 'pub' },
  { id: 'v-21', name: 'Chancery Wine & Beer', lat: 51.5108, lng: -0.1309, address: '29 Long Acre', category: 'wine' },
  { id: 'v-22', name: 'The Northbound Inn', lat: 51.5179, lng: -0.1375, address: '71 Riding House St', category: 'pub' },
];

function daysAgoIso(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * 86400 * 1000).toISOString();
}

export function createInitialSeedReports(): PriceReport[] {
  const rows: Array<[string, number, number, number]> = [
    // [venueId, skuId, priceMinor (GBP pence), daysAgo]
    ['v-01', 1, 510, 2], ['v-01', 2, 540, 2], ['v-01', 3, 520, 1], ['v-01', 5, 620, 4], ['v-01', 11, 1150, 5],
    ['v-02', 1, 460, 1], ['v-02', 2, 480, 3], ['v-02', 3, 485, 2], ['v-02', 8, 410, 6],
    ['v-03', 1, 490, 3], ['v-03', 2, 530, 1], ['v-03', 3, 470, 1], ['v-03', 14, 420, 7],
    ['v-04', 1, 740, 2], ['v-04', 2, 760, 4], ['v-04', 3, 780, 2], ['v-04', 11, 1450, 1],
    ['v-05', 1, 560, 5], ['v-05', 2, 520, 1], ['v-05', 3, 590, 6],
    ['v-06', 1, 445, 2], ['v-06', 2, 470, 5], ['v-06', 3, 495, 3],
    ['v-07', 1, 820, 1], ['v-07', 2, 850, 2], ['v-07', 3, 860, 1], ['v-07', 5, 980, 3],
    ['v-08', 1, 525, 9], ['v-08', 2, 545, 8], ['v-08', 3, 560, 4],
    ['v-09', 1, 480, 3], ['v-09', 2, 510, 4], ['v-09', 3, 535, 3],
    ['v-10', 1, 550, 6], ['v-10', 2, 580, 7], ['v-10', 3, 575, 5],
    ['v-11', 1, 590, 4], ['v-11', 2, 510, 2], ['v-11', 3, 610, 8],
    ['v-12', 1, 610, 2], ['v-12', 2, 550, 1], ['v-12', 3, 620, 3],
    ['v-13', 1, 790, 3], ['v-13', 2, 810, 2], ['v-13', 3, 840, 2],
    ['v-14', 1, 470, 4], ['v-14', 2, 495, 6], ['v-14', 3, 505, 5],
    ['v-15', 1, 515, 38], ['v-15', 3, 540, 35],
    ['v-16', 1, 455, 2], ['v-16', 2, 485, 2], ['v-16', 3, 490, 1],
    ['v-17', 1, 840, 5], ['v-17', 3, 875, 4],
    ['v-18', 1, 505, 7], ['v-18', 2, 520, 7], ['v-18', 3, 545, 9],
    ['v-19', 1, 495, 11], ['v-19', 3, 515, 10],
    ['v-20', 1, 530, 4], ['v-20', 3, 560, 4],
    ['v-21', 1, 640, 6], ['v-21', 5, 790, 2],
    ['v-22', 1, 485, 8], ['v-22', 3, 510, 8],
  ];

  return rows.map(([venueId, skuId, priceMinor, daysAgo], idx) => ({
    id: `seed-${idx + 1}`,
    venueId,
    skuId,
    priceMinor,
    currency: 'GBP',
    reportedBy: 'seed-walk',
    observedAt: daysAgoIso(daysAgo),
    source: 'seed',
  }));
}
