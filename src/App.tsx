import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  BookOpen,
  Bug,
  ChevronDown,
  Coins,
  Download,
  FlaskConical,
  Home,
  LineChart,
  Lock,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Upload,
  UserCircle2,
  WifiOff,
} from 'lucide-react';
import { AppLockScreen } from './components/AppLockScreen';
import { BackupRestoreModal } from './components/BackupRestoreModal';
import { PocketGuideModal } from './components/PocketGuideModal';
import { PWAInstallModalButton } from './components/PWAInstallModal';
import { SecuritySettingsModal } from './components/SecuritySettingsModal';
import { ThemePicker } from './components/ThemePicker';
import { UserProfileModal } from './components/UserProfileModal';
import {
  THEME_MODE_STORAGE_KEY,
  THEME_STYLE_STORAGE_KEY,
  applyThemeToDocument,
  resolveThemeMode,
  resolveThemeStyle,
  type ThemeMode,
  type ThemeStyleId,
} from './domain/themeEngine';
import {
  makeValidFirestoreDocId,
  parseAndValidateBackupJson,
  prepareBlockForCloudImport,
  prepareSubDocForCloudImport,
  type ValidatedBackup,
} from './domain/backupEngine';
import {
  DEMO_ANNOUNCEMENTS,
  DEMO_BLOCKS,
  DEMO_CASHBOOK_ENTRIES,
  DEMO_COOP_SETTINGS,
  DEMO_DUES_RECORDS,
  DEMO_FERTILIZATION_LOGS,
  DEMO_FIELD_LOGS,
  DEMO_HARVEST_LOGS,
  DEMO_HOTSPOTS,
  DEMO_POST_HARVEST_LOGS,
  DEMO_USERS,
  DEMO_USER_UID,
} from './data/demoSeedData';
import {
  clearAppLockConfig,
  readAppLockConfig,
  saveAppLockConfig,
  type AppLockConfig,
} from './domain/appLockEngine';
import { canAccessResearcherMode, canManageMemberRole } from './domain/researcherAccess';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  adminSetMemberRole,
  adminUpdateMemberStatus,
  clearConflictedOutboxItems,
  deleteCloudAnnouncement,
  deleteCloudSubDoc,
  discardOfflineOutboxItem,
  ensureCloudUserProfile,
  fetchFreshCloudUserProfileFromServer,
  flushOfflineOutbox,
  loadCloudBlockDetails,
  loadCloudBlockResearchExtras,
  loadCloudBlockSummaryDetails,
  loadCloudCoopBundle,
  readOfflineOutbox,
  runWithConcurrency,
  saveCloudAnnouncement,
  saveCloudBlock,
  saveCloudCoopSettings,
  saveCloudDue,
  saveCloudSubDoc,
  updateOwnUserProfile,
} from './lib/coffeeStore';
import {
  canFlushOutboxForMember,
  isOfflineOrNetworkError,
  readCachedCloudWorkspace,
  readCachedCloudWorkspaceAsync,
  saveCachedCloudWorkspace,
  updateCachedUserProfileStatus,
  type CachedCloudWorkspace,
} from './lib/offlineWorkspaceCache';
import {
  applyOfflineAppUpdate,
  getOfflineReadinessSnapshot,
  inspectCachedOfflineMedia,
  subscribeOfflineReadiness,
  warmOfflineMediaAssets,
  type OfflineReadinessSnapshot,
} from './lib/offlineAssets';
import {
  getNextRetryDelayMs,
  isChunkLoadError,
  overlayPendingOutboxOnWorkspace,
} from './lib/offlineOutboxEngine';
import { auth, googleProvider } from './lib/firebase';
import type {
  CashbookEntry,
  CoffeeBlock,
  CoopAnnouncement,
  CoopDueRecord,
  CoopSettings,
  DetailMode,
  FertilizationLog,
  FieldLog,
  HarvestLog,
  HotspotTree,
  MainTabId,
  OfflineOutboxItem,
  PostHarvestLog,
  UserProfile,
  UserRole,
} from './types/coffee';
import { downloadTextFile, todayIsoDate } from './utils/formatters';
import { AuthGateView } from './views/AuthGateView';
import { BerandaView } from './views/BerandaView';
import { OnboardingBlockView } from './views/OnboardingBlockView';

function lazyWithChunkRetry<T extends React.ComponentType<any>>(
  loader: () => Promise<{ default: T }>,
  key: string
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    const flagKey = `bpk_chunk_reload_${key}`;
    try {
      const mod = await loader();
      try {
        sessionStorage.removeItem(flagKey);
      } catch {
        // ignore storage restrictions
      }
      return mod;
    } catch (err) {
      const canReload =
        typeof window !== 'undefined' &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) &&
        isChunkLoadError(err);
      let alreadyReloaded = false;
      try {
        alreadyReloaded = sessionStorage.getItem(flagKey) === '1';
      } catch {
        alreadyReloaded = true;
      }
      if (canReload && !alreadyReloaded) {
        try {
          sessionStorage.setItem(flagKey, '1');
        } catch {
          // ignore
        }
        await applyOfflineAppUpdate().catch(() => {
          window.location.reload();
        });
        return new Promise<{ default: T }>(() => {
          // Wait for reload triggered by update/fallback
        });
      }
      throw err;
    }
  });
}

const DokterKopiView = lazyWithChunkRetry(
  () => import('./views/DokterKopiView').then((m) => ({ default: m.DokterKopiView })),
  'dokter'
);
const KebunPupukView = lazyWithChunkRetry(
  () => import('./views/KebunPupukView').then((m) => ({ default: m.KebunPupukView })),
  'kebun'
);
const PanenKasView = lazyWithChunkRetry(
  () => import('./views/PanenKasView').then((m) => ({ default: m.PanenKasView })),
  'panen'
);
const ResearcherDashboardView = lazyWithChunkRetry(
  () =>
    import('./views/ResearcherDashboardView').then((m) => ({
      default: m.ResearcherDashboardView,
    })),
  'peneliti'
);
import type { SyncedResearchSnapshot } from './views/ResearcherDashboardView';

const DEMO_STORAGE_KEY = 'bpk_demo_state_v1';

function detectInstalledPwa(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

interface DemoSnapshot {
  persona: 'farmer_binaan';
  detailMode: DetailMode;
  activeBlockId: string;
  coopSettings: CoopSettings;
  members: UserProfile[];
  announcements: CoopAnnouncement[];
  dues: CoopDueRecord[];
  blocks: CoffeeBlock[];
  fertilizationsByBlock: Record<string, FertilizationLog[]>;
  harvestsByBlock: Record<string, HarvestLog[]>;
  cashbookByBlock: Record<string, CashbookEntry[]>;
  fieldLogsByBlock: Record<string, FieldLog[]>;
  hotspotsByBlock: Record<string, HotspotTree[]>;
  postHarvestLogsByBlock?: Record<string, PostHarvestLog[]>;
}

function groupByBlock<T extends { blockId: string }>(items: T[]): Record<string, T[]> {
  const map: Record<string, T[]> = {};
  for (const item of items) {
    if (!map[item.blockId]) map[item.blockId] = [];
    map[item.blockId].push(item);
  }
  return map;
}

function buildInitialDemoSnapshot(): DemoSnapshot {
  return {
    persona: 'farmer_binaan',
    detailMode: 'profesional',
    activeBlockId: DEMO_BLOCKS[0].id,
    coopSettings: DEMO_COOP_SETTINGS,
    members: DEMO_USERS,
    announcements: DEMO_ANNOUNCEMENTS,
    dues: DEMO_DUES_RECORDS,
    blocks: DEMO_BLOCKS,
    fertilizationsByBlock: groupByBlock(DEMO_FERTILIZATION_LOGS),
    harvestsByBlock: groupByBlock(DEMO_HARVEST_LOGS),
    cashbookByBlock: groupByBlock(DEMO_CASHBOOK_ENTRIES),
    fieldLogsByBlock: groupByBlock(DEMO_FIELD_LOGS),
    hotspotsByBlock: groupByBlock(DEMO_HOTSPOTS),
    postHarvestLogsByBlock: groupByBlock(DEMO_POST_HARVEST_LOGS),
  };
}

function readPersistedDemo(): DemoSnapshot | null {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DemoSnapshot;
    if (!parsed || !Array.isArray(parsed.blocks) || parsed.blocks.length === 0) return null;
    const demoBlockLookup = new Map(DEMO_BLOCKS.map((b) => [b.id, b]));
    parsed.blocks = parsed.blocks.map((blk) => {
      const seed = demoBlockLookup.get(blk.id);
      if (!seed) return blk;
      return {
        ...blk,
        ...(blk.bmkgAdm4Code ? {} : { bmkgAdm4Code: seed.bmkgAdm4Code, bmkgAdm4Label: seed.bmkgAdm4Label }),
      };
    });
    return parsed;
  } catch {
    return null;
  }
}

function formatUiError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
    if (parsed && typeof parsed.error === 'string') {
      const e = parsed.error.toLowerCase();
      if (e.includes('permission') || e.includes('insufficient')) {
        return 'Akses ditolak oleh aturan keamanan cloud. Pastikan akun Anda sudah disetujui dan isian sesuai batas validasi.';
      }
      if (e.includes('offline') || e.includes('network') || e.includes('unavailable')) {
        return 'Koneksi ke cloud sedang terganggu. Catatan tetap dapat disimpan saat sinyal kembali.';
      }
      return parsed.error;
    }
  } catch {
    // not JSON
  }
  return raw;
}

export default function App() {
  const isOnline = useOnlineStatus();

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_MODE_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
      ? 'dark'
      : 'light';
  });

  const [themeStyle, setThemeStyle] = useState<ThemeStyleId>(() => {
    try {
      return resolveThemeStyle(localStorage.getItem(THEME_STYLE_STORAGE_KEY));
    } catch {
      return 'emerald';
    }
  });

  useEffect(() => {
    applyThemeToDocument(themeStyle, theme);
    try {
      localStorage.setItem(THEME_MODE_STORAGE_KEY, theme);
      localStorage.setItem(THEME_STYLE_STORAGE_KEY, themeStyle);
    } catch {
      // ignore
    }
  }, [theme, themeStyle]);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  const handleChangeThemeMode = (nextMode: ThemeMode) => setTheme(resolveThemeMode(nextMode));
  const handleChangeThemeStyle = (nextStyle: ThemeStyleId) => setThemeStyle(resolveThemeStyle(nextStyle));

  // Session & Mode state
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [activePersona, setActivePersona] = useState<'farmer_binaan' | 'researcher_admin'>('farmer_binaan');
  const [detailMode, setDetailMode] = useState<DetailMode>('profesional');
  const [activeTab, setActiveTab] = useState<MainTabId>('beranda');

  const pendingRegRef = useRef<{ fullName?: string; villageName?: string; farmerGroup?: string }>({});

  // Data state
  const [coopSettings, setCoopSettings] = useState<CoopSettings>(DEMO_COOP_SETTINGS);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [announcements, setAnnouncements] = useState<CoopAnnouncement[]>([]);
  const [dues, setDues] = useState<CoopDueRecord[]>([]);
  const [blocks, setBlocks] = useState<CoffeeBlock[]>([]);
  const [activeBlockId, setActiveBlockId] = useState<string>('');
  const [fertilizationsByBlock, setFertilizationsByBlock] = useState<Record<string, FertilizationLog[]>>({});
  const [harvestsByBlock, setHarvestsByBlock] = useState<Record<string, HarvestLog[]>>({});
  const [cashbookByBlock, setCashbookByBlock] = useState<Record<string, CashbookEntry[]>>({});
  const [fieldLogsByBlock, setFieldLogsByBlock] = useState<Record<string, FieldLog[]>>({});
  const [hotspotsByBlock, setHotspotsByBlock] = useState<Record<string, HotspotTree[]>>({});
  const [postHarvestLogsByBlock, setPostHarvestLogsByBlock] = useState<Record<string, PostHarvestLog[]>>({});

  // UI & Utility state
  const [outbox, setOutbox] = useState<OfflineOutboxItem[]>([]);
  const [isOfflineSession, setIsOfflineSession] = useState(false);
  const [lastServerVerifiedAtIso, setLastServerVerifiedAtIso] = useState<string | null>(null);
  const [researchDataLoading, setResearchDataLoading] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [offlineReadiness, setOfflineReadiness] = useState<OfflineReadinessSnapshot>(() =>
    getOfflineReadinessSnapshot()
  );
  const [blockModalMode, setBlockModalMode] = useState<'create' | 'edit' | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [pocketGuideOpen, setPocketGuideOpen] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<ValidatedBackup | null>(null);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [restoreProgressText, setRestoreProgressText] = useState<string | null>(null);
  const [openQuickHarvestSignal, setOpenQuickHarvestSignal] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoImgError, setLogoImgError] = useState(false);
  const [isInstalledPwa] = useState<boolean>(() => detectInstalledPwa());
  const [pwaSplashComplete, setPwaSplashComplete] = useState<boolean>(() => !detectInstalledPwa());
  const isDemoModeRef = useRef(false);
  isDemoModeRef.current = isDemoMode;
  const menuRef = useRef<HTMLDivElement | null>(null);
  const syncInFlightRef = useRef(false);
  const storageWarningShownRef = useRef(false);
  const researchLoadedRef = useRef<Set<string>>(new Set());
  const activeBlockIdRef = useRef(activeBlockId);
  activeBlockIdRef.current = activeBlockId;
  const harvestsByBlockRef = useRef(harvestsByBlock);
  harvestsByBlockRef.current = harvestsByBlock;
  const outboxRef = useRef<OfflineOutboxItem[]>(outbox);
  outboxRef.current = outbox;
  const userProfileRef = useRef<UserProfile | null>(userProfile);
  userProfileRef.current = userProfile;
  const isOfflineSessionRef = useRef(isOfflineSession);
  isOfflineSessionRef.current = isOfflineSession;
  const blocksRef = useRef<CoffeeBlock[]>(blocks);
  blocksRef.current = blocks;
  const wasOnlineRef = useRef(isOnline);
  const syncBackoffRef = useRef<{
    attempts: number;
    pausedForPermission: boolean;
    timerId: number | null;
  }>({
    attempts: 0,
    pausedForPermission: false,
    timerId: null,
  });

  const lockOwnerUid = userProfile?.uid || (isDemoMode ? DEMO_USER_UID : '');
  const [appLockConfig, setAppLockConfig] = useState<AppLockConfig | null>(null);
  const [isAppUnlocked, setIsAppUnlocked] = useState(false);

  useEffect(() => {
    if (!lockOwnerUid) {
      setAppLockConfig(null);
      setIsAppUnlocked(true);
      return;
    }
    const cfg = readAppLockConfig(lockOwnerUid);
    setAppLockConfig(cfg);
    setIsAppUnlocked(!cfg?.enabled);
  }, [lockOwnerUid]);

  // Scope offline outbox strictly per authenticated account
  useEffect(() => {
    if (isDemoMode || !userProfile?.uid) {
      setOutbox([]);
      return;
    }
    setOutbox(readOfflineOutbox(userProfile.uid));
  }, [isDemoMode, userProfile?.uid]);

  useEffect(() => {
    const unsub = subscribeOfflineReadiness(() => {
      setOfflineReadiness(getOfflineReadinessSnapshot());
    });
    void inspectCachedOfflineMedia();
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!appLockConfig?.enabled || !appLockConfig.lockOnBackground) return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setIsAppUnlocked(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [appLockConfig?.enabled, appLockConfig?.lockOnBackground]);

  const handleSaveAppLockConfig = useCallback(
    (next: AppLockConfig | null) => {
      if (!lockOwnerUid) return;
      if (!next) {
        clearAppLockConfig(lockOwnerUid);
        setAppLockConfig(null);
        setIsAppUnlocked(true);
        return;
      }
      saveAppLockConfig(lockOwnerUid, next);
      setAppLockConfig(next);
    },
    [lockOwnerUid]
  );

  useEffect(() => {
    const bootSplash = document.getElementById('pwa-boot-splash');
    if (bootSplash) {
      bootSplash.hidden = true;
      bootSplash.classList.add('hidden');
      bootSplash.classList.remove('flex');
    }
    if (!isInstalledPwa) return;
    const timer = window.setTimeout(() => setPwaSplashComplete(true), 700);
    return () => window.clearTimeout(timer);
  }, [isInstalledPwa]);

  const showNotice = useCallback((msg: string) => {
    setErrorNotice(null);
    setSyncNotice(msg);
    setTimeout(() => setSyncNotice((prev) => (prev === msg ? null : prev)), 4000);
  }, []);

  const showErrorNotice = useCallback((msg: string) => {
    setErrorNotice(msg);
    setTimeout(() => setErrorNotice((prev) => (prev === msg ? null : prev)), 6000);
  }, []);

  // Close account dropdown on outside click and block modal on Escape
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setBlockModalMode(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Persist demo snapshot whenever data changes in demo mode
  useEffect(() => {
    if (!isDemoMode || blocks.length === 0) return;
    const snap: DemoSnapshot = {
      persona: 'farmer_binaan',
      detailMode,
      activeBlockId,
      coopSettings,
      members,
      announcements,
      dues,
      blocks,
      fertilizationsByBlock,
      harvestsByBlock,
      cashbookByBlock,
      fieldLogsByBlock,
      hotspotsByBlock,
      postHarvestLogsByBlock,
    };
    try {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(snap));
    } catch {
      // ignore
    }
  }, [
    isDemoMode,
    activePersona,
    detailMode,
    activeBlockId,
    coopSettings,
    members,
    announcements,
    dues,
    blocks,
    fertilizationsByBlock,
    harvestsByBlock,
    cashbookByBlock,
    fieldLogsByBlock,
    hotspotsByBlock,
    postHarvestLogsByBlock,
  ]);

  const enterDemoMode = useCallback((useStored = true) => {
    const stored = useStored ? readPersistedDemo() : null;
    const snap = stored || buildInitialDemoSnapshot();
    const demoUser = snap.members.find((m) => m.uid === DEMO_USER_UID) || snap.members[0];

    isDemoModeRef.current = true;
    setIsDemoMode(true);
    setUserProfile(demoUser);
    setActivePersona('farmer_binaan');
    setDetailMode(snap.detailMode || 'profesional');
    setCoopSettings(snap.coopSettings);
    setMembers(snap.members);
    setAnnouncements(snap.announcements);
    setDues(snap.dues);
    setBlocks(snap.blocks);
    setActiveBlockId(snap.activeBlockId || snap.blocks[0]?.id || '');
    setFertilizationsByBlock(snap.fertilizationsByBlock);
    setHarvestsByBlock(snap.harvestsByBlock);
    setCashbookByBlock(snap.cashbookByBlock);
    setFieldLogsByBlock(snap.fieldLogsByBlock);
    setHotspotsByBlock(snap.hotspotsByBlock);
    setPostHarvestLogsByBlock(snap.postHarvestLogsByBlock || groupByBlock(DEMO_POST_HARVEST_LOGS));
    setActiveTab('beranda');
    setWorkspaceError(null);
    setErrorNotice(null);
    setOutbox([]);
    setIsOfflineSession(false);
    setLastServerVerifiedAtIso(null);
    setAuthReady(true);
    setAuthError(null);
  }, []);

  const applyOfflineCachedWorkspace = useCallback((cached: CachedCloudWorkspace) => {
    const defaultPersona =
      cached.userProfile.role === 'researcher_admin' ? 'researcher_admin' : 'farmer_binaan';
    setUserProfile(cached.userProfile);
    setActivePersona(defaultPersona);
    setDetailMode(cached.userProfile.detailMode || 'sederhana');
    setActiveTab(defaultPersona === 'researcher_admin' ? 'peneliti' : 'beranda');
    setCoopSettings(cached.coopSettings || DEMO_COOP_SETTINGS);
    setAnnouncements(cached.announcements || []);
    setDues(cached.dues || []);
    setMembers(
      cached.userProfile.role === 'researcher_admin' ? cached.members || [cached.userProfile] : [cached.userProfile]
    );
    setBlocks(cached.blocks || []);
    setFertilizationsByBlock(cached.fertilizationsByBlock || {});
    setHarvestsByBlock(cached.harvestsByBlock || {});
    setCashbookByBlock(cached.cashbookByBlock || {});
    setFieldLogsByBlock(cached.fieldLogsByBlock || {});
    setHotspotsByBlock(cached.hotspotsByBlock || {});
    setPostHarvestLogsByBlock(cached.postHarvestLogsByBlock || {});
    setActiveBlockId((prev) =>
      prev && cached.blocks.some((b) => b.id === prev)
        ? prev
        : cached.activeBlockId || cached.blocks[0]?.id || ''
    );
    setWorkspaceError(null);
    setIsOfflineSession(true);
    setLastServerVerifiedAtIso(cached.lastServerVerifiedAtIso || cached.cachedAtIso || null);
  }, []);

  // Persist cloud workspace locally for zero-signal field reopen
  useEffect(() => {
    if (isDemoMode || !userProfile || userProfile.approvalStatus !== 'approved') return;
    const nowIso = new Date().toISOString();
    const verifiedAt = isOfflineSession
      ? lastServerVerifiedAtIso || readCachedCloudWorkspace(userProfile.uid)?.lastServerVerifiedAtIso || nowIso
      : lastServerVerifiedAtIso || nowIso;
    const cacheRes = saveCachedCloudWorkspace({
      uid: userProfile.uid,
      userProfile,
      coopSettings,
      announcements,
      dues,
      members,
      blocks,
      activeBlockId,
      fertilizationsByBlock,
      harvestsByBlock,
      cashbookByBlock,
      fieldLogsByBlock,
      hotspotsByBlock,
      postHarvestLogsByBlock,
      cachedAtIso: nowIso,
      lastServerVerifiedAtIso: verifiedAt,
    });
    if (!cacheRes.ok && cacheRes.storageFull && !storageWarningShownRef.current) {
      storageWarningShownRef.current = true;
      showErrorNotice(
        'Memori cadangan perangkat hampir penuh. Cadangan utama disimpan di penyimpanan browser (IndexedDB); disarankan mengunduh cadangan JSON berkala.'
      );
    }
  }, [
    isDemoMode,
    isOfflineSession,
    lastServerVerifiedAtIso,
    showErrorNotice,
    userProfile,
    coopSettings,
    announcements,
    dues,
    members,
    blocks,
    activeBlockId,
    fertilizationsByBlock,
    harvestsByBlock,
    cashbookByBlock,
    fieldLogsByBlock,
    hotspotsByBlock,
    postHarvestLogsByBlock,
  ]);

  // Load cloud workspace for an approved Firebase user (active block only on initial load)
  const hydrateCloudWorkspace = useCallback(
    async (profile: UserProfile, pendingOutboxOverride?: OfflineOutboxItem[]) => {
      const isAdmin = profile.role === 'researcher_admin';
      const bundle = await loadCloudCoopBundle(profile.uid, isAdmin, profile.email);
      const pendingOutbox = pendingOutboxOverride ?? readOfflineOutbox(profile.uid);
      const baseMembers = isAdmin ? bundle.members : [profile];
      researchLoadedRef.current = new Set();

      let fertMap: Record<string, FertilizationLog[]> = {};
      let harvMap: Record<string, HarvestLog[]> = {};
      let cashMap: Record<string, CashbookEntry[]> = {};
      let flogMap: Record<string, FieldLog[]> = {};
      let hsMap: Record<string, HotspotTree[]> = {};
      let phMap: Record<string, PostHarvestLog[]> = {};
      let resolvedActiveId = '';
      const truncatedNotes: string[] = [...(bundle.truncatedCollections || [])];

      if (bundle.blocks.length > 0) {
        const prevActive = activeBlockIdRef.current;
        const initBlock =
          (prevActive && bundle.blocks.find((b) => b.id === prevActive)) || bundle.blocks[0];
        resolvedActiveId = initBlock.id;
        const isMandorInit = !isAdmin && initBlock.ownerUid !== profile.uid;
        const details = await loadCloudBlockDetails(resolvedActiveId, { skipCashbook: isMandorInit });
        fertMap[resolvedActiveId] = details.fertilizations;
        harvMap[resolvedActiveId] = details.harvests;
        cashMap[resolvedActiveId] = details.cashbook;
        flogMap[resolvedActiveId] = details.fieldLogs;
        hsMap[resolvedActiveId] = details.hotspots;
        phMap[resolvedActiveId] = details.postHarvestLogs;
        researchLoadedRef.current.add(resolvedActiveId);
        if (details.truncated.length > 0) {
          truncatedNotes.push(...details.truncated.map((name) => `${name} (blok aktif)`));
        }
      }

      const overlaid = overlayPendingOutboxOnWorkspace(
        {
          userProfile: profile,
          coopSettings: bundle.settings,
          announcements: bundle.announcements,
          dues: bundle.dues,
          members: baseMembers,
          blocks: bundle.blocks,
          fertilizationsByBlock: fertMap,
          harvestsByBlock: harvMap,
          cashbookByBlock: cashMap,
          fieldLogsByBlock: flogMap,
          hotspotsByBlock: hsMap,
          postHarvestLogsByBlock: phMap,
        },
        pendingOutbox
      );

      if (overlaid.blocks.length > 0) {
        const prevActive = activeBlockIdRef.current || resolvedActiveId;
        resolvedActiveId =
          overlaid.blocks.find((b) => b.id === prevActive)?.id || overlaid.blocks[0].id;
      } else {
        resolvedActiveId = '';
      }

      setUserProfile(overlaid.userProfile);
      setCoopSettings(overlaid.coopSettings);
      setAnnouncements(overlaid.announcements);
      setDues(overlaid.dues);
      setMembers(overlaid.members);
      setBlocks(overlaid.blocks);
      setFertilizationsByBlock(overlaid.fertilizationsByBlock);
      setHarvestsByBlock(overlaid.harvestsByBlock);
      setCashbookByBlock(overlaid.cashbookByBlock);
      setFieldLogsByBlock(overlaid.fieldLogsByBlock);
      setHotspotsByBlock(overlaid.hotspotsByBlock);
      setPostHarvestLogsByBlock(overlaid.postHarvestLogsByBlock);
      setActiveBlockId(resolvedActiveId);

      const nowIso = new Date().toISOString();
      const cacheRes = saveCachedCloudWorkspace({
        uid: profile.uid,
        userProfile: overlaid.userProfile,
        coopSettings: overlaid.coopSettings,
        announcements: overlaid.announcements,
        dues: overlaid.dues,
        members: overlaid.members,
        blocks: overlaid.blocks,
        activeBlockId: resolvedActiveId,
        fertilizationsByBlock: overlaid.fertilizationsByBlock,
        harvestsByBlock: overlaid.harvestsByBlock,
        cashbookByBlock: overlaid.cashbookByBlock,
        fieldLogsByBlock: overlaid.fieldLogsByBlock,
        hotspotsByBlock: overlaid.hotspotsByBlock,
        postHarvestLogsByBlock: overlaid.postHarvestLogsByBlock,
        cachedAtIso: nowIso,
        lastServerVerifiedAtIso: nowIso,
      });
      if (!cacheRes.ok && cacheRes.storageFull && !storageWarningShownRef.current) {
        storageWarningShownRef.current = true;
        showErrorNotice(
          'Memori cadangan perangkat hampir penuh. Cadangan utama disimpan di penyimpanan browser (IndexedDB).'
        );
      }
      if (truncatedNotes.length > 0) {
        showErrorNotice(
          `Sebagian data melebihi batas tampilan satu sesi (${truncatedNotes.join(', ')}). Gunakan filter tahun atau ekspor berkala.`
        );
      }
      setLastServerVerifiedAtIso(nowIso);
      setIsOfflineSession(false);
    },
    [showErrorNotice]
  );

  // Lazy throttled summary loader for Researcher Dashboard (concurrency 4)
  const loadAdminResearchSummaries = useCallback(
    async (
      blocksList: CoffeeBlock[],
      force = false
    ): Promise<{
      harvestsByBlock: Record<string, HarvestLog[]>;
      cashbookByBlock: Record<string, CashbookEntry[]>;
      fieldLogsByBlock: Record<string, FieldLog[]>;
    } | null> => {
      if (isDemoMode || !userProfile || userProfile.role !== 'researcher_admin') return null;
      const targets = force
        ? blocksList
        : blocksList.filter(
            (b) => !researchLoadedRef.current.has(b.id) && !harvestsByBlockRef.current[b.id]
          );
      if (targets.length === 0) return null;
      setResearchDataLoading(true);
      try {
        const results = await runWithConcurrency(targets, 4, async (b) => {
          const summary = await loadCloudBlockSummaryDetails(b.id);
          return { blockId: b.id, summary };
        });
        const truncatedSet = new Set<string>();
        const patchHarvests: Record<string, HarvestLog[]> = {};
        const patchCashbook: Record<string, CashbookEntry[]> = {};
        const patchFieldLogs: Record<string, FieldLog[]> = {};
        for (const r of results) {
          patchHarvests[r.blockId] = r.summary.harvests;
          patchCashbook[r.blockId] = r.summary.cashbook;
          patchFieldLogs[r.blockId] = r.summary.fieldLogs;
          researchLoadedRef.current.add(r.blockId);
          for (const t of r.summary.truncated) truncatedSet.add(t);
        }
        setHarvestsByBlock((prev) => ({ ...prev, ...patchHarvests }));
        setCashbookByBlock((prev) => ({ ...prev, ...patchCashbook }));
        setFieldLogsByBlock((prev) => ({ ...prev, ...patchFieldLogs }));
        if (truncatedSet.size > 0) {
          showErrorNotice(
            `Sebagian catatan riset melebihi batas sesi (${[...truncatedSet].join(', ')}).`
          );
        }
        return {
          harvestsByBlock: patchHarvests,
          cashbookByBlock: patchCashbook,
          fieldLogsByBlock: patchFieldLogs,
        };
      } catch (err) {
        if (!isOfflineOrNetworkError(err)) {
          showErrorNotice(formatUiError(err, 'Gagal memuat ringkasan data blok riset.'));
        }
        return null;
      } finally {
        setResearchDataLoading(false);
      }
    },
    [isDemoMode, showErrorNotice, userProfile]
  );

  // Trigger lazy summary loading only when researcher dashboard tab is active
  useEffect(() => {
    if (
      isDemoMode ||
      !userProfile ||
      userProfile.role !== 'researcher_admin' ||
      userProfile.approvalStatus !== 'approved' ||
      activePersona !== 'researcher_admin' ||
      activeTab !== 'peneliti' ||
      blocks.length === 0 ||
      isOfflineSession
    ) {
      return;
    }
    void loadAdminResearchSummaries(blocks, false);
  }, [
    activePersona,
    activeTab,
    blocks,
    isDemoMode,
    isOfflineSession,
    loadAdminResearchSummaries,
    userProfile,
  ]);

  // Load full details when switching active block in cloud mode (check fertilizationsByBlock because researcher summaries omit fert/hotspots)
  useEffect(() => {
    if (isDemoMode || !activeBlockId || !userProfile || userProfile.approvalStatus !== 'approved') return;
    if (fertilizationsByBlock[activeBlockId]) return;
    let cancelled = false;
    const blk = blocks.find((b) => b.id === activeBlockId);
    const isMandor = Boolean(userProfile.role !== 'researcher_admin' && blk && blk.ownerUid !== userProfile.uid);
    void loadCloudBlockDetails(activeBlockId, { skipCashbook: isMandor })
      .then((details) => {
        if (cancelled) return;
        setFertilizationsByBlock((prev) => ({ ...prev, [activeBlockId]: details.fertilizations }));
        setHarvestsByBlock((prev) => ({ ...prev, [activeBlockId]: details.harvests }));
        setCashbookByBlock((prev) => ({ ...prev, [activeBlockId]: details.cashbook }));
        setFieldLogsByBlock((prev) => ({ ...prev, [activeBlockId]: details.fieldLogs }));
        setHotspotsByBlock((prev) => ({ ...prev, [activeBlockId]: details.hotspots }));
        setPostHarvestLogsByBlock((prev) => ({ ...prev, [activeBlockId]: details.postHarvestLogs }));
        researchLoadedRef.current.add(activeBlockId);
        if (details.truncated.length > 0) {
          showErrorNotice(
            `Sebagian catatan blok melebihi batas sesi (${details.truncated.join(', ')}).`
          );
        }
      })
      .catch((err) => {
        if (!cancelled && !isOfflineOrNetworkError(err)) {
          showErrorNotice(formatUiError(err, 'Gagal memuat detail blok kebun.'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeBlockId, blocks, fertilizationsByBlock, isDemoMode, showErrorNotice, userProfile]);

  const loadAuthenticatedSession = useCallback(
    async (firebaseUser: NonNullable<typeof auth.currentUser>) => {
      if (!firebaseUser.emailVerified) {
        setAuthError(
          'Email akun Google belum terverifikasi. Gunakan akun Google dengan email terverifikasi untuk masuk.'
        );
        setUserProfile(null);
        return;
      }

      const cached =
        readCachedCloudWorkspace(firebaseUser.uid) ||
        (await readCachedCloudWorkspaceAsync(firebaseUser.uid));
      if (typeof navigator !== 'undefined' && navigator.onLine === false && cached) {
        applyOfflineCachedWorkspace(cached);
        return;
      }

      let profile: UserProfile;
      try {
        profile = await ensureCloudUserProfile(firebaseUser, pendingRegRef.current);
      } catch (err) {
        if (isOfflineOrNetworkError(err) && cached) {
          applyOfflineCachedWorkspace(cached);
          return;
        }
        throw err;
      }

      setUserProfile(profile);
      updateCachedUserProfileStatus(profile.uid, profile);
      const defaultPersona = profile.role === 'researcher_admin' ? 'researcher_admin' : 'farmer_binaan';
      setActivePersona(defaultPersona);
      setDetailMode(profile.detailMode || 'sederhana');
      setActiveTab(defaultPersona === 'researcher_admin' ? 'peneliti' : 'beranda');

      if (profile.approvalStatus === 'approved') {
        try {
          setWorkspaceError(null);
          await hydrateCloudWorkspace(profile);
        } catch (wsErr) {
          if (isOfflineOrNetworkError(wsErr) && cached) {
            applyOfflineCachedWorkspace({ ...cached, userProfile: profile });
            return;
          }
          setWorkspaceError(
            formatUiError(wsErr, 'Gagal memuat data kebun dari cloud. Periksa koneksi internet Anda.')
          );
        }
      }
    },
    [applyOfflineCachedWorkspace, hydrateCloudWorkspace]
  );

  // Initial URL check (?autostart=1) & Firebase Auth subscription
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' || params.get('demo') === '1') {
      enterDemoMode(true);
      return;
    }

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        if (isDemoModeRef.current) return;
        setUserProfile(null);
        setBlocks([]);
        setWorkspaceError(null);
        setAuthReady(true);
        return;
      }
      setAuthLoading(true);
      setAuthError(null);
      try {
        await loadAuthenticatedSession(firebaseUser);
      } catch (err) {
        setAuthError(formatUiError(err, 'Gagal memuat profil pengguna.'));
      } finally {
        setAuthLoading(false);
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, [enterDemoMode, loadAuthenticatedSession]);

  // Status-gated auto-flush offline outbox with bounded backoff (prevents infinite retry loops)
  const handleFlushOutbox = useCallback(
    async (manual = false) => {
      const currentProfile = userProfileRef.current;
      if (isDemoModeRef.current || !currentProfile || syncInFlightRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      if (syncBackoffRef.current.timerId !== null) {
        window.clearTimeout(syncBackoffRef.current.timerId);
        syncBackoffRef.current.timerId = null;
      }

      if (manual) {
        syncBackoffRef.current.attempts = 0;
        syncBackoffRef.current.pausedForPermission = false;
      } else if (syncBackoffRef.current.pausedForPermission) {
        return;
      }

      syncInFlightRef.current = true;
      try {
        let verifiedProfile = currentProfile;
        try {
          const fresh = await fetchFreshCloudUserProfileFromServer(currentProfile.uid);
          if (fresh) {
            verifiedProfile = fresh;
            updateCachedUserProfileStatus(fresh.uid, fresh);
            if (
              fresh.approvalStatus !== currentProfile.approvalStatus ||
              fresh.rejectionReason !== currentProfile.rejectionReason ||
              fresh.role !== currentProfile.role
            ) {
              setUserProfile(fresh);
            }
          }
        } catch (statusErr) {
          if (isOfflineOrNetworkError(statusErr)) {
            const delay = getNextRetryDelayMs(syncBackoffRef.current.attempts);
            if (delay !== null) {
              syncBackoffRef.current.attempts += 1;
              syncBackoffRef.current.timerId = window.setTimeout(() => {
                syncBackoffRef.current.timerId = null;
                void handleFlushOutbox(false);
              }, delay);
            }
            return;
          }
        }

        const gate = canFlushOutboxForMember({
          isOnline: true,
          isDemoMode: false,
          approvalStatus: verifiedProfile.approvalStatus,
        });

        const currentOutbox = outboxRef.current;
        if (!gate.allowed) {
          if (gate.reason === 'suspended') {
            syncBackoffRef.current.pausedForPermission = true;
            showErrorNotice(
              currentOutbox.length > 0
                ? `Akun Anda dibekukan oleh pengurus. ${currentOutbox.length} catatan offline ditahan hingga iuran/status diaktifkan kembali.`
                : 'Akun Anda dibekukan oleh pengurus koperasi.'
            );
          }
          return;
        }

        const pendingItems = currentOutbox.filter((i) => !i.conflictReason);
        if (pendingItems.length > 0) {
          const res = await flushOfflineOutbox(verifiedProfile.uid);
          setOutbox(res.remaining);

          if (res.permissionDenied) {
            syncBackoffRef.current.pausedForPermission = true;
            const freshAfterDeny = await fetchFreshCloudUserProfileFromServer(verifiedProfile.uid).catch(
              () => null
            );
            if (freshAfterDeny) {
              setUserProfile(freshAfterDeny);
              updateCachedUserProfileStatus(freshAfterDeny.uid, freshAfterDeny);
            }
            showErrorNotice(
              'Sinkronisasi dihentikan oleh aturan keamanan cloud. Periksa status keanggotaan atau izin akses blok.'
            );
            return;
          }

          if (res.conflicts.length > 0) {
            await hydrateCloudWorkspace(verifiedProfile, res.remaining);
            showErrorNotice(
              `${res.conflicts.length} perubahan offline berbenturan dengan data server yang lebih baru. Tinjau atau buang item konflik di atas.`
            );
          } else if (res.flushed > 0) {
            await hydrateCloudWorkspace(verifiedProfile, res.remaining);
            showNotice(`${res.flushed} catatan offline berhasil disinkronkan ke cloud.`);
          }

          const stillPending = res.remaining.filter((i) => !i.conflictReason);
          if (stillPending.length === 0) {
            syncBackoffRef.current.attempts = 0;
            syncBackoffRef.current.pausedForPermission = false;
          } else {
            const delay = getNextRetryDelayMs(syncBackoffRef.current.attempts);
            if (delay !== null) {
              syncBackoffRef.current.attempts += 1;
              syncBackoffRef.current.timerId = window.setTimeout(() => {
                syncBackoffRef.current.timerId = null;
                void handleFlushOutbox(false);
              }, delay);
            } else if (manual || res.flushed === 0) {
              showErrorNotice(
                `${stillPending.length} catatan antrean belum tersinkronisasi karena jaringan tidak stabil. Ketuk Sinkronkan Sekarang saat sinyal membaik.`
              );
            }
          }
        } else if (isOfflineSessionRef.current) {
          await hydrateCloudWorkspace(verifiedProfile, currentOutbox);
          syncBackoffRef.current.attempts = 0;
          syncBackoffRef.current.pausedForPermission = false;
          showNotice('Koneksi kembali aktif — data koperasi & kebun diperbarui dari cloud.');
        }
      } catch (err) {
        if (!isOfflineOrNetworkError(err)) {
          showErrorNotice(formatUiError(err, 'Gagal menyinkronkan antrean offline.'));
        }
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [hydrateCloudWorkspace, showErrorNotice, showNotice]
  );

  const pendingOutboxCount = useMemo(
    () => outbox.filter((i) => !i.conflictReason).length,
    [outbox]
  );

  useEffect(() => {
    const cameBackOnline = !wasOnlineRef.current && isOnline;
    wasOnlineRef.current = isOnline;

    if (!isOnline) {
      if (syncBackoffRef.current.timerId !== null) {
        window.clearTimeout(syncBackoffRef.current.timerId);
        syncBackoffRef.current.timerId = null;
      }
      return;
    }

    if (cameBackOnline) {
      syncBackoffRef.current.attempts = 0;
      syncBackoffRef.current.pausedForPermission = false;
    }

    if (!isDemoMode && userProfile?.uid && (pendingOutboxCount > 0 || isOfflineSession)) {
      if (cameBackOnline || (syncBackoffRef.current.attempts === 0 && !syncBackoffRef.current.pausedForPermission)) {
        void handleFlushOutbox(false);
      }
    }
  }, [isOnline, isDemoMode, pendingOutboxCount, isOfflineSession, userProfile?.uid, handleFlushOutbox]);

  useEffect(() => {
    return () => {
      if (syncBackoffRef.current.timerId !== null) {
        window.clearTimeout(syncBackoffRef.current.timerId);
        syncBackoffRef.current.timerId = null;
      }
    };
  }, []);

  // Auth handlers
  const mapFirebaseAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    const rawMsg = err instanceof Error ? err.message : '';
    if (code === 'auth/popup-blocked' || rawMsg.includes('popup-blocked')) {
      return 'Jendela login Google diblokir oleh browser. Izinkan popup untuk situs ini atau buka aplikasi di tab baru, atau gunakan Mode Pratinjau.';
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return 'Login Google dibatalkan sebelum selesai. Silakan klik kembali tombol Daftar / Masuk dengan Google.';
    }
    if (code === 'auth/unauthorized-domain' || rawMsg.includes('unauthorized-domain')) {
      return 'Domain pratinjau ini belum terdaftar di Firebase Authorized Domains. Gunakan Mode Pratinjau di bawah atau tambahkan domain ini di Firebase Console.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Koneksi jaringan terputus saat menghubungi layanan login Google. Periksa internet Anda atau gunakan Mode Pratinjau.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'Metode login Google belum diaktifkan pada proyek Firebase Authentication.';
    }
    return rawMsg || 'Gagal masuk dengan Google.';
  };

  const handleGoogleLogin = async (identity: { fullName: string; villageName: string; farmerGroup: string }) => {
    pendingRegRef.current = identity;
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
      setAuthLoading(false);
    }
  };

  const handleRefreshApproval = async () => {
    if (!auth.currentUser) return;
    setAuthLoading(true);
    setAuthError(null);
    try {
      await loadAuthenticatedSession(auth.currentUser);
    } catch (err) {
      setAuthError(formatUiError(err, 'Gagal memeriksa status akun.'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setMenuOpen(false);
    setWorkspaceError(null);
    setErrorNotice(null);
    isDemoModeRef.current = false;
    setActivePersona('farmer_binaan');
    setActiveTab('beranda');
    setOutbox([]);
    setIsOfflineSession(false);
    setLastServerVerifiedAtIso(null);
    researchLoadedRef.current = new Set();
    if (isDemoMode) {
      setIsDemoMode(false);
      setUserProfile(null);
      setBlocks([]);
      return;
    }
    await signOut(auth);
  };

  // Block & Data Mutations
  const activeBlock = useMemo(
    () =>
      blocks.find((b) => b.id === activeBlockId) ||
      blocks.find((b) => !b.isArchived) ||
      blocks[0] ||
      null,
    [blocks, activeBlockId]
  );

  const handleSaveBlock = async (block: CoffeeBlock, isNew: boolean) => {
    try {
      if (!isDemoMode) {
        await saveCloudBlock(block, isNew, userProfile?.uid);
        setOutbox(readOfflineOutbox(userProfile?.uid));
      }
      setBlocks((prev) => (isNew ? [...prev, block] : prev.map((b) => (b.id === block.id ? block : b))));
      if (isNew) {
        setActiveBlockId(block.id);
        setFertilizationsByBlock((prev) => ({ ...prev, [block.id]: prev[block.id] || [] }));
        setHarvestsByBlock((prev) => ({ ...prev, [block.id]: prev[block.id] || [] }));
        setCashbookByBlock((prev) => ({ ...prev, [block.id]: prev[block.id] || [] }));
        setFieldLogsByBlock((prev) => ({ ...prev, [block.id]: prev[block.id] || [] }));
        setHotspotsByBlock((prev) => ({ ...prev, [block.id]: prev[block.id] || [] }));
        setPostHarvestLogsByBlock((prev) => ({ ...prev, [block.id]: prev[block.id] || [] }));
      }
      setBlockModalMode(null);
      showNotice(isNew ? `Blok ${block.blockName} berhasil didaftarkan.` : `Profil ${block.blockName} diperbarui.`);
    } catch (err) {
      const msg = formatUiError(err, 'Gagal menyimpan profil blok.');
      showErrorNotice(msg);
      throw new Error(msg);
    }
  };

  const handleToggleArchiveBlock = async (block: CoffeeBlock, nextArchived: boolean) => {
    const updated: CoffeeBlock = { ...block, isArchived: nextArchived };
    await handleSaveBlock(updated, false);
    if (nextArchived) {
      const nextActive = blocks.find((b) => b.id !== block.id && !b.isArchived);
      if (nextActive) setActiveBlockId(nextActive.id);
    } else {
      setActiveBlockId(block.id);
    }
  };

  const isMandorForBlock = useCallback((blockId: string): boolean => {
    const profile = userProfileRef.current;
    if (!profile || profile.role === 'researcher_admin') return false;
    const blk = blocksRef.current.find((b) => b.id === blockId);
    return Boolean(blk && blk.ownerUid !== profile.uid);
  }, []);

  const handleSaveFertilization = async (log: FertilizationLog, isNew: boolean) => {
    try {
      const mandorOnly = isMandorForBlock(log.blockId);
      if (!isDemoMode) {
        await saveCloudSubDoc(log.blockId, 'fertilization_logs', log.id, { ...log }, `Pemupukan ${log.fertilizerType}`, isNew, userProfile?.uid);
        setOutbox(readOfflineOutbox(userProfile?.uid));
      }
      setFertilizationsByBlock((prev) => {
        const list = prev[log.blockId] || [];
        const next = isNew ? [log, ...list] : list.map((x) => (x.id === log.id ? log : x));
        return { ...prev, [log.blockId]: next };
      });
      if (!mandorOnly) {
        const linkedCashId = `cash_fert_${log.id}`;
        const existingLinked = (cashbookByBlock[log.blockId] || []).find((c) => c.id === linkedCashId);
        if (log.totalCostIdr > 0) {
          const expenseEntry: CashbookEntry = {
            id: linkedCashId,
            ownerUid: log.ownerUid,
            blockId: log.blockId,
            date: log.date,
            type: 'expense',
            category: 'Pemupukan & Amelioran',
            description: `${log.fertilizerType} ${log.totalKg} kg (${log.sacks50kg ?? (log.totalKg / 50).toFixed(1)} sak)`,
            amountIdr: log.totalCostIdr,
          };
          await handleSaveCashbook(expenseEntry, !existingLinked);
        } else if (existingLinked) {
          await handleDeleteCashbookById(log.blockId, linkedCashId);
        }
      }
      showNotice(`Pemupukan ${log.fertilizerType} (${log.totalKg} kg) ${isNew ? 'tercatat' : 'diperbarui'}.`);
    } catch (err) {
      const msg = formatUiError(err, 'Gagal menyimpan catatan pemupukan.');
      showErrorNotice(msg);
      throw new Error(msg);
    }
  };

  const handleDeleteCashbookById = async (blockId: string, entryId: string) => {
    if (!isDemoMode) {
      await deleteCloudSubDoc(blockId, 'cashbook_entries', entryId, 'Hapus transaksi kas', userProfile?.uid);
      setOutbox(readOfflineOutbox(userProfile?.uid));
    }
    setCashbookByBlock((prev) => ({
      ...prev,
      [blockId]: (prev[blockId] || []).filter((x) => x.id !== entryId),
    }));
  };

  const handleDeleteFertilization = async (logId: string) => {
    if (!activeBlock) return;
    try {
      const mandorOnly = isMandorForBlock(activeBlock.id);
      const linkedCashId = `cash_fert_${logId}`;
      const hasLinkedCash =
        !mandorOnly && (cashbookByBlock[activeBlock.id] || []).some((c) => c.id === linkedCashId);
      if (!isDemoMode) {
        await deleteCloudSubDoc(activeBlock.id, 'fertilization_logs', logId, 'Hapus catatan pupuk', userProfile?.uid);
        if (hasLinkedCash) {
          await deleteCloudSubDoc(activeBlock.id, 'cashbook_entries', linkedCashId, 'Hapus kas pemupukan', userProfile?.uid);
        }
        setOutbox(readOfflineOutbox(userProfile?.uid));
      }
      setFertilizationsByBlock((prev) => ({
        ...prev,
        [activeBlock.id]: (prev[activeBlock.id] || []).filter((x) => x.id !== logId),
      }));
      if (hasLinkedCash) {
        setCashbookByBlock((prev) => ({
          ...prev,
          [activeBlock.id]: (prev[activeBlock.id] || []).filter((x) => x.id !== linkedCashId),
        }));
      }
      showNotice('Catatan pemupukan dihapus.');
    } catch (err) {
      showErrorNotice(formatUiError(err, 'Gagal menghapus catatan pemupukan.'));
    }
  };

  const handleSaveCashbook = async (entry: CashbookEntry, isNew: boolean) => {
    try {
      if (!isDemoMode) {
        await saveCloudSubDoc(entry.blockId, 'cashbook_entries', entry.id, { ...entry }, `Kas ${entry.description}`, isNew, userProfile?.uid);
        setOutbox(readOfflineOutbox(userProfile?.uid));
      }
      setCashbookByBlock((prev) => {
        const list = prev[entry.blockId] || [];
        const next = isNew ? [entry, ...list] : list.map((x) => (x.id === entry.id ? entry : x));
        return { ...prev, [entry.blockId]: next };
      });
    } catch (err) {
      const msg = formatUiError(err, 'Gagal menyimpan transaksi buku kas.');
      showErrorNotice(msg);
      throw new Error(msg);
    }
  };

  const handleDeleteCashbook = async (entryId: string) => {
    if (!activeBlock) return;
    try {
      await handleDeleteCashbookById(activeBlock.id, entryId);
      showNotice('Transaksi buku kas dihapus.');
    } catch (err) {
      showErrorNotice(formatUiError(err, 'Gagal menghapus transaksi buku kas.'));
    }
  };

  const handleSaveHarvest = async (
    harvest: HarvestLog,
    linkedCashbook: CashbookEntry | null,
    isNew: boolean
  ) => {
    try {
      const safeLinkedCashbook = isMandorForBlock(harvest.blockId) ? null : linkedCashbook;
      if (!isDemoMode) {
        await saveCloudSubDoc(harvest.blockId, 'harvest_logs', harvest.id, { ...harvest }, `Panen ${harvest.cherryKg} kg`, isNew, userProfile?.uid);
        if (safeLinkedCashbook) {
          const exists = (cashbookByBlock[harvest.blockId] || []).some((c) => c.id === safeLinkedCashbook.id);
          await saveCloudSubDoc(
            harvest.blockId,
            'cashbook_entries',
            safeLinkedCashbook.id,
            { ...safeLinkedCashbook },
            `Pendapatan panen ${harvest.greenBeanKg} kg GB`,
            !exists,
            userProfile?.uid
          );
        }
        setOutbox(readOfflineOutbox(userProfile?.uid));
      }
      setHarvestsByBlock((prev) => {
        const list = prev[harvest.blockId] || [];
        const next = isNew ? [harvest, ...list] : list.map((x) => (x.id === harvest.id ? harvest : x));
        return { ...prev, [harvest.blockId]: next };
      });
      if (safeLinkedCashbook) {
        setCashbookByBlock((prev) => {
          const list = prev[harvest.blockId] || [];
          const exists = list.some((c) => c.id === safeLinkedCashbook.id);
          const next = exists ? list.map((c) => (c.id === safeLinkedCashbook.id ? safeLinkedCashbook : c)) : [safeLinkedCashbook, ...list];
          return { ...prev, [harvest.blockId]: next };
        });
      }
      showNotice(`Panen ${harvest.cherryKg} kg cherry → ${harvest.greenBeanKg} kg Green Bean tercatat.`);
    } catch (err) {
      const msg = formatUiError(err, 'Gagal menyimpan catatan panen.');
      showErrorNotice(msg);
      throw new Error(msg);
    }
  };

  const handleDeleteHarvest = async (harvestId: string) => {
    if (!activeBlock) return;
    try {
      const mandorOnly = isMandorForBlock(activeBlock.id);
      const linked = !mandorOnly
        ? (cashbookByBlock[activeBlock.id] || []).find((c) => c.linkedHarvestId === harvestId)
        : undefined;
      if (!isDemoMode) {
        await deleteCloudSubDoc(activeBlock.id, 'harvest_logs', harvestId, 'Hapus catatan panen', userProfile?.uid);
        if (linked) {
          await deleteCloudSubDoc(activeBlock.id, 'cashbook_entries', linked.id, 'Hapus kas panen', userProfile?.uid);
        }
        setOutbox(readOfflineOutbox(userProfile?.uid));
      }
      setHarvestsByBlock((prev) => ({
        ...prev,
        [activeBlock.id]: (prev[activeBlock.id] || []).filter((x) => x.id !== harvestId),
      }));
      if (linked) {
        setCashbookByBlock((prev) => ({
          ...prev,
          [activeBlock.id]: (prev[activeBlock.id] || []).filter((x) => x.id !== linked.id),
        }));
      }
      showNotice('Catatan panen dihapus.');
    } catch (err) {
      showErrorNotice(formatUiError(err, 'Gagal menghapus catatan panen.'));
    }
  };

  const handleSaveFieldLog = async (log: FieldLog, isNew: boolean) => {
    try {
      if (!isDemoMode) {
        await saveCloudSubDoc(log.blockId, 'field_logs', log.id, { ...log }, `Field Log ${log.targetName}`, isNew, userProfile?.uid);
        setOutbox(readOfflineOutbox(userProfile?.uid));
      }
      setFieldLogsByBlock((prev) => {
        const list = prev[log.blockId] || [];
        const next = isNew ? [log, ...list] : list.map((x) => (x.id === log.id ? log : x));
        return { ...prev, [log.blockId]: next };
      });
    } catch (err) {
      const msg = formatUiError(err, 'Gagal menyimpan laporan Field Log.');
      showErrorNotice(msg);
      throw new Error(msg);
    }
  };

  const handleDeleteFieldLog = async (logId: string) => {
    if (!activeBlock) return;
    try {
      if (!isDemoMode) {
        await deleteCloudSubDoc(activeBlock.id, 'field_logs', logId, 'Hapus laporan Field Log', userProfile?.uid);
        setOutbox(readOfflineOutbox(userProfile?.uid));
      }
      setFieldLogsByBlock((prev) => ({
        ...prev,
        [activeBlock.id]: (prev[activeBlock.id] || []).filter((x) => x.id !== logId),
      }));
      showNotice('Laporan Field Log dihapus.');
    } catch (err) {
      showErrorNotice(formatUiError(err, 'Gagal menghapus laporan Field Log.'));
    }
  };

  const handleSaveHotspot = async (tree: HotspotTree, isNew: boolean) => {
    try {
      if (!isDemoMode) {
        await saveCloudSubDoc(tree.blockId, 'hotspot_trees', tree.id, { ...tree }, `Hotspot B${tree.rowIndex}P${tree.treeIndex}`, isNew, userProfile?.uid);
        setOutbox(readOfflineOutbox(userProfile?.uid));
      }
      setHotspotsByBlock((prev) => {
        const list = prev[tree.blockId] || [];
        const next = isNew ? [...list, tree] : list.map((x) => (x.id === tree.id ? tree : x));
        return { ...prev, [tree.blockId]: next };
      });
    } catch (err) {
      const msg = formatUiError(err, 'Gagal memperbarui titik hotspot pohon.');
      showErrorNotice(msg);
      throw new Error(msg);
    }
  };

  const handleDeleteHotspot = async (treeId: string) => {
    if (!activeBlock) return;
    try {
      if (!isDemoMode) {
        await deleteCloudSubDoc(activeBlock.id, 'hotspot_trees', treeId, 'Hapus titik hotspot', userProfile?.uid);
        setOutbox(readOfflineOutbox(userProfile?.uid));
      }
      setHotspotsByBlock((prev) => ({
        ...prev,
        [activeBlock.id]: (prev[activeBlock.id] || []).filter((x) => x.id !== treeId),
      }));
      showNotice('Penanda titik hotspot pohon dihapus.');
    } catch (err) {
      showErrorNotice(formatUiError(err, 'Gagal menghapus titik hotspot.'));
    }
  };

  const handleSavePostHarvest = async (log: PostHarvestLog, isNew: boolean) => {
    try {
      if (!isDemoMode) {
        await saveCloudSubDoc(log.blockId, 'post_harvest_logs', log.id, { ...log }, `Pasca-Panen ${log.batchCode}`, isNew, userProfile?.uid);
        setOutbox(readOfflineOutbox(userProfile?.uid));
      }
      setPostHarvestLogsByBlock((prev) => {
        const list = prev[log.blockId] || [];
        const next = isNew ? [log, ...list] : list.map((x) => (x.id === log.id ? log : x));
        return { ...prev, [log.blockId]: next };
      });
    } catch (err) {
      const msg = formatUiError(err, 'Gagal menyimpan log pasca-panen.');
      showErrorNotice(msg);
      throw new Error(msg);
    }
  };

  const handleDeletePostHarvest = async (logId: string) => {
    if (!activeBlock) return;
    try {
      if (!isDemoMode) {
        await deleteCloudSubDoc(activeBlock.id, 'post_harvest_logs', logId, 'Hapus log pasca-panen', userProfile?.uid);
        setOutbox(readOfflineOutbox(userProfile?.uid));
      }
      setPostHarvestLogsByBlock((prev) => ({
        ...prev,
        [activeBlock.id]: (prev[activeBlock.id] || []).filter((x) => x.id !== logId),
      }));
      showNotice('Log pasca-panen dihapus.');
    } catch (err) {
      showErrorNotice(formatUiError(err, 'Gagal menghapus log pasca-panen.'));
    }
  };

  // Cooperative Admin mutations
  const handleApproveMember = async (
    uid: string,
    status: UserProfile['approvalStatus'],
    rejectionReason?: string
  ) => {
    try {
      if (!isDemoMode) {
        const targetMember = members.find((m) => m.uid === uid);
        await adminUpdateMemberStatus(uid, status, rejectionReason, userProfile?.uid, targetMember?.updatedAt);
        setOutbox(readOfflineOutbox(userProfile?.uid));
      }
      setMembers((prev) =>
        prev.map((m) =>
          m.uid === uid
            ? {
                ...m,
                approvalStatus: status,
                ...(rejectionReason !== undefined ? { rejectionReason } : {}),
              }
            : m
        )
      );
      const statusText =
        status === 'approved' ? 'Aktif' : status === 'suspended' ? 'Dibekukan' : status === 'rejected' ? 'Ditolak' : 'Menunggu';
      showNotice(`Status anggota diperbarui menjadi ${statusText}.`);
    } catch (err) {
      showErrorNotice(formatUiError(err, 'Gagal memperbarui status anggota.'));
    }
  };

  const handleChangeMemberRole = async (member: UserProfile, nextRole: UserRole) => {
    if (
      isDemoMode ||
      !userProfile ||
      !canAccessResearcherMode({
        isDemoMode,
        role: userProfile.role,
        approvalStatus: userProfile.approvalStatus,
      }) ||
      !canManageMemberRole({
        targetEmail: member.email,
        targetUid: member.uid,
        actorUid: userProfile.uid,
      })
    ) {
      showErrorNotice('Hanya Peneliti / Admin terdaftar yang dapat mengubah peran anggota.');
      return;
    }
    try {
      await adminSetMemberRole(member.uid, member.email, nextRole);
      setMembers((prev) =>
        prev.map((m) =>
          m.uid === member.uid
            ? {
                ...m,
                role: nextRole,
                ...(nextRole === 'researcher_admin' ? { approvalStatus: 'approved' } : {}),
              }
            : m
        )
      );
      const memberName = member.fullName || member.displayName || member.email;
      showNotice(
        nextRole === 'researcher_admin'
          ? `${memberName} sekarang memiliki akses Mode Peneliti / Admin.`
          : `${memberName} dikembalikan menjadi Petani Binaan.`
      );
    } catch (err) {
      showErrorNotice(formatUiError(err, 'Gagal memperbarui peran anggota.'));
    }
  };

  const handleSaveDueRecord = async (
    memberUid: string,
    year: number,
    month: number,
    status: CoopDueRecord['status'],
    note?: string
  ) => {
    const dueId = `due-${memberUid}-${year}-${month}`;
    const existing = dues.find((d) => d.memberUid === memberUid && d.year === year && d.month === month);
    const cleanNote = (note || '').trim().slice(0, 300);
    const updated: CoopDueRecord = {
      id: existing?.id || dueId,
      memberUid,
      year,
      month,
      status,
      amountIdr: coopSettings.defaultMonthlyAmountIdr,
      ...(status === 'paid' ? { paidAt: existing?.paidAt || todayIsoDate() } : {}),
      ...(cleanNote ? { note: cleanNote } : {}),
    };
    try {
      if (!isDemoMode && userProfile) {
        await saveCloudDue(updated, userProfile.uid);
        setOutbox(readOfflineOutbox(userProfile.uid));
      }
      setDues((prev) => {
        const has = prev.some((d) => d.memberUid === memberUid && d.year === year && d.month === month);
        return has
          ? prev.map((d) => (d.memberUid === memberUid && d.year === year && d.month === month ? updated : d))
          : [...prev, updated];
      });
    } catch (err) {
      const msg = formatUiError(err, 'Gagal memperbarui status iuran kas.');
      showErrorNotice(msg);
      throw new Error(msg);
    }
  };

  const handleToggleDueCell = async (memberUid: string, year: number, month: number, nextPaid: boolean) => {
    try {
      await handleSaveDueRecord(memberUid, year, month, nextPaid ? 'paid' : 'unpaid');
    } catch {
      // already notified inside handleSaveDueRecord
    }
  };

  const handleBulkMarkDuesPaid = async (memberUid: string, year: number) => {
    const paidAt = todayIsoDate();
    const updates: CoopDueRecord[] = [];
    for (let month = 1; month <= 12; month++) {
      const existing = dues.find((d) => d.memberUid === memberUid && d.year === year && d.month === month);
      if (existing && (existing.status === 'paid' || existing.status === 'waived')) continue;
      updates.push({
        id: existing?.id || `due-${memberUid}-${year}-${month}`,
        memberUid,
        year,
        month,
        status: 'paid',
        amountIdr: coopSettings.defaultMonthlyAmountIdr,
        paidAt: existing?.paidAt || paidAt,
        ...(existing?.note ? { note: existing.note } : {}),
      });
    }
    if (updates.length === 0) {
      showNotice(`Seluruh bulan iuran tahun ${year} sudah lunas atau dibebaskan.`);
      return;
    }
    try {
      if (!isDemoMode && userProfile) {
        await runWithConcurrency(updates, 4, (rec) => saveCloudDue(rec, userProfile.uid));
        setOutbox(readOfflineOutbox(userProfile.uid));
      }
      setDues((prev) => {
        const next = [...prev];
        for (const rec of updates) {
          const idx = next.findIndex(
            (d) => d.memberUid === rec.memberUid && d.year === rec.year && d.month === rec.month
          );
          if (idx >= 0) next[idx] = rec;
          else next.push(rec);
        }
        return next;
      });
      showNotice(`${updates.length} bulan iuran tahun ${year} ditandai Lunas.`);
    } catch (err) {
      showErrorNotice(formatUiError(err, 'Gagal menandai lunas 1 tahun iuran kas.'));
    }
  };

  const handleSyncResearchForPdf = async (): Promise<SyncedResearchSnapshot | null> => {
    if (isDemoMode || !userProfile || userProfile.role !== 'researcher_admin' || !isOnline || isOfflineSession) {
      return null;
    }
    try {
      const bundle = await loadCloudCoopBundle(userProfile.uid, true);
      setCoopSettings(bundle.settings);
      setAnnouncements(bundle.announcements);
      setDues(bundle.dues);
      setMembers(bundle.members);
      setBlocks(bundle.blocks);
      const loaded = await loadAdminResearchSummaries(bundle.blocks, true);
      return {
        coopSettings: bundle.settings,
        members: bundle.members,
        blocks: bundle.blocks,
        harvestsByBlock: { ...harvestsByBlock, ...(loaded?.harvestsByBlock || {}) },
        cashbookByBlock: { ...cashbookByBlock, ...(loaded?.cashbookByBlock || {}) },
        fieldLogsByBlock: { ...fieldLogsByBlock, ...(loaded?.fieldLogsByBlock || {}) },
        dues: bundle.dues,
        announcements: bundle.announcements,
      };
    } catch (err) {
      if (!isOfflineOrNetworkError(err)) {
        showErrorNotice(formatUiError(err, 'Sinkronisasi otomatis sebelum PDF belum lengkap; menggunakan data terakhir yang dimuat.'));
      }
      return null;
    }
  };

  const handleSyncResearchForDataset = async (): Promise<{
    fertilizationsByBlock: Record<string, FertilizationLog[]>;
    postHarvestLogsByBlock: Record<string, PostHarvestLog[]>;
  } | null> => {
    if (isDemoMode || !userProfile || userProfile.role !== 'researcher_admin' || !isOnline || isOfflineSession) {
      return null;
    }
    try {
      const results = await runWithConcurrency(blocks, 4, async (b) => {
        const extras = await loadCloudBlockResearchExtras(b.id);
        return { blockId: b.id, extras };
      });
      const patchFert: Record<string, FertilizationLog[]> = {};
      const patchPh: Record<string, PostHarvestLog[]> = {};
      for (const r of results) {
        patchFert[r.blockId] = r.extras.fertilizations;
        patchPh[r.blockId] = r.extras.postHarvestLogs;
      }
      const nextFert = { ...fertilizationsByBlock, ...patchFert };
      const nextPh = { ...postHarvestLogsByBlock, ...patchPh };
      setFertilizationsByBlock(nextFert);
      setPostHarvestLogsByBlock(nextPh);
      return { fertilizationsByBlock: nextFert, postHarvestLogsByBlock: nextPh };
    } catch (err) {
      if (!isOfflineOrNetworkError(err)) {
        showErrorNotice(formatUiError(err, 'Gagal memuat data pemupukan dan pasca-panen untuk dataset riset.'));
      }
      return null;
    }
  };

  const handleSaveAnnouncement = async (ann: CoopAnnouncement, isNew: boolean) => {
    try {
      if (!isDemoMode) {
        await saveCloudAnnouncement(ann, isNew, userProfile?.uid);
        if (userProfile) setOutbox(readOfflineOutbox(userProfile.uid));
      }
      setAnnouncements((prev) => (isNew ? [ann, ...prev] : prev.map((a) => (a.id === ann.id ? ann : a))));
      showNotice(
        !isDemoMode && !isOnline
          ? 'Pengumuman disimpan ke antrean offline dan akan diterbitkan saat online.'
          : 'Pengumuman koperasi berhasil diterbitkan.'
      );
    } catch (err) {
      const msg = formatUiError(err, 'Gagal menerbitkan pengumuman.');
      showErrorNotice(msg);
      throw new Error(msg);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    try {
      if (!isDemoMode) {
        await deleteCloudAnnouncement(id, userProfile?.uid);
        if (userProfile) setOutbox(readOfflineOutbox(userProfile.uid));
      }
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
      showNotice(
        !isDemoMode && !isOnline
          ? 'Penghapusan pengumuman diantrekan untuk sinkronisasi cloud.'
          : 'Pengumuman dihapus.'
      );
    } catch (err) {
      showErrorNotice(formatUiError(err, 'Gagal menghapus pengumuman.'));
    }
  };

  const handleSaveCoopSettings = async (settings: CoopSettings) => {
    if (!userProfile) return;
    try {
      if (!isDemoMode) {
        await saveCloudCoopSettings(settings, userProfile.uid);
        setOutbox(readOfflineOutbox(userProfile.uid));
      }
      setCoopSettings({ ...settings, updatedBy: userProfile.uid });
      showNotice(
        !isDemoMode && !isOnline
          ? 'Pengaturan koperasi disimpan ke antrean offline.'
          : 'Pengaturan koperasi & nominal iuran berhasil disimpan.'
      );
    } catch (err) {
      const msg = formatUiError(err, 'Gagal menyimpan pengaturan koperasi.');
      showErrorNotice(msg);
      throw new Error(msg);
    }
  };

  const handleSaveOwnProfile = async (patch: {
    displayName: string;
    fullName: string;
    villageName: string;
    farmerGroup: string;
  }) => {
    if (!userProfile) return;
    try {
      if (!isDemoMode) {
        await updateOwnUserProfile(userProfile.uid, patch);
        setOutbox(readOfflineOutbox(userProfile.uid));
      }
      setUserProfile((prev) => (prev ? { ...prev, ...patch } : prev));
      setMembers((prev) =>
        prev.map((m) => (m.uid === userProfile.uid ? { ...m, ...patch } : m))
      );
      showNotice(
        !isDemoMode && !isOnline
          ? 'Profil diperbarui lokal dan akan disinkronkan saat online.'
          : 'Profil Anda berhasil diperbarui.'
      );
    } catch (err) {
      const msg = formatUiError(err, 'Gagal memperbarui profil Anda.');
      showErrorNotice(msg);
      throw new Error(msg);
    }
  };

  const handleDetailModeToggle = async () => {
    const next: DetailMode = detailMode === 'sederhana' ? 'profesional' : 'sederhana';
    setDetailMode(next);
    if (!isDemoMode && userProfile) {
      try {
        await updateOwnUserProfile(userProfile.uid, { detailMode: next });
        setOutbox(readOfflineOutbox(userProfile.uid));
      } catch (err) {
        showErrorNotice(formatUiError(err, 'Gagal menyimpan preferensi tampilan.'));
      }
    }
  };

  const handleWarmOfflineAssets = async () => {
    if (!isOnline) {
      showErrorNotice('Hubungkan ke internet sebentar untuk mengunduh foto & aset mode offline.');
      return;
    }
    const res = await warmOfflineMediaAssets();
    if (res.failed === 0) {
      showNotice(`Seluruh ${res.cached} foto & aset offline siap digunakan tanpa sinyal.`);
    } else {
      showErrorNotice(`${res.cached} dari ${res.total} aset tersimpan. ${res.failed} gambar belum berhasil diunduh.`);
    }
  };

  const handleSwitchPersona = (persona: 'farmer_binaan' | 'researcher_admin') => {
    setMenuOpen(false);
    if (
      persona === 'researcher_admin' &&
      canAccessResearcherMode({
        isDemoMode,
        role: userProfile?.role,
        approvalStatus: userProfile?.approvalStatus,
      })
    ) {
      setActivePersona('researcher_admin');
      setActiveTab('peneliti');
      return;
    }
    setActivePersona('farmer_binaan');
    if (activeTab === 'peneliti') {
      setActiveTab('beranda');
    }
  };

  const handleExportBackupJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'Buku Pakar Kopi',
      blocks,
      fertilizationsByBlock,
      harvestsByBlock,
      cashbookByBlock,
      fieldLogsByBlock,
      hotspotsByBlock,
    };
    downloadTextFile(
      `cadangan_buku_pakar_kopi_${todayIsoDate()}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    setMenuOpen(false);
    showNotice('Cadangan data kebun (.json) berhasil diunduh.');
  };

  const handleRestoreBackupJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = parseAndValidateBackupJson(text);
      if (!res.ok || !res.data) {
        showErrorNotice(res.error || 'File cadangan JSON tidak valid.');
        return;
      }
      setRestoreProgressText(null);
      setPendingBackup(res.data);
    } catch {
      showErrorNotice('File cadangan JSON tidak valid atau rusak.');
    } finally {
      inputEl.value = '';
      setMenuOpen(false);
    }
  };

  const handleRestoreBackupLocal = (backup: ValidatedBackup) => {
    const wasCloudMode = !isDemoMode;
    if (wasCloudMode) {
      isDemoModeRef.current = true;
      setIsDemoMode(true);
      setIsOfflineSession(false);
      setActivePersona('farmer_binaan');
      if (activeTab === 'peneliti') {
        setActiveTab('beranda');
      }
    }
    setBlocks(backup.blocks);
    setActiveBlockId(backup.blocks[0].id);
    setFertilizationsByBlock(backup.fertilizationsByBlock);
    setHarvestsByBlock(backup.harvestsByBlock);
    setCashbookByBlock(backup.cashbookByBlock);
    setFieldLogsByBlock(backup.fieldLogsByBlock);
    setHotspotsByBlock(backup.hotspotsByBlock);
    setPendingBackup(null);
    showNotice(
      wasCloudMode
        ? `Cadangan ${backup.counts.blocks} blok kebun dibuka sebagai Pratinjau Lokal (data Cloud tetap aman).`
        : `Cadangan ${backup.counts.blocks} blok kebun berhasil dipulihkan.`
    );
  };

  const handleMergeBackupToCloud = async (backup: ValidatedBackup) => {
    if (!userProfile || isDemoMode) return;
    setRestoringBackup(true);
    setRestoreProgressText('Menyiapkan penggabungan blok kebun ke akun Cloud...');
    try {
      const targetUid = userProfile.uid;
      const existingById = new Map(blocks.map((b) => [b.id, b]));
      const blockIdRemap = new Map<string, string>();
      const preparedBlocks: CoffeeBlock[] = [];
      let uploadedCount = 0;

      for (let i = 0; i < backup.blocks.length; i++) {
        const rawBlock = backup.blocks[i];
        const existing = existingById.get(rawBlock.id);
        const canUpdateSameId = existing && existing.ownerUid === targetUid;
        const safeBlockId =
          existing && !canUpdateSameId
            ? makeValidFirestoreDocId(`blk_${targetUid.slice(0, 8)}_${Date.now()}_${i}`, 'blk', i)
            : rawBlock.id;
        blockIdRemap.set(rawBlock.id, safeBlockId);
        const prepared = prepareBlockForCloudImport({ ...rawBlock, id: safeBlockId }, targetUid);
        setRestoreProgressText(`Mengunggah blok ${i + 1}/${backup.blocks.length}: ${prepared.blockName}...`);
        await saveCloudBlock(prepared, !canUpdateSameId, targetUid);
        preparedBlocks.push(prepared);
        uploadedCount += 1;
      }

      const subSpecs = [
        { sub: 'fertilization_logs' as const, src: backup.fertilizationsByBlock, setter: setFertilizationsByBlock, label: 'Pemupukan' },
        { sub: 'harvest_logs' as const, src: backup.harvestsByBlock, setter: setHarvestsByBlock, label: 'Panen' },
        { sub: 'cashbook_entries' as const, src: backup.cashbookByBlock, setter: setCashbookByBlock, label: 'Buku Kas' },
        { sub: 'field_logs' as const, src: backup.fieldLogsByBlock, setter: setFieldLogsByBlock, label: 'Field Log' },
        { sub: 'hotspot_trees' as const, src: backup.hotspotsByBlock, setter: setHotspotsByBlock, label: 'Hotspot' },
      ];

      for (const spec of subSpecs) {
        const entries = Object.entries(spec.src);
        const flatTasks: Array<{ targetBlockId: string; doc: { id: string; blockId: string; ownerUid?: string } & Record<string, unknown> }> = [];
        for (const [origBlockId, list] of entries) {
          const targetBlockId = blockIdRemap.get(origBlockId);
          if (!targetBlockId) continue;
          for (const rawDoc of list) {
            const cleanDoc = prepareSubDocForCloudImport(
              rawDoc as unknown as { id: string; blockId: string; ownerUid?: string } & Record<string, unknown>,
              targetBlockId,
              targetUid
            );
            flatTasks.push({ targetBlockId, doc: cleanDoc });
          }
        }
        if (flatTasks.length === 0) continue;
        setRestoreProgressText(`Menggabungkan ${flatTasks.length} catatan ${spec.label}...`);
        await runWithConcurrency(flatTasks, 4, async ({ targetBlockId, doc }) => {
          await saveCloudSubDoc(targetBlockId, spec.sub, doc.id, doc, `${spec.label} (${doc.id})`, true, targetUid);
          uploadedCount += 1;
        });

        spec.setter((prev: Record<string, unknown[]>) => {
          const next = { ...prev };
          for (const { targetBlockId, doc } of flatTasks) {
            const cur = next[targetBlockId] || [];
            const idx = cur.findIndex((item) => (item as { id?: string }).id === doc.id);
            if (idx >= 0) {
              next[targetBlockId] = cur.map((item, j) => (j === idx ? doc : item));
            } else {
              next[targetBlockId] = [...cur, doc];
            }
          }
          return next as never;
        });
      }

      setBlocks((prev) => {
        const map = new Map(prev.map((b) => [b.id, b]));
        for (const pb of preparedBlocks) map.set(pb.id, pb);
        return Array.from(map.values());
      });
      if (preparedBlocks[0]) {
        setActiveBlockId(preparedBlocks[0].id);
      }
      setOutbox(readOfflineOutbox(targetUid));
      setPendingBackup(null);
      setRestoreProgressText(null);
      showNotice(`Berhasil menggabungkan ${preparedBlocks.length} blok (${uploadedCount} total item) ke akun Cloud Anda.`);
    } catch (err) {
      setRestoreProgressText(null);
      showErrorNotice(formatUiError(err, 'Sebagian data cadangan gagal digabungkan ke Cloud.'));
    } finally {
      setRestoringBackup(false);
    }
  };

  // Loading gate (show app logo only when opened as an installed PWA)
  if (!authReady || !pwaSplashComplete) {
    if (isInstalledPwa) {
      return (
        <div className="min-h-screen bg-[#FAFAF7] dark:bg-[#0B1117] flex items-center justify-center p-6">
          <div className="text-center space-y-4">
            <div className="w-44 h-44 sm:w-48 sm:h-48 mx-auto flex items-center justify-center overflow-hidden bg-transparent border-0 shadow-none rounded-none dark:rounded-3xl dark:border dark:border-slate-700 dark:bg-[#F4EDE3] dark:shadow-sm">
              <img
                src="/assets/logo-kopi-light.png"
                alt="Logo Buku Pakar Kopi"
                className="w-full h-full object-contain dark:hidden"
              />
              <img
                src="/assets/aistudio/Gemini_Generated_Image_51f58b50a311c037_8bd1541f.jpeg"
                alt="Logo Buku Pakar Kopi"
                className="hidden dark:block w-full h-full object-cover"
              />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Menyiapkan Buku Pakar Kopi...
              </p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                Created and developed by Pebri Adrianto Prasetia
              </p>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-[#FAFAF7] dark:bg-[#0B1117] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <RefreshCw className="w-6 h-6 mx-auto text-[#1B4332] dark:text-emerald-400 animate-spin" aria-hidden="true" />
          <p className="text-xs text-slate-500 dark:text-slate-400">Menyiapkan data kebun &amp; sesi pengguna...</p>
        </div>
      </div>
    );
  }

  // App Lock Gate (4-Digit PIN / Face ID / Fingerprint)
  if (userProfile && appLockConfig?.enabled && !isAppUnlocked) {
    return (
      <AppLockScreen
        config={appLockConfig}
        userDisplayName={userProfile.fullName || userProfile.displayName}
        userEmail={isDemoMode ? 'Mode Pratinjau' : userProfile.email}
        onUpdateConfig={(nextCfg) => handleSaveAppLockConfig(nextCfg)}
        onUnlock={() => setIsAppUnlocked(true)}
        onForgotPinSignOut={async () => {
          handleSaveAppLockConfig(null);
          await handleSignOut();
        }}
      />
    );
  }

  // Gate 1: Google Auth / Pending Approval / Suspended
  if (!userProfile || userProfile.approvalStatus !== 'approved') {
    return (
      <AuthGateView
        theme={theme}
        themeStyle={themeStyle}
        onToggleTheme={toggleTheme}
        onChangeThemeStyle={handleChangeThemeStyle}
        onChangeThemeMode={handleChangeThemeMode}
        authLoading={authLoading}
        authError={authError}
        pendingProfile={userProfile}
        heldOutboxCount={outbox.length}
        isOnline={isOnline}
        onGoogleLogin={handleGoogleLogin}
        onRefreshApproval={handleRefreshApproval}
        onSignOut={handleSignOut}
        onEnterDemoMode={() => {
          enterDemoMode(true);
        }}
      />
    );
  }

  // Workspace Load Error Gate (prevents trapping existing approved users on onboarding)
  if (workspaceError) {
    return (
      <div className="min-h-screen bg-[#FAFAF7] dark:bg-[#0B1117] text-[#0F172A] dark:text-[#F1F5F9] flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Gagal Memuat Data Kebun Cloud</h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Koneksi atau izin akses ke basis data koperasi terganggu saat memuat blok kebun Anda. Coba muat ulang atau masuk ke Mode Pratinjau.
          </p>
          <p className="text-xs font-mono bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 p-3 rounded-xl break-words">
            {workspaceError}
          </p>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void handleRefreshApproval()}
              disabled={authLoading}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326] disabled:opacity-60"
            >
              {authLoading ? 'Memuat...' : 'Coba Muat Ulang'}
            </button>
            <button
              type="button"
              onClick={() => enterDemoMode(true)}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Mode Pratinjau
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              Keluar Akun
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Gate 2: Onboarding Block Registration for farmers without any block yet
  if ((blocks.length === 0 || !activeBlock) && userProfile.role !== 'researcher_admin') {
    return (
      <OnboardingBlockView
        ownerUid={userProfile.uid}
        defaultFarmerName={userProfile.fullName || userProfile.displayName}
        defaultVillage={userProfile.villageName || ''}
        defaultFarmerGroup={userProfile.farmerGroup || ''}
        userEmail={userProfile.email}
        onSignOut={handleSignOut}
        onEnterDemoMode={() => enterDemoMode(true)}
        onSaveBlock={handleSaveBlock}
      />
    );
  }

  const canSwitchToResearcher = canAccessResearcherMode({
    isDemoMode,
    role: userProfile.role,
    approvalStatus: userProfile.approvalStatus,
  });
  const showResearcherTab = canSwitchToResearcher && activePersona === 'researcher_admin';

  const navTabs: { id: MainTabId; label: string; mobileLabel: string; icon: React.ReactNode }[] = [
    ...(showResearcherTab
      ? [{ id: 'peneliti' as const, label: 'Monitoring Riset', mobileLabel: 'Riset', icon: <LineChart className="w-4 h-4" aria-hidden="true" /> }]
      : []),
    { id: 'beranda', label: 'Beranda', mobileLabel: 'Beranda', icon: <Home className="w-4 h-4" aria-hidden="true" /> },
    { id: 'kebun', label: 'Kebun & Pupuk', mobileLabel: 'Kebun', icon: <FlaskConical className="w-4 h-4" aria-hidden="true" /> },
    { id: 'dokter', label: 'Dokter Kopi', mobileLabel: 'Dokter', icon: <Bug className="w-4 h-4" aria-hidden="true" /> },
    { id: 'panen', label: 'Panen & Kas', mobileLabel: 'Panen', icon: <Coins className="w-4 h-4" aria-hidden="true" /> },
  ];

  const activeFert = activeBlock ? fertilizationsByBlock[activeBlock.id] || [] : [];
  const activeHarv = activeBlock ? harvestsByBlock[activeBlock.id] || [] : [];
  const activeCash = activeBlock ? cashbookByBlock[activeBlock.id] || [] : [];
  const activeFlog = activeBlock ? fieldLogsByBlock[activeBlock.id] || [] : [];
  const activeHotspots = activeBlock ? hotspotsByBlock[activeBlock.id] || [] : [];
  const activePostHarvest = activeBlock ? postHarvestLogsByBlock[activeBlock.id] || [] : [];
  const isMandorOnActiveBlock = Boolean(
    !isDemoMode &&
      userProfile &&
      userProfile.role !== 'researcher_admin' &&
      activeBlock &&
      activeBlock.ownerUid !== userProfile.uid
  );

  return (
    <div className="bpk-app-shell min-h-screen bg-[#FAFAF7] dark:bg-[#0B1117] text-[#0F172A] dark:text-[#F1F5F9] pb-28 lg:pb-10 transition-colors">
      {/* Top Bar: 3-Zone Header Contract */}
      <header className="sticky top-0 z-30 h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs no-print">
        <div className="max-w-7xl mx-auto h-full px-2.5 sm:px-6 flex items-center justify-between gap-2">
          {/* Zone 1: Brand + Active Block Selector */}
          <div className="flex items-center gap-2 min-w-0 shrink">
            <button
              type="button"
              onClick={() => setActiveTab('beranda')}
              className="flex items-center gap-1.5 sm:gap-2 shrink-0 text-left"
            >
              <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl overflow-hidden border border-[#E6DDD0] dark:border-slate-700 bg-[#F4EDE3] flex items-center justify-center shrink-0">
                {!logoImgError ? (
                  <img
                    src="/assets/aistudio/Gemini_Generated_Image_5b15f622cdad4e6b_f878fee8.jpeg"
                    alt="Buku Pakar Kopi"
                    onError={() => setLogoImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <BookOpen className="w-4 h-4 text-[#1B4332]" aria-hidden="true" />
                )}
              </span>
              <span className="font-display font-extrabold text-[13px] sm:text-[15px] tracking-tight text-[#1B4332] dark:text-emerald-300 whitespace-nowrap">
                Buku Pakar Kopi
              </span>
            </button>

            {blocks.length > 0 && activeBlock && (
              <>
                <label htmlFor="active-block-select" className="sr-only">Pilih Blok Kebun Aktif</label>
                <select
                  id="active-block-select"
                  value={activeBlock.id}
                  onChange={(e) => setActiveBlockId(e.target.value)}
                  className="hidden sm:block w-[140px] lg:w-[130px] xl:w-[155px] min-w-0 min-h-[36px] px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold truncate"
                >
                  {blocks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.blockName}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>

          {/* Zone 2: Primary Desktop Navigation */}
          <nav aria-label="Navigasi Utama" className="hidden lg:flex items-center gap-0.5 xl:gap-1 shrink-0">
            {navTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[38px] px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#1B4332] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </nav>

          {/* Zone 3: Compact Mode + Theme + Account Menu */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleDetailModeToggle()}
              title={detailMode === 'profesional' ? 'Mode Profesional (klik untuk Sederhana)' : 'Mode Sederhana (klik untuk Profesional)'}
              className="hidden lg:flex min-h-[36px] sm:min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
              <span className="xl:hidden">{detailMode === 'profesional' ? 'Pro' : 'Ringkas'}</span>
              <span className="hidden xl:inline">{detailMode === 'profesional' ? 'Pro' : 'Sederhana'}</span>
            </button>

            <button
              type="button"
              onClick={() => setPocketGuideOpen(true)}
              aria-label="Buka Buku Panduan Saku Offline"
              title="Buku Panduan Saku Offline"
              className="min-h-[36px] min-w-[36px] sm:min-h-[38px] sm:min-w-[38px] 2xl:px-2.5 flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-[#1B4332] dark:text-emerald-300 shrink-0 whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              <span className="hidden 2xl:inline">Panduan</span>
            </button>

            <ThemePicker
              themeStyle={themeStyle}
              themeMode={theme}
              onChangeStyle={handleChangeThemeStyle}
              onChangeMode={handleChangeThemeMode}
            />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'}
              className="min-h-[36px] min-w-[36px] sm:min-h-[38px] sm:min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" aria-hidden="true" />
              )}
            </button>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                className="min-h-[36px] sm:min-h-[38px] px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span className="hidden sm:inline max-w-[78px] truncate">
                  {activePersona === 'researcher_admin' ? 'Peneliti' : (userProfile.fullName || userProfile.displayName).split(' ')[0]}
                </span>
                <UserCircle2 className="w-4 h-4 sm:hidden text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg p-3 space-y-2 z-50 text-xs">
                  <div className="px-2 py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <p className="font-bold text-slate-900 dark:text-white truncate">
                      {userProfile.fullName || userProfile.displayName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {isDemoMode ? 'Mode Pratinjau (Data Contoh)' : userProfile.email}
                    </p>
                  </div>

                  {/* Active block switcher */}
                  {blocks.length > 0 && activeBlock && (
                    <div className="px-2 py-1.5 border-b border-slate-100 dark:border-slate-800 space-y-1">
                      <label htmlFor="mobile-block-select" className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Blok Kebun Aktif
                      </label>
                      <select
                        id="mobile-block-select"
                        value={activeBlock.id}
                        onChange={(e) => {
                          setActiveBlockId(e.target.value);
                          setMenuOpen(false);
                        }}
                        className="w-full min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
                      >
                        {blocks.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.blockName}{b.isArchived ? ' (Arsip)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {canSwitchToResearcher && (
                    <div className="px-2 py-1 space-y-1">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Tampilan Peran:</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSwitchPersona('farmer_binaan')}
                          className={`min-h-[34px] px-2 py-1 rounded-lg font-semibold ${
                            activePersona === 'farmer_binaan'
                              ? 'bg-[#1B4332] text-white'
                              : 'border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          Petani Binaan
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSwitchPersona('researcher_admin')}
                          className={`min-h-[34px] px-2 py-1 rounded-lg font-semibold flex items-center justify-center gap-1 ${
                            showResearcherTab
                              ? 'bg-[#1B4332] text-white'
                              : 'border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <span>Peneliti / Admin</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      void handleDetailModeToggle();
                      setMenuOpen(false);
                    }}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between"
                  >
                    <span>Detail Agronomi</span>
                    <span className="font-bold text-[#1B4332] dark:text-emerald-300">
                      {detailMode === 'profesional' ? 'Profesional' : 'Sederhana'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setProfileModalOpen(true);
                      setMenuOpen(false);
                    }}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                  >
                    <UserCircle2 className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
                    <span>Edit Profil Saya</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setBlockModalMode('create');
                      setMenuOpen(false);
                    }}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Daftarkan Blok Kebun Baru</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportBackupJson}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Unduh Cadangan Data (.json)</span>
                  </button>

                  <label className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pulihkan Cadangan (.json)</span>
                    <input
                      type="file"
                      accept="application/json"
                      onChange={(e) => void handleRestoreBackupJson(e)}
                      className="sr-only"
                    />
                  </label>

                  {!isDemoMode && outbox.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleFlushOutbox(true)}
                      className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 flex items-center justify-between"
                    >
                      <span className="flex items-center gap-1.5">
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        Sinkronkan Antrean
                      </span>
                      <span className="font-mono font-bold">{outbox.length}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleWarmOfflineAssets()}
                    disabled={offlineReadiness.isWarmingMedia}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 disabled:opacity-60"
                  >
                    <span className="flex items-center gap-2">
                      <WifiOff className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
                      <span>
                        {offlineReadiness.isWarmingMedia ? 'Mengunduh Aset...' : 'Siapkan Aset Offline'}
                      </span>
                    </span>
                    <span className="font-mono text-[10px] font-bold text-slate-600 dark:text-slate-300">
                      {offlineReadiness.mediaCachedCount}/{offlineReadiness.mediaTotalCount}
                    </span>
                  </button>

                  <div className="px-2 py-1">
                    <PWAInstallModalButton variant="compact" />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setSecurityModalOpen(true);
                    }}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
                      <span>Keamanan (PIN / Biometrik)</span>
                    </span>
                    <span className="font-bold text-[11px] text-[#1B4332] dark:text-emerald-300">
                      {appLockConfig?.enabled ? 'Aktif' : 'Atur'}
                    </span>
                  </button>

                  {appLockConfig?.enabled && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setIsAppUnlocked(false);
                      }}
                      className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                    >
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Kunci Aplikasi Sekarang</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2 font-semibold border-t border-slate-100 dark:border-slate-800 pt-2"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isDemoMode ? 'Keluar dari Mode Pratinjau' : 'Keluar Akun'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-7xl mx-auto px-3 sm:px-5 py-3.5 sm:py-4 space-y-4">
        {offlineReadiness.swState === 'update_available' && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-200 no-print">
            <span>Versi terbaru aplikasi sudah tersedia. Ketuk untuk memuat ulang.</span>
            <button
              type="button"
              onClick={() => void applyOfflineAppUpdate()}
              className="px-3 py-1 rounded-lg bg-[#1B4332] text-white font-semibold"
            >
              Perbarui Sekarang
            </button>
          </div>
        )}

        {(!isOnline || (!isDemoMode && (outbox.length > 0 || isOfflineSession))) && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200 no-print">
            <span className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {!isOnline
                  ? isDemoMode
                    ? 'Mode Tanpa Jaringan aktif — seluruh modul agronomi & pratinjau tersimpan lokal di perangkat.'
                    : 'Mode Offline Lapangan aktif — semua modul agronomi & pencatatan tetap berjalan penuh dan otomatis tersinkron saat sinyal kembali.'
                  : outbox.length > 0
                    ? `${outbox.length} catatan tersimpan di antrean offline menunggu sinkronisasi cloud.`
                    : 'Menampilkan salinan data offline terakhir — siap disinkronkan dengan cloud.'}
                {!isDemoMode && isOfflineSession && lastServerVerifiedAtIso
                  ? ` (Terakhir diverifikasi server: ${new Date(lastServerVerifiedAtIso).toLocaleString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })})`
                  : ''}
              </span>
            </span>
            {isOnline && !isDemoMode && (outbox.length > 0 || isOfflineSession) && (
              <button
                type="button"
                onClick={() => void handleFlushOutbox(true)}
                className="px-3 py-1 rounded-lg bg-[#1B4332] text-white font-semibold"
              >
                Sinkronkan Sekarang
              </button>
            )}
          </div>
        )}

        {!isDemoMode && outbox.some((i) => i.conflictReason) && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 space-y-2 text-xs text-rose-900 dark:text-rose-200 no-print"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold">
                Konflik Sinkronisasi Offline ({outbox.filter((i) => i.conflictReason).length} item)
              </p>
              <button
                type="button"
                onClick={() => setOutbox(clearConflictedOutboxItems(userProfile.uid))}
                className="px-2.5 py-1 rounded-lg border border-rose-300 dark:border-rose-800 font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/50"
              >
                Buang Semua Konflik
              </button>
            </div>
            <ul className="space-y-1.5">
              {outbox
                .filter((i) => i.conflictReason)
                .map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-rose-200/70 dark:border-rose-900/60 pt-1.5"
                  >
                    <span className="min-w-0">
                      <strong>{item.label}</strong> — {item.conflictReason}
                    </span>
                    <button
                      type="button"
                      onClick={() => setOutbox(discardOfflineOutboxItem(item.id, userProfile.uid))}
                      className="underline font-semibold shrink-0"
                    >
                      Buang
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        )}

        {errorNotice && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-red-800 dark:text-red-200 no-print"
          >
            <span>{errorNotice}</span>
            <button type="button" onClick={() => setErrorNotice(null)} className="underline shrink-0">
              Tutup
            </button>
          </div>
        )}

        {syncNotice && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200 no-print"
          >
            {syncNotice}
          </div>
        )}

        <Suspense
          fallback={
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Memuat modul...
            </div>
          }
        >
        {activeTab === 'peneliti' && showResearcherTab && (
          <ResearcherDashboardView
            currentUserUid={userProfile.uid}
            coopSettings={coopSettings}
            members={members}
            blocks={blocks}
            harvestsByBlock={harvestsByBlock}
            cashbookByBlock={cashbookByBlock}
            fieldLogsByBlock={fieldLogsByBlock}
            fertilizationsByBlock={fertilizationsByBlock}
            postHarvestLogsByBlock={postHarvestLogsByBlock}
            dues={dues}
            announcements={announcements}
            researchDataLoading={researchDataLoading}
            onRefreshResearchData={() => void loadAdminResearchSummaries(blocks, true)}
            onSyncResearchForPdf={handleSyncResearchForPdf}
            onSyncResearchForDataset={handleSyncResearchForDataset}
            onApproveMember={handleApproveMember}
            onChangeMemberRole={handleChangeMemberRole}
            onToggleDueCell={handleToggleDueCell}
            onSaveDueRecord={handleSaveDueRecord}
            onBulkMarkDuesPaid={handleBulkMarkDuesPaid}
            onSaveAnnouncement={handleSaveAnnouncement}
            onDeleteAnnouncement={handleDeleteAnnouncement}
            onSaveCoopSettings={handleSaveCoopSettings}
            onOpenBlock={(id) => {
              setActiveBlockId(id);
              setActiveTab('beranda');
            }}
          />
        )}

        {activeTab !== 'peneliti' && !activeBlock && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Belum Ada Blok Kebun Kopi Terdaftar</h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
              Belum ada blok kebun yang terdaftar di koperasi. Anda dapat mendaftarkan blok demplot pertama atau membuka dasbor Monitoring Riset untuk menyetujui petani anggota.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => setBlockModalMode('create')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326]"
              >
                Daftarkan Blok Kebun Baru
              </button>
              {canSwitchToResearcher && (
                <button
                  type="button"
                  onClick={() => handleSwitchPersona('researcher_admin')}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                >
                  Buka Monitoring Riset
                </button>
              )}
            </div>
          </section>
        )}

        {activeTab === 'beranda' && activeBlock && (
          <BerandaView
            key={activeBlock.id}
            block={activeBlock}
            userUid={activeBlock.ownerUid || userProfile.uid}
            userFarmerGroup={userProfile.farmerGroup}
            detailMode={detailMode}
            coopSettings={coopSettings}
            announcements={announcements}
            dues={dues}
            fertilizations={activeFert}
            harvests={activeHarv}
            cashbook={activeCash}
            fieldLogs={activeFlog}
            onNavigateTab={(tab) => setActiveTab(tab)}
            onQuickHarvest={() => {
              setActiveTab('panen');
              setOpenQuickHarvestSignal((s) => s + 1);
            }}
            onEditBlock={() => setBlockModalMode('edit')}
            onUpdateBlock={(updated) => handleSaveBlock(updated, false)}
            onOpenPocketGuide={() => setPocketGuideOpen(true)}
            isMandorView={isMandorOnActiveBlock}
            isOnline={isOnline}
            themeStyle={themeStyle}
          />
        )}

        {activeTab === 'kebun' && activeBlock && (
          <KebunPupukView
            key={activeBlock.id}
            block={activeBlock}
            ownerUid={activeBlock.ownerUid || userProfile.uid}
            detailMode={detailMode}
            fertilizations={activeFert}
            onUpdateBlock={(updated) => handleSaveBlock(updated, false)}
            onOpenNewBlockModal={() => setBlockModalMode('create')}
            onOpenEditBlockModal={() => setBlockModalMode('edit')}
            onSaveFertilization={handleSaveFertilization}
            onDeleteFertilization={handleDeleteFertilization}
            onToggleArchiveBlock={handleToggleArchiveBlock}
            isMandorView={isMandorOnActiveBlock}
          />
        )}

        {activeTab === 'dokter' && activeBlock && (
          <DokterKopiView
            key={activeBlock.id}
            block={activeBlock}
            ownerUid={activeBlock.ownerUid || userProfile.uid}
            detailMode={detailMode}
            fieldLogs={activeFlog}
            hotspots={activeHotspots}
            isDemoMode={isDemoMode}
            getAuthIdToken={() => (auth.currentUser ? auth.currentUser.getIdToken() : Promise.resolve(null))}
            onSaveFieldLog={handleSaveFieldLog}
            onDeleteFieldLog={handleDeleteFieldLog}
            onSaveHotspot={handleSaveHotspot}
            onDeleteHotspot={handleDeleteHotspot}
            onUpdateBlock={(updated) => handleSaveBlock(updated, false)}
            onOpenNewBlockModal={() => setBlockModalMode('create')}
            themeStyle={themeStyle}
          />
        )}

        {activeTab === 'panen' && activeBlock && (
          <PanenKasView
            key={activeBlock.id}
            block={activeBlock}
            ownerUid={activeBlock.ownerUid || userProfile.uid}
            detailMode={detailMode}
            harvests={activeHarv}
            cashbook={activeCash}
            fertilizations={activeFert}
            postHarvestLogs={activePostHarvest}
            currentUserUid={userProfile.uid}
            isMandorView={isMandorOnActiveBlock}
            openQuickHarvestSignal={openQuickHarvestSignal}
            onConsumeQuickHarvestSignal={() => setOpenQuickHarvestSignal(0)}
            onSaveHarvest={handleSaveHarvest}
            onDeleteHarvest={handleDeleteHarvest}
            onSaveCashbook={handleSaveCashbook}
            onDeleteCashbook={handleDeleteCashbook}
            onSavePostHarvest={handleSavePostHarvest}
            onDeletePostHarvest={handleDeletePostHarvest}
            isOnline={isOnline}
            themeStyle={themeStyle}
          />
        )}
        </Suspense>
      </main>

      <footer className="max-w-7xl mx-auto px-3 sm:px-5 pt-2 pb-4 text-center space-y-0.5 text-[11px] text-slate-400 dark:text-slate-500 no-print">
        <p>Buku Pakar Kopi · Agronomi Presisi Puslitkoka &amp; Manajemen Koperasi Kopi</p>
        <p className="font-medium">Created and developed by Pebri Adrianto Prasetia</p>
      </footer>

      {/* Mobile & Tablet Bottom Tab Bar (Thumb Zone) */}
      <nav
        aria-label="Navigasi Seluler"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs grid auto-cols-fr grid-flow-col no-print"
      >
        {navTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
              activeTab === tab.id
                ? 'text-[#1B4332] dark:text-emerald-300'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {tab.icon}
            <span>{tab.mobileLabel}</span>
          </button>
        ))}
      </nav>

      {/* Block Create / Edit Modal */}
      {blockModalMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={blockModalMode === 'create' ? 'Daftarkan Blok Kebun Baru' : 'Edit Profil Blok Kebun'}
          className="fixed inset-0 z-50 bg-black/50 p-3 sm:p-6 overflow-y-auto flex items-start justify-center"
        >
          <div className="w-full max-w-3xl my-4">
            <OnboardingBlockView
              key={blockModalMode === 'edit' ? activeBlock?.id || 'edit' : 'new'}
              ownerUid={userProfile.uid}
              initialBlock={blockModalMode === 'edit' ? activeBlock : null}
              defaultFarmerName={userProfile.fullName || userProfile.displayName}
              defaultVillage={userProfile.villageName || ''}
              defaultFarmerGroup={userProfile.farmerGroup || ''}
              isModal
              onCancel={() => setBlockModalMode(null)}
              onSaveBlock={handleSaveBlock}
            />
          </div>
        </div>
      )}
      {/* Security Settings Modal */}
      {securityModalOpen && userProfile && (
        <SecuritySettingsModal
          uid={lockOwnerUid}
          userEmail={isDemoMode ? 'Mode Pratinjau' : userProfile.email}
          displayName={userProfile.fullName || userProfile.displayName}
          config={appLockConfig}
          onSaveConfig={handleSaveAppLockConfig}
          onLockNow={() => setIsAppUnlocked(false)}
          onClose={() => setSecurityModalOpen(false)}
        />
      )}
      {profileModalOpen && userProfile && (
        <UserProfileModal
          profile={userProfile}
          isDemoMode={isDemoMode}
          onSave={handleSaveOwnProfile}
          onClose={() => setProfileModalOpen(false)}
        />
      )}
      <BackupRestoreModal
        backup={pendingBackup}
        isCloudMode={!isDemoMode}
        isOnline={isOnline}
        busy={restoringBackup}
        progressText={restoreProgressText}
        onCancel={() => {
          if (!restoringBackup) {
            setPendingBackup(null);
            setRestoreProgressText(null);
          }
        }}
        onRestoreLocal={handleRestoreBackupLocal}
        onMergeToCloud={handleMergeBackupToCloud}
      />
      <PocketGuideModal
        open={pocketGuideOpen}
        onClose={() => setPocketGuideOpen(false)}
        defaultAreaHa={activeBlock?.areaHa}
      />
    </div>
  );
}
