import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { assessElevationSuitability, getCultivarById } from './coffeeCultivars';
import {
  calculatePrecisionCoffeeDose,
  checkFertilizerIncompatibility,
  convertNutrientToKioskProduct,
  estimateCoffeeRab,
} from './fertilizerEngine';
import {
  COFFEE_DEFICIENCIES,
  COFFEE_OPTS,
  calculateEvidenceGate,
  calculateSprayTankMix,
  formatPracticalTankMeasure,
} from './coffeeDoctorEngine';
import { convertCoffeeHarvest, summarizeBlockFinancials } from './harvestCashbookEngine';
import { buildDuesCsv, buildResearchBenchmark, evaluateMemberDues } from './coopAnalyticsEngine';
import {
  COFFEE_REGION_PRESETS,
  buildGoogleMapsExternalUrl,
  buildGoogleMapsSatelliteEmbedUrl,
  isShortGoogleMapsUrl,
  latLngToTileFraction,
  parseCoordinatesInput,
  tileFractionToLatLng,
} from './locationUtils';
import {
  mapBmkgSlotsToDaily,
  mergeHybrid5DayForecast,
  normalizeBmkgAdm4,
} from './weatherHybrid';
import { DEMO_BLOCKS, DEMO_CASHBOOK_ENTRIES, DEMO_DUES_RECORDS, DEMO_HARVEST_LOGS, DEMO_USERS } from '../data/demoSeedData';
import { sanitizeFirestorePayload } from '../lib/firestoreSanitize';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  canAccessResearcherMode,
  canManageMemberRole,
  isBootstrappedAdminEmail,
  resolveEffectiveCloudRole,
} from './researcherAccess';

test('cultivar elevation suitability checks arabika vs robusta', () => {
  const s795 = getCultivarById('arabika_s795');
  assert.equal(assessElevationSuitability(s795, 1350).status, 'optimal');
  assert.equal(assessElevationSuitability(s795, 900).status, 'marginal');
  assert.equal(assessElevationSuitability(s795, 300).status, 'unsuitable');
});

test('precision fertilizer engine scales by tree count, soil, and leaf test', () => {
  const block = DEMO_BLOCKS[0];
  const res = calculatePrecisionCoffeeDose(block, 2026);
  assert.equal(res.ageYears, 7);
  assert.equal(res.ageClass.code, 'TM_PRIMA');
  assert.equal(res.splitsPerYear, 3);
  assert.ok(res.annualTotalBlockKg.urea > 0);
  assert.ok(res.grandTotalSacks50kg > 0);
  assert.equal(res.stageBreakdown.length, 3);

  const acidBlock = { ...block, soilPh: 4.5 };
  const neutralBlock = { ...block, soilPh: 7.0 };
  const acidDose = calculatePrecisionCoffeeDose(acidBlock, 2026);
  const neutralDose = calculatePrecisionCoffeeDose(neutralBlock, 2026);
  assert.ok(acidDose.annualPerTreeGram.dolomit > neutralDose.annualPerTreeGram.dolomit);
});

test('fertilizer incompatibility guard blocks Dolomit within 21 days of Urea and 14 days of SP-36', () => {
  const logs = [
    {
      id: 'l1',
      ownerUid: 'u1',
      blockId: 'b1',
      date: '2026-11-01',
      stageCode: 'AWAL_HUJAN',
      fertilizerType: 'Dolomit (18% MgO)',
      totalKg: 200,
      totalCostIdr: 220000,
    },
  ];
  const ureaConflict = checkFertilizerIncompatibility('Urea (46% N)', '2026-11-15', logs);
  assert.equal(ureaConflict.hasConflict, true);
  assert.equal(ureaConflict.requiredGapDays, 21);

  const spConflict = checkFertilizerIncompatibility('SP-36', '2026-11-10', logs);
  assert.equal(spConflict.hasConflict, true);
  assert.equal(spConflict.requiredGapDays, 14);

  const safeUrea = checkFertilizerIncompatibility('Urea (46% N)', '2026-11-25', logs);
  assert.equal(safeUrea.hasConflict, false);
});

test('kiosk fertilizer converter handles matching, mismatched, and RAB calculations', () => {
  const conv = convertNutrientToKioskProduct('N', 46, 'urea');
  assert.equal(conv.requiredKg, 100);
  assert.equal(conv.requiredSacks50kg, 2);

  const spConv = convertNutrientToKioskProduct('P2O5', 36, 'sp36');
  assert.equal(spConv.requiredKg, 100);

  const mismatch = convertNutrientToKioskProduct('P2O5', 36, 'urea');
  assert.equal(mismatch.requiredKg, 0);
  assert.equal(mismatch.estimatedCostIdr, 0);

  const rab = estimateCoffeeRab(1, 1600, 10000);
  assert.equal(rab.seedlingsNeeded, 1760);
  assert.ok(rab.totalEstimatedCapexIdr > 0);
});

test('Dokter Kopi Evidence Gate unlocks chemical PHT only at >= 75%', () => {
  const pbko = COFFEE_OPTS.find((o) => o.id === 'pbko')!;
  const locked = calculateEvidenceGate(pbko.evidenceChecklist, ['pbko_1', 'pbko_2']);
  assert.equal(locked.score, 60);
  assert.equal(locked.unlockedChemicalPht, false);

  const unlocked = calculateEvidenceGate(pbko.evidenceChecklist, ['pbko_1', 'pbko_2', 'pbko_3']);
  assert.equal(unlocked.score, 85);
  assert.equal(unlocked.unlockedChemicalPht, true);

  const tank = calculateSprayTankMix(16, 1.5, 'ml', 400);
  assert.equal(tank.dosePerTank, 24);
  assert.equal(tank.estimatedTanksPerHa, 25);
});

test('all 6 OPTs and 6 Deficiencies have existing images, brand substitutes, and practical spoon/cap measures', () => {
  assert.equal(COFFEE_OPTS.length, 6);
  assert.equal(COFFEE_DEFICIENCIES.length, 6);

  const checkItem = (id: string, imageUrl: string, products: typeof COFFEE_OPTS[number]['chemicalProducts']) => {
    assert.ok(imageUrl.startsWith('/assets/aistudio/'), `${id} imageUrl invalid`);
    const diskPath = path.resolve(process.cwd(), 'public', imageUrl.slice(1));
    assert.ok(fs.existsSync(diskPath), `Missing image asset on disk for ${id}: ${diskPath}`);
    assert.ok(products.length >= 1, `${id} must have at least 1 chemical product option`);

    for (const prod of products) {
      assert.ok(prod.substitutes.length >= 2, `${id}/${prod.name} needs >= 2 substitutes`);
      assert.match(prod.householdMeasurePerLiter, /(sdm|sdt|tutup botol)/i, `${id}/${prod.name} missing household measure`);
      assert.match(prod.householdMeasurePerTank16L, /(sdm|sdt|tutup botol)/i, `${id}/${prod.name} missing 16L tank measure`);

      const m16 = formatPracticalTankMeasure(16, prod.dosePerLiter, prod.unit, prod.formulationType);
      assert.ok(m16.includes('tangki 16L'));
      if (prod.formulationType === 'liquid') {
        assert.ok(m16.includes('tutup botol'), `${id}/${prod.name} liquid option must show tutup botol`);
      } else {
        assert.match(m16, /(sdm|sdt)/i, `${id}/${prod.name} powder option must show sdm/sdt`);
      }
    }
  };

  for (const opt of COFFEE_OPTS) {
    checkItem(opt.id, opt.imageUrl, opt.chemicalProducts);
  }
  for (const def of COFFEE_DEFICIENCIES) {
    checkItem(def.id, def.imageUrl, def.chemicalOptions);
  }
});

test('locationUtils parses raw coordinates, Google Maps URLs, and slippy tiles accurately', () => {
  assert.deepEqual(parseCoordinatesInput('-7.2465, 110.0954'), { lat: -7.2465, lng: 110.0954 });
  assert.deepEqual(
    parseCoordinatesInput('https://www.google.com/maps/place/Aceh/@4.5972,96.8195,14z'),
    { lat: 4.5972, lng: 96.8195 }
  );
  assert.deepEqual(
    parseCoordinatesInput('https://maps.google.com/?q=-8.2542,115.3274'),
    { lat: -8.2542, lng: 115.3274 }
  );
  assert.deepEqual(
    parseCoordinatesInput('https://www.google.com/maps/place/Test/data=!3d-2.9718!4d119.9035'),
    { lat: -2.9718, lng: 119.9035 }
  );
  assert.deepEqual(parseCoordinatesInput('geo:-7.2465,110.0954?q=-7.2465,110.0954'), {
    lat: -7.2465,
    lng: 110.0954,
  });
  assert.deepEqual(parseCoordinatesInput('4°35\'49.9"N 96°49\'10.2"E'), {
    lat: 4.5972,
    lng: 96.8195,
  });
  assert.deepEqual(parseCoordinatesInput('https://www.google.com/maps/search/?api=1&query=-8.2542%2C115.3274'), {
    lat: -8.2542,
    lng: 115.3274,
  });
  assert.equal(isShortGoogleMapsUrl('https://maps.app.goo.gl/abc123XYZ'), true);
  assert.equal(isShortGoogleMapsUrl('https://www.google.com/maps/@-7.2,110.1,15z'), false);
  assert.equal(parseCoordinatesInput('bukan koordinat valid'), null);
  assert.equal(parseCoordinatesInput('120.5, 210.2'), null);

  const mapsUrl = buildGoogleMapsExternalUrl(4.5972, 96.8195);
  assert.ok(mapsUrl.startsWith('https://www.google.com/maps/search/'));
  assert.ok(mapsUrl.includes('4.59720'));

  const frac = latLngToTileFraction(-7.2465, 110.0954, 12);
  const back = tileFractionToLatLng(frac.x, frac.y, 12);
  assert.ok(Math.abs(back.lat - -7.2465) < 0.001);
  assert.ok(Math.abs(back.lng - 110.0954) < 0.001);
});

test('coffee harvest conversion and cashbook summary calculate SNI 12.5% green bean, HPP, and negative profit', () => {
  const conv = convertCoffeeHarvest({
    species: 'arabika',
    cherryKg: 1000,
    redCherryPercent: 95,
    processMethod: 'full_washed',
    defectPercent: 4,
    moisturePercent: 12.5,
    pricePerKgIdr: 100000,
    priceUnit: 'green_bean',
  });
  assert.ok(conv.greenBeanKg > 170 && conv.greenBeanKg < 195);
  assert.equal(conv.qualityTier, 'Specialty / Petik Merah');
  assert.equal(conv.grossRevenueIdr, Math.round(conv.greenBeanKg * 100000));

  const blockHarvests = DEMO_HARVEST_LOGS.filter((h) => h.blockId === 'block-gayo-s795');
  const blockCash = DEMO_CASHBOOK_ENTRIES.filter((c) => c.blockId === 'block-gayo-s795');
  const summary = summarizeBlockFinancials(1.5, blockHarvests, blockCash);
  assert.ok(summary.netProfitIdr > 0);
  assert.ok(summary.hppPerKgGreenBean > 0);

  const deficitSummary = summarizeBlockFinancials(
    1.0,
    [],
    [
      {
        id: 'c_exp',
        ownerUid: 'u1',
        blockId: 'b1',
        date: '2026-02-10',
        type: 'expense',
        category: 'Pemupukan & Amelioran',
        description: 'Pupuk awal tahun',
        amountIdr: 1250000,
      },
    ]
  );
  assert.equal(deficitSummary.netProfitIdr, -1250000);
  assert.equal(deficitSummary.monthlySeries[0].netProfitIdr, -1250000);
});

test('cooperative dues evaluator and research benchmark year filter work accurately', () => {
  const evalGayo = evaluateMemberDues(DEMO_USERS[0].uid, DEMO_DUES_RECORDS, 2026, 50000, 2026, 12);
  assert.equal(evalGayo.paidMonthsCount, 11);
  assert.deepEqual(evalGayo.overdueMonths, [12]);
  assert.equal(evalGayo.isArrears, true);

  const csv = buildDuesCsv(DEMO_USERS, DEMO_DUES_RECORDS, 2026, 50000, 2026, 12);
  assert.ok(csv.includes('Hendra Saputra'));
  assert.ok(csv.includes('Lunas'));

  const b = DEMO_BLOCKS[0];
  const harvestsByBlock = {
    [b.id]: [
      {
        id: 'h25',
        ownerUid: b.ownerUid,
        blockId: b.id,
        date: '2025-07-10',
        cherryKg: 500,
        redCherryPercent: 90,
        processMethod: 'full_washed' as const,
        greenBeanKg: 90,
        grossRevenueIdr: 9000000,
      },
      {
        id: 'h26',
        ownerUid: b.ownerUid,
        blockId: b.id,
        date: '2026-07-10',
        cherryKg: 800,
        redCherryPercent: 94,
        processMethod: 'full_washed' as const,
        greenBeanKg: 145,
        grossRevenueIdr: 14500000,
      },
    ],
  };
  const benchAll = buildResearchBenchmark([b], harvestsByBlock, {}, {}, 'all');
  assert.equal(benchAll.rows[0].totalGreenBeanKg, 235);
  const bench2026 = buildResearchBenchmark([b], harvestsByBlock, {}, {}, 2026);
  assert.equal(bench2026.rows[0].totalGreenBeanKg, 145);
  const bench2024 = buildResearchBenchmark([b], harvestsByBlock, {}, {}, 2024);
  assert.equal(bench2024.rows[0].totalGreenBeanKg, 0);
});

test('sanitizeFirestorePayload strips undefined, NaN, and Infinity while preserving zero and booleans', () => {
  const cleaned = sanitizeFirestorePayload({
    blockName: 'Blok A',
    soilPh: Number.NaN,
    elevationMdpl: Number.POSITIVE_INFINITY,
    shadePercent: 0,
    isArchived: false,
    notes: undefined,
    kioskPrices: {
      urea: 135000,
      dolomit: Number.NaN,
      kompos: undefined,
    },
    tags: ['arabika', undefined, Number.NaN],
  });
  assert.deepEqual(cleaned, {
    blockName: 'Blok A',
    shadePercent: 0,
    isArchived: false,
    kioskPrices: { urea: 135000 },
    tags: ['arabika'],
  });
});

test('weatherHybrid aggregates BMKG 3-hourly slots and merges 5-day hybrid forecast accurately', () => {
  assert.equal(normalizeBmkgAdm4('11.04.07.2001'), '11.04.07.2001');
  assert.equal(normalizeBmkgAdm4('invalid-code'), undefined);
  assert.equal(normalizeBmkgAdm4('1104072001'), undefined);

  const bmkgSlots = [
    [
      { local_datetime: '2026-12-16 09:00:00', t: 20, tp: 2.5, hu: 82, weather: 61, weather_desc: 'Hujan Ringan' },
      { local_datetime: '2026-12-16 12:00:00', t: 26, tp: 5.0, hu: 78, weather: 63, weather_desc: 'Hujan Sedang' },
      { local_datetime: '2026-12-16 15:00:00', t: 24, tp: 5.0, hu: 80, weather: 61, weather_desc: 'Hujan Ringan' },
    ],
    [
      { local_datetime: '2026-12-17 09:00:00', t: 19, tp: 0, hu: 74, weather: 1, weather_desc: 'Cerah Berawan' },
      { local_datetime: '2026-12-17 12:00:00', t: 25, tp: 0, hu: 70, weather: 1, weather_desc: 'Cerah Berawan' },
      { local_datetime: '2026-12-17 15:00:00', t: 23, tp: 0, hu: 75, weather: 2, weather_desc: 'Berawan' },
    ],
    [
      { local_datetime: '2026-12-18 09:00:00', t: 22, tp: 1.5, hu: 82, weather: 61, weather_desc: 'Hujan Ringan' },
      { local_datetime: '2026-12-18 12:00:00', t: 25, tp: 2.5, hu: 80, weather: 61, weather_desc: 'Hujan Ringan' },
      { local_datetime: '2026-12-18 15:00:00', t: 23, tp: 1.5, hu: 81, weather: 61, weather_desc: 'Hujan Ringan' },
    ],
  ];

  const bmkgDays = mapBmkgSlotsToDaily(bmkgSlots);
  assert.equal(bmkgDays.length, 3);
  assert.equal(bmkgDays[0].precipitationMm, 12.5);
  assert.equal(bmkgDays[0].slotsCount, 3);
  assert.equal(bmkgDays[0].tempMax, 26);
  assert.equal(bmkgDays[0].tempMin, 20);
  assert.equal(bmkgDays[0].weatherDesc, 'Hujan Sedang');
  assert.equal(bmkgDays[0].source, 'bmkg');

  const openMeteoDays = [
    { date: '2026-12-16', tempMax: 27, tempMin: 18, precipitationMm: 4, weatherCode: 2 },
    { date: '2026-12-17', tempMax: 27, tempMin: 18, precipitationMm: 2, weatherCode: 2 },
    { date: '2026-12-18', tempMax: 26, tempMin: 18, precipitationMm: 8, weatherCode: 61 },
    { date: '2026-12-19', tempMax: 25, tempMin: 17, precipitationMm: 60, weatherCode: 63 },
    { date: '2026-12-20', tempMax: 24, tempMin: 17, precipitationMm: 50, weatherCode: 95 },
  ];

  const hybrid = mergeHybrid5DayForecast({
    bmkgDays,
    openMeteoDays,
    latitude: 4.5972,
    longitude: 96.8195,
    adm4Code: '11.04.07.2001',
    adm4Label: 'Arul Badak, Pegasing',
    bmkgCentroid: { lat: 4.6012, lng: 96.8211 },
  });

  assert.equal(hybrid.days.length, 5);
  assert.equal(hybrid.sourceMode, 'bmkg_hybrid');
  assert.equal(hybrid.days[0].source, 'bmkg');
  assert.equal(hybrid.days[0].precipitationMm, 12.5);
  assert.equal(hybrid.days[3].source, 'open_meteo');
  assert.equal(hybrid.days[4].source, 'open_meteo');
  assert.equal(hybrid.total5DayRainMm, 128);
  assert.equal(hybrid.recommendedRegime, 'hujan_lebat');
  assert.deepEqual(hybrid.bmkgCentroid, { lat: 4.6012, lng: 96.8211 });

  // Late-evening partial BMKG day (<= 2 slots) reconciles with Open-Meteo full-day envelope
  const partialLateEvening = mergeHybrid5DayForecast({
    bmkgDays: [
      {
        date: '2026-12-16',
        tempMax: 21,
        tempMin: 19,
        precipitationMm: 0.5,
        weatherCode: 2,
        source: 'bmkg',
        slotsCount: 1,
      },
    ],
    openMeteoDays: [
      { date: '2026-12-16', tempMax: 28, tempMin: 17, precipitationMm: 14.2, weatherCode: 61 },
    ],
    latitude: 4.5972,
    longitude: 96.8195,
  });
  assert.equal(partialLateEvening.days[0].precipitationMm, 14.2);
  assert.equal(partialLateEvening.days[0].tempMax, 28);
  assert.equal(partialLateEvening.days[0].tempMin, 17);

  const fallbackOnly = mergeHybrid5DayForecast({
    bmkgDays: [],
    openMeteoDays: openMeteoDays.map((d) => ({ ...d, precipitationMm: 1 })),
    latitude: 4.5972,
    longitude: 96.8195,
  });
  assert.equal(fallbackOnly.sourceMode, 'open_meteo_only');
  assert.equal(fallbackOnly.recommendedRegime, 'kemarau');
});

test('keyless Google Maps satellite embed URL and coffee presets adm4 validation', () => {
  const embed = buildGoogleMapsSatelliteEmbedUrl(4.5972, 96.8195, 17, 'k');
  assert.ok(embed.startsWith('https://maps.google.com/maps?'));
  assert.ok(embed.includes('t=k'));
  assert.ok(embed.includes('z=17'));
  assert.ok(embed.includes('output=embed'));
  assert.ok(!embed.includes('key='));

  for (const preset of COFFEE_REGION_PRESETS) {
    assert.ok(normalizeBmkgAdm4(preset.adm4Code), `Invalid adm4Code on preset ${preset.label}`);
    assert.ok(preset.adm4Label.length > 5);
  }
});

import {
  calculateFertilizerCostFromSackPrice,
  getFertilizerBagWeightKg,
  inferKioskKeyFromFertilizerName,
} from './fertilizerEngine';
import { getCultivarsBySpecies } from './coffeeCultivars';
import { parseFlexibleDecimal, sanitizeDecimalDraft } from '../utils/numberInput';

test('parseFlexibleDecimal and sanitizeDecimalDraft accept Indonesian commas and dots seamlessly', () => {
  assert.equal(sanitizeDecimalDraft('12,50kg'), '12,50');
  assert.equal(sanitizeDecimalDraft('1.250,5'), '1.250,5');
  assert.equal(parseFlexibleDecimal('12,5'), 12.5);
  assert.equal(parseFlexibleDecimal('0.75'), 0.75);
  assert.equal(parseFlexibleDecimal('92,55'), 92.55);
  assert.equal(parseFlexibleDecimal('1.250,5'), 1250.5);
  assert.equal(parseFlexibleDecimal('125000'), 125000);
  assert.equal(parseFlexibleDecimal('1,250'), 1.25);
  assert.ok(Number.isNaN(parseFlexibleDecimal('')));
  assert.ok(Number.isNaN(parseFlexibleDecimal('abc')));
});

test('fertilizer sack weights use 25 kg/sak for Borate and 50 kg/sak for standard fertilizers', () => {
  assert.equal(getFertilizerBagWeightKg('borate'), 25);
  assert.equal(getFertilizerBagWeightKg('Borate / HGFB (B)'), 25);
  assert.equal(getFertilizerBagWeightKg('urea'), 50);
  assert.equal(getFertilizerBagWeightKg('NPK Phonska (15-15-15)'), 50);
  assert.equal(inferKioskKeyFromFertilizerName('Borate / HGFB (B)'), 'borate');

  const borateCost = calculateFertilizerCostFromSackPrice(37.5, 400000, 'Borate / HGFB (B)');
  assert.equal(borateCost.bagWeightKg, 25);
  assert.equal(borateCost.sacks, 1.5);
  assert.equal(borateCost.totalCostIdr, 600000);

  const ureaCost = calculateFertilizerCostFromSackPrice(125, 135000, 'Urea (46% N)');
  assert.equal(ureaCost.bagWeightKg, 50);
  assert.equal(ureaCost.sacks, 2.5);
  assert.equal(ureaCost.totalCostIdr, 337500);
});

test('tidak_diketahui species and expanded Indonesian cultivar catalog work cleanly', () => {
  const unknownCultivars = getCultivarsBySpecies('tidak_diketahui');
  assert.ok(unknownCultivars.some((c) => c.id === 'tidak_diketahui_kebun_rakyat'));
  assert.ok(getCultivarsBySpecies('arabika').length >= 8);
  assert.ok(getCultivarsBySpecies('robusta').length >= 8);

  const conv = convertCoffeeHarvest({
    species: 'tidak_diketahui',
    cherryKg: 100.5,
    redCherryPercent: 90.5,
    processMethod: 'full_washed',
    defectPercent: 3.5,
    moisturePercent: 12.5,
    pricePerKgIdr: 85000,
    priceUnit: 'green_bean',
  });
  assert.ok(conv.greenBeanKg > 15 && conv.greenBeanKg < 25);
  assert.ok(conv.grossRevenueIdr > 0);
});

test('researcher access whitelist enforces Google verified admin / Firestore admins collection and blocks demo mode', () => {
  assert.equal(isBootstrappedAdminEmail(BOOTSTRAPPED_ADMIN_EMAIL.toUpperCase(), true), true);
  assert.equal(isBootstrappedAdminEmail(BOOTSTRAPPED_ADMIN_EMAIL, false), false);
  assert.equal(isBootstrappedAdminEmail('petani@example.com', true), false);

  // Bootstrapped admin and whitelisted admins/{uid} resolve to researcher_admin when emailVerified
  assert.equal(
    resolveEffectiveCloudRole({
      email: BOOTSTRAPPED_ADMIN_EMAIL,
      emailVerified: true,
      isInAdminsCollection: false,
    }),
    'researcher_admin'
  );
  assert.equal(
    resolveEffectiveCloudRole({
      email: 'peneliti.tim@ugm.ac.id',
      emailVerified: true,
      isInAdminsCollection: true,
    }),
    'researcher_admin'
  );
  // Regular farmer or unverified user cannot gain researcher_admin
  assert.equal(
    resolveEffectiveCloudRole({
      email: 'petani@gmail.com',
      emailVerified: true,
      isInAdminsCollection: false,
    }),
    'farmer_binaan'
  );
  assert.equal(
    resolveEffectiveCloudRole({
      email: 'peneliti.tim@ugm.ac.id',
      emailVerified: false,
      isInAdminsCollection: true,
    }),
    'farmer_binaan'
  );

  // Demo mode is always blocked from researcher mode even if profile claims researcher_admin
  assert.equal(
    canAccessResearcherMode({ isDemoMode: true, role: 'researcher_admin', approvalStatus: 'approved' }),
    false
  );
  assert.equal(
    canAccessResearcherMode({ isDemoMode: false, role: 'farmer_binaan', approvalStatus: 'approved' }),
    false
  );
  assert.equal(
    canAccessResearcherMode({ isDemoMode: false, role: 'researcher_admin', approvalStatus: 'pending' }),
    false
  );
  assert.equal(
    canAccessResearcherMode({ isDemoMode: false, role: 'researcher_admin', approvalStatus: 'approved' }),
    true
  );

  // Self and bootstrapped owner cannot be demoted accidentally
  assert.equal(
    canManageMemberRole({
      targetEmail: BOOTSTRAPPED_ADMIN_EMAIL,
      targetUid: 'uid-owner',
      actorUid: 'uid-other-admin',
    }),
    false
  );
  assert.equal(
    canManageMemberRole({
      targetEmail: 'admin2@ugm.ac.id',
      targetUid: 'uid-admin2',
      actorUid: 'uid-admin2',
    }),
    false
  );
  assert.equal(
    canManageMemberRole({
      targetEmail: 'anggota@gmail.com',
      targetUid: 'uid-member',
      actorUid: 'uid-admin2',
    }),
    true
  );
});

import {
  DELETE_FIELD_SENTINEL,
  buildBlockWritePayload,
  resolveOutboxPayload,
} from '../lib/firestoreSanitize';

test('buildBlockWritePayload and resolveOutboxPayload preserve integer types and clear removed BMKG fields offline', () => {
  const deleteMarker = { __del: true };
  const outboxPatch = buildBlockWritePayload(
    {
      ownerUid: 'u1',
      blockName: 'Blok Arul Badak',
      treeCount: 1600.4,
      plantYear: 2019.6,
      bmkgAdm4Code: undefined,
      bmkgAdm4Label: '',
    },
    { isNew: false, forOutbox: true }
  );

  assert.equal('ownerUid' in outboxPatch, false);
  assert.equal(outboxPatch.treeCount, 1600);
  assert.equal(outboxPatch.plantYear, 2020);
  assert.equal(outboxPatch.bmkgAdm4Code, DELETE_FIELD_SENTINEL);
  assert.equal(outboxPatch.bmkgAdm4Label, DELETE_FIELD_SENTINEL);

  const flushedUpdate = resolveOutboxPayload(outboxPatch, 'update', deleteMarker);
  assert.deepEqual(flushedUpdate.bmkgAdm4Code, deleteMarker);
  assert.deepEqual(flushedUpdate.bmkgAdm4Label, deleteMarker);

  const newSet = resolveOutboxPayload(
    {
      ownerUid: 'u1',
      treeCount: 1200.2,
      bmkgAdm4Code: '',
      bmkgAdm4Label: '',
    },
    'set',
    deleteMarker
  );
  assert.equal(newSet.ownerUid, 'u1');
  assert.equal(newSet.treeCount, 1200);
  assert.equal('bmkgAdm4Code' in newSet, false);
  assert.equal('bmkgAdm4Label' in newSet, false);
});

test('manual input values work cleanly across cultivar lookup, harvest conversion, and spray tank calculator', () => {
  const manualCultivar = getCultivarById('Lokal Ateng Super');
  assert.equal(manualCultivar.id, 'Lokal Ateng Super');
  assert.ok(manualCultivar.name.includes('Lokal Ateng Super'));

  const manualSpeciesCultivars = getCultivarsBySpecies('excelsa');
  assert.ok(manualSpeciesCultivars.length >= 1);

  const hsHarvest = convertCoffeeHarvest({
    species: 'excelsa',
    cherryKg: 500,
    redCherryPercent: 92,
    processMethod: 'Wine Process',
    defectPercent: 3,
    moisturePercent: 12.5,
    pricePerKgIdr: 45000,
    priceUnit: 'parchment_hs',
  });
  assert.equal(hsHarvest.parchmentHsKg, 115);
  assert.equal(hsHarvest.grossRevenueIdr, Math.round(115 * 45000));

  const customTank = calculateSprayTankMix(25, 2, 'ml', 400);
  assert.equal(customTank.tankVolumeLiters, 25);
  assert.equal(customTank.dosePerTank, 50);
  assert.equal(customTank.estimatedTanksPerHa, 16);
});

import {
  getAvailableFinancialYears,
  resolveDefaultPeriodYear,
  summarizeBlockFinancialsByYear,
} from './harvestCashbookEngine';
import {
  getOutboxStorageKey,
  isServerTimestampNewer,
  readCachedCloudWorkspace,
  saveCachedCloudWorkspace,
  toIsoTimestamp,
} from '../lib/offlineWorkspaceCache';
import {
  buildWeatherCacheKey,
  readCachedWeatherSummary,
  saveCachedWeatherSummary,
} from '../utils/locationWeatherClient';

test('year-filtered KPI helpers prevent silent multi-year summation', () => {
  const harvests = [
    {
      id: 'h25',
      ownerUid: 'u1',
      blockId: 'b1',
      date: '2025-07-01',
      cherryKg: 400,
      redCherryPercent: 90,
      processMethod: 'full_washed' as const,
      greenBeanKg: 72,
      grossRevenueIdr: 7200000,
    },
    {
      id: 'h26',
      ownerUid: 'u1',
      blockId: 'b1',
      date: '2026-07-01',
      cherryKg: 600,
      redCherryPercent: 95,
      processMethod: 'full_washed' as const,
      greenBeanKg: 110,
      grossRevenueIdr: 11000000,
    },
  ];
  const cashbook = [
    {
      id: 'c25',
      ownerUid: 'u1',
      blockId: 'b1',
      date: '2025-07-01',
      type: 'expense' as const,
      category: 'Tenaga Petik',
      description: 'Upah 2025',
      amountIdr: 2000000,
    },
    {
      id: 'c26',
      ownerUid: 'u1',
      blockId: 'b1',
      date: '2026-07-01',
      type: 'expense' as const,
      category: 'Tenaga Petik',
      description: 'Upah 2026',
      amountIdr: 3300000,
    },
  ];

  const years = getAvailableFinancialYears(harvests, cashbook);
  assert.deepEqual(years, [2026, 2025]);
  assert.equal(resolveDefaultPeriodYear(years, 2026), 2026);
  assert.equal(resolveDefaultPeriodYear(years, 2027), 2026);
  assert.equal(resolveDefaultPeriodYear([], 2026), 2026);

  const s2026 = summarizeBlockFinancialsByYear(1.0, harvests, cashbook, 2026);
  assert.equal(s2026.totalGreenBeanKg, 110);
  assert.equal(s2026.totalExpenseIdr, 3300000);
  assert.equal(s2026.hppPerKgGreenBean, 30000);

  const sAll = summarizeBlockFinancialsByYear(1.0, harvests, cashbook, 'all');
  assert.equal(sAll.totalGreenBeanKg, 182);
  assert.equal(sAll.totalExpenseIdr, 5300000);
});

test('offline outbox storage keys isolate accounts and conflict timestamp checks detect newer server writes', () => {
  assert.notEqual(getOutboxStorageKey('uid-farmer-a'), getOutboxStorageKey('uid-farmer-b'));
  assert.ok(getOutboxStorageKey('uid-farmer-a').includes('uid-farmer-a'));

  const baseIso = '2026-12-19T10:00:00.000Z';
  const newerFsTs = { toDate: () => new Date('2026-12-19T10:05:00.000Z') };
  const olderFsTs = { toDate: () => new Date('2026-12-19T09:59:00.000Z') };
  const secondsObj = { seconds: Math.floor(Date.parse('2026-12-19T10:02:00.000Z') / 1000) };

  assert.equal(toIsoTimestamp(newerFsTs), '2026-12-19T10:05:00.000Z');
  assert.equal(toIsoTimestamp(secondsObj), '2026-12-19T10:02:00.000Z');
  assert.equal(isServerTimestampNewer(newerFsTs, baseIso), true);
  assert.equal(isServerTimestampNewer(olderFsTs, baseIso), false);
  assert.equal(isServerTimestampNewer(undefined, baseIso), false);
  assert.equal(isServerTimestampNewer(newerFsTs, undefined), false);
});

import { escapeCsvCell, formatShortDate, todayIsoDate } from '../utils/formatters';
import { buildResearchBenchmarkCsv } from './coopAnalyticsEngine';

test('todayIsoDate and formatShortDate handle local calendar dates without UTC drift', () => {
  const earlyLocalMorning = new Date(2026, 0, 5, 0, 30);
  assert.equal(todayIsoDate(earlyLocalMorning), '2026-01-05');

  const formatted = formatShortDate('2026-12-19');
  assert.ok(formatted.includes('19'), `Expected day 19 in formatted date: ${formatted}`);
  assert.ok(formatted.includes('2026'), `Expected year 2026 in formatted date: ${formatted}`);
  assert.equal(formatShortDate(''), '-');
});

test('escapeCsvCell neutralizes spreadsheet formula injection and escapes quotes', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), '"\'=SUM(A1:A2)"');
  assert.equal(escapeCsvCell('+123'), '"\'+123"');
  assert.equal(escapeCsvCell('-200'), '"\'-200"');
  assert.equal(escapeCsvCell('@cmd'), '"\'@cmd"');
  assert.equal(escapeCsvCell('\tfoo'), '"\'\tfoo"');
  assert.equal(escapeCsvCell('Blok "Utara"'), '"Blok ""Utara"""');
  assert.equal(escapeCsvCell(null), '""');
});

test('buildDuesCsv and buildResearchBenchmarkCsv neutralize formula-like names', () => {
  const evilMember = {
    ...DEMO_USERS[0],
    uid: 'u-evil',
    fullName: '=HYPERLINK("http://evil.test","Klik")',
    villageName: '@desa',
  };
  const duesCsv = buildDuesCsv([evilMember], [], 2026, 50000, 2026, 12);
  assert.ok(duesCsv.includes('"\'=HYPERLINK(""http://evil.test"",""Klik"")"'));
  assert.ok(duesCsv.includes('"\'@desa"'));

  const evilBlock = {
    ...DEMO_BLOCKS[0],
    blockName: '+Blok A',
    farmerName: '-Petani B',
  };
  const bench = buildResearchBenchmark([evilBlock], {}, {}, {}, 'all');
  const benchCsv = buildResearchBenchmarkCsv(bench.rows);
  assert.ok(benchCsv.includes('"\'+Blok A"'));
  assert.ok(benchCsv.includes('"\'-Petani B"'));
  assert.ok(benchCsv.includes('Produktivitas (kg GB/ha)'));
});

import {
  validateAnnouncementInput,
  validateCoopSettingsInput,
  validateUserProfileInput,
} from './coopAnalyticsEngine';

test('coop settings, user profile, and announcement validators mirror Firestore rules limits', () => {
  assert.equal(
    validateCoopSettingsInput({ coopName: 'A', defaultMonthlyAmountIdr: 50000, dueDayOfMonth: 10 }).ok,
    false
  );
  assert.equal(
    validateCoopSettingsInput({ coopName: 'Koperasi Kopi Gayo', defaultMonthlyAmountIdr: 50000, dueDayOfMonth: 29 }).ok,
    false
  );
  assert.equal(
    validateCoopSettingsInput({ coopName: 'Koperasi Kopi Gayo', defaultMonthlyAmountIdr: -1, dueDayOfMonth: 10 }).ok,
    false
  );
  const validSettings = validateCoopSettingsInput({
    coopName: '  Koperasi Kopi Gayo  ',
    defaultMonthlyAmountIdr: 50000.4,
    dueDayOfMonth: 15.2,
  });
  assert.equal(validSettings.ok, true);
  assert.deepEqual(validSettings.sanitized, {
    coopName: 'Koperasi Kopi Gayo',
    defaultMonthlyAmountIdr: 50000,
    dueDayOfMonth: 15,
  });

  assert.equal(validateUserProfileInput({ fullName: '   ' }).ok, false);
  assert.equal(validateUserProfileInput({ fullName: 'x'.repeat(121) }).ok, false);
  const validProfile = validateUserProfileInput({
    fullName: '  Budi Santoso ',
    villageName: '  Arul Badak ',
    farmerGroup: ' Poktan Sejahtera ',
  });
  assert.equal(validProfile.ok, true);
  assert.deepEqual(validProfile.sanitized, {
    fullName: 'Budi Santoso',
    villageName: 'Arul Badak',
    farmerGroup: 'Poktan Sejahtera',
  });

  assert.equal(
    validateAnnouncementInput({ title: 'Hi', body: 'Isi lengkap pengumuman', category: 'info' }).ok,
    false
  );
  assert.equal(
    validateAnnouncementInput({ title: 'Rapat Rutin', body: 'Isi', category: 'x' }).ok,
    false
  );
  const validAnn = validateAnnouncementInput({
    title: '  Rapat Rutin  ',
    body: '  Membahas jadwal panen raya. ',
    category: '  jadwal ',
    targetGroup: ' Poktan A ',
  });
  assert.equal(validAnn.ok, true);
  assert.equal(validAnn.sanitized?.targetGroup, 'Poktan A');
});

import {
  makeValidFirestoreDocId,
  parseAndValidateBackupJson,
  prepareBlockForCloudImport,
} from './backupEngine';
import {
  buildHarvestCsv,
  buildUpcomingReminders,
  filterAnnouncementsForGroup,
  validateDueNote,
} from './coopAnalyticsEngine';
import {
  buildFarmerCashflowPdfModel,
  buildResearcherPdfModel,
  sanitizeReportApproval,
} from './pdfReportData';
import { DEMO_COOP_SETTINGS } from '../data/demoSeedData';

test('backupEngine validates JSON, sanitizes Firestore IDs, counts records, and remaps ownerUid', () => {
  assert.equal(parseAndValidateBackupJson('{broken').ok, false);
  assert.equal(parseAndValidateBackupJson(JSON.stringify({ blocks: [] })).ok, false);
  assert.equal(makeValidFirestoreDocId('bad/id with spaces!', 'blk', 0), 'bad_id_with_spaces_');

  const raw = JSON.stringify({
    exportedAt: '2026-12-20T00:00:00.000Z',
    blocks: [{ ...DEMO_BLOCKS[0], id: 'blk/lama 1' }],
    harvestsByBlock: {
      'blk/lama 1': [{ ...DEMO_HARVEST_LOGS[0], id: 'harv/1' }],
    },
    cashbookByBlock: {
      'blk/lama 1': [{ ...DEMO_CASHBOOK_ENTRIES[0], id: 'cash:1' }],
    },
  });
  const parsed = parseAndValidateBackupJson(raw);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data?.counts.blocks, 1);
  assert.equal(parsed.data?.counts.harvests, 1);
  assert.equal(parsed.data?.counts.cashbook, 1);
  assert.equal(parsed.data?.counts.totalRecords, 3);
  const newBlockId = parsed.data!.blocks[0].id;
  assert.match(newBlockId, /^[a-zA-Z0-9_-]{1,128}$/);
  assert.equal(parsed.data?.harvestsByBlock[newBlockId]?.[0].blockId, newBlockId);

  const cloudBlock = prepareBlockForCloudImport(parsed.data!.blocks[0], 'uid-cloud-target');
  assert.equal(cloudBlock.ownerUid, 'uid-cloud-target');
  assert.equal(cloudBlock.id, newBlockId);
});

test('waived dues status, notes, due note validation, and CSV export work accurately', () => {
  const dues = [
    { id: 'd1', memberUid: 'u1', year: 2026, month: 1, status: 'paid' as const, amountIdr: 50000, paidAt: '2026-01-05' },
    {
      id: 'd2',
      memberUid: 'u1',
      year: 2026,
      month: 2,
      status: 'waived' as const,
      amountIdr: 50000,
      note: 'Dibebaskan karena gagal panen',
    },
  ];
  const res = evaluateMemberDues('u1', dues, 2026, 50000, 2026, 3);
  assert.equal(res.paidMonthsCount, 1);
  assert.equal(res.waivedMonthsCount, 1);
  assert.equal(res.settledMonthsCount, 2);
  assert.deepEqual(res.overdueMonths, [3]);
  assert.equal(res.totalPaidYearIdr, 50000);
  assert.equal(res.cells[1].state, 'waived');
  assert.equal(res.cells[1].note, 'Dibebaskan karena gagal panen');

  const csv = buildDuesCsv([{ ...DEMO_USERS[0], uid: 'u1', fullName: 'Petani Uji' }], dues, 2026, 50000, 2026, 3);
  assert.ok(csv.includes('Dibebaskan'));
  assert.ok(csv.includes('Dibebaskan karena gagal panen'));

  assert.equal(validateDueNote('x'.repeat(301)).ok, false);
  assert.equal(validateDueNote('  OK  ').sanitized, 'OK');
});

test('buildHarvestCsv neutralizes formula cells and includes yields', () => {
  const csv = buildHarvestCsv('=Blok Bahaya', [
    {
      ...DEMO_HARVEST_LOGS[0],
      notes: '@catatan',
      cherryKg: 100,
      greenBeanKg: 18,
    },
  ]);
  assert.ok(csv.includes('"\'=Blok Bahaya"'));
  assert.ok(csv.includes('"\'@catatan"'));
  assert.ok(csv.includes('18'));
});

test('filterAnnouncementsForGroup and buildUpcomingReminders surface relevant items', () => {
  const anns = [
    { id: 'a1', title: 'Umum', body: 'x', category: 'info' as const, targetGroup: 'Semua Poktan', authorUid: 'a' },
    { id: 'a2', title: 'Khusus A', body: 'x', category: 'jadwal' as const, targetGroup: 'Poktan A', authorUid: 'a' },
    { id: 'a3', title: 'Khusus B', body: 'x', category: 'penting' as const, targetGroup: 'Poktan B', authorUid: 'a' },
  ];
  const filtered = filterAnnouncementsForGroup(anns, 'Poktan A');
  assert.equal(filtered.targeted.length, 2);
  assert.equal(filtered.hiddenCount, 1);

  const duesEval = evaluateMemberDues('u1', [], 2026, 50000, 2026, 12);
  const reminders = buildUpcomingReminders({
    fieldLogs: [
      {
        id: 'fl1',
        ownerUid: 'u1',
        blockId: 'b1',
        date: '2026-12-01',
        category: 'opt',
        targetId: 'pbko',
        targetName: 'PBKo',
        evidenceScore: 80,
        gateTier: 'Tervalidasi',
        severity: 'high',
        affectedTreesCount: 5,
        actionTaken: 'Sanitasi',
        recheckDate: '2026-12-10',
        status: 'monitoring',
      },
    ],
    duesEval,
    coopSettings: DEMO_COOP_SETTINGS,
    fertilizations: [
      {
        id: 'ft1',
        ownerUid: 'u1',
        blockId: 'b1',
        date: '2026-12-15',
        stageCode: 'AWAL_HUJAN',
        fertilizerType: 'Dolomit (18% MgO)',
        totalKg: 100,
        totalCostIdr: 100000,
      },
    ],
    now: new Date(2026, 11, 20, 12, 0),
  });
  assert.ok(reminders.some((r) => r.kind === 'opt_recheck' && r.urgency === 'overdue'));
  assert.ok(reminders.some((r) => r.kind === 'dues'));
  assert.ok(reminders.some((r) => r.kind === 'fertilizer_gap'));
});

test('pdfReportData strictly uses real farmer inputs, omits empty approval, and supports unlimited signatories', () => {
  assert.equal(sanitizeReportApproval({ signatories: [{ id: '1', name: '  ', role: '' }] }).signatories.length, 0);
  const many = sanitizeReportApproval({
    city: 'Takengon',
    dateIso: '2026-12-20',
    signatories: [
      { id: '1', name: 'A', role: 'Ketua' },
      { id: '2', name: 'B', role: 'Sekretaris' },
      { id: '3', name: 'C', role: 'Bendahara' },
      { id: '4', name: 'D', role: 'Peneliti' },
    ],
  });
  assert.equal(many.signatories.length, 4);

  const emptyModel = buildFarmerCashflowPdfModel({
    block: DEMO_BLOCKS[0],
    harvests: [],
    cashbook: [],
    periodYear: 2026,
  });
  assert.equal(emptyModel.hasAnyData, false);
  assert.equal(emptyModel.totals.incomeIdr, 0);
  assert.equal(emptyModel.totals.expenseIdr, 0);
  assert.equal(emptyModel.transactions.length, 0);
  assert.equal(emptyModel.harvests.length, 0);

  const populated = buildFarmerCashflowPdfModel({
    block: DEMO_BLOCKS[0],
    harvests: DEMO_HARVEST_LOGS.filter((h) => h.blockId === DEMO_BLOCKS[0].id),
    cashbook: DEMO_CASHBOOK_ENTRIES.filter((c) => c.blockId === DEMO_BLOCKS[0].id),
    periodYear: 'all',
  });
  assert.equal(populated.hasAnyData, true);
  assert.ok(populated.totals.transactionCount > 0);
  assert.equal(
    populated.transactions[populated.transactions.length - 1].runningBalanceIdr,
    populated.totals.netProfitIdr
  );

  const resModel = buildResearcherPdfModel({
    coopSettings: DEMO_COOP_SETTINGS,
    members: DEMO_USERS,
    blocks: DEMO_BLOCKS,
    harvestsByBlock: { [DEMO_BLOCKS[0].id]: DEMO_HARVEST_LOGS },
    cashbookByBlock: { [DEMO_BLOCKS[0].id]: DEMO_CASHBOOK_ENTRIES },
    fieldLogsByBlock: {},
    dues: DEMO_DUES_RECORDS,
    announcements: [],
    benchmarkYear: 'all',
    speciesFilter: 'all',
    duesYear: 2026,
    currentYear: 2026,
    currentMonth: 12,
  });
  assert.equal(resModel.summary.totalBlocks, DEMO_BLOCKS.length);
  assert.ok(resModel.duesMatrix.length > 0);
  assert.ok(resModel.blocksDetail.length === DEMO_BLOCKS.length);
});

import {
  buildBenchmarkXlsxSheets,
  buildCashbookXlsxSheet,
  buildDuesXlsxSheet,
  buildFertilizationXlsxSheet,
  buildFieldLogXlsxSheet,
  buildHarvestXlsxSheet,
  createXlsxWorkbook,
  sanitizeExcelCell,
  sanitizeExcelSheetName,
} from '../utils/xlsxExport';

test('xlsxExport neutralizes formulas, preserves numeric cells, and builds valid multi-sheet workbooks', () => {
  // Formula-injection neutralization on strings while keeping numbers numeric
  assert.equal(sanitizeExcelCell('=SUM(A1:A5)'), "'=SUM(A1:A5)");
  assert.equal(sanitizeExcelCell('+123'), "'+123");
  assert.equal(sanitizeExcelCell('-10'), "'-10");
  assert.equal(sanitizeExcelCell('@cmd'), "'@cmd");
  assert.equal(sanitizeExcelCell('\tformula'), "'\tformula");
  assert.equal(sanitizeExcelCell(125000), 125000);
  assert.equal(sanitizeExcelCell(12.5), 12.5);
  assert.equal(sanitizeExcelCell(Number.NaN), '');
  assert.equal(sanitizeExcelCell(null), '');

  // Sheet name sanitization (max 31 chars, strips illegal Excel chars)
  assert.equal(sanitizeExcelSheetName('Kas: Blok/A?*[2026]'), 'Kas Blok A 2026');
  assert.ok(sanitizeExcelSheetName('A'.repeat(50)).length === 31);

  const cashSheet = buildCashbookXlsxSheet(
    DEMO_BLOCKS[0].blockName,
    DEMO_CASHBOOK_ENTRIES.filter((c) => c.blockId === DEMO_BLOCKS[0].id)
  );
  assert.ok(cashSheet.rows.length > 0);
  assert.equal(typeof cashSheet.rows[0][5], 'number');
  assert.equal(typeof cashSheet.rows[0][7], 'number');

  const harvestSheet = buildHarvestXlsxSheet(
    DEMO_BLOCKS[0].blockName,
    DEMO_HARVEST_LOGS.filter((h) => h.blockId === DEMO_BLOCKS[0].id)
  );
  assert.ok(harvestSheet.rows.length > 0);
  assert.equal(typeof harvestSheet.rows[0][2], 'number');

  const fertSheet = buildFertilizationXlsxSheet(
    DEMO_BLOCKS[0].blockName,
    [
      {
        id: 'f1',
        ownerUid: 'u1',
        blockId: DEMO_BLOCKS[0].id,
        date: '2026-04-12',
        stageCode: 'AWAL_HUJAN',
        fertilizerType: 'Urea (46% N)',
        totalKg: 100,
        totalCostIdr: 270000,
        notes: '=note',
      },
    ],
    { AWAL_HUJAN: 'Tahap 1 — Awal Hujan' }
  );
  assert.equal(fertSheet.rows[0][5], 100);
  assert.equal(fertSheet.rows[0][6], 270000);

  const duesSheet = buildDuesXlsxSheet(
    DEMO_USERS,
    [
      ...DEMO_DUES_RECORDS,
      {
        id: 'd_waived_test',
        memberUid: DEMO_USERS[1].uid,
        year: 2026,
        month: 12,
        amountIdr: 0,
        status: 'waived',
        note: 'Keringanan pasca-hujan',
      },
    ],
    2026,
    DEMO_COOP_SETTINGS.defaultMonthlyAmountIdr,
    2026,
    12
  );
  assert.ok(duesSheet.rows.some((r) => r.includes('Dibebaskan')));
  assert.ok(duesSheet.rows.some((r) => String(r[r.length - 1]).includes('Keringanan pasca-hujan')));

  const benchmark = buildResearchBenchmark(
    DEMO_BLOCKS,
    { [DEMO_BLOCKS[0].id]: DEMO_HARVEST_LOGS },
    { [DEMO_BLOCKS[0].id]: DEMO_CASHBOOK_ENTRIES },
    {},
    'all'
  );
  const benchmarkSheets = buildBenchmarkXlsxSheets(benchmark.rows, benchmark.treatmentSummary);
  assert.equal(benchmarkSheets.length, 2);
  const wb = createXlsxWorkbook(benchmarkSheets);
  assert.deepEqual(wb.SheetNames, ['Benchmark Blok', 'Ringkasan Perlakuan']);
  assert.equal(wb.Sheets['Benchmark Blok']['A2'].v, DEMO_BLOCKS[0].blockName);

  const fieldLogSheet = buildFieldLogXlsxSheet(DEMO_BLOCKS[0].blockName, [
    {
      id: 'fl1',
      ownerUid: 'u1',
      blockId: DEMO_BLOCKS[0].id,
      date: '2026-10-10',
      category: 'opt',
      targetId: 'pbko',
      targetName: 'PBKo',
      evidenceScore: 80,
      severity: 'high',
      affectedTreesCount: 12,
      actionTaken: 'Petik bubuk',
      status: 'active',
      notes: '+cek ulang',
    },
  ]);
  assert.equal(fieldLogSheet.rows[0][4], 80);
  const flWb = createXlsxWorkbook([fieldLogSheet]);
  assert.equal(flWb.Sheets['Field Log']['K2'].v, "'+cek ulang");
});

import {
  buildAgronomyIcsCalendar,
  buildSeasonAgronomyCalendar,
} from './agronomyCalendarEngine';
import {
  SNI_TARGET_MOISTURE_PCT,
  analyzePostHarvestBatch,
  validatePostHarvestLogInput,
} from './postHarvestEngine';
import { calculateSprayerCalibration } from '../data/pocketGuideData';
import {
  RESEARCH_DATASET_CODEBOOK,
  RESEARCH_DATASET_HEADERS,
  buildResearchDatasetCsv,
  buildResearchDatasetRows,
  buildResearchDatasetXlsxSheets,
} from './researchDatasetEngine';
import { DEMO_POST_HARVEST_LOGS } from '../data/demoSeedData';

test('agronomyCalendarEngine builds seasonal calendar, conflict waits, OPT rechecks, and RFC 5545 .ics export', () => {
  const cal = buildSeasonAgronomyCalendar({
    block: DEMO_BLOCKS[0],
    fertilizations: [
      {
        id: 'ft-cal-1',
        ownerUid: 'u1',
        blockId: DEMO_BLOCKS[0].id,
        date: '2026-10-10',
        stageCode: 'AWAL_HUJAN',
        fertilizerType: 'Dolomit (18% MgO)',
        totalKg: 100,
        totalCostIdr: 120000,
      },
      {
        id: 'ft-cal-2',
        ownerUid: 'u1',
        blockId: DEMO_BLOCKS[0].id,
        date: '2026-11-05',
        stageCode: 'AWAL_HUJAN',
        fertilizerType: 'SP-36 (36% P2O5)',
        totalKg: 50,
        totalCostIdr: 250000,
      },
    ],
    fieldLogs: [
      {
        id: 'fl-cal-1',
        ownerUid: 'u1',
        blockId: DEMO_BLOCKS[0].id,
        date: '2026-06-01',
        category: 'opt',
        targetId: 'pbko',
        targetName: 'PBKo',
        evidenceScore: 85,
        severity: 'high',
        affectedTreesCount: 10,
        actionTaken: 'Petik bubuk',
        recheckDate: '2026-06-15',
        status: 'monitoring',
      },
    ],
    year: 2026,
  });

  assert.equal(cal.year, 2026);
  assert.ok(cal.summaryCounts.phenology >= 4);
  assert.ok(cal.summaryCounts.fertilizer >= 3);
  assert.ok(cal.summaryCounts.conflict_wait >= 2, 'Expected 21-day Dolomit and 14-day SP-36 conflict wait events');
  assert.equal(cal.summaryCounts.opt_recheck, 1);
  assert.ok(cal.events.some((e) => e.date === '2026-10-31' && e.kind === 'conflict_wait'));
  assert.ok(cal.events.some((e) => e.date === '2026-11-19' && e.kind === 'conflict_wait'));
  assert.ok(cal.events.some((e) => e.date === '2026-06-15' && e.kind === 'opt_recheck'));

  const ics = buildAgronomyIcsCalendar('Blok Test; Utara', cal.events.slice(0, 2));
  assert.ok(ics.includes('\r\n'), 'ICS must use CRLF line endings');
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:'));
  assert.ok(ics.includes('BEGIN:VALARM'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
});

test('postHarvestEngine calculates SNI 12.5% drying progress, weather ETA, shrink, and validates inputs', () => {
  const completed = DEMO_POST_HARVEST_LOGS[0];
  const compAnalysis = analyzePostHarvestBatch(completed, null);
  assert.equal(compAnalysis.sniMoistureOk, true);
  assert.ok(compAnalysis.latestMoisturePercent <= SNI_TARGET_MOISTURE_PCT);
  assert.equal(compAnalysis.estimatedDaysToSni125, 0);
  assert.ok(compAnalysis.dryingShrinkPercent !== null && compAnalysis.dryingShrinkPercent > 0);
  assert.ok(compAnalysis.storageShrinkPercent !== null && compAnalysis.storageShrinkPercent > 0);

  const active = DEMO_POST_HARVEST_LOGS[1];
  const dryWeather = {
    latitude: 4.6,
    longitude: 96.8,
    fetchedAt: '2026-12-20T00:00:00.000Z',
    total5DayRainMm: 5,
    recommendedRegime: 'optimal' as const,
    advisory: 'Optimal',
    days: [{ date: '2026-12-20', precipitationMm: 1, weatherCode: 0, tempMin: 16, tempMax: 27, humidityAvg: 65, weatherDesc: 'Cerah' }],
  };
  const rainyWeather = {
    ...dryWeather,
    total5DayRainMm: 95,
    recommendedRegime: 'hujan_lebat' as const,
    days: [{ date: '2026-12-20', precipitationMm: 25, weatherCode: 65, tempMin: 15, tempMax: 21, humidityAvg: 91, weatherDesc: 'Hujan Lebat' }],
  };
  const dryEst = analyzePostHarvestBatch(active, dryWeather);
  const rainyEst = analyzePostHarvestBatch(active, rainyWeather);
  assert.equal(dryEst.weatherRiskLevel, 'optimal');
  assert.equal(rainyEst.weatherRiskLevel, 'risiko_tinggi');
  assert.ok(rainyEst.estimatedDaysToSni125 >= dryEst.estimatedDaysToSni125);

  assert.equal(
    validatePostHarvestLogInput({
      batchCode: 'X',
      startDate: '2026-12-20',
      initialWetKg: 100,
      initialMoisturePercent: 55,
    }).ok,
    false
  );
  assert.equal(
    validatePostHarvestLogInput({
      batchCode: 'BP-99',
      startDate: '2026-12-20',
      initialWetKg: 100,
      initialMoisturePercent: 55,
      storedGreenBeanKg: 20,
      afterStorageGreenBeanKg: 25,
    }).ok,
    false
  );
  assert.equal(
    validatePostHarvestLogInput({
      batchCode: 'BP-99',
      startDate: '2026-12-20',
      initialWetKg: 100,
      initialMoisturePercent: 55,
      storedGreenBeanKg: 20,
      afterStorageGreenBeanKg: 19.6,
      storageDays: 30,
    }).ok,
    true
  );
});

test('calculateSprayerCalibration computes L/ha, tanks, and rejects invalid inputs', () => {
  const res = calculateSprayerCalibration({
    tankLiters: 16,
    nozzleWidthM: 1.5,
    testDistanceM: 20,
    usedWaterLiters: 1.5,
    areaHa: 2,
  });
  assert.ok(res);
  assert.equal(res.testAreaM2, 30);
  assert.equal(res.volumeLitersPerHa, 500);
  assert.equal(res.tanksPerHa, 31.3);
  assert.equal(res.totalWaterForBlockLiters, 1000);
  assert.equal(res.tanksForBlock, 62.5);

  assert.equal(
    calculateSprayerCalibration({
      tankLiters: 0,
      nozzleWidthM: 1.5,
      testDistanceM: 20,
      usedWaterLiters: 1.5,
    }),
    null
  );
});

test('researchDatasetEngine aggregates NPK/MgO/B2O3, OPT incidence, HPP, shrink, XLSX codebook, and CSV for SPSS/R', () => {
  const blk = { ...DEMO_BLOCKS[0], treeCount: 1000, areaHa: 1.0, blockName: '=Blok Uji' };
  const rows = buildResearchDatasetRows({
    blocks: [blk],
    fertilizationsByBlock: {
      [blk.id]: [
        {
          id: 'rf1',
          ownerUid: 'u1',
          blockId: blk.id,
          date: '2026-03-01',
          stageCode: 'AKHIR_HUJAN',
          fertilizerType: 'NPK Phonska',
          totalKg: 100,
          totalCostIdr: 300000,
        },
        {
          id: 'rf2',
          ownerUid: 'u1',
          blockId: blk.id,
          date: '2026-04-01',
          stageCode: 'AKHIR_HUJAN',
          fertilizerType: 'Urea (46% N)',
          totalKg: 50,
          totalCostIdr: 135000,
        },
      ],
    },
    harvestsByBlock: {
      [blk.id]: [
        {
          id: 'rh1',
          ownerUid: 'u1',
          blockId: blk.id,
          date: '2026-07-01',
          cherryKg: 500,
          redCherryPercent: 94,
          moisturePercent: 12.2,
          defectPercent: 3.1,
          processMethod: 'full_washed',
          greenBeanKg: 100,
          grossRevenueIdr: 10000000,
        },
      ],
    },
    cashbookByBlock: {
      [blk.id]: [
        {
          id: 'rc1',
          ownerUid: 'u1',
          blockId: blk.id,
          date: '2026-07-01',
          type: 'income',
          category: 'Penjualan Kopi',
          description: 'Jual GB',
          amountIdr: 10000000,
        },
        {
          id: 'rc2',
          ownerUid: 'u1',
          blockId: blk.id,
          date: '2026-07-02',
          type: 'expense',
          category: 'Pupuk',
          description: 'Beli pupuk',
          amountIdr: 3000000,
        },
      ],
    },
    fieldLogsByBlock: {
      [blk.id]: [
        {
          id: 'rfl1',
          ownerUid: 'u1',
          blockId: blk.id,
          date: '2026-05-01',
          category: 'opt',
          targetId: 'pbko',
          targetName: 'PBKo',
          evidenceScore: 80,
          severity: 'high',
          affectedTreesCount: 50,
          actionTaken: 'Petik bubuk',
          status: 'active',
        },
      ],
    },
    postHarvestLogsByBlock: { [blk.id]: [DEMO_POST_HARVEST_LOGS[0]] },
    yearFilter: 2026,
  });

  assert.equal(rows.length, 1);
  const row = rows[0];
  // NPK Phonska is 15-10-12 in KIOSK_PRODUCTS -> 100kg * 15% = 15 N, 10 P2O5, 12 K2O; Urea 50kg * 46% = 23 N
  assert.equal(row.fert_n_kg, 38);
  assert.equal(row.fert_p2o5_kg, 10);
  assert.equal(row.fert_k2o_kg, 12);
  assert.equal(row.total_green_bean_kg, 100);
  assert.equal(row.hpp_idr_per_kg_gb, 30000);
  assert.equal(row.opt_incidence_pct, 5);
  assert.equal(row.opt_high_severity_count, 1);
  assert.equal(row.post_harvest_batches, 1);
  assert.ok(row.avg_storage_shrink_pct !== null && row.avg_storage_shrink_pct > 0);

  const sheets = buildResearchDatasetXlsxSheets(rows);
  assert.equal(sheets.length, 2);
  assert.equal(sheets[0].name, 'Dataset');
  assert.equal(sheets[1].name, 'Kamus Variabel');
  assert.equal(RESEARCH_DATASET_HEADERS.length, RESEARCH_DATASET_CODEBOOK.length);

  const csv = buildResearchDatasetCsv(rows);
  assert.ok(csv.startsWith('\uFEFF"block_id","block_name",'));
  assert.ok(csv.includes('"\'=Blok Uji"'), 'CSV must neutralize formula injection');
  assert.ok(csv.includes('12.2'), 'CSV must keep dot decimal for SPSS/R');
});

test('offlineWorkspaceCache preserves postHarvestLogsByBlock and weather cache round-trips offline', () => {
  const store = new Map<string, string>();
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;

  try {
    const blk = DEMO_BLOCKS[0];
    const phLog = DEMO_POST_HARVEST_LOGS[0];
    const saveRes = saveCachedCloudWorkspace({
      uid: 'u_offline_test',
      userProfile: {
        uid: 'u_offline_test',
        email: 'petani@example.com',
        displayName: 'Petani Uji',
        role: 'farmer_binaan',
        approvalStatus: 'approved',
        detailMode: 'sederhana',
      },
      coopSettings: DEMO_COOP_SETTINGS,
      announcements: [],
      dues: [],
      members: [],
      blocks: [blk],
      activeBlockId: blk.id,
      fertilizationsByBlock: {},
      harvestsByBlock: {},
      cashbookByBlock: {},
      fieldLogsByBlock: {},
      hotspotsByBlock: {},
      postHarvestLogsByBlock: { [blk.id]: [phLog] },
      cachedAtIso: '2026-12-24T08:00:00.000Z',
      lastServerVerifiedAtIso: '2026-12-24T08:00:00.000Z',
    });
    assert.equal(saveRes.ok, true);

    const restored = readCachedCloudWorkspace('u_offline_test');
    assert.ok(restored);
    assert.equal(restored.postHarvestLogsByBlock?.[blk.id]?.length, 1);
    assert.equal(restored.postHarvestLogsByBlock?.[blk.id]?.[0]?.id, phLog.id);

    const weatherKey = buildWeatherCacheKey(-7.2465, 110.0954, '33.23.09.2001');
    assert.equal(weatherKey, 'bpk_weather_cache_v1_-7.25_110.10_33.23.09.2001');

    saveCachedWeatherSummary(-7.2465, 110.0954, '33.23.09.2001', {
      latitude: -7.2465,
      longitude: 110.0954,
      fetchedAt: '2026-12-24T07:00:00.000Z',
      total5DayRainMm: 22.5,
      recommendedRegime: 'optimal',
      advisory: 'Kondisi jemur cukup baik.',
      sourceMode: 'bmkg_hybrid',
      adm4Code: '33.23.09.2001',
      days: [
        {
          date: '2026-12-24',
          tempMax: 27,
          tempMin: 18,
          precipitationMm: 2.5,
          weatherCode: 1,
          source: 'bmkg',
        },
      ],
    });
    const weatherCached = readCachedWeatherSummary(-7.2461, 110.0952, '33.23.09.2001');
    assert.ok(weatherCached);
    assert.equal(weatherCached.summary.total5DayRainMm, 22.5);
    assert.equal(weatherCached.summary.days[0].source, 'bmkg');
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
    }
  }
});





