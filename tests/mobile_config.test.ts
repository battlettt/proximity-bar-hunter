import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { CANONICAL_SKUS, CORELOCATION_MAX_REGIONS, FENCE_LIMIT } from '../mobile/src/core/engine.ts';
import { SEED_VENUES, createInitialSeedReports } from '../mobile/src/data/seedData.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

function walkFiles(dir: string, exts: string[]): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

describe('Expo mobile app configuration and dependencies', () => {
  it('validates mobile/app.json iOS and Android background geofencing permissions', () => {
    const raw = fs.readFileSync(path.join(REPO_ROOT, 'mobile', 'app.json'), 'utf8');
    const appJson = JSON.parse(raw) as {
      expo: {
        name: string;
        slug: string;
        ios: {
          bundleIdentifier: string;
          infoPlist: {
            NSLocationWhenInUseUsageDescription: string;
            NSLocationAlwaysAndWhenInUseUsageDescription: string;
            UIBackgroundModes: string[];
          };
        };
        android: {
          package: string;
          permissions: string[];
        };
        plugins: Array<string | [string, Record<string, unknown>]>;
      };
    };

    assert.ok(appJson.expo.name.length > 0);
    assert.ok(appJson.expo.slug.length > 0);
    assert.ok(appJson.expo.ios.bundleIdentifier.includes('.'));
    assert.ok(appJson.expo.ios.infoPlist.NSLocationWhenInUseUsageDescription.length > 10);
    assert.ok(appJson.expo.ios.infoPlist.NSLocationAlwaysAndWhenInUseUsageDescription.length > 10);
    assert.ok(appJson.expo.ios.infoPlist.UIBackgroundModes.includes('location'));

    assert.ok(appJson.expo.android.package.includes('.'));
    assert.ok(appJson.expo.android.permissions.includes('ACCESS_FINE_LOCATION'));
    assert.ok(appJson.expo.android.permissions.includes('ACCESS_BACKGROUND_LOCATION'));
    assert.ok(appJson.expo.android.permissions.includes('POST_NOTIFICATIONS'));

    const pluginNames = appJson.expo.plugins.map((p) => (Array.isArray(p) ? p[0] : p));
    assert.ok(pluginNames.includes('expo-location'));
    assert.ok(pluginNames.includes('expo-notifications'));
    assert.ok(pluginNames.includes('expo-task-manager'));

    const locationPlugin = appJson.expo.plugins.find(
      (p): p is [string, Record<string, unknown>] => Array.isArray(p) && p[0] === 'expo-location'
    );
    assert.ok(locationPlugin);
    assert.equal(locationPlugin[1].isIosBackgroundLocationEnabled, true);
    assert.equal(locationPlugin[1].isAndroidBackgroundLocationEnabled, true);
  });

  it('validates mobile/package.json Expo dependencies and scripts', () => {
    const raw = fs.readFileSync(path.join(REPO_ROOT, 'mobile', 'package.json'), 'utf8');
    const pkg = JSON.parse(raw) as {
      name: string;
      main: string;
      scripts: Record<string, string>;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };

    assert.equal(pkg.main, 'expo/AppEntry.js');
    for (const dep of ['expo', 'expo-location', 'expo-notifications', 'expo-task-manager', 'react', 'react-native']) {
      assert.ok(pkg.dependencies[dep], `Missing dependency ${dep} in mobile/package.json`);
    }
    assert.ok(pkg.devDependencies.typescript);
    assert.ok(pkg.scripts.start);
    assert.ok(pkg.scripts.ios);
    assert.ok(pkg.scripts.android);
    assert.ok(pkg.scripts.typecheck);
  });

  it('validates mobile seed data exceeds the 18-fence cap and uses valid SKUs and integer minor units', () => {
    assert.ok(SEED_VENUES.length > FENCE_LIMIT, 'Seed venues should exceed FENCE_LIMIT so budgeting is exercised');
    assert.ok(SEED_VENUES.length > CORELOCATION_MAX_REGIONS);

    const venueIds = new Set(SEED_VENUES.map((v) => v.id));
    const skuIds = new Set(CANONICAL_SKUS.map((s) => s.id));
    const reports = createInitialSeedReports();
    assert.ok(reports.length > 0);

    for (const r of reports) {
      assert.ok(venueIds.has(r.venueId), `Unknown venueId in seed report: ${r.venueId}`);
      assert.ok(skuIds.has(r.skuId), `Unknown skuId in seed report: ${r.skuId}`);
      assert.ok(Number.isInteger(r.priceMinor) && r.priceMinor > 0, `Invalid priceMinor: ${r.priceMinor}`);
    }
  });

  it('validates schema.sql defines PostGIS tables, 15 SKUs, and 18-venue nearby limit', () => {
    const sql = fs.readFileSync(path.join(REPO_ROOT, 'schema.sql'), 'utf8');
    assert.match(sql, /create table skus/i);
    assert.match(sql, /create table venues/i);
    assert.match(sql, /create table price_reports/i);
    assert.match(sql, /create materialized view current_prices/i);
    assert.match(sql, /create or replace function nearby_venues/i);
    assert.match(sql, /limit 18;/i);

    const skuRows = sql.match(/\('[^']+'\s*,\s*'(?:beer|wine|spirit|cocktail|soft)'\s*,\s*'[^']+'\)/g) ?? [];
    assert.equal(skuRows.length, CANONICAL_SKUS.length);
  });
});

describe('TypeScript syntax and relative import integrity across mobile/ and bot/', () => {
  it('validates TypeScript syntax for every .ts file in mobile/, bot/, and native/ via node --check', () => {
    const tsFiles = [
      ...walkFiles(path.join(REPO_ROOT, 'mobile'), ['.ts']),
      ...walkFiles(path.join(REPO_ROOT, 'bot'), ['.ts']),
      ...walkFiles(path.join(REPO_ROOT, 'native'), ['.ts']),
    ];
    assert.ok(tsFiles.length >= 11);

    for (const filePath of tsFiles) {
      assert.doesNotThrow(
        () => execFileSync(process.execPath, ['--check', filePath], { stdio: 'pipe' }),
        `TypeScript syntax check failed for ${path.relative(REPO_ROOT, filePath)}`
      );
    }
  });

  it('verifies all relative imports in mobile/ and bot/ resolve to real files and TSX screens export components', () => {
    const allFiles = [
      ...walkFiles(path.join(REPO_ROOT, 'mobile'), ['.ts', '.tsx']),
      ...walkFiles(path.join(REPO_ROOT, 'bot'), ['.ts']),
    ];

    const importRe = /from\s+['"](\.[^'"]+)['"]/g;
    for (const filePath of allFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      let match: RegExpExecArray | null;
      while ((match = importRe.exec(content)) !== null) {
        const rel = match[1];
        const base = path.resolve(path.dirname(filePath), rel);
        const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, path.join(base, 'index.ts')];
        assert.ok(
          candidates.some((c) => fs.existsSync(c)),
          `Broken relative import "${rel}" in ${path.relative(REPO_ROOT, filePath)}`
        );
      }
    }

    // Confirm all required mobile screens and App entry exist and export their components
    const expectedExports: Array<[string, RegExp]> = [
      ['mobile/App.tsx', /export default function App\b/],
      ['mobile/src/screens/HuntScreen.tsx', /export function HuntScreen\b/],
      ['mobile/src/screens/NearbyBarsScreen.tsx', /export function NearbyBarsScreen\b/],
      ['mobile/src/screens/ReportPriceScreen.tsx', /export function ReportPriceScreen\b/],
      ['mobile/src/geofencing.ts', /TaskManager\.defineTask\(HUNT_TASK/],
    ];

    for (const [relPath, pattern] of expectedExports) {
      const content = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
      assert.match(content, pattern, `Expected export missing in ${relPath}`);
    }
  });

  it('verifies all mobile .tsx files have balanced delimiters and valid tsconfig.json', () => {
    const tsconfigRaw = fs.readFileSync(path.join(REPO_ROOT, 'mobile', 'tsconfig.json'), 'utf8');
    const tsconfig = JSON.parse(tsconfigRaw) as { compilerOptions: { strict: boolean; jsx: string } };
    assert.equal(tsconfig.compilerOptions.strict, true);
    assert.equal(tsconfig.compilerOptions.jsx, 'react-native');

    const tsxFiles = walkFiles(path.join(REPO_ROOT, 'mobile'), ['.tsx']);
    assert.equal(tsxFiles.length, 4);

    for (const filePath of tsxFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      // Strip single-line comments and string literals before checking delimiter balance
      const cleaned = content
        .replace(/\/\/[^\n]*/g, '')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/'(?:\\.|[^'\\])*'/g, "''")
        .replace(/"(?:\\.|[^"\\])*"/g, '""')
        .replace(/`(?:\\.|[^`\\])*`/g, '``');

      const counts = { '{': 0, '}': 0, '(': 0, ')': 0, '[': 0, ']': 0 };
      for (const ch of cleaned) {
        if (ch in counts) counts[ch as keyof typeof counts] += 1;
      }
      assert.equal(counts['{'], counts['}'], `Unbalanced curly braces in ${path.relative(REPO_ROOT, filePath)}`);
      assert.equal(counts['('], counts[')'], `Unbalanced parentheses in ${path.relative(REPO_ROOT, filePath)}`);
      assert.equal(counts['['], counts[']'], `Unbalanced brackets in ${path.relative(REPO_ROOT, filePath)}`);
      assert.match(content, /StyleSheet\.create\(/, `Missing StyleSheet in ${path.relative(REPO_ROOT, filePath)}`);
    }
  });
});
