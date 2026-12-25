import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DELETE_FIELD_SENTINEL } from './firestoreSanitize';
import {
  compactOutboxQueue,
  extractParentBlockIdFromPath,
  getNextRetryDelayMs,
  isChunkLoadError,
  overlayPendingOutboxOnWorkspace,
  type WorkspaceOverlayState,
} from './offlineOutboxEngine';
import type { OfflineOutboxItem } from '../types/coffee';

function makeItem(overrides: Partial<OfflineOutboxItem> & Pick<OfflineOutboxItem, 'id' | 'action' | 'collectionPath' | 'docId'>): OfflineOutboxItem {
  return {
    ownerUid: 'user_1',
    payload: {},
    createdAtIso: '2026-12-24T01:00:00.000Z',
    label: overrides.id,
    ...overrides,
  };
}

function makeBaseWorkspace(): WorkspaceOverlayState {
  return {
    userProfile: {
      uid: 'user_1',
      email: 'petani@contoh.id',
      displayName: 'Petani Uji',
      role: 'farmer_binaan',
      approvalStatus: 'approved',
      detailMode: 'sederhana',
      farmerGroup: 'Koperasi Gayo',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    coopSettings: {
      id: 'default',
      coopName: 'Koperasi Kopi Nusantara',
      defaultMonthlyAmountIdr: 50000,
      dueDayOfMonth: 10,
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    announcements: [
      {
        id: 'ann_1',
        title: 'Jadwal Panen',
        body: 'Pengumuman lama',
        category: 'info',
        authorUid: 'admin_1',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    dues: [],
    members: [
      {
        uid: 'user_1',
        email: 'petani@contoh.id',
        displayName: 'Petani Uji',
        role: 'farmer_binaan',
        approvalStatus: 'approved',
        detailMode: 'sederhana',
        farmerGroup: 'Koperasi Gayo',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    blocks: [
      {
        id: 'blk_1',
        ownerUid: 'user_1',
        farmerName: 'Petani Uji',
        farmerGroup: 'Koperasi Gayo',
        blockName: 'Blok Kebun Lama',
        cultivarId: 'sigarar_utang',
        species: 'arabika',
        plantYear: 2020,
        areaHa: 1.5,
        treeCount: 2400,
        soilType: 'andisol',
        soilPh: 5.8,
        elevationMdpl: 1450,
        topography: 'bergelombang',
        seedQuality: 'unggul_puslitkoka',
        treatmentProgram: 'terpadu_puslitkoka',
        weatherRegime: 'optimal',
        latitude: 4.6,
        longitude: 96.8,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    fertilizationsByBlock: { blk_1: [] },
    harvestsByBlock: {
      blk_1: [
        {
          id: 'harv_synced',
          ownerUid: 'user_1',
          blockId: 'blk_1',
          date: '2026-12-20',
          cherryKg: 200,
          redCherryPercent: 95,
          processMethod: 'full_washed',
          defectPercent: 2,
          moisturePercent: 12.5,
          parchmentHsKg: 42,
          greenBeanKg: 35,
          pricePerKgIdr: 100000,
          priceUnit: 'green_bean',
          grossRevenueIdr: 3500000,
        },
      ],
    },
    cashbookByBlock: {
      blk_1: [
        {
          id: 'cash_del_me',
          ownerUid: 'user_1',
          blockId: 'blk_1',
          date: '2026-12-20',
          type: 'expense',
          category: 'Lainnya',
          description: 'Akan dihapus offline',
          amountIdr: 50000,
        },
      ],
    },
    fieldLogsByBlock: { blk_1: [] },
    hotspotsByBlock: { blk_1: [] },
    postHarvestLogsByBlock: { blk_1: [] },
  };
}

describe('offlineOutboxEngine', () => {
  it('menggabungkan set + update menjadi satu set dan menghapus sentinel DELETE_FIELD', () => {
    const res = compactOutboxQueue([
      makeItem({
        id: '1',
        action: 'set',
        collectionPath: 'blocks/blk_1/harvest_logs',
        docId: 'harv_1',
        payload: { cherryKg: 100, notes: 'lama', tempFlag: true },
        label: 'Panen 100 kg',
      }),
      makeItem({
        id: '2',
        action: 'update',
        collectionPath: 'blocks/blk_1/harvest_logs',
        docId: 'harv_1',
        payload: { cherryKg: 150, notes: 'baru', tempFlag: DELETE_FIELD_SENTINEL },
        label: 'Ubah panen 150 kg',
      }),
    ]);

    assert.equal(res.length, 1);
    assert.equal(res[0].action, 'set');
    assert.equal(res[0].payload.cherryKg, 150);
    assert.equal(res[0].payload.notes, 'baru');
    assert.equal('tempFlag' in res[0].payload, false);
    assert.equal(res[0].label, 'Ubah panen 150 kg');
  });

  it('menghilangkan pasangan set + delete agar dokumen tidak bangkit lagi di server', () => {
    const res = compactOutboxQueue([
      makeItem({
        id: '1',
        action: 'set',
        collectionPath: 'blocks/blk_1/field_logs',
        docId: 'fl_1',
        payload: { title: 'OPT Baru' },
      }),
      makeItem({
        id: '2',
        action: 'delete',
        collectionPath: 'blocks/blk_1/field_logs',
        docId: 'fl_1',
      }),
    ]);

    assert.deepEqual(res, []);
  });

  it('menggabungkan update + update dan update + delete serta menjaga delete + set', () => {
    const res = compactOutboxQueue([
      makeItem({
        id: '1',
        action: 'update',
        collectionPath: 'blocks',
        docId: 'blk_1',
        baseUpdatedAtIso: '2026-01-01T00:00:00.000Z',
        payload: { blockName: 'Revisi 1' },
      }),
      makeItem({
        id: '2',
        action: 'update',
        collectionPath: 'blocks',
        docId: 'blk_1',
        payload: { soilPh: 6.1, oldNote: DELETE_FIELD_SENTINEL },
      }),
      makeItem({
        id: '3',
        action: 'update',
        collectionPath: 'blocks/blk_1/cashbook_entries',
        docId: 'cash_1',
        payload: { amountIdr: 999 },
      }),
      makeItem({
        id: '4',
        action: 'delete',
        collectionPath: 'blocks/blk_1/cashbook_entries',
        docId: 'cash_1',
      }),
      makeItem({
        id: '5',
        action: 'delete',
        collectionPath: 'blocks/blk_1/hotspot_trees',
        docId: 'hs_1',
      }),
      makeItem({
        id: '6',
        action: 'set',
        collectionPath: 'blocks/blk_1/hotspot_trees',
        docId: 'hs_1',
        payload: { severity: 'berat' },
      }),
    ]);

    assert.equal(res.length, 4);
    assert.equal(res[0].action, 'update');
    assert.equal(res[0].docId, 'blk_1');
    assert.equal(res[0].payload.blockName, 'Revisi 1');
    assert.equal(res[0].payload.soilPh, 6.1);
    assert.equal(res[0].payload.oldNote, DELETE_FIELD_SENTINEL);
    assert.equal(res[0].baseUpdatedAtIso, '2026-01-01T00:00:00.000Z');
    assert.equal(res[1].action, 'delete');
    assert.equal(res[1].docId, 'cash_1');
    assert.equal(res[2].action, 'delete');
    assert.equal(res[2].docId, 'hs_1');
    assert.equal(res[3].action, 'set');
    assert.equal(res[3].docId, 'hs_1');
  });

  it('tidak menggabungkan item berstatus konflik dengan operasi baru', () => {
    const res = compactOutboxQueue([
      makeItem({
        id: 'c1',
        action: 'update',
        collectionPath: 'blocks',
        docId: 'blk_1',
        conflictReason: 'Data server lebih baru',
        payload: { blockName: 'Konflik' },
      }),
      makeItem({
        id: 'n1',
        action: 'delete',
        collectionPath: 'blocks',
        docId: 'blk_1',
      }),
    ]);

    assert.equal(res.length, 2);
    assert.equal(res[0].id, 'c1');
    assert.equal(res[1].id, 'n1');
  });

  it('mempertahankan seluruh item pending di UI & cache saat overlay setelah sinkronisasi parsial', () => {
    const base = makeBaseWorkspace();
    const pending: OfflineOutboxItem[] = [
      makeItem({
        id: 'p_blk_update',
        action: 'update',
        collectionPath: 'blocks',
        docId: 'blk_1',
        payload: { blockName: 'Blok Kebun Offline Terbaru' },
      }),
      makeItem({
        id: 'p_blk_new',
        action: 'set',
        collectionPath: 'blocks',
        docId: 'blk_new',
        payload: { ownerUid: 'user_1', blockName: 'Blok Baru Offline', areaHa: 0.8 },
      }),
      makeItem({
        id: 'p_harv_new',
        action: 'set',
        collectionPath: 'blocks/blk_1/harvest_logs',
        docId: 'harv_pending',
        payload: { blockId: 'blk_1', cherryKg: 320, greenBeanKg: 56 },
      }),
      makeItem({
        id: 'p_ph_new',
        action: 'set',
        collectionPath: 'blocks/blk_1/post_harvest_logs',
        docId: 'ph_pending',
        payload: { blockId: 'blk_1', stage: 'penjemuran', moisturePct: 16.2 },
      }),
      makeItem({
        id: 'p_cash_del',
        action: 'delete',
        collectionPath: 'blocks/blk_1/cashbook_entries',
        docId: 'cash_del_me',
      }),
      makeItem({
        id: 'p_profile',
        action: 'update',
        collectionPath: 'users',
        docId: 'user_1',
        payload: { detailMode: 'profesional' },
      }),
      makeItem({
        id: 'p_settings',
        action: 'set',
        collectionPath: 'coop_settings',
        docId: 'default',
        payload: { coopName: 'Koperasi Offline' },
      }),
      makeItem({
        id: 'p_ann',
        action: 'set',
        collectionPath: 'coop_announcements',
        docId: 'ann_new',
        payload: { title: 'Pengumuman Offline' },
      }),
      makeItem({
        id: 'p_conflict_ignored',
        action: 'set',
        collectionPath: 'blocks/blk_1/harvest_logs',
        docId: 'harv_conflict',
        conflictReason: 'Versi server lebih baru',
        payload: { cherryKg: 999 },
      }),
    ];

    const overlaid = overlayPendingOutboxOnWorkspace(base, pending);

    assert.equal(overlaid.blocks.length, 2);
    assert.equal(overlaid.blocks[0].blockName, 'Blok Kebun Offline Terbaru');
    assert.equal(overlaid.blocks[1].id, 'blk_new');
    assert.deepEqual(overlaid.postHarvestLogsByBlock.blk_new, []);
    assert.equal(overlaid.harvestsByBlock.blk_1.length, 2);
    assert.equal(overlaid.harvestsByBlock.blk_1[0].id, 'harv_pending');
    assert.equal(overlaid.harvestsByBlock.blk_1[1].id, 'harv_synced');
    assert.equal(overlaid.postHarvestLogsByBlock.blk_1.length, 1);
    assert.equal(overlaid.postHarvestLogsByBlock.blk_1[0].id, 'ph_pending');
    assert.equal(overlaid.cashbookByBlock.blk_1.length, 0);
    assert.equal(overlaid.userProfile.detailMode, 'profesional');
    assert.equal(overlaid.coopSettings.coopName, 'Koperasi Offline');
    assert.equal(overlaid.announcements[0].id, 'ann_new');
  });

  it('menghitung backoff retry terbatas dan mengekstrak parent blockId dengan tepat', () => {
    assert.equal(getNextRetryDelayMs(-1), null);
    assert.equal(getNextRetryDelayMs(0), 5000);
    assert.equal(getNextRetryDelayMs(1), 15000);
    assert.equal(getNextRetryDelayMs(2), 45000);
    assert.equal(getNextRetryDelayMs(3), null);

    assert.equal(extractParentBlockIdFromPath('blocks/blk_42/harvest_logs'), 'blk_42');
    assert.equal(extractParentBlockIdFromPath('blocks'), null);
    assert.equal(extractParentBlockIdFromPath('coop_announcements'), null);
  });

  it('mendeteksi pola ChunkLoadError secara akurat', () => {
    assert.equal(
      isChunkLoadError(new Error('Failed to fetch dynamically imported module: https://app/assets/Panen.js')),
      true
    );
    assert.equal(isChunkLoadError(new Error('ChunkLoadError: Loading chunk 12 failed.')), true);
    assert.equal(isChunkLoadError(new Error('Importing a module script failed.')), true);
    assert.equal(isChunkLoadError(new Error('permission-denied: Missing permissions')), false);
    assert.equal(isChunkLoadError(new Error('network-timeout')), false);
  });
});
