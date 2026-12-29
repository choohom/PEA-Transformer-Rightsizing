import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Zap, 
  AlertTriangle, 
  Download, 
  Search, 
  Filter, 
  BarChart3, 
  FileSpreadsheet, 
  Layers, 
  Building2, 
  CheckCircle2, 
  Bell, 
  RefreshCw, 
  Sliders, 
  ArrowRight,
  TrendingDown,
  Info,
  ShieldCheck,
  ExternalLink,
  PlusCircle,
  X,
  FileUp,
  ClipboardPaste,
  LogOut,
  Database,
  CheckCircle,
  Calculator,
  Shuffle,
  Users,
  Mail,
  AlertCircle,
  Settings,
  Save,
  Pencil,
  PackageCheck,
  ClipboardCheck
} from 'lucide-react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

maplibregl.setWorkerUrl(maplibreWorkerUrl);
import { TransformerRecord, PEA_OFFICES, USER_AFFILIATION_OFFICES, PlanWorkStatus, PLAN_WORK_STATUS_OPTIONS, getPlanWorkStatusLabel, generateInitialTransformers, evaluateTransformerRightsizing, formatPeaTransformerCode, getHub13ForOffice, isExcludedLocation, parsePhaseCurrent, hasAllThreePhaseCurrents } from './data/mockTransformers';
import { exportTransformersToExcel, exportTRMatchingToExcel, exportTRGoodConditionToExcel } from './utils/exportExcel';
import { parseCsvRows } from './utils/csvParser';
import { 
  subscribeAuthState,
  fetchUserProfile,
  checkIsAdminUser,
  adminGoogleSignIn,
  fetchAllEmployeeProfiles,
  adminUpdateEmployeeProfile,
  sendEmployeePasswordReset,
  fetchSystemConfig,
  saveSystemConfig,
  buildRightsizingPlanId,
  buildMatchingPlanId,
  fetchAllPlanStatuses,
  approvePlanInFirestore,
  updatePlanStatusInFirestore,
  PlanStatusRecord,
  DESIGNATED_ADMINS,
  isDesignatedAdminIdentity,
  EmployeeProfile,
  googleSignIn, 
  logout, 
  getAccessToken 
} from './services/firebaseAuth';
import { AuthGateScreen } from './components/AuthGateScreen';
import { OpsaActionPlanTab } from './components/OpsaActionPlanTab';
import { 
  TARGET_SPREADSHEET_ID, 
  fetchSpreadsheetInfo, 
  fetchSheetValues, 
  parseSheetDataToTransformers, 
  findMatchingSheetTitles,
  parseTRGoodConditionRows,
  TRGoodConditionRecord,
  parseOpsaActionPlanRows,
  OpsaActionPlanRecord,
  SpreadsheetInfo 
} from './services/googleSheets';
import type { User } from 'firebase/auth';

export const format2Decimals = (val: number | string | null | undefined): string => {
  if (val === null || val === undefined || val === '') return '-';
  const num = Number(val);
  if (isNaN(num)) return '-';
  return num.toFixed(2);
};

interface MatchedMapPair {
  sourceTr: TransformerRecord;
  targetTr: TransformerRecord;
  clickedRole: 'source' | 'target';
  recommendedKva: number | null;
  sourceNewLoadPct: number | null;
  targetNewLoadPct: number;
  distanceKm: number | null;
  matchTier: 'office34' | 'hub13' | 'neighbor';
}

interface MapLibreContainerProps {
  center: { lat: number; lng: number };
  zoom: number;
  transformers: TransformerRecord[];
  mapOffice: string;
  mapRating: string;
  mapSearchQuery: string;
  focusedMapTrId?: string | null;
  matchedMapPair?: MatchedMapPair | null;
  onSelectTransformer: (tr: TransformerRecord) => void;
}

function MapLibreContainer({
  center,
  zoom,
  transformers,
  mapOffice,
  mapRating,
  mapSearchQuery,
  focusedMapTrId,
  matchedMapPair,
  onSelectTransformer
}: MapLibreContainerProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const lastFittedPairKeyRef = useRef<string | null>(null);

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
      center: [center.lng, center.lat],
      zoom: zoom,
    });

    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      lastFittedPairKeyRef.current = null;
    };
  }, []);

  // Fit bounds when a matched pair is selected
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!matchedMapPair) {
      lastFittedPairKeyRef.current = null;
      return;
    }

    const pairKey = `${matchedMapPair.sourceTr.id}_${matchedMapPair.targetTr.id}`;
    if (lastFittedPairKeyRef.current === pairKey) return;

    const lat1 = Number((matchedMapPair.sourceTr as any).latitude);
    const lng1 = Number((matchedMapPair.sourceTr as any).longitude);
    const lat2 = Number((matchedMapPair.targetTr as any).latitude);
    const lng2 = Number((matchedMapPair.targetTr as any).longitude);
    const has1 = Boolean((matchedMapPair.sourceTr as any).latitude && (matchedMapPair.sourceTr as any).longitude && !isNaN(lat1) && !isNaN(lng1));
    const has2 = Boolean((matchedMapPair.targetTr as any).latitude && (matchedMapPair.targetTr as any).longitude && !isNaN(lat2) && !isNaN(lng2));

    if (has1 && has2) {
      lastFittedPairKeyRef.current = pairKey;
      if (Math.abs(lat1 - lat2) < 0.0001 && Math.abs(lng1 - lng2) < 0.0001) {
        map.flyTo({ center: [lng1, lat1], zoom: 16, essential: true });
      } else {
        const bounds = new maplibregl.LngLatBounds(
          [Math.min(lng1, lng2), Math.min(lat1, lat2)],
          [Math.max(lng1, lng2), Math.max(lat1, lat2)]
        );
        map.fitBounds(bounds, { padding: { top: 160, bottom: 80, left: 100, right: 100 }, maxZoom: 15, duration: 700 });
      }
    }
  }, [matchedMapPair]);

  // Update Center & Zoom when search, office selection, or banner pin focus changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (matchedMapPair) {
      const pairKey = `${matchedMapPair.sourceTr.id}_${matchedMapPair.targetTr.id}`;
      const lat1 = Number((matchedMapPair.sourceTr as any).latitude);
      const lng1 = Number((matchedMapPair.sourceTr as any).longitude);
      const lat2 = Number((matchedMapPair.targetTr as any).latitude);
      const lng2 = Number((matchedMapPair.targetTr as any).longitude);
      const hasBoth = Boolean(
        (matchedMapPair.sourceTr as any).latitude &&
        (matchedMapPair.sourceTr as any).longitude &&
        (matchedMapPair.targetTr as any).latitude &&
        (matchedMapPair.targetTr as any).longitude &&
        !isNaN(lat1) && !isNaN(lng1) && !isNaN(lat2) && !isNaN(lng2)
      );
      if (hasBoth && lastFittedPairKeyRef.current === pairKey && zoom === 13) {
        return;
      }
    }

    map.flyTo({
      center: [center.lng, center.lat],
      zoom: zoom,
      essential: true,
    });
  }, [center.lat, center.lng, zoom]);

  // Update Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Remove existing markers
    markersRef.current.forEach(m => m.remove());
    markersRef.current = [];

    const pairItems: { tr: TransformerRecord; pairRole: 'source' | 'target' }[] = matchedMapPair
      ? [
          { tr: matchedMapPair.sourceTr, pairRole: 'source' },
          { tr: matchedMapPair.targetTr, pairRole: 'target' }
        ]
      : transformers.map(tr => ({ tr, pairRole: 'source' as const }));

    pairItems.forEach(({ tr, pairRole }) => {
      if (!matchedMapPair) {
        if (mapOffice !== 'all' && tr.feaOffice !== mapOffice) return;
        if (mapRating !== 'all' && tr.ratedKva !== Number(mapRating)) return;
        if (mapSearchQuery.trim()) {
          const q = mapSearchQuery.toLowerCase().trim();
          const matchCode = tr.trCode.toLowerCase().includes(q);
          const matchOffice = tr.feaOffice.toLowerCase().includes(q);
          const matchLoc = (tr.location || '').toLowerCase().includes(q);
          const matchRaw = tr.trCode.replace(/-/g, '').includes(q.replace(/-/g, ''));
          if (!matchCode && !matchOffice && !matchLoc && !matchRaw) return;
        }
      }

      const lat = (tr as any).latitude;
      const lng = (tr as any).longitude;
      if (!lat || !lng) return;

      const evalRes = evaluateTransformerRightsizing(tr);
      if (!matchedMapPair) {
        const isSearched = Boolean(mapSearchQuery.trim() && (
          tr.trCode.toLowerCase().includes(mapSearchQuery.toLowerCase().trim()) ||
          tr.trCode.replace(/-/g, '').includes(mapSearchQuery.replace(/-/g, '').toLowerCase().trim())
        ));
        if (!evalRes.isEligible && !isSearched) return;
      }

      // Custom Pin Marker Element (separated container from visual pin to prevent transform overrides)
      const el = document.createElement('div');
      el.className = 'custom-map-marker-container';
      el.style.display = 'flex';
      el.style.flexDirection = 'column';
      el.style.alignItems = 'center';

      const isOverloaded = tr.year3LoadPct > 80;
      const isPairSource = Boolean(matchedMapPair && pairRole === 'source');
      const isPairTarget = Boolean(matchedMapPair && pairRole === 'target');

      const bgColor = isPairSource
        ? '#059669'
        : isPairTarget
          ? '#e11d48'
          : (evalRes.isEligible ? '#059669' : (isOverloaded ? '#e11d48' : '#2563eb'));
      const borderColor = isPairSource
        ? '#047857'
        : isPairTarget
          ? '#be123c'
          : (evalRes.isEligible ? '#047857' : (isOverloaded ? '#be123c' : '#1d4ed8'));

      if (matchedMapPair) {
        const roleLabel = document.createElement('div');
        roleLabel.style.backgroundColor = isPairSource ? '#065f46' : '#9f1239';
        roleLabel.style.color = '#ffffff';
        roleLabel.style.fontSize = '10px';
        roleLabel.style.fontWeight = '700';
        roleLabel.style.padding = '2px 6px';
        roleLabel.style.borderRadius = '6px';
        roleLabel.style.marginBottom = '3px';
        roleLabel.style.whiteSpace = 'nowrap';
        roleLabel.style.boxShadow = '0 2px 6px rgba(0,0,0,0.25)';
        roleLabel.style.border = '1px solid rgba(255,255,255,0.4)';
        roleLabel.innerText = isPairSource ? `ต้นทาง · ${tr.trCode}` : `ปลายทาง · ${tr.trCode}`;
        el.appendChild(roleLabel);
      }

      const pinInner = document.createElement('div');
      pinInner.className = 'custom-map-marker-pin';
      pinInner.style.width = matchedMapPair ? '38px' : '34px';
      pinInner.style.height = matchedMapPair ? '38px' : '34px';
      pinInner.style.borderRadius = '50%';
      pinInner.style.backgroundColor = bgColor;
      pinInner.style.border = matchedMapPair ? `3px solid #ffffff` : `2px solid ${borderColor}`;
      pinInner.style.color = '#ffffff';
      pinInner.style.display = 'flex';
      pinInner.style.alignItems = 'center';
      pinInner.style.justifyContent = 'center';
      pinInner.style.fontSize = '11px';
      pinInner.style.fontWeight = 'bold';
      pinInner.style.fontFamily = 'monospace';
      pinInner.style.boxShadow = matchedMapPair
        ? `0 0 0 2px ${borderColor}, 0 6px 14px rgba(0,0,0,0.3)`
        : '0 4px 10px rgba(0,0,0,0.25)';
      pinInner.style.cursor = 'pointer';
      pinInner.style.transition = 'transform 0.15s ease-in-out';
      pinInner.title = `PEA: ${tr.trCode} (${tr.ratedKva} kVA) - ${tr.feaOffice}`;
      pinInner.innerText = `${tr.ratedKva}`;

      pinInner.addEventListener('mouseenter', () => {
        pinInner.style.transform = 'scale(1.2)';
      });
      pinInner.addEventListener('mouseleave', () => {
        pinInner.style.transform = 'scale(1)';
      });

      el.appendChild(pinInner);

      // Construct Popup Content Element
      const currentLoad = format2Decimals(tr.year3LoadPct);
      const displayNewKva = isPairSource
        ? (matchedMapPair?.recommendedKva ?? matchedMapPair?.targetTr.ratedKva ?? '-')
        : isPairTarget
          ? matchedMapPair!.sourceTr.ratedKva
          : (evalRes.recommendedKva ?? '-');
      const displayNewLoad = isPairSource
        ? (matchedMapPair?.sourceNewLoadPct != null ? `${format2Decimals(matchedMapPair.sourceNewLoadPct)}%` : '-')
        : isPairTarget
          ? `${format2Decimals(matchedMapPair!.targetNewLoadPct)}%`
          : (evalRes.isEligible && evalRes.newLoadPct != null ? `${format2Decimals(evalRes.newLoadPct)}%` : '-');
      const showSwapSummary = isPairSource || isPairTarget || evalRes.isEligible;

      const tagHtml = isPairSource
        ? `<span class="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">หม้อแปลงต้นทาง (จับคู่)</span>`
        : isPairTarget
          ? `<span class="text-[11px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">หม้อแปลงปลายทาง (โหลดเกิน)</span>`
          : evalRes.isEligible
            ? `<span class="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">เข้าเกณฑ์ Rightsizing</span>`
            : (isOverloaded
                ? `<span class="text-[11px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">หม้อแปลงโหลดเกิน (&gt;80%)</span>`
                : `<span class="text-[11px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">หม้อแปลงปกติ</span>`);

      const popupNode = document.createElement('div');
      popupNode.className = 'p-1 text-slate-800 font-sans min-w-[240px]';
      popupNode.innerHTML = `
        <div class="border-b border-slate-100 pb-2 mb-2">
          <div class="flex items-center justify-between gap-2">
            ${tagHtml}
            <span class="text-[10px] text-slate-500 font-mono font-semibold">${tr.feaOffice}</span>
          </div>
          <h4 class="text-sm font-bold text-slate-900 mt-1 flex items-center gap-1.5">
            <span>PEA: ${tr.trCode}</span>
          </h4>
          <p class="text-[11px] text-slate-600 mt-0.5">
            สังกัด: <strong class="text-slate-800">${tr.feaOffice}</strong> (${tr.feeder || 'F-1'})
          </p>
        </div>

        <div class="space-y-1.5 text-xs">
          <div class="flex items-center justify-between bg-slate-50 p-2 rounded-lg border border-slate-200">
            <span class="text-slate-600 text-[11px]">ขนาดพิกัด (kVA):</span>
            <span class="font-bold text-slate-800 font-mono flex items-center gap-1">
              ${showSwapSummary
                ? `<span class="text-slate-400 line-through">${tr.ratedKva} kVA</span><span class="${isPairTarget ? 'text-rose-700' : 'text-emerald-700'} font-extrabold">➔ ${displayNewKva} kVA</span>`
                : `<span class="text-rose-700 font-extrabold">${tr.ratedKva} kVA</span>`}
            </span>
          </div>

          <div class="grid grid-cols-2 gap-1.5">
            <div class="bg-amber-50 p-2 rounded-lg border border-amber-200">
              <div class="text-[10px] text-amber-800 font-semibold">โหลดปัจจุบัน</div>
              <div class="text-xs font-bold text-amber-900 font-mono mt-0.5">${currentLoad}%</div>
            </div>
            <div class="${showSwapSummary ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 border-slate-200'} p-2 rounded-lg border">
              <div class="text-[10px] ${showSwapSummary ? 'text-emerald-800' : 'text-slate-600'} font-semibold">% โหลดใหม่</div>
              <div class="text-xs font-bold ${showSwapSummary ? 'text-emerald-900' : 'text-slate-700'} font-mono mt-0.5">${showSwapSummary ? displayNewLoad : '-'}</div>
            </div>
          </div>

          ${matchedMapPair && matchedMapPair.distanceKm !== null ? `<div class="text-[10px] text-indigo-700 font-semibold pt-0.5">↔ ระยะห่างคู่จับคู่: ${matchedMapPair.distanceKm} km</div>` : ''}
          ${tr.location ? `<div class="text-[10px] text-slate-500 truncate pt-0.5">📍 ${tr.location}</div>` : ''}
        </div>

        <button type="button" class="mt-2.5 w-full py-1.5 px-3 bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white font-medium text-xs rounded-md shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer select-btn">
          <span>ดูรายละเอียดหม้อแปลง</span>
          <span>➔</span>
        </button>
      `;

      const selectBtn = popupNode.querySelector('.select-btn');
      if (selectBtn) {
        selectBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onSelectTransformer(tr);
        });
      }

      const popup = new maplibregl.Popup({
        offset: 25,
        closeButton: true,
        closeOnClick: false,
        maxWidth: '300px'
      }).setDOMContent(popupNode);

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([lng, lat])
        .setPopup(popup)
        .addTo(map);

      if (focusedMapTrId && tr.id === focusedMapTrId) {
        marker.togglePopup();
      }

      markersRef.current.push(marker);
    });
  }, [transformers, mapOffice, mapRating, mapSearchQuery, focusedMapTrId, matchedMapPair, onSelectTransformer]);

  return <div ref={mapContainerRef} style={{ width: '100%', height: '100%' }} className="rounded-xl overflow-hidden shadow-inner border border-slate-200" />;
}

export default function App() {
  const [transformers, setTransformers] = useState<TransformerRecord[]>([]);
  const [peaOffices, setPeaOffices] = useState<string[]>(PEA_OFFICES);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'database' | 'target' | 'pea34' | 'alerts' | 'trmatching' | 'map' | 'goodCondition' | 'actionPlan2570'>('dashboard');

  const [selectedOffice, setSelectedOffice] = useState<string>('all');
  const [selectedRating, setSelectedRating] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterEligibleOnly, setFilterEligibleOnly] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<string>('กำลังเริ่มต้นฐานข้อมูลจาก Google Sheets ID: 1dKqK6soiSHHnaqemJbr8GCHCv7or4Ro8Htess1g-ovw');
  const [selectedTransformer, setSelectedTransformer] = useState<TransformerRecord | null>(null);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [showAlertModal, setShowAlertModal] = useState<boolean>(false);
  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [pastedText, setPastedText] = useState<string>('');
  const [importStatus, setImportStatus] = useState<string>('');

  // Selected Sheet Tab Names for Google Sheets
  const [selectedBaseTab, setSelectedBaseTab] = useState<string>('ข้อมูลปีปัจจุบัน');
  const [selectedPrior1Tab, setSelectedPrior1Tab] = useState<string>('ข้อมูล 1 ปีก่อน');
  const [selectedPrior2Tab, setSelectedPrior2Tab] = useState<string>('ข้อมูล 2 ปีก่อน');
  const [selectedTrGoodTab, setSelectedTrGoodTab] = useState<string>('TR Good Condition (Batch R)');
  const [selectedOpsaTab, setSelectedOpsaTab] = useState<string>('Action Plan 2027_มาตรการที่ 9');

  // TR Good Condition (Batch R) state
  const [trGoodConditionList, setTrGoodConditionList] = useState<TRGoodConditionRecord[]>([]);
  const [goodConditionStatus, setGoodConditionStatus] = useState<string>('ยังไม่ได้ซิงค์ข้อมูลชีท "TR Good Condition (Batch R)"');
  const [goodSearchQuery, setGoodSearchQuery] = useState<string>('');
  const [goodOfficeFilter, setGoodOfficeFilter] = useState<string>('all');
  const [goodRatingFilter, setGoodRatingFilter] = useState<string>('all');
  const [goodPhaseFilter, setGoodPhaseFilter] = useState<string>('all');
  const [goodBatchFilter, setGoodBatchFilter] = useState<string>('all');
  const [goodResultFilter, setGoodResultFilter] = useState<string>('all');
  const [goodWarehouseFilter, setGoodWarehouseFilter] = useState<string>('all');
  const [goodPage, setGoodPage] = useState<number>(1);
  const GOOD_ITEMS_PER_PAGE = 20;

  // Action Plan 2027_มาตรการที่ 9 state
  const [opsaRecords, setOpsaRecords] = useState<OpsaActionPlanRecord[]>([]);
  const [opsaStatus, setOpsaStatus] = useState<string>('ยังไม่ได้ซิงค์ข้อมูลชีท "Action Plan 2027_มาตรการที่ 9"');

  // Auth & Google Workspace OAuth State
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [employeeProfile, setEmployeeProfile] = useState<EmployeeProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [authGateError, setAuthGateError] = useState<string>('');
  const [showAdminModal, setShowAdminModal] = useState<boolean>(false);
  const [adminModalTab, setAdminModalTab] = useState<'admins' | 'users' | 'settings'>('admins');
  const [adminUsersList, setAdminUsersList] = useState<EmployeeProfile[]>([]);
  const [loadingAdminUsers, setLoadingAdminUsers] = useState<boolean>(false);
  const [adminActionStatus, setAdminActionStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [adminUserSearch, setAdminUserSearch] = useState<string>('');
  const [editingEmpUid, setEditingEmpUid] = useState<string | null>(null);
  const [editingEmpName, setEditingEmpName] = useState<string>('');
  const [editingEmpOffice, setEditingEmpOffice] = useState<string>(USER_AFFILIATION_OFFICES[0]);
  const [savingEmpEdit, setSavingEmpEdit] = useState<boolean>(false);
  const [systemAnnouncement, setSystemAnnouncement] = useState<string>('');
  const [configBaseTab, setConfigBaseTab] = useState<string>('ข้อมูลปีปัจจุบัน');
  const [configPrior1Tab, setConfigPrior1Tab] = useState<string>('ข้อมูล 1 ปีก่อน');
  const [configPrior2Tab, setConfigPrior2Tab] = useState<string>('ข้อมูล 2 ปีก่อน');
  const [configAnnouncement, setConfigAnnouncement] = useState<string>('');
  const [savingConfig, setSavingConfig] = useState<boolean>(false);
  const [planStatusesMap, setPlanStatusesMap] = useState<Record<string, PlanStatusRecord>>({});
  const [planToast, setPlanToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const planToastTimerRef = useRef<number | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [spreadsheetMeta, setSpreadsheetMeta] = useState<SpreadsheetInfo | null>(null);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');

  // New transformer form state
  const [newTr, setNewTr] = useState({
    trCode: '52-001928',
    feaOffice: PEA_OFFICES[0],
    feeder: 'F-1 (ยะลา)',
    ratedKva: 100,
    year1LoadPct: 22.5,
    year2LoadPct: 24.1,
    year3LoadPct: 21.0,
    location: 'จุดติดตั้งตัวอย่าง'
  });

  useEffect(() => {
    // 1. Initial base data
    const data = generateInitialTransformers();
    setTransformers(data);

    // 2. Setup Firebase Auth gate listener
    const unsubscribe = subscribeAuthState(async ({ authReady: ready, user, accessToken: token }) => {
      setAuthReady(ready);
      setCurrentUser(user);
      setAccessToken(token);

      if (user) {
        let syncBase: string | undefined;
        let syncPrior1: string | undefined;
        let syncPrior2: string | undefined;
        try {
          const profile = await fetchUserProfile(user.uid);
          setEmployeeProfile(profile);
          const adminStatus = await checkIsAdminUser(user, profile);
          setIsAdmin(adminStatus);

          const [sysConfig, loadedPlanStatuses] = await Promise.all([
            fetchSystemConfig(),
            fetchAllPlanStatuses()
          ]);
          setPlanStatusesMap(loadedPlanStatuses);
          if (sysConfig) {
            setSelectedBaseTab(sysConfig.baseSheetTab);
            setSelectedPrior1Tab(sysConfig.prior1SheetTab);
            setSelectedPrior2Tab(sysConfig.prior2SheetTab);
            setConfigBaseTab(sysConfig.baseSheetTab);
            setConfigPrior1Tab(sysConfig.prior1SheetTab);
            setConfigPrior2Tab(sysConfig.prior2SheetTab);
            setSystemAnnouncement(sysConfig.announcement);
            setConfigAnnouncement(sysConfig.announcement);
            syncBase = sysConfig.baseSheetTab;
            syncPrior1 = sysConfig.prior1SheetTab;
            syncPrior2 = sysConfig.prior2SheetTab;
          }
        } catch (err) {
          console.error('Failed to load user profile, system config, or plan statuses:', err);
        }
        handleSyncGoogleSheet(token || undefined, syncBase, syncPrior1, syncPrior2);
      } else {
        setEmployeeProfile(null);
        setIsAdmin(false);
        setSystemAnnouncement('');
        setPlanStatusesMap({});
      }
    });

    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  // Compute evaluation statistics
  const stats = useMemo(() => {
    let total = transformers.length;
    let target100 = 0;
    let target160 = 0;
    let target250 = 0;
    let eligibleList: { tr: TransformerRecord; evalRes: any }[] = [];

    transformers.forEach(tr => {
      const evalRes = evaluateTransformerRightsizing(tr);
      if (evalRes.isEligible) {
        eligibleList.push({ tr, evalRes });
        if (tr.ratedKva === 100) target100++;
        if (tr.ratedKva === 160) target160++;
        if (tr.ratedKva === 250) target250++;
      }
    });

    // Sort eligibleList by newLoadPct ascending (lowest to highest)
    eligibleList.sort((a, b) => (a.evalRes.newLoadPct ?? 0) - (b.evalRes.newLoadPct ?? 0));

    // Breakdown by 34 PEA offices
    const officeMap: { [key: string]: number } = {};
    PEA_OFFICES.forEach(off => { officeMap[off] = 0; });
    eligibleList.forEach(item => {
      officeMap[item.tr.feaOffice] = (officeMap[item.tr.feaOffice] || 0) + 1;
    });

    return {
      total,
      totalEligible: eligibleList.length,
      target100,
      target160,
      target250,
      eligibleList,
      officeMap
    };
  }, [transformers]);

  // Filtered transformers for table view
  const filteredTransformers = useMemo(() => {
    const list = transformers.filter(tr => {
      if (selectedOffice !== 'all' && tr.feaOffice !== selectedOffice) return false;
      if (selectedRating !== 'all' && tr.ratedKva.toString() !== selectedRating) return false;
      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        const matchCode = tr.trCode.toLowerCase().includes(q);
        const matchOffice = tr.feaOffice.toLowerCase().includes(q);
        const matchFeeder = tr.feeder.toLowerCase().includes(q);
        if (!matchCode && !matchOffice && !matchFeeder) return false;
      }
      if (filterEligibleOnly) {
        const res = evaluateTransformerRightsizing(tr);
        if (!res.isEligible) return false;
      }
      return true;
    });

    // Sort by year3LoadPct (โหลดปีปัจจุบัน (%)) ascending (lowest to highest)
    list.sort((a, b) => (a.year3LoadPct ?? 0) - (b.year3LoadPct ?? 0));

    return list;
  }, [transformers, selectedOffice, selectedRating, searchQuery, filterEligibleOnly]);

  // States for Rightsizing Targets Search & Filter
  const [targetSearchQuery, setTargetSearchQuery] = useState<string>('');
  const [targetOffice, setTargetOffice] = useState<string>('all');
  const [targetRating, setTargetRating] = useState<string>('all');
  const [targetPage, setTargetPage] = useState<number>(1);
  const TARGET_ITEMS_PER_PAGE = 20;

  // States for Map Tab Search & Filter
  const [mapSearchQuery, setMapSearchQuery] = useState<string>('');
  const [mapOffice, setMapOffice] = useState<string>('all');
  const [mapRating, setMapRating] = useState<string>('all');
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number }>({ lat: 6.845, lng: 101.233 });
  const [mapZoom, setMapZoom] = useState<number>(9);
  const [focusedMapTrId, setFocusedMapTrId] = useState<string | null>(null);
  const [matchedMapPair, setMatchedMapPair] = useState<MatchedMapPair | null>(null);

  const handleShowTransformerOnMap = (tr: TransformerRecord) => {
    setMatchedMapPair(null);
    setMapOffice(tr.feaOffice);
    setMapRating('all');
    setMapSearchQuery(tr.trCode);
    setFocusedMapTrId(tr.id);

    const lat = (tr as any).latitude;
    const lng = (tr as any).longitude;
    if (lat && lng && !isNaN(Number(lat)) && !isNaN(Number(lng))) {
      setMapCenter({ lat: Number(lat), lng: Number(lng) });
      setMapZoom(16);
    } else {
      setMapCenter({ lat: 6.845, lng: 101.233 });
      setMapZoom(12);
    }
    setActiveTab('map');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleShowMatchedPairOnMap = (
    pair: {
      sourceTr: TransformerRecord;
      targetTr: TransformerRecord;
      sourceEval: { recommendedKva: number | null; newLoadPct: number | null };
      targetNewLoadPct: number;
      distanceKm: number | null;
      matchTier: 'office34' | 'hub13' | 'neighbor';
    },
    clickedRole: 'source' | 'target'
  ) => {
    const clickedTr = clickedRole === 'source' ? pair.sourceTr : pair.targetTr;
    setMatchedMapPair({
      sourceTr: pair.sourceTr,
      targetTr: pair.targetTr,
      clickedRole,
      recommendedKva: pair.sourceEval.recommendedKva,
      sourceNewLoadPct: pair.sourceEval.newLoadPct,
      targetNewLoadPct: pair.targetNewLoadPct,
      distanceKm: pair.distanceKm,
      matchTier: pair.matchTier
    });

    setMapOffice(pair.sourceTr.feaOffice === pair.targetTr.feaOffice ? clickedTr.feaOffice : 'all');
    setMapRating('all');
    setMapSearchQuery('');
    setFocusedMapTrId(clickedTr.id);

    const lat1 = Number((pair.sourceTr as any).latitude);
    const lng1 = Number((pair.sourceTr as any).longitude);
    const lat2 = Number((pair.targetTr as any).latitude);
    const lng2 = Number((pair.targetTr as any).longitude);
    const has1 = Boolean((pair.sourceTr as any).latitude && (pair.sourceTr as any).longitude && !isNaN(lat1) && !isNaN(lng1));
    const has2 = Boolean((pair.targetTr as any).latitude && (pair.targetTr as any).longitude && !isNaN(lat2) && !isNaN(lng2));

    if (has1 && has2) {
      setMapCenter({ lat: (lat1 + lat2) / 2, lng: (lng1 + lng2) / 2 });
      setMapZoom(13);
    } else if (clickedRole === 'source' && has1) {
      setMapCenter({ lat: lat1, lng: lng1 });
      setMapZoom(16);
    } else if (clickedRole === 'target' && has2) {
      setMapCenter({ lat: lat2, lng: lng2 });
      setMapZoom(16);
    } else {
      const fallbackLat = has1 ? lat1 : (has2 ? lat2 : 6.845);
      const fallbackLng = has1 ? lng1 : (has2 ? lng2 : 101.233);
      setMapCenter({ lat: fallbackLat, lng: fallbackLng });
      setMapZoom(has1 || has2 ? 14 : 12);
    }

    setActiveTab('map');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filteredEligibleList = useMemo(() => {
    return stats.eligibleList.filter(({ tr }) => {
      if (targetOffice !== 'all' && tr.feaOffice !== targetOffice) return false;
      if (targetRating !== 'all' && tr.ratedKva !== Number(targetRating)) return false;
      if (targetSearchQuery.trim()) {
        const q = targetSearchQuery.toLowerCase().trim();
        const matchCode = tr.trCode.toLowerCase().includes(q);
        const matchOffice = tr.feaOffice.toLowerCase().includes(q);
        const matchFeeder = tr.feeder.toLowerCase().includes(q);
        const matchLoc = (tr.location || '').toLowerCase().includes(q);
        if (!matchCode && !matchOffice && !matchFeeder && !matchLoc) return false;
      }
      return true;
    });
  }, [stats.eligibleList, targetOffice, targetRating, targetSearchQuery]);

  const totalTargetPages = Math.ceil(filteredEligibleList.length / TARGET_ITEMS_PER_PAGE) || 1;
  const paginatedEligibleList = useMemo(() => {
    const start = (targetPage - 1) * TARGET_ITEMS_PER_PAGE;
    return filteredEligibleList.slice(start, start + TARGET_ITEMS_PER_PAGE);
  }, [filteredEligibleList, targetPage]);

  useEffect(() => {
    setTargetPage(1);
  }, [targetSearchQuery, targetOffice, targetRating]);

  // States for Database Table Pagination (20 items per page)
  const [dbPage, setDbPage] = useState<number>(1);
  const DB_ITEMS_PER_PAGE = 20;
  const totalDbPages = Math.ceil(filteredTransformers.length / DB_ITEMS_PER_PAGE) || 1;
  const paginatedFilteredTransformers = useMemo(() => {
    const start = (dbPage - 1) * DB_ITEMS_PER_PAGE;
    return filteredTransformers.slice(start, start + DB_ITEMS_PER_PAGE);
  }, [filteredTransformers, dbPage]);

  // States for Alert Notification Center Pagination (20 items per page)
  const [alertPage, setAlertPage] = useState<number>(1);
  const ALERT_ITEMS_PER_PAGE = 20;
  const totalAlertPages = Math.ceil(stats.eligibleList.length / ALERT_ITEMS_PER_PAGE) || 1;
  const paginatedAlertList = useMemo(() => {
    const start = (alertPage - 1) * ALERT_ITEMS_PER_PAGE;
    return stats.eligibleList.slice(start, start + ALERT_ITEMS_PER_PAGE);
  }, [stats.eligibleList, alertPage]);

  // States for TR Matching source type filter (Priority 1: Rightsizing, Priority 2: TR Good Condition Batch R)
  const [matchSourceCondition, setMatchSourceCondition] = useState<'all' | 'rightsizing' | 'goodCondition'>('all');

  // Helper function to verify if new load percentage falls within 30% - 50% (inclusive) for Rightsizing matching
  const isInMatchLoadRange50 = (loadPct: number): boolean => {
    return loadPct >= 30 && loadPct <= 50;
  };

  // Helper function to verify if new load percentage falls within 30% - 60% (inclusive) for TR Good Condition (Batch R) matching
  const isInMatchLoadRange = (loadPct: number): boolean => {
    return loadPct >= 30 && loadPct <= 60;
  };

  // Normalize PEA office name for matching between transformer sheet & TR Good Condition sheet
  const normalizeOfficeKey = (name: string): string =>
    (name || '')
      .replace(/\s+/g, '')
      .replace(/^(กฟจ\.?|กฟส\.?|กฟย\.?|กฟอ\.?|กฟฟ\.?)/, '')
      .trim()
      .toLowerCase();

  // Compute TR Matching pairs (NO duplicates):
  // Priority 1 (อันดับแรก): จับคู่หม้อแปลงโหลดเกิน (>80%) กับ หม้อแปลงเข้าเกณฑ์ลดขนาด (Rightsizing) ภายใน กฟฟ. เดียวกัน (30 - 50%)
  // Priority 2 (อันดับรอง - กฟฟ. เดียวกัน): นำหม้อแปลงโหลดเกิน (>80%) ที่เหลือ มาจับคู่กับ TR Good Condition (Batch R) ภายใน กฟฟ. เดียวกัน (30 - 60%)
  // Priority 3 (อันดับรอง - กฟฟ.13 จุดรวมงาน): นำหม้อแปลงโหลดเกิน (>80%) และ TR Good Condition (Batch R) ที่เหลือ มาจับคู่ภายใน กฟฟ.13 จุดรวมงาน (30 - 60%)
  // Priority 4 (กรณีพิเศษ - กฟฟ.ใกล้เคียง): นำหม้อแปลงโหลดเกินที่ยังเหลือ มาจับคู่กับ TR Good Condition (Batch R) ที่เหลือจาก กฟฟ.ใกล้เคียงตามรายการที่กำหนด (30 - 60%)
  const NEIGHBOR_GOOD_OFFICES: Record<string, string[]> = {
    'ยะลา': ['ปัตตานี', 'สายบุรี', 'นราธิวาส'],
    'บันนังสตา': ['ยะลา', 'ปัตตานี', 'สายบุรี', 'นราธิวาส'],
    'หนองจิก': ['ยะลา', 'สายบุรี', 'นราธิวาส', 'จะนะ'],
    'รามัน': ['ปัตตานี', 'สายบุรี', 'นราธิวาส', 'จะนะ'],
    'หาดใหญ่': ['สงขลา', 'จะนะ', 'สะเดา', 'พัทลุง'],
  };

  const computeTrMatches = (
    allTransformers: TransformerRecord[],
    goodConditionRecords: TRGoodConditionRecord[] = []
  ) => {
    type TrMatchGoodMeta = {
      batch: string;
      ageYears: string;
      health: string;
      sortResult: string;
      warehouseName: string;
      phase: string;
    };

    const matches: {
      office: string;
      hubOffice: string;
      matchTier: 'office34' | 'hub13' | 'neighbor';
      sourceType: 'rightsizing' | 'goodCondition';
      sourceTr: TransformerRecord;
      sourceEval: any;
      targetTr: TransformerRecord;
      targetNewLoadPct: number;
      distanceKm: number | null;
      goodMeta?: TrMatchGoodMeta;
    }[] = [];

    const rightsizingSources: { tr: TransformerRecord; evalRes: any; hub: string }[] = [];
    const goodConditionSources: { tr: TransformerRecord; evalRes: any; hub: string; goodMeta: TrMatchGoodMeta }[] = [];
    const overloadedList: { tr: TransformerRecord; hub: string }[] = [];

    // Build canonical office and hub maps from main transformer dataset for robust matching with Batch R sheet
    const officeKeyToCanonical = new Map<string, string>();
    const officeKeyToHub = new Map<string, string>();
    allTransformers.forEach(tr => {
      const key = normalizeOfficeKey(tr.feaOffice);
      if (key && !officeKeyToCanonical.has(key)) {
        officeKeyToCanonical.set(key, tr.feaOffice);
      }
      if (key && !officeKeyToHub.has(key)) {
        const hubVal = tr.hubOffice?.trim() || getHub13ForOffice(tr.feaOffice);
        if (hubVal) officeKeyToHub.set(key, hubVal);
      }
    });

    allTransformers.forEach(tr => {
      const hub = tr.hubOffice?.trim() || getHub13ForOffice(tr.feaOffice);

      const evalRes = evaluateTransformerRightsizing(tr);
      if (evalRes.isEligible && evalRes.newLoadPct !== null && isInMatchLoadRange50(evalRes.newLoadPct)) {
        rightsizingSources.push({ tr, evalRes, hub });
      }

      if (!isNaN(tr.year3LoadPct) && tr.year3LoadPct > 80 && tr.ratedKva >= 50 && hasAllThreePhaseCurrents(tr)) {
        overloadedList.push({ tr, hub });
      }
    });

    goodConditionRecords.forEach(rec => {
      if (rec.ratedKva === null || rec.ratedKva <= 0) return;
      // Skip explicitly single-phase units because overloaded targets are 3-phase (>= 50 kVA)
      const phaseStr = (rec.phase || '').trim().toLowerCase();
      if (phaseStr && phaseStr !== '-' && (/^1\b|^1p|1\s*เฟส|single/.test(phaseStr))) {
        return;
      }
      const officeKey = normalizeOfficeKey(rec.feaOffice);
      if (!officeKey) return;
      const canonicalOffice = officeKeyToCanonical.get(officeKey) || rec.feaOffice.trim();
      const hub = officeKeyToHub.get(officeKey) || getHub13ForOffice(canonicalOffice);
      const warehouseTr: TransformerRecord = {
        id: rec.id,
        trCode: rec.trCode,
        feaOffice: canonicalOffice,
        hubOffice: hub,
        feeder: rec.warehouseName && rec.warehouseName !== '-' ? rec.warehouseName : 'คลังพัสดุ',
        ratedKva: rec.ratedKva,
        year1LoadPct: null,
        year2LoadPct: null,
        year3LoadPct: 0,
        location: rec.warehouseName && rec.warehouseName !== '-' ? rec.warehouseName : 'คลังพัสดุ (Batch R)',
        installationDate: '-',
        status: 'Normal',
        isGoodConditionWarehouse: true
      };
      goodConditionSources.push({
        tr: warehouseTr,
        evalRes: {
          isEligible: true,
          currentKva: rec.ratedKva,
          recommendedKva: rec.ratedKva,
          newLoadPct: null,
          currentLoadKva: 0,
          reason: `หม้อแปลงสภาพดีจากคลังพัสดุ (TR Good Condition - Batch R)`
        },
        hub,
        goodMeta: {
          batch: rec.batch,
          ageYears: rec.ageYears,
          health: rec.health,
          sortResult: rec.sortResult,
          warehouseName: rec.warehouseName,
          phase: rec.phase
        }
      });
    });

    // Haversine formula to calculate distance in km between two lat/lng points
    const calculateDistanceKm = (lat1?: number, lon1?: number, lat2?: number, lon2?: number): number | null => {
      if (lat1 === undefined || lon1 === undefined || lat2 === undefined || lon2 === undefined) return null;
      if (isNaN(lat1) || isNaN(lon1) || isNaN(lat2) || isNaN(lon2)) return null;
      const R = 6371; // Radius of the earth in km
      const dLat = (lat2 - lat1) * (Math.PI / 180);
      const dLon = (lon2 - lon1) * (Math.PI / 180);
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      const d = R * c; // Distance in km
      return Number(d.toFixed(2));
    };

    const solveMinCostMaxMatching = <S, T>(
      sources: S[],
      targets: T[],
      getEdgeCost: (s: S, t: T) => number | null
    ): [number, number][] => {
      const n = sources.length;
      const m = targets.length;
      if (n === 0 || m === 0) return [];

      const adj: { j: number; cost: number }[][] = Array.from({ length: n }, () => []);
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < m; j++) {
          const c = getEdgeCost(sources[i], targets[j]);
          if (c !== null) {
            adj[i].push({ j, cost: c });
          }
        }
      }

      const matchS = new Array<number>(n).fill(-1);
      const matchT = new Array<number>(m).fill(-1);

      while (true) {
        const dist = new Array<number>(n + m).fill(Infinity);
        const parentNode = new Array<number>(n + m).fill(-1);
        const inQueue = new Array<boolean>(n + m).fill(false);
        const queue: number[] = [];

        for (let i = 0; i < n; i++) {
          if (matchS[i] === -1 && adj[i].length > 0) {
            dist[i] = 0;
            queue.push(i);
            inQueue[i] = true;
          }
        }

        let bestEndT = -1;
        let bestEndCost = Infinity;

        while (queue.length > 0) {
          const u = queue.shift()!;
          inQueue[u] = false;
          if (u < n) {
            for (const { j, cost } of adj[u]) {
              if (matchS[u] === j) continue;
              const v = n + j;
              const nd = dist[u] + cost;
              if (nd < dist[v]) {
                dist[v] = nd;
                parentNode[v] = u;
                if (matchT[j] === -1) {
                  if (nd < bestEndCost) {
                    bestEndCost = nd;
                    bestEndT = j;
                  }
                } else if (!inQueue[v]) {
                  queue.push(v);
                  inQueue[v] = true;
                }
              }
            }
          } else {
            const j = u - n;
            const i = matchT[j];
            if (i !== -1) {
              let edgeCost = 0;
              for (const e of adj[i]) {
                if (e.j === j) {
                  edgeCost = e.cost;
                  break;
                }
              }
              const nd = dist[u] - edgeCost;
              if (nd < dist[i]) {
                dist[i] = nd;
                parentNode[i] = u;
                if (!inQueue[i]) {
                  queue.push(i);
                  inQueue[i] = true;
                }
              }
            }
          }
        }

        if (bestEndT === -1) break;

        let cur = n + bestEndT;
        while (cur !== -1) {
          const prev = parentNode[cur];
          if (cur >= n && prev !== -1) {
            const j = cur - n;
            const i = prev;
            matchS[i] = j;
            matchT[j] = i;
          }
          cur = prev;
        }
      }

      const result: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        if (matchS[i] !== -1) result.push([i, matchS[i]]);
      }
      return result;
    };

    const getRightsizingEdgeCost = (
      sourceItem: { tr: TransformerRecord; evalRes: any; hub: string },
      targetItem: { tr: TransformerRecord; hub: string }
    ): number | null => {
      const sourceTr = sourceItem.tr;
      const sourceEval = sourceItem.evalRes;
      const t = targetItem.tr;

      if (t.id === sourceTr.id) return null;
      if (!sourceEval.recommendedKva) return null;
      if (t.ratedKva !== sourceEval.recommendedKva) return null;
      const targetActualKva = (t.year3LoadPct / 100) * t.ratedKva;
      const newTargetLoadPct = Number(((targetActualKva / sourceTr.ratedKva) * 100).toFixed(2));
      if (!isInMatchLoadRange50(newTargetLoadPct)) return null;

      const dist = calculateDistanceKm(
        (sourceTr as any).latitude,
        (sourceTr as any).longitude,
        (t as any).latitude,
        (t as any).longitude
      );
      const baseCost = dist !== null ? dist : 999999;
      return baseCost - t.year3LoadPct * 0.00001; // Closest distance first, higher overloaded % tie-breaker
    };

    const createGoodConditionEdgeCost = (checkRange: (pct: number) => boolean) => (
      sourceItem: { tr: TransformerRecord; evalRes: any; hub: string; goodMeta: TrMatchGoodMeta },
      targetItem: { tr: TransformerRecord; hub: string }
    ): number | null => {
      const sourceTr = sourceItem.tr;
      const t = targetItem.tr;

      if (t.id === sourceTr.id) return null;
      // TR Good Condition (Batch R): ต้องมีพิกัดใหญ่กว่าหม้อแปลงเดิม และ % โหลดใหม่ต้องอยู่ในช่วงที่กำหนด
      if (sourceTr.ratedKva <= t.ratedKva) return null;
      const targetActualKva = (t.year3LoadPct / 100) * t.ratedKva;
      const newTargetLoadPct = Number(((targetActualKva / sourceTr.ratedKva) * 100).toFixed(2));
      if (!checkRange(newTargetLoadPct)) return null;

      // เลือกขนาดพิกัดที่เหมาะสมที่สุด (ไม่ใหญ่เกินจำเป็น) และให้ความสำคัญกับเครื่องที่โหลดเกินสูงก่อน
      return sourceTr.ratedKva * 10 - t.year3LoadPct * 0.1;
    };

    const buildMatchRecord = (
      sourceItem: { tr: TransformerRecord; evalRes: any; hub: string; goodMeta?: TrMatchGoodMeta },
      targetItem: { tr: TransformerRecord; hub: string },
      sourceType: 'rightsizing' | 'goodCondition',
      tier: 'office34' | 'hub13' | 'neighbor' = 'office34'
    ) => {
      const sourceTr = sourceItem.tr;
      const sourceEval = sourceItem.evalRes;
      const matchedTarget = targetItem.tr;

      const targetActualKva = (matchedTarget.year3LoadPct / 100) * matchedTarget.ratedKva;
      const targetNewLoadPct = Number(((targetActualKva / sourceTr.ratedKva) * 100).toFixed(2));
      const distanceKm = sourceType === 'goodCondition'
        ? null
        : calculateDistanceKm(
            (sourceTr as any).latitude,
            (sourceTr as any).longitude,
            (matchedTarget as any).latitude,
            (matchedTarget as any).longitude
          );

      return {
        office: matchedTarget.feaOffice,
        hubOffice: targetItem.hub || sourceItem.hub,
        matchTier: tier,
        sourceType,
        sourceTr,
        sourceEval,
        targetTr: matchedTarget,
        targetNewLoadPct,
        distanceKm,
        goodMeta: sourceItem.goodMeta
      };
    };

    const usedTargetIds = new Set<string>();
    const usedGoodSourceIds = new Set<string>();
    const allDistinctOffices = Array.from(new Set(overloadedList.map(t => t.tr.feaOffice)));

    // Priority 1 (อันดับแรก): จับคู่หม้อแปลงโหลดเกิน (>80%) กับ หม้อแปลงเข้าเกณฑ์ลดขนาด (Rightsizing) ภายใน กฟฟ. เดียวกันเท่านั้น
    const rightsizingPassMatches: typeof matches = [];
    allDistinctOffices.forEach(officeName => {
      const officeSources = rightsizingSources.filter(e => e.tr.feaOffice === officeName);
      const officeTargets = overloadedList.filter(t => t.tr.feaOffice === officeName);
      const pairs = solveMinCostMaxMatching(officeSources, officeTargets, getRightsizingEdgeCost);
      pairs.forEach(([si, ti]) => {
        const sItem = officeSources[si];
        const tItem = officeTargets[ti];
        usedTargetIds.add(tItem.tr.id);
        rightsizingPassMatches.push(buildMatchRecord(sItem, tItem, 'rightsizing', 'office34'));
      });
    });

    // Priority 2 (อันดับรอง - กฟฟ. เดียวกัน): นำหม้อแปลงโหลดเกิน (>80%) ที่เหลือ มาจับคู่กับ TR Good Condition (Batch R) ภายใน กฟฟ. เดียวกันก่อน (30 - 60%)
    const goodConditionOfficeMatches: typeof matches = [];
    const getGoodConditionOfficeEdgeCost = createGoodConditionEdgeCost(isInMatchLoadRange);
    allDistinctOffices.forEach(officeName => {
      const officeSources = goodConditionSources.filter(e => e.tr.feaOffice === officeName && !usedGoodSourceIds.has(e.tr.id));
      const officeTargets = overloadedList.filter(t => t.tr.feaOffice === officeName && !usedTargetIds.has(t.tr.id));
      const pairs = solveMinCostMaxMatching(officeSources, officeTargets, getGoodConditionOfficeEdgeCost);
      pairs.forEach(([si, ti]) => {
        const sItem = officeSources[si];
        const tItem = officeTargets[ti];
        usedTargetIds.add(tItem.tr.id);
        usedGoodSourceIds.add(sItem.tr.id);
        goodConditionOfficeMatches.push(buildMatchRecord(sItem, tItem, 'goodCondition', 'office34'));
      });
    });

    // Priority 3 (อันดับรอง - กฟฟ.13 จุดรวมงาน): นำหม้อแปลงโหลดเกิน (>80%) และ TR Good Condition (Batch R) ที่เหลือ มาจับคู่ภายใน กฟฟ.13 จุดรวมงานเดียวกัน (30 - 60%)
    const goodConditionHub13Matches: typeof matches = [];
    const getGoodConditionHub13EdgeCost = createGoodConditionEdgeCost(isInMatchLoadRange);
    const distinctRemainingHubs = Array.from(
      new Set(overloadedList.filter(t => !usedTargetIds.has(t.tr.id)).map(t => t.hub).filter(Boolean))
    );
    distinctRemainingHubs.forEach(hubName => {
      const hubSources = goodConditionSources.filter(e => e.hub === hubName && !usedGoodSourceIds.has(e.tr.id));
      const hubTargets = overloadedList.filter(t => t.hub === hubName && !usedTargetIds.has(t.tr.id));
      const pairs = solveMinCostMaxMatching(hubSources, hubTargets, getGoodConditionHub13EdgeCost);
      pairs.forEach(([si, ti]) => {
        const sItem = hubSources[si];
        const tItem = hubTargets[ti];
        usedTargetIds.add(tItem.tr.id);
        usedGoodSourceIds.add(sItem.tr.id);
        goodConditionHub13Matches.push(buildMatchRecord(sItem, tItem, 'goodCondition', 'hub13'));
      });
    });

    // Priority 4 (กรณีพิเศษ - กฟฟ.ใกล้เคียง): นำหม้อแปลงโหลดเกินที่ยังเหลือ มาจับคู่กับ TR Good Condition (Batch R) จาก กฟฟ.อื่นที่ใกล้เคียงกัน (30 - 60%)
    const goodConditionNeighborMatches: typeof matches = [];
    const remainingNeighborTargets = overloadedList.filter(t => !usedTargetIds.has(t.tr.id));
    const remainingNeighborSources = goodConditionSources.filter(e => !usedGoodSourceIds.has(e.tr.id));
    const getGoodConditionNeighborEdgeCost = (
      sourceItem: { tr: TransformerRecord; evalRes: any; hub: string; goodMeta: TrMatchGoodMeta },
      targetItem: { tr: TransformerRecord; hub: string }
    ): number | null => {
      const targetOfficeKey = normalizeOfficeKey(targetItem.tr.feaOffice);
      const targetHubKey = normalizeOfficeKey(targetItem.hub);
      const allowedNeighbors = NEIGHBOR_GOOD_OFFICES[targetOfficeKey] || NEIGHBOR_GOOD_OFFICES[targetHubKey];
      if (!allowedNeighbors || allowedNeighbors.length === 0) return null;

      const sourceOfficeKey = normalizeOfficeKey(sourceItem.tr.feaOffice);
      const sourceHubKey = normalizeOfficeKey(sourceItem.hub);
      const neighborRank = allowedNeighbors.findIndex(nb => nb === sourceOfficeKey || nb === sourceHubKey);
      if (neighborRank === -1) return null;

      const baseCost = getGoodConditionHub13EdgeCost(sourceItem, targetItem);
      if (baseCost === null) return null;
      return baseCost + neighborRank * 0.5;
    };
    const neighborPairs = solveMinCostMaxMatching(
      remainingNeighborSources,
      remainingNeighborTargets,
      getGoodConditionNeighborEdgeCost
    );
    neighborPairs.forEach(([si, ti]) => {
      const sItem = remainingNeighborSources[si];
      const tItem = remainingNeighborTargets[ti];
      usedTargetIds.add(tItem.tr.id);
      usedGoodSourceIds.add(sItem.tr.id);
      goodConditionNeighborMatches.push(buildMatchRecord(sItem, tItem, 'goodCondition', 'neighbor'));
    });

    matches.push(
      ...rightsizingPassMatches,
      ...goodConditionOfficeMatches,
      ...goodConditionHub13Matches,
      ...goodConditionNeighborMatches
    );
    // จัดเรียงผลลัพธ์: ให้หม้อแปลงปลายทาง (โหลดเกิน >80%) ที่มี % โหลดปัจจุบันมากสุดขึ้นก่อน, Rightsizing มาก่อน, และเรียง กฟฟ. เดียวกัน -> จุดรวมงาน -> กฟฟ.ใกล้เคียง
    const tierRank: Record<'office34' | 'hub13' | 'neighbor', number> = {
      office34: 0,
      hub13: 1,
      neighbor: 2
    };
    matches.sort((a, b) => {
      if (b.targetTr.year3LoadPct !== a.targetTr.year3LoadPct) {
        return b.targetTr.year3LoadPct - a.targetTr.year3LoadPct;
      }
      if (a.sourceType !== b.sourceType) {
        return a.sourceType === 'rightsizing' ? -1 : 1;
      }
      if (a.matchTier !== b.matchTier) {
        return tierRank[a.matchTier] - tierRank[b.matchTier];
      }
      return (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity);
    });

    return matches;
  };

  const trMatches = useMemo(
    () => computeTrMatches(transformers, trGoodConditionList),
    [transformers, trGoodConditionList]
  );
  const rightsizingMatches = useMemo(
    () => trMatches.filter(m => m.sourceType === 'rightsizing'),
    [trMatches]
  );
  const goodConditionMatches = useMemo(
    () => trMatches.filter(m => m.sourceType === 'goodCondition'),
    [trMatches]
  );
  const goodConditionOfficeCount = useMemo(
    () => goodConditionMatches.filter(m => m.matchTier === 'office34').length,
    [goodConditionMatches]
  );
  const goodConditionHub13Count = useMemo(
    () => goodConditionMatches.filter(m => m.matchTier === 'hub13').length,
    [goodConditionMatches]
  );
  const goodConditionNeighborCount = useMemo(
    () => goodConditionMatches.filter(m => m.matchTier === 'neighbor').length,
    [goodConditionMatches]
  );

  // Breakdown of TR matches by rating (for Dashboard Rightsizing summary)
  const matchStatsByRating = useMemo(() => {
    let m100 = 0;
    let m160 = 0;
    let m250 = 0;
    rightsizingMatches.forEach(m => {
      if (m.sourceTr.ratedKva === 100) m100++;
      else if (m.sourceTr.ratedKva === 160) m160++;
      else if (m.sourceTr.ratedKva === 250) m250++;
    });
    return { m100, m160, m250, total: rightsizingMatches.length };
  }, [rightsizingMatches]);

  // Sorted 34 PEA offices by number of eligible transformers descending (มากสุดไปน้อยสุด จากซ้ายไปขวา)
  const sortedPeaOffices = useMemo(() => {
    const list = peaOffices.map(office => {
      const officeTrs = transformers.filter(t => t.feaOffice === office);
      const eligibleOfficeTrs = officeTrs.filter(t => evaluateTransformerRightsizing(t).isEligible);
      const pct = officeTrs.length > 0 ? Math.round((eligibleOfficeTrs.length / officeTrs.length) * 100) : 0;
      return {
        office,
        officeTrs,
        eligibleOfficeTrs,
        eligibleCount: eligibleOfficeTrs.length,
        totalCount: officeTrs.length,
        pct
      };
    });

    list.sort((a, b) => {
      if (b.eligibleCount !== a.eligibleCount) {
        return b.eligibleCount - a.eligibleCount; // เรียงตามจำนวนที่เข้าเกณฑ์ปรับลดจากมากไปน้อย
      }
      if (b.totalCount !== a.totalCount) {
        return b.totalCount - a.totalCount; // ถ้าเท่ากัน เรียงตามจำนวนรวม
      }
      return a.office.localeCompare(b.office, 'th');
    });

    return list;
  }, [peaOffices, transformers]);

  // States for TR Matching Search & Filter
  const [matchSearchQuery, setMatchSearchQuery] = useState<string>('');
  const [matchHub, setMatchHub] = useState<string>('all');
  const [matchOffice, setMatchOffice] = useState<string>('all');
  const [matchRating, setMatchRating] = useState<string>('all');
  const [matchPage, setMatchPage] = useState<number>(1);
  const MATCH_ITEMS_PER_PAGE = 20;

  // Matches filtered by selected priority/source type
  const trMatchesByConditionAndTier = useMemo(() => {
    if (matchSourceCondition === 'all') return trMatches;
    return trMatches.filter(m => m.sourceType === matchSourceCondition);
  }, [trMatches, matchSourceCondition]);

  // กฟฟ.13 จุดรวมงาน options available under selected condition
  const matchHubOptions = useMemo(() => {
    const hubSet = new Set<string>();
    trMatchesByConditionAndTier.forEach(({ hubOffice }) => {
      const h = hubOffice?.trim();
      if (h) hubSet.add(h);
    });
    return Array.from(hubSet).sort((a, b) => a.localeCompare(b, 'th'));
  }, [trMatchesByConditionAndTier]);

  // สังกัด กฟฟ. (34 กฟฟ.) options available under selected condition (and Hub if selected)
  const matchOfficeOptions = useMemo(() => {
    const officeSet = new Set<string>();
    trMatchesByConditionAndTier.forEach(({ hubOffice, sourceTr, targetTr }) => {
      if (matchHub !== 'all' && hubOffice !== matchHub) return;
      if (sourceTr.feaOffice) officeSet.add(sourceTr.feaOffice);
      if (targetTr.feaOffice) officeSet.add(targetTr.feaOffice);
    });
    const knownInOrder = peaOffices.filter(off => officeSet.has(off));
    const extraOffices = Array.from(officeSet)
      .filter(off => !peaOffices.includes(off))
      .sort((a, b) => a.localeCompare(b, 'th'));
    return [...knownInOrder, ...extraOffices];
  }, [trMatchesByConditionAndTier, matchHub, peaOffices]);

  // พิกัดหม้อแปลงโหลดเกิน options available under selected condition (and Hub / Office if selected)
  const matchTargetRatingOptions = useMemo(() => {
    const ratingSet = new Set<number>();
    trMatchesByConditionAndTier.forEach(({ hubOffice, sourceTr, targetTr }) => {
      if (matchHub !== 'all' && hubOffice !== matchHub) return;
      if (matchOffice !== 'all' && sourceTr.feaOffice !== matchOffice && targetTr.feaOffice !== matchOffice) return;
      if (targetTr.ratedKva > 0) {
        ratingSet.add(targetTr.ratedKva);
      }
    });
    return Array.from(ratingSet).sort((a, b) => a - b);
  }, [trMatchesByConditionAndTier, matchHub, matchOffice]);

  // Reset stale dropdown selections when source condition or parent filter changes
  useEffect(() => {
    if (matchHub !== 'all' && !matchHubOptions.includes(matchHub)) {
      setMatchHub('all');
    }
  }, [matchHub, matchHubOptions]);

  useEffect(() => {
    if (matchOffice !== 'all' && !matchOfficeOptions.includes(matchOffice)) {
      setMatchOffice('all');
    }
  }, [matchOffice, matchOfficeOptions]);

  useEffect(() => {
    if (matchRating !== 'all' && !matchTargetRatingOptions.some(kva => String(kva) === matchRating)) {
      setMatchRating('all');
    }
  }, [matchRating, matchTargetRatingOptions]);

  const filteredMatches = useMemo(() => {
    return trMatchesByConditionAndTier.filter(({ office, hubOffice, sourceTr, targetTr }) => {
      if (matchHub !== 'all' && hubOffice !== matchHub) return false;
      if (matchOffice !== 'all' && sourceTr.feaOffice !== matchOffice && targetTr.feaOffice !== matchOffice) return false;
      if (matchRating !== 'all') {
        const r = Number(matchRating);
        if (targetTr.ratedKva !== r) return false;
      }
      if (matchSearchQuery.trim()) {
        const q = matchSearchQuery.toLowerCase().trim();
        const matchSourceCode = sourceTr.trCode.toLowerCase().includes(q);
        const matchTargetCode = targetTr.trCode.toLowerCase().includes(q);
        const matchOfficeName = office.toLowerCase().includes(q) || targetTr.feaOffice.toLowerCase().includes(q);
        const matchHubName = hubOffice.toLowerCase().includes(q);
        if (!matchSourceCode && !matchTargetCode && !matchOfficeName && !matchHubName) return false;
      }
      return true;
    });
  }, [trMatchesByConditionAndTier, matchHub, matchOffice, matchRating, matchSearchQuery]);

  const totalMatchPages = Math.ceil(filteredMatches.length / MATCH_ITEMS_PER_PAGE) || 1;
  const paginatedMatches = useMemo(() => {
    const start = (matchPage - 1) * MATCH_ITEMS_PER_PAGE;
    return filteredMatches.slice(start, start + MATCH_ITEMS_PER_PAGE);
  }, [filteredMatches, matchPage]);

  useEffect(() => {
    setMatchPage(1);
  }, [matchSourceCondition, matchSearchQuery, matchHub, matchOffice, matchRating]);

  useEffect(() => {
    setDbPage(1);
  }, [selectedOffice, selectedRating, searchQuery, filterEligibleOnly]);

  // States for Multi-sheet import
  const [importTab, setImportTab] = useState<'current' | 'year1' | 'year2' | 'all' | 'goodCondition' | 'opsaActionPlan'>('current');
  const [currentYearInput, setCurrentYearInput] = useState<string>('');
  const [year1Input, setYear1Input] = useState<string>('');
  const [year2Input, setYear2Input] = useState<string>('');
  const [goodConditionInput, setGoodConditionInput] = useState<string>('');
  const [opsaInput, setOpsaInput] = useState<string>('');

  // Dynamic filter options & computed views for TR Good Condition (Batch R)
  const goodOfficeOptions = useMemo(() => {
    const set = new Set<string>();
    trGoodConditionList.forEach(r => { if (r.feaOffice && r.feaOffice !== '-') set.add(r.feaOffice); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [trGoodConditionList]);

  const goodRatingOptions = useMemo(() => {
    const set = new Set<number>();
    trGoodConditionList.forEach(r => { if (r.ratedKva !== null) set.add(r.ratedKva); });
    return Array.from(set).sort((a, b) => a - b);
  }, [trGoodConditionList]);

  const goodPhaseOptions = useMemo(() => {
    const set = new Set<string>();
    trGoodConditionList.forEach(r => { if (r.phase && r.phase !== '-') set.add(r.phase); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [trGoodConditionList]);

  const goodBatchOptions = useMemo(() => {
    const set = new Set<string>();
    trGoodConditionList.forEach(r => { if (r.batch && r.batch !== '-') set.add(r.batch); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [trGoodConditionList]);

  const goodResultOptions = useMemo(() => {
    const set = new Set<string>();
    trGoodConditionList.forEach(r => { if (r.sortResult && r.sortResult !== '-') set.add(r.sortResult); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [trGoodConditionList]);

  const goodWarehouseOptions = useMemo(() => {
    const set = new Set<string>();
    trGoodConditionList.forEach(r => { if (r.warehouseName && r.warehouseName !== '-') set.add(r.warehouseName); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [trGoodConditionList]);

  const filteredGoodConditionList = useMemo(() => {
    const q = goodSearchQuery.trim().toLowerCase();
    return trGoodConditionList.filter(r => {
      if (goodOfficeFilter !== 'all' && r.feaOffice !== goodOfficeFilter) return false;
      if (goodRatingFilter !== 'all' && String(r.ratedKva ?? '') !== goodRatingFilter) return false;
      if (goodPhaseFilter !== 'all' && r.phase !== goodPhaseFilter) return false;
      if (goodBatchFilter !== 'all' && r.batch !== goodBatchFilter) return false;
      if (goodResultFilter !== 'all' && r.sortResult !== goodResultFilter) return false;
      if (goodWarehouseFilter !== 'all' && r.warehouseName !== goodWarehouseFilter) return false;
      if (q) {
        const hay = `${r.trCode} ${r.feaOffice} ${r.batch} ${r.health} ${r.sortResult} ${r.warehouseName} ${r.phase} ${r.ratedKva ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    trGoodConditionList,
    goodSearchQuery,
    goodOfficeFilter,
    goodRatingFilter,
    goodPhaseFilter,
    goodBatchFilter,
    goodResultFilter,
    goodWarehouseFilter
  ]);

  const totalGoodPages = Math.ceil(filteredGoodConditionList.length / GOOD_ITEMS_PER_PAGE) || 1;
  const paginatedGoodConditionList = useMemo(() => {
    const start = (goodPage - 1) * GOOD_ITEMS_PER_PAGE;
    return filteredGoodConditionList.slice(start, start + GOOD_ITEMS_PER_PAGE);
  }, [filteredGoodConditionList, goodPage]);

  const goodConditionStats = useMemo(() => {
    const ratingSet = new Set<number>();
    const officeSet = new Set<string>();
    const warehouseSet = new Set<string>();
    const resultCounts = new Map<string, number>();
    let totalKva = 0;

    filteredGoodConditionList.forEach(r => {
      if (r.ratedKva !== null) {
        ratingSet.add(r.ratedKva);
        totalKva += r.ratedKva;
      }
      if (r.feaOffice && r.feaOffice !== '-') officeSet.add(r.feaOffice);
      if (r.warehouseName && r.warehouseName !== '-') warehouseSet.add(r.warehouseName);
      const resKey = r.sortResult && r.sortResult !== '-' ? r.sortResult : 'ไม่ระบุ';
      resultCounts.set(resKey, (resultCounts.get(resKey) || 0) + 1);
    });

    const topResult = Array.from(resultCounts.entries()).sort((a, b) => b[1] - a[1])[0] || null;
    return {
      total: filteredGoodConditionList.length,
      totalKva,
      distinctRatings: ratingSet.size,
      distinctOffices: officeSet.size,
      distinctWarehouses: warehouseSet.size,
      topResultLabel: topResult ? topResult[0] : '-',
      topResultCount: topResult ? topResult[1] : 0
    };
  }, [filteredGoodConditionList]);

  useEffect(() => {
    setGoodPage(1);
  }, [
    goodSearchQuery,
    goodOfficeFilter,
    goodRatingFilter,
    goodPhaseFilter,
    goodBatchFilter,
    goodResultFilter,
    goodWarehouseFilter
  ]);

  // Helper to extract [PEA หม้อแปลง => % load] from secondary sheets (ข้อมูล 1 ปีก่อน, ข้อมูล 2 ปีก่อน)
  const extractLoadMapFromSheet = (text: string): Map<string, number> => {
    const map = new Map<string, number>();
    if (!text || !text.trim()) return map;
    const rows = parseCsvRows(text);
    if (rows.length < 1) return map;
    
    // Find header row (0, 1, or 2)
    let headerRowIdx = 0;
    for (let r = 0; r < Math.min(3, rows.length); r++) {
      const rowStr = rows[r].join(' ');
      if (/pea|หม้อแปลง|รหัส|tr|%|load|โหลด|ลำดับ/i.test(rowStr)) {
        headerRowIdx = r;
        break;
      }
    }

    const headerCols = rows[headerRowIdx] || [];
    let codeIdx = headerCols.findIndex(c => /pea.*หม้อแปลง|รหัส.*หม้อแปลง|หม้อแปลง|tr.*code/i.test(c));
    if (codeIdx === -1) codeIdx = 0;

    // Column E is index 4: ข้อมูล 1 ปีก่อน (%) และ ข้อมูล 2 ปีก่อน (%) ให้ใช้ข้อมูลจากชีท คอลัมน์ E
    const COL_E_INDEX = 4;
    let loadIdx = COL_E_INDEX;
    if (headerCols.length <= COL_E_INDEX) {
      loadIdx = headerCols.findIndex(c => /%|load|โหลด|peak|สูงสุด/i.test(c));
      if (loadIdx === -1) {
        loadIdx = headerCols.length > 1 ? 1 : 0;
      }
    }

    for (let i = headerRowIdx + 1; i < rows.length; i++) {
      const cols = rows[i];
      if (!cols || cols.length === 0) continue;
      const code = (cols[codeIdx] || cols[0])?.trim();
      if (!code || /pea.*หม้อแปลง|ลำดับ|หัวข้อ|รวม/i.test(code)) continue;
      const formattedCode = formatPeaTransformerCode(code);
      const digitsOnly = code.replace(/\D/g, '');

      // ดึง % โหลด จาก คอลัมน์ E (index 4) เป็นอันดับแรก ตามข้อกำหนด
      let val = NaN;
      if (cols.length > COL_E_INDEX && cols[COL_E_INDEX] !== undefined && cols[COL_E_INDEX].trim() !== '') {
        const numStr = cols[COL_E_INDEX].replace(/[^0-9.]/g, '');
        const parsed = Number(numStr);
        if (!isNaN(parsed) && numStr.length > 0) {
          val = parsed;
        }
      }
      if (isNaN(val) && loadIdx !== -1 && loadIdx < cols.length && cols[loadIdx] !== undefined) {
        const numStr = cols[loadIdx].replace(/[^0-9.]/g, '');
        const parsed = Number(numStr);
        if (!isNaN(parsed) && numStr.length > 0) {
          val = parsed;
        }
      }

      if (!isNaN(val)) {
        map.set(code, val);
        map.set(formattedCode, val);
        if (digitsOnly) map.set(digitsOnly, val);
      }
    }
    return map;
  };

  // Main Parser & Processor:
  // 1. Uses PEA หม้อแปลง from sheet "ข้อมูลปีปัจจุบัน" (Column A) as the baseline starting dataset.
  // 2. Uses กฟฟ. from sheet "ข้อมูลปีปัจจุบัน" (Column AG, Index 32)
  // 3. Analyzes backward 2 years into "ข้อมูล 1 ปีก่อน" and "ข้อมูล 2 ปีก่อน".
  const processBaseAndHistoricalData = (
    baseText: string,
    prior1Text?: string,
    prior2Text?: string
  ): boolean => {
    const rows = parseCsvRows(baseText);
    if (rows.length < 2) return false;

    // Find header row (0, 1, or 2)
    let headerRowIdx = 0;
    for (let r = 0; r < Math.min(4, rows.length); r++) {
      const rowStr = rows[r].join(' ');
      if (/pea|หม้อแปลง|รหัส|tr|ลำดับ|กฟฟ|การไฟฟ้า|kva|โหลด|feeder|สถานที่/i.test(rowStr) || rows[r].length > 5) {
        headerRowIdx = r;
        break;
      }
    }

    const headerCols = rows[headerRowIdx] || [];

    // Column A is index 0: PEA หม้อแปลง (ข้อมูลตั้งต้น)
    const colAIndex = 0;

    // Column B is index 1: สถานที่ติดตั้ง (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ B)
    let colLocationIndex = 1;
    const foundLocIdx = headerCols.findIndex(c => /สถานที่|ติดตั้ง|พิกัดที่ตั้ง|location|site/i.test(c));
    if (foundLocIdx !== -1 && foundLocIdx !== 0) {
      colLocationIndex = foundLocIdx;
    } else if (headerCols.length > 1) {
      colLocationIndex = 1;
    }

    // Column AG is index 32: กฟฟ. (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ AG)
    const COL_AG_INDEX = 32;
    let colOfficeIndex = COL_AG_INDEX;
    if (headerCols.length > COL_AG_INDEX) {
      colOfficeIndex = COL_AG_INDEX;
    } else {
      const foundOfficeIdx = headerCols.findIndex(c => /^(กฟฟ\.?|การไฟฟ้า|สังกัด.*กฟฟ)/i.test(c.trim()) || /กฟ/i.test(c));
      if (foundOfficeIdx !== -1) {
        colOfficeIndex = foundOfficeIdx;
      }
    }

    // Column AJ is index 35: กฟฟ.13 จุดรวมงาน (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ AJ)
    const COL_AJ_INDEX = 35;
    let colHub13Index = COL_AJ_INDEX;
    if (headerCols.length <= COL_AJ_INDEX) {
      const foundHubIdx = headerCols.findIndex(c => /13.*จุดรวม|จุดรวมงาน/i.test(c));
      colHub13Index = foundHubIdx !== -1 ? foundHubIdx : -1;
    }

    // Column E is index 4: ข้อมูลปีปัจจุบัน (%) [ตั้งต้น] (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ E)
    const COL_E_INDEX = 4;
    let colY3CurrentIndex = COL_E_INDEX;
    if (headerCols.length > COL_E_INDEX) {
      colY3CurrentIndex = COL_E_INDEX;
    } else {
      const foundYCurrent = headerCols.findIndex(c => /ปัจจุบัน|current|y3|ปี.*3|load.*3|โหลด.*3/i.test(c));
      if (foundYCurrent !== -1) {
        colY3CurrentIndex = foundYCurrent;
      }
    }

    // Column D is index 3: พิกัดเดิม (kVA) (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ D)
    const COL_D_INDEX = 3;
    let colKvaIndex = COL_D_INDEX;
    if (headerCols.length > COL_D_INDEX) {
      colKvaIndex = COL_D_INDEX;
    } else {
      const foundKva = headerCols.findIndex((c, idx) => idx !== COL_E_INDEX && /kva|พิกัด|ขนาด/i.test(c));
      if (foundKva !== -1) {
        colKvaIndex = foundKva;
      }
    }

    // Feeder column (avoid Column D: พิกัดเดิม and Column E: โหลดปีปัจจุบัน)
    let colFeederIndex = headerCols.findIndex((c, idx) => idx !== COL_D_INDEX && idx !== COL_E_INDEX && /feeder|ฟีดเดอร์|วงจร/i.test(c));
    if (colFeederIndex === -1) colFeederIndex = headerCols.length > 2 && colKvaIndex !== 2 ? 2 : -1;

    // Phase currents: Column F (index 5) = Ia, Column G (index 6) = Ib, Column H (index 7) = Ic
    const foundIaIdx = headerCols.findIndex(c => /^ia$/i.test(c.trim()));
    const colIaIndex = foundIaIdx !== -1 ? foundIaIdx : (headerCols.length > 5 ? 5 : -1);
    const foundIbIdx = headerCols.findIndex(c => /^ib$/i.test(c.trim()));
    const colIbIndex = foundIbIdx !== -1 ? foundIbIdx : (headerCols.length > 6 ? 6 : -1);
    const foundIcIdx = headerCols.findIndex(c => /^ic$/i.test(c.trim()));
    const colIcIndex = foundIcIdx !== -1 ? foundIcIdx : (headerCols.length > 7 ? 7 : -1);

    const colY2Index = headerCols.findIndex(c => /1.*ปี|y2|load.*2|โหลด.*2|ปี.*2/i.test(c));
    const colY1Index = headerCols.findIndex(c => /2.*ปี|y1|load.*1|โหลด.*1|ปี.*1/i.test(c));

    // Extract lookup maps from historical sheets if provided
    const prior1Map = prior1Text ? extractLoadMapFromSheet(prior1Text) : new Map<string, number>();
    const prior2Map = prior2Text ? extractLoadMapFromSheet(prior2Text) : new Map<string, number>();

    const getHistoricalVal = (map: Map<string, number>, trCode: string, rawCode: string): number | undefined => {
      if (map.has(trCode)) return map.get(trCode);
      if (map.has(rawCode)) return map.get(rawCode);
      const digits = rawCode.replace(/\D/g, '');
      if (digits && map.has(digits)) return map.get(digits);
      const trDigits = trCode.replace(/\D/g, '');
      if (trDigits && map.has(trDigits)) return map.get(trDigits);
      return undefined;
    };

    const parsedTransformers: TransformerRecord[] = [];

    for (let i = headerRowIdx + 1; i < rows.length; i++) {
      const cols = rows[i];
      if (!cols || cols.length === 0) continue;

      // Column A: PEA หม้อแปลง (ข้อมูลตั้งต้น - ใส่เลขให้ครบทุกหลัก)
      const rawCode = (cols[colAIndex] || cols[0])?.trim();
      if (!rawCode || /pea.*หม้อแปลง|ลำดับ|หัวข้อ/i.test(rawCode)) continue;
      const trCode = formatPeaTransformerCode(rawCode);

      // Column B: สถานที่ติดตั้ง (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ B)
      const rawLocation = (colLocationIndex < cols.length && cols[colLocationIndex] !== undefined) ? cols[colLocationIndex].trim() : '';
      const locationVal = rawLocation || (cols[1] ? cols[1].trim() : `จุดติดตั้งแถวที่ ${i + 1}`);

      // Column AG: กฟฟ. (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ AG)
      // Strictly prioritize Column AG (index 32)
      let cleanOffice = '';
      if (cols.length > COL_AG_INDEX && cols[COL_AG_INDEX] !== undefined && cols[COL_AG_INDEX].trim() !== '') {
        cleanOffice = cols[COL_AG_INDEX].trim();
      } else if (colOfficeIndex !== -1 && colOfficeIndex < cols.length && cols[colOfficeIndex] && cols[colOfficeIndex].trim() !== '') {
        cleanOffice = cols[colOfficeIndex].trim();
      }
      if (!cleanOffice) {
        // Check if any column contains known PEA office
        const foundKnown = cols.find(c => peaOffices.some(po => c.includes(po)));
        if (foundKnown) {
          cleanOffice = foundKnown.trim();
        } else {
          cleanOffice = peaOffices[i % peaOffices.length];
        }
      }
      cleanOffice = cleanOffice.replace(/^"|"$/g, '').trim();

      // พิกัดเดิม (kVA) (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ D)
      let kvaVal = NaN;
      if (cols.length > COL_D_INDEX && cols[COL_D_INDEX] !== undefined && cols[COL_D_INDEX].trim() !== '') {
        const cleanVal = cols[COL_D_INDEX].replace(/[^0-9.]/g, '');
        const parsed = Number(cleanVal);
        if (!isNaN(parsed) && cleanVal.length > 0 && parsed > 0) {
          kvaVal = parsed;
        }
      }
      if (isNaN(kvaVal) && colKvaIndex !== -1 && colKvaIndex < cols.length && cols[colKvaIndex] !== undefined) {
        const cleanVal = cols[colKvaIndex].replace(/[^0-9.]/g, '');
        const parsed = Number(cleanVal);
        if (!isNaN(parsed) && cleanVal.length > 0 && parsed > 0) {
          kvaVal = parsed;
        }
      }
      if (isNaN(kvaVal) || !kvaVal) {
        kvaVal = [100, 160, 250][i % 3];
      }

      // 1. Current Year load % (ข้อมูลตั้งต้น จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ E)
      let yCurrent = NaN;
      if (cols.length > COL_E_INDEX && cols[COL_E_INDEX] !== undefined && cols[COL_E_INDEX].trim() !== '') {
        const numStr = cols[COL_E_INDEX].replace(/[^0-9.]/g, '');
        const val = Number(numStr);
        if (!isNaN(val) && numStr.length > 0) {
          yCurrent = val;
        }
      }
      if (isNaN(yCurrent) && colY3CurrentIndex < cols.length && cols[colY3CurrentIndex] !== undefined) {
        const numStr = cols[colY3CurrentIndex].replace(/[^0-9.]/g, '');
        const val = Number(numStr);
        if (!isNaN(val) && numStr.length > 0) {
          yCurrent = val;
        }
      }
      if (isNaN(yCurrent)) {
        yCurrent = 0;
      }

      // 2. Backward Analysis 1 year prior (วิเคราะห์ย้อนกลับ: จากชีท ข้อมูล 1 ปีก่อน คอลัมน์ E แมปด้วย PEA หม้อแปลง)
      let y1Ago: number | null = getHistoricalVal(prior1Map, trCode, rawCode) ?? null;
      if (y1Ago === null && colY2Index !== -1 && colY2Index < cols.length && cols[colY2Index] !== undefined && cols[colY2Index].trim() !== '') {
        const fromBaseStr = cols[colY2Index].replace(/[^0-9.]/g, '');
        const fromBase = Number(fromBaseStr);
        if (!isNaN(fromBase) && fromBaseStr.length > 0) y1Ago = Number(fromBase.toFixed(2));
      }

      // 3. Backward Analysis 2 years prior (วิเคราะห์ย้อนกลับ: จากชีท ข้อมูล 2 ปีก่อน คอลัมน์ E แมปด้วย PEA หม้อแปลง)
      let y2Ago: number | null = getHistoricalVal(prior2Map, trCode, rawCode) ?? null;
      if (y2Ago === null && colY1Index !== -1 && colY1Index < cols.length && cols[colY1Index] !== undefined && cols[colY1Index].trim() !== '') {
        const fromBaseStr = cols[colY1Index].replace(/[^0-9.]/g, '');
        const fromBase = Number(fromBaseStr);
        if (!isNaN(fromBase) && fromBaseStr.length > 0) y2Ago = Number(fromBase.toFixed(2));
      }

      // AH is index 33, AI is index 34
      const lat = cols.length > 33 ? Number(cols[33]) : undefined;
      const lng = cols.length > 34 ? Number(cols[34]) : undefined;

      // Column AJ is index 35: กฟฟ.13 จุดรวมงาน
      let cleanHub13 = '';
      if (cols.length > COL_AJ_INDEX && cols[COL_AJ_INDEX] !== undefined && cols[COL_AJ_INDEX].trim() !== '') {
        cleanHub13 = cols[COL_AJ_INDEX].replace(/^"|"$/g, '').trim();
      } else if (colHub13Index !== -1 && colHub13Index < cols.length && cols[colHub13Index] && cols[colHub13Index].trim() !== '') {
        cleanHub13 = cols[colHub13Index].replace(/^"|"$/g, '').trim();
      }
      if (!cleanHub13) {
        cleanHub13 = getHub13ForOffice(cleanOffice);
      }

      const iaVal = colIaIndex !== -1 && colIaIndex < cols.length ? parsePhaseCurrent(cols[colIaIndex]) : null;
      const ibVal = colIbIndex !== -1 && colIbIndex < cols.length ? parsePhaseCurrent(cols[colIbIndex]) : null;
      const icVal = colIcIndex !== -1 && colIcIndex < cols.length ? parsePhaseCurrent(cols[colIcIndex]) : null;

      parsedTransformers.push({
        id: `row_${i}_${Date.now()}`,
        trCode, // PEA หม้อแปลง จากคอลัมน์ A (ข้อมูลตั้งต้น)
        feaOffice: cleanOffice, // กฟฟ. (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ AG)
        hubOffice: cleanHub13, // กฟฟ.13 จุดรวมงาน (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ AJ)
        feeder: (colFeederIndex !== -1 && colFeederIndex < cols.length && cols[colFeederIndex]) ? cols[colFeederIndex].trim() : `F-${(i % 5) + 1}`,
        ratedKva: [50, 100, 160, 250, 315, 400, 500].includes(kvaVal) ? kvaVal : (kvaVal > 0 ? kvaVal : 100),
        year1LoadPct: y2Ago, // ข้อมูล 2 ปีก่อน (วิเคราะห์ย้อนหลัง 2 ปี)
        year2LoadPct: y1Ago, // ข้อมูล 1 ปีก่อน (วิเคราะห์ย้อนหลัง 1 ปี)
        year3LoadPct: yCurrent, // ข้อมูลปีปัจจุบัน (ข้อมูลตั้งต้น)
        ia: iaVal,
        ib: ibVal,
        ic: icVal,
        location: locationVal, // สถานที่ติดตั้ง (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ B)
        latitude: !isNaN(lat!) ? lat : undefined,
        longitude: !isNaN(lng!) ? lng : undefined,
        installationDate: '2022-01-01',
        status: (!isExcludedLocation(locationVal) && y2Ago !== null && y1Ago !== null && y2Ago < 30 && y1Ago < 30 && yCurrent < 30 && [100, 160, 250].includes(kvaVal)) ? 'Target Rightsizing' : 'Normal'
      });
    }

    if (parsedTransformers.length > 0) {
      setTransformers(parsedTransformers);
      const uniqueOffices = Array.from(new Set(parsedTransformers.map(t => t.feaOffice).filter(Boolean)));
      if (uniqueOffices.length > 0) {
        setPeaOffices(uniqueOffices);
      }
      return true;
    }
    return false;
  };

  // Google Sheets OAuth Sign-In handler
  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    setAuthGateError('');
    try {
      const res = await googleSignIn();
      if (res) {
        setCurrentUser(res.user);
        setAccessToken(res.accessToken);
        await handleSyncGoogleSheet(res.accessToken);
      }
    } catch (err: any) {
      const message = err?.message || 'เข้าสู่ระบบ Google ไม่สำเร็จ';
      if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') {
        console.warn('Google Sign-In warning:', message);
      }
      setSyncStatus(`การเข้าสู่ระบบ Google ขัดข้อง: ${message}`);
      throw err;
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Admin Google Sign-In handler
  const handleAdminGoogleLogin = async () => {
    setIsLoggingIn(true);
    setAuthGateError('');
    try {
      const res = await adminGoogleSignIn();
      setCurrentUser(res.user);
      if (res.profile) setEmployeeProfile(res.profile);
      setAccessToken(res.accessToken);
      setIsAdmin(true);
      await handleSyncGoogleSheet(res.accessToken || undefined);
    } catch (err: any) {
      const message = err?.message || 'เข้าสู่ระบบ Admin ด้วย Google ไม่สำเร็จ';
      if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') {
        console.warn('Admin Google Sign-In warning:', message);
      }
      setAuthGateError(message);
      setIsAdmin(false);
      throw err;
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Open Admin Console modal & load registered users + system config
  const handleOpenAdminModal = async (initialTab: 'admins' | 'users' | 'settings' = 'admins') => {
    if (!isAdmin) return;
    setAdminModalTab(initialTab);
    setShowAdminModal(true);
    setAdminActionStatus(null);
    setEditingEmpUid(null);
    setLoadingAdminUsers(true);
    try {
      const [users, sysConfig] = await Promise.all([
        fetchAllEmployeeProfiles(),
        fetchSystemConfig()
      ]);
      setAdminUsersList(users);
      if (sysConfig) {
        setConfigBaseTab(sysConfig.baseSheetTab);
        setConfigPrior1Tab(sysConfig.prior1SheetTab);
        setConfigPrior2Tab(sysConfig.prior2SheetTab);
        setConfigAnnouncement(sysConfig.announcement);
      } else {
        setConfigBaseTab(selectedBaseTab);
        setConfigPrior1Tab(selectedPrior1Tab);
        setConfigPrior2Tab(selectedPrior2Tab);
        setConfigAnnouncement(systemAnnouncement);
      }
    } catch (err: any) {
      setAdminActionStatus({
        type: 'error',
        text: err?.message || 'ไม่สามารถโหลดข้อมูลระบบสำหรับ Admin ได้'
      });
    } finally {
      setLoadingAdminUsers(false);
    }
  };

  // Admin trigger password reset email for an employee
  const handleAdminSendReset = async (email: string) => {
    setAdminActionStatus(null);
    try {
      await sendEmployeePasswordReset(email);
      setAdminActionStatus({
        type: 'success',
        text: `ส่งลิงก์รีเซ็ตรหัสผ่านไปยัง ${email} เรียบร้อยแล้ว`
      });
    } catch (err: any) {
      setAdminActionStatus({
        type: 'error',
        text: err?.message || `ไม่สามารถส่งอีเมลรีเซ็ตรหัสผ่านไปยัง ${email} ได้`
      });
    }
  };

  // Admin update employee profile (name, office)
  const handleSaveEmployeeEdit = async (emp: EmployeeProfile) => {
    setAdminActionStatus(null);
    setSavingEmpEdit(true);
    try {
      const nextRole: 'employee' | 'admin' =
        isDesignatedAdminIdentity(emp.employeeId, editingEmpName) || emp.role === 'admin'
          ? 'admin'
          : 'employee';
      await adminUpdateEmployeeProfile(emp.uid, {
        fullName: editingEmpName,
        feaOffice: editingEmpOffice,
        role: nextRole
      });
      setAdminUsersList((prev) =>
        prev.map((item) =>
          item.uid === emp.uid
            ? { ...item, fullName: editingEmpName.trim(), feaOffice: editingEmpOffice, role: nextRole }
            : item
        )
      );
      setEditingEmpUid(null);
      setAdminActionStatus({
        type: 'success',
        text: `อัปเดตข้อมูลพนักงาน ${emp.employeeId} เรียบร้อยแล้ว`
      });
    } catch (err: any) {
      setAdminActionStatus({
        type: 'error',
        text: err?.message || 'ไม่สามารถอัปเดตข้อมูลพนักงานได้'
      });
    } finally {
      setSavingEmpEdit(false);
    }
  };

  // Admin save system config (default Google Sheet tabs + announcement)
  const handleSaveSystemConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setAdminActionStatus(null);
    setSavingConfig(true);
    try {
      const saved = await saveSystemConfig({
        baseSheetTab: configBaseTab,
        prior1SheetTab: configPrior1Tab,
        prior2SheetTab: configPrior2Tab,
        announcement: configAnnouncement,
        updatedByUid: currentUser.uid,
        updatedByName: employeeProfile
          ? `${employeeProfile.employeeId} ${employeeProfile.fullName}`
          : (currentUser.email || 'Admin')
      });
      setSelectedBaseTab(saved.baseSheetTab);
      setSelectedPrior1Tab(saved.prior1SheetTab);
      setSelectedPrior2Tab(saved.prior2SheetTab);
      setSystemAnnouncement(saved.announcement);
      setAdminActionStatus({
        type: 'success',
        text: 'บันทึกการตั้งค่าระบบและประกาศแจ้งเตือนเรียบร้อยแล้ว'
      });
    } catch (err: any) {
      setAdminActionStatus({
        type: 'error',
        text: err?.message || 'ไม่สามารถบันทึกการตั้งค่าระบบได้'
      });
    } finally {
      setSavingConfig(false);
    }
  };

  // Sign-Out handler
  const handleGoogleLogout = async () => {
    await logout();
    setCurrentUser(null);
    setEmployeeProfile(null);
    setIsAdmin(false);
    setShowAdminModal(false);
    setSystemAnnouncement('');
    setAccessToken(null);
    setSpreadsheetMeta(null);
    setSyncStatus('ออกจากระบบเรียบร้อยแล้ว');
  };

  // Google Sheets Sync handler:
  // Strictly queries Google Sheet ID 1dKqK6soiSHHnaqemJbr8GCHCv7or4Ro8Htess1g-ovw
  // Uses "ข้อมูลปีปัจจุบัน" Column A (PEA หม้อแปลง) as baseline, Column B as สถานที่ติดตั้ง,
  // and retroactively analyzes backward 2 years against "ข้อมูล 1 ปีก่อน" and "ข้อมูล 2 ปีก่อน"
  const handleSyncGoogleSheet = async (
    overrideToken?: string,
    customBase?: string,
    customPrior1?: string,
    customPrior2?: string
  ) => {
    setIsSyncing(true);
    const token = overrideToken || accessToken || (await getAccessToken());
    const sheetId = TARGET_SPREADSHEET_ID;

    // 1. If Google OAuth token is available, use Google Sheets API v4
    if (token) {
      setSyncStatus(`กำลังเข้าถึง Google Sheet ID: ${sheetId} ผ่าน Google Sheets API...`);
      try {
        const meta = await fetchSpreadsheetInfo(sheetId, token);
        setSpreadsheetMeta(meta);

        const tabTitles = meta.sheets.map(s => s.title);
        const autoMatch = findMatchingSheetTitles(tabTitles);
        
        // Find base sheet (ข้อมูลปีปัจจุบัน)
        const baseTitle = customBase || selectedBaseTab || autoMatch.baseTitle;
        // Find historical 1 (ข้อมูล 1 ปีก่อน)
        const prior1Title = customPrior1 || selectedPrior1Tab || autoMatch.prior1Title || '';
        // Find historical 2 (ข้อมูล 2 ปีก่อน)
        const prior2Title = customPrior2 || selectedPrior2Tab || autoMatch.prior2Title || '';

        // Keep local state in sync
        if (baseTitle) setSelectedBaseTab(baseTitle);
        if (prior1Title) setSelectedPrior1Tab(prior1Title);
        if (prior2Title) setSelectedPrior2Tab(prior2Title);

        setSyncStatus(`กำลังดึงข้อมูลชีท "${baseTitle}" (PEA หม้อแปลง คอลัมน์ A ตั้งต้น) และวิเคราะห์ย้อนหลัง 2 ปี (${prior1Title}, ${prior2Title})...`);

        const baseRows = await fetchSheetValues(sheetId, baseTitle, token);
        let prior1Rows: string[][] = [];
        let prior2Rows: string[][] = [];

        if (prior1Title && tabTitles.includes(prior1Title)) {
          try {
            prior1Rows = await fetchSheetValues(sheetId, prior1Title, token);
          } catch (e) {
            console.warn('Could not fetch prior 1 sheet', e);
          }
        }

        if (prior2Title && tabTitles.includes(prior2Title)) {
          try {
            prior2Rows = await fetchSheetValues(sheetId, prior2Title, token);
          } catch (e) {
            console.warn('Could not fetch prior 2 sheet', e);
          }
        }

        // Fetch TR Good Condition (Batch R) sheet if available
        const trGoodTitle = autoMatch.trGoodTitle || tabTitles.find(t => t === selectedTrGoodTab) || '';
        let trGoodLoadedCount = 0;
        if (trGoodTitle && tabTitles.includes(trGoodTitle)) {
          setSelectedTrGoodTab(trGoodTitle);
          try {
            const trGoodRows = await fetchSheetValues(sheetId, trGoodTitle, token);
            const parsedGood = parseTRGoodConditionRows(trGoodRows);
            setTrGoodConditionList(parsedGood);
            trGoodLoadedCount = parsedGood.length;
            setGoodConditionStatus(`ซิงค์ชีท "${trGoodTitle}" สำเร็จ ${parsedGood.length.toLocaleString()} รายการ`);
          } catch (e) {
            console.warn('Could not fetch TR Good Condition sheet', e);
            setGoodConditionStatus(`ไม่สามารถอ่านชีท "${trGoodTitle}" ได้`);
          }
        } else {
          setGoodConditionStatus('ไม่พบแท็บ "TR Good Condition (Batch R)" ในไฟล์ Google Sheets นี้ (สามารถนำเข้า CSV/TSV ด้วยตนเองได้)');
        }

        // Fetch Action Plan 2027_มาตรการที่ 9 sheet if available
        const opsaTitle = autoMatch.opsaTitle || tabTitles.find(t => t === selectedOpsaTab) || '';
        let opsaLoadedCount = 0;
        if (opsaTitle && tabTitles.includes(opsaTitle)) {
          setSelectedOpsaTab(opsaTitle);
          try {
            const opsaRows = await fetchSheetValues(sheetId, opsaTitle, token);
            const parsedOpsa = parseOpsaActionPlanRows(opsaRows);
            setOpsaRecords(parsedOpsa);
            opsaLoadedCount = parsedOpsa.length;
            setOpsaStatus(`ซิงค์ชีท "${opsaTitle}" สำเร็จ ${parsedOpsa.length.toLocaleString()} รายการ`);
          } catch (e) {
            console.warn('Could not fetch Action Plan 2027_มาตรการที่ 9 sheet', e);
            setOpsaStatus(`ไม่สามารถอ่านชีท "${opsaTitle}" ได้`);
          }
        } else {
          setOpsaStatus('ไม่พบแท็บ "Action Plan 2027_มาตรการที่ 9" ในไฟล์ Google Sheets นี้ (สามารถนำเข้า CSV/TSV ด้วยตนเองได้)');
        }

        const parsed = parseSheetDataToTransformers(baseRows, prior1Rows, prior2Rows);
        if (parsed.transformers.length > 0) {
          setTransformers(parsed.transformers);
          if (parsed.officesFound.length > 0) {
            setPeaOffices(parsed.officesFound);
          }
          const nowStr = new Date().toLocaleTimeString('th-TH');
          setLastSyncTime(nowStr);
          setSyncStatus(`ซิงค์ข้อมูลสำเร็จ: ฐานข้อมูลจาก Google Sheets ID: ${sheetId} ชีท "${baseTitle}" (คอลัมน์ A เป็น PEA หม้อแปลง) วิเคราะห์ย้อนหลัง 2 ปี (${prior1Title ? `"${prior1Title}", ` : ''}${prior2Title ? `"${prior2Title}", ` : ''}) โหลดแล้ว ${parsed.transformers.length.toLocaleString()} รายการ${trGoodLoadedCount > 0 ? ` | TR Good Condition ${trGoodLoadedCount.toLocaleString()} รายการ` : ''}${opsaLoadedCount > 0 ? ` | แผน 2570 มาตรการ 9 ${opsaLoadedCount.toLocaleString()} รายการ` : ''} (เวลา ${nowStr})`);
          setIsSyncing(false);
          return;
        }
      } catch (apiErr: any) {
        console.error('Sheets API Error:', apiErr);
        if (apiErr.message && apiErr.message.includes('401')) {
          setAccessToken(null);
          sessionStorage.removeItem('g_sheets_access_token');
          setSyncStatus('Session Google หมดอายุ กรุณากด "เข้าสู่ระบบ Google" เพื่อเชื่อมต่อใหม่');
        } else {
          setSyncStatus(`Google Sheets API แจ้งเตือน: ${apiErr.message || 'ไม่สามารถอ่านข้อมูล'} - กำลังตรวจสอบช่องทางสำรอง...`);
        }
      }
    }

    // 2. Fallback / Public export attempt
    try {
      const baseSheetName = encodeURIComponent('ข้อมูลปีปัจจุบัน');
      const prior1SheetName = encodeURIComponent('ข้อมูล 1 ปีก่อน');
      const prior2SheetName = encodeURIComponent('ข้อมูล 2 ปีก่อน');

      // Fetch base sheet (ข้อมูลปีปัจจุบัน)
      let baseCsv = '';
      try {
        const respBase = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${baseSheetName}`);
        if (respBase.ok) {
          const text = await respBase.text();
          if (!text.startsWith('<!DOCTYPE') && !text.includes('ServiceLogin')) {
            baseCsv = text;
          }
        }
      } catch {
        // continue
      }

      // If specific sheet name failed, try default export
      if (!baseCsv) {
        try {
          const respDefault = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`);
          if (respDefault.ok) {
            const text = await respDefault.text();
            if (!text.startsWith('<!DOCTYPE') && !text.includes('ServiceLogin')) {
              baseCsv = text;
            }
          }
        } catch {
          // continue
        }
      }

      // Fetch historical sheet 1 (ข้อมูล 1 ปีก่อน)
      let prior1Csv = '';
      try {
        const resp1 = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${prior1SheetName}`);
        if (resp1.ok) {
          const text = await resp1.text();
          if (!text.startsWith('<!DOCTYPE') && !text.includes('ServiceLogin')) {
            prior1Csv = text;
          }
        }
      } catch {
        // continue
      }

      // Fetch historical sheet 2 (ข้อมูล 2 ปีก่อน)
      let prior2Csv = '';
      try {
        const resp2 = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${prior2SheetName}`);
        if (resp2.ok) {
          const text = await resp2.text();
          if (!text.startsWith('<!DOCTYPE') && !text.includes('ServiceLogin')) {
            prior2Csv = text;
          }
        }
      } catch {
        // continue
      }

      // Fetch TR Good Condition (Batch R) public CSV fallback
      try {
        const goodSheetName = encodeURIComponent(selectedTrGoodTab || 'TR Good Condition (Batch R)');
        const respGood = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${goodSheetName}`);
        if (respGood.ok) {
          const text = await respGood.text();
          if (text && !text.startsWith('<!DOCTYPE') && !text.includes('ServiceLogin')) {
            const parsedGood = parseTRGoodConditionRows(parseCsvRows(text));
            if (parsedGood.length > 0) {
              setTrGoodConditionList(parsedGood);
              setGoodConditionStatus(`ซิงค์ชีท "${selectedTrGoodTab || 'TR Good Condition (Batch R)'}" สำเร็จ ${parsedGood.length.toLocaleString()} รายการ`);
            } else {
              setGoodConditionStatus(`ไม่พบแถวข้อมูลในชีท "${selectedTrGoodTab || 'TR Good Condition (Batch R)'}"`);
            }
          }
        }
      } catch {
        setGoodConditionStatus('ไม่สามารถดึงข้อมูลชีท "TR Good Condition (Batch R)" อัตโนมัติได้ กรุณาเข้าสู่ระบบ Google หรือกด "นำเข้าชีท"');
      }

      // Fetch Action Plan 2027_มาตรการที่ 9 public CSV fallback
      try {
        const opsaSheetName = encodeURIComponent(selectedOpsaTab || 'Action Plan 2027_มาตรการที่ 9');
        const respOpsa = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${opsaSheetName}`);
        if (respOpsa.ok) {
          const text = await respOpsa.text();
          if (text && !text.startsWith('<!DOCTYPE') && !text.includes('ServiceLogin')) {
            const parsedOpsa = parseOpsaActionPlanRows(parseCsvRows(text));
            if (parsedOpsa.length > 0) {
              setOpsaRecords(parsedOpsa);
              setOpsaStatus(`ซิงค์ชีท "${selectedOpsaTab || 'Action Plan 2027_มาตรการที่ 9'}" สำเร็จ ${parsedOpsa.length.toLocaleString()} รายการ`);
            } else {
              setOpsaStatus(`ไม่พบแถวแผนปฏิบัติการ 2570 ในชีท "${selectedOpsaTab || 'Action Plan 2027_มาตรการที่ 9'}"`);
            }
          }
        }
      } catch {
        setOpsaStatus('ไม่สามารถดึงข้อมูลชีท "Action Plan 2027_มาตรการที่ 9" อัตโนมัติได้ กรุณาเข้าสู่ระบบ Google หรือกด "นำเข้าชีท"');
      }

      let success = false;
      if (baseCsv) {
        success = processBaseAndHistoricalData(baseCsv, prior1Csv, prior2Csv);
      }

      if (success) {
        setSyncStatus('ซิงค์ข้อมูลสำเร็จ: ใช้ข้อมูล PEA หม้อแปลง จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ A เป็นข้อมูลตั้งต้น และวิเคราะห์ย้อนกลับ 2 ปี (ข้อมูล 1 ปีก่อน & 2 ปีก่อน) เรียบร้อยแล้ว');
      } else {
        setSyncStatus(`ฐานข้อมูล: Google Sheet ID 1dKqK6soiSHHnaqemJbr8GCHCv7or4Ro8Htess1g-ovw (กด "เชื่อมต่อ Google Account" ด้านบนเพื่อดึงข้อมูลสด)`);
      }
    } catch {
      setSyncStatus(`เชื่อมต่อฐานข้อมูล Google Sheet: 1dKqK6soiSHHnaqemJbr8GCHCv7or4Ro8Htess1g-ovw`);
    } finally {
      setIsSyncing(false);
    }
  };

  const showPlanNotification = (type: 'success' | 'error', text: string) => {
    setPlanToast({ type, text });
    if (planToastTimerRef.current) {
      window.clearTimeout(planToastTimerRef.current);
    }
    planToastTimerRef.current = window.setTimeout(() => {
      setPlanToast(null);
    }, 4500);
  };

  const getActorDisplayName = () => {
    if (employeeProfile) return `${employeeProfile.employeeId} ${employeeProfile.fullName}`;
    return currentUser?.displayName || currentUser?.email || 'Admin';
  };

  const getRightsizingPlanStatus = (tr: TransformerRecord): PlanWorkStatus | undefined => {
    const planId = buildRightsizingPlanId(tr.trCode);
    const saved = planStatusesMap[planId];
    if (saved && saved.status && saved.status !== 'Pending') return saved.status;
    if (tr.status === 'Action Planned' || tr.status === 'In Progress' || tr.status === 'Completed') {
      return tr.status;
    }
    return undefined;
  };

  const getMatchingPlanStatus = (sourceTrCode: string, targetTrCode: string): PlanWorkStatus | undefined => {
    const planId = buildMatchingPlanId(sourceTrCode, targetTrCode);
    const saved = planStatusesMap[planId];
    if (saved && saved.status && saved.status !== 'Pending') return saved.status;
    return undefined;
  };

  const matchingStatusStringsMap = useMemo(() => {
    const map: Record<string, string> = {};
    Object.values(planStatusesMap).forEach((rec) => {
      if (rec.planType === 'matching') {
        map[rec.planId] = rec.status;
      }
    });
    return map;
  }, [planStatusesMap]);

  const handleApprovePlan = async (tr: TransformerRecord) => {
    if (!isAdmin || !currentUser) {
      showPlanNotification('error', 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่มีสิทธิ์กดอนุมัติแผนงาน');
      return;
    }
    const planId = buildRightsizingPlanId(tr.trCode);
    const actorName = getActorDisplayName();
    try {
      const saved = await approvePlanInFirestore({
        planId,
        planType: 'rightsizing',
        trCode: tr.trCode,
        actorUid: currentUser.uid,
        actorName
      });
      setPlanStatusesMap((prev) => ({ ...prev, [planId]: saved }));
      setTransformers((prev) =>
        prev.map((t) => (t.id === tr.id || t.trCode === tr.trCode ? { ...t, status: saved.status } : t))
      );
      showPlanNotification('success', `อนุมัติแผนปรับลดขนาดหม้อแปลง ${tr.trCode} เป็น "${getPlanWorkStatusLabel(saved.status)}" แล้ว`);
    } catch (err: any) {
      showPlanNotification('error', err?.message || 'ไม่สามารถบันทึกการอนุมัติแผนงานได้');
    }
  };

  const handleChangeRightsizingStatus = async (tr: TransformerRecord, nextStatus: PlanWorkStatus) => {
    if (!currentUser) return;
    const planId = buildRightsizingPlanId(tr.trCode);
    const existingRec = planStatusesMap[planId];
    if (!existingRec) {
      showPlanNotification('error', 'กรุณาให้ Admin กดอนุมัติแผนงานก่อนเปลี่ยนสถานะ');
      return;
    }
    const actorName = getActorDisplayName();
    setPlanStatusesMap((prev) => ({
      ...prev,
      [planId]: { ...existingRec, status: nextStatus, updatedByUid: currentUser.uid, updatedByName: actorName }
    }));
    setTransformers((prev) =>
      prev.map((t) => (t.id === tr.id || t.trCode === tr.trCode ? { ...t, status: nextStatus } : t))
    );
    try {
      await updatePlanStatusInFirestore({
        planId,
        status: nextStatus,
        actorUid: currentUser.uid,
        actorName
      });
      showPlanNotification('success', `อัปเดตสถานะหม้อแปลง ${tr.trCode} เป็น "${getPlanWorkStatusLabel(nextStatus)}" เรียบร้อยแล้ว`);
    } catch (err: any) {
      setPlanStatusesMap((prev) => ({ ...prev, [planId]: existingRec }));
      showPlanNotification('error', err?.message || 'ไม่สามารถอัปเดตสถานะแผนงานได้');
    }
  };

  const handleApproveMatchingPlan = async (sourceTr: TransformerRecord, targetTr: TransformerRecord) => {
    if (!isAdmin || !currentUser) {
      showPlanNotification('error', 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่มีสิทธิ์กดอนุมัติแผนงาน');
      return;
    }
    const planId = buildMatchingPlanId(sourceTr.trCode, targetTr.trCode);
    const actorName = getActorDisplayName();
    try {
      const saved = await approvePlanInFirestore({
        planId,
        planType: 'matching',
        trCode: sourceTr.trCode,
        targetTrCode: targetTr.trCode,
        actorUid: currentUser.uid,
        actorName
      });
      setPlanStatusesMap((prev) => ({ ...prev, [planId]: saved }));
      showPlanNotification(
        'success',
        `อนุมัติแผนจับคู่ ${sourceTr.trCode} ↔ ${targetTr.trCode} เป็น "${getPlanWorkStatusLabel(saved.status)}" แล้ว`
      );
    } catch (err: any) {
      showPlanNotification('error', err?.message || 'ไม่สามารถบันทึกการอนุมัติแผน TR Matching ได้');
    }
  };

  const handleChangeMatchingStatus = async (
    sourceTr: TransformerRecord,
    targetTr: TransformerRecord,
    nextStatus: PlanWorkStatus
  ) => {
    if (!currentUser) return;
    const planId = buildMatchingPlanId(sourceTr.trCode, targetTr.trCode);
    const existingRec = planStatusesMap[planId];
    if (!existingRec) {
      showPlanNotification('error', 'กรุณาให้ Admin กดอนุมัติแผนงานก่อนเปลี่ยนสถานะ');
      return;
    }
    const actorName = getActorDisplayName();
    setPlanStatusesMap((prev) => ({
      ...prev,
      [planId]: { ...existingRec, status: nextStatus, updatedByUid: currentUser.uid, updatedByName: actorName }
    }));
    try {
      await updatePlanStatusInFirestore({
        planId,
        status: nextStatus,
        actorUid: currentUser.uid,
        actorName
      });
      showPlanNotification(
        'success',
        `อัปเดตสถานะคู่จับคู่ ${sourceTr.trCode} ↔ ${targetTr.trCode} เป็น "${getPlanWorkStatusLabel(nextStatus)}" เรียบร้อยแล้ว`
      );
    } catch (err: any) {
      setPlanStatusesMap((prev) => ({ ...prev, [planId]: existingRec }));
      showPlanNotification('error', err?.message || 'ไม่สามารถอัปเดตสถานะคู่จับคู่ได้');
    }
  };

  const handleAddTransformer = (e: React.FormEvent) => {
    e.preventDefault();
    const formattedCode = formatPeaTransformerCode(newTr.trCode);
    const newRecord: TransformerRecord = {
      id: `tr_custom_${Date.now()}`,
      trCode: formattedCode,
      feaOffice: newTr.feaOffice,
      hubOffice: getHub13ForOffice(newTr.feaOffice),
      feeder: newTr.feeder,
      ratedKva: Number(newTr.ratedKva),
      year1LoadPct: Number(newTr.year1LoadPct),
      year2LoadPct: Number(newTr.year2LoadPct),
      year3LoadPct: Number(newTr.year3LoadPct),
      location: newTr.location,
      installationDate: new Date().toISOString().split('T')[0],
      status: 'Normal'
    };
    const evalRes = evaluateTransformerRightsizing(newRecord);
    if (evalRes.isEligible) {
      newRecord.status = 'Target Rightsizing';
    }

    setTransformers([newRecord, ...transformers]);
    setShowAddModal(false);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 font-['Sarabun',sans-serif]">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <div className="w-11 h-11 rounded-xl bg-emerald-500 flex items-center justify-center shadow-xs">
            <Zap className="w-6 h-6 text-white animate-pulse" />
          </div>
          <p className="text-sm font-medium">กำลังตรวจสอบสิทธิ์การเข้าใช้งาน...</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthGateScreen
        onLoginSuccess={(profile) => {
          if (profile) {
            setEmployeeProfile(profile);
            if (profile.role === 'admin' || isDesignatedAdminIdentity(profile.employeeId, profile.fullName)) {
              setIsAdmin(true);
            }
          }
          setAuthGateError('');
        }}
        onAdminLoginSuccess={(profile) => {
          if (profile) setEmployeeProfile(profile);
          setIsAdmin(true);
          setAuthGateError('');
        }}
        onGoogleLogin={handleGoogleLogin}
        onAdminGoogleLogin={handleAdminGoogleLogin}
        isGoogleLoggingIn={isLoggingIn}
        externalError={authGateError}
        onClearExternalError={() => setAuthGateError('')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-['Sarabun',sans-serif]">
      {/* Top Header */}
      <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-30 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-500 flex items-center justify-center shadow">
              <Zap className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-bold text-lg tracking-tight text-white">PEA Transformer Rightsizing</h1>
                <span className="text-xs bg-emerald-500/20 text-emerald-300 font-medium px-2 py-0.5 rounded border border-emerald-500/30 whitespace-nowrap shrink-0">
                  OPSA Analytics
                </span>
              </div>
              <p className="text-xs text-slate-400">ระบบวิเคราะห์และวางแผนปรับลดขนาดหม้อแปลงจำหน่าย</p>
            </div>
          </div>

          <div className="flex items-center space-x-2.5">
            {/* Authenticated Employee / Admin / Google User Badge + Logout */}
            <div className="flex items-center gap-2 bg-slate-800/90 px-3 py-1.5 rounded-lg border border-slate-700">
              <div className={`w-6 h-6 rounded-full font-bold flex items-center justify-center text-[10px] border shrink-0 ${
                isAdmin
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
              }`}>
                {employeeProfile?.fullName
                  ? employeeProfile.fullName[0]
                  : currentUser.displayName
                    ? currentUser.displayName[0]
                    : currentUser.email
                      ? currentUser.email[0].toUpperCase()
                      : 'U'}
              </div>
              <div className="text-[11px] leading-tight text-slate-200 hidden md:block max-w-[180px] truncate" title={employeeProfile ? `${employeeProfile.fullName} (${employeeProfile.employeeId}) · ${employeeProfile.feaOffice}` : (currentUser.email || '')}>
                {employeeProfile
                  ? `${employeeProfile.employeeId} · ${employeeProfile.fullName}`
                  : (currentUser.displayName || currentUser.email)}
              </div>
              {isAdmin && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40 whitespace-nowrap shrink-0">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Admin</span>
                </span>
              )}
              <button
                onClick={handleGoogleLogout}
                className="inline-flex items-center gap-1 text-slate-300 hover:text-rose-400 text-[11px] font-medium px-1.5 py-0.5 rounded cursor-pointer transition-colors whitespace-nowrap shrink-0"
                title="ออกจากระบบ"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">ออกจากระบบ</span>
              </button>
            </div>

            {isAdmin && (
              <button
                onClick={() => handleOpenAdminModal('admins')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-500 text-white shadow-xs transition-all cursor-pointer whitespace-nowrap shrink-0"
                title="จัดการระบบและบัญชีผู้ใช้งาน (เฉพาะ Admin)"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>จัดการระบบ</span>
              </button>
            )}

            <button
              onClick={() => handleSyncGoogleSheet()}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all cursor-pointer disabled:opacity-50"
              title="ซิงค์ข้อมูลจาก Google Sheet ID: 1dKqK6soiSHHnaqemJbr8GCHCv7or4Ro8Htess1g-ovw"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-emerald-400' : ''}`} />
              <span>{isSyncing ? 'กำลังซิงค์...' : 'ซิงค์ชีท'}</span>
            </button>

            <button
              onClick={() => {
                setShowImportModal(true);
                setImportStatus('');
              }}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs transition-all cursor-pointer"
              title="วางข้อมูลหรืออัปโหลดไฟล์จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ A ถึง AG"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>นำเข้าชีท</span>
            </button>

            <button
              onClick={() => setShowAlertModal(true)}
              className="relative p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all cursor-pointer"
              title="แจ้งเตือนหม้อแปลงเข้าเกณฑ์"
            >
              <Bell className="w-4 h-4" />
              {stats.totalEligible > 0 && (
                <span className="absolute -top-1 -right-1 w-5 h-5 bg-rose-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center animate-pulse">
                  {stats.totalEligible}
                </span>
              )}
            </button>

            <button
              onClick={() => exportTransformersToExcel(transformers)}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Excel</span>
            </button>
          </div>
        </div>
      </header>

      {/* Admin-Published System Announcement Banner */}
      {systemAnnouncement && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 text-amber-700 shrink-0" />
              <span className="font-semibold">ประกาศจากผู้ดูแลระบบ:</span>
              <span>{systemAnnouncement}</span>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => handleOpenAdminModal('settings')}
                className="text-[11px] font-semibold text-amber-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                แก้ไขประกาศ
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Navigation Tabs */}
      <div className="bg-white border-b border-slate-200 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav className="flex space-x-1 sm:space-x-8 overflow-x-auto py-3">
            {[
              { id: 'dashboard', label: 'แดชบอร์ดภาพรวม', icon: BarChart3, count: null },
              { id: 'target', label: 'หม้อแปลงเข้าเกณฑ์ลดขนาด', icon: AlertTriangle, count: stats.totalEligible, badgeColor: 'bg-rose-100 text-rose-700' },
              { id: 'map', label: 'แผนที่หม้อแปลง', icon: Layers, count: null },
              { id: 'trmatching', label: 'TR Matching', icon: Shuffle, count: trMatches.length, badgeColor: 'bg-indigo-100 text-indigo-700' },
              { id: 'goodCondition', label: 'TR Good Condition (Batch R)', icon: PackageCheck, count: trGoodConditionList.length, badgeColor: 'bg-teal-100 text-teal-700' },
              { id: 'actionPlan2570', label: 'แผนปฏิบัติการ 2570', icon: ClipboardCheck, count: opsaRecords.length, badgeColor: 'bg-amber-100 text-amber-800' },
              { id: 'database', label: 'รายการหม้อแปลงทั้งหมด', icon: Layers, count: stats.total },
              { id: 'pea34', label: 'วิเคราะห์ราย 34 กฟฟ.', icon: Building2, count: 34 },
              { id: 'alerts', label: 'ศูนย์แจ้งเตือนอัตโนมัติ', icon: Bell, count: stats.totalEligible }
            ].map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`flex items-center gap-2 py-2 px-3 text-sm font-medium rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-emerald-600' : 'text-slate-400'}`} />
                  <span>{tab.label}</span>
                  {tab.count !== null && (
                    <span className={`px-2 py-0.5 text-xs font-bold rounded-full ${tab.badgeColor || 'bg-slate-100 text-slate-700'}`}>
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Content Area */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1 w-full">
        {/* ================= TAB 1: DASHBOARD ================= */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">หม้อแปลงในระบบทั้งหมด</p>
                  <h3 className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{stats.total.toLocaleString()} <span className="text-xs font-normal text-slate-500">เครื่อง</span></h3>
                  <p className="text-xs text-emerald-600 mt-1 flex items-center gap-1 font-medium">
                    <Building2 className="w-3.5 h-3.5" /> ครอบคลุม 34 กฟฟ.
                  </p>
                </div>
                <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700">
                  <Layers className="w-6 h-6" />
                </div>
              </div>

              <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">หม้อแปลงเข้าเกณฑ์ลดขนาด</p>
                  <h3 className="text-2xl font-bold text-rose-600 mt-1 tabular-nums">{stats.totalEligible.toLocaleString()} <span className="text-xs font-normal text-slate-500">เครื่อง</span></h3>
                  <p className="text-xs text-slate-600 mt-1.5 font-medium flex flex-wrap items-center gap-x-2">
                    <span>100 kVA: <strong className="text-slate-900 font-mono">{stats.target100.toLocaleString()}</strong></span>
                    <span className="text-slate-300">|</span>
                    <span>160 kVA: <strong className="text-slate-900 font-mono">{stats.target160.toLocaleString()}</strong></span>
                    <span className="text-slate-300">|</span>
                    <span>250 kVA: <strong className="text-slate-900 font-mono">{stats.target250.toLocaleString()}</strong></span>
                  </p>
                  <p className="text-[11px] text-rose-600 mt-1">
                    โหลด &lt; 30% ติดต่อกัน 3 ปี
                  </p>
                </div>
                <div className="w-12 h-12 rounded-xl bg-rose-50 flex items-center justify-center text-rose-600">
                  <AlertTriangle className="w-6 h-6" />
                </div>
              </div>

              <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">TR Matching</p>
                  <h3 className="text-2xl font-bold text-indigo-600 mt-1 tabular-nums">
                    {trMatches.length.toLocaleString()} <span className="text-xs font-normal text-slate-500">คู่</span>
                  </h3>
                  <p className="text-xs text-slate-600 mt-1.5 font-medium flex flex-wrap items-center gap-x-2">
                    <span>Rightsizing: <strong className="text-emerald-700 font-mono">{rightsizingMatches.length.toLocaleString()}</strong></span>
                    <span className="text-slate-300">|</span>
                    <span>Batch R: <strong className="text-teal-700 font-mono">{goodConditionMatches.length.toLocaleString()}</strong></span>
                  </p>
                  <p className="text-[11px] text-emerald-600 mt-1 font-medium">
                    Rightsizing (30–50%) • Batch R (30–60%)
                  </p>
                </div>
                <div className="w-12 h-12 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600">
                  <Shuffle className="w-6 h-6" />
                </div>
              </div>

              <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">ประมาณการลดหน่วยสูญเสีย</p>
                  <h3 className="text-2xl font-bold text-emerald-600 mt-1 tabular-nums">
                    {(() => {
                      // Average monthly losses (Copper Loss + Core Loss) per rating:
                      // 50 kVA: 218.41 kWh/mo -> 2,620.92 kWh/yr
                      // 100 kVA: 313.39 kWh/mo -> 3,760.68 kWh/yr
                      // 160 kVA: 465.50 kWh/mo -> 5,586.00 kWh/yr
                      // 250 kVA: 682.20 kWh/mo -> 8,186.40 kWh/yr
                      const annualLossByKva: Record<number, number> = {
                        50: 218.41 * 12,
                        100: 313.39 * 12,
                        160: 465.50 * 12,
                        250: 682.20 * 12
                      };

                      let totalAnnualReduction = 0;
                      stats.eligibleList.forEach(({ tr, evalRes }) => {
                        const originalKva = tr.ratedKva;
                        const recommendedKva = evalRes.recommendedKva || (originalKva === 100 ? 50 : originalKva === 160 ? 100 : 50);
                        const lossOriginal = annualLossByKva[originalKva] || (originalKva * 32);
                        const lossNew = annualLossByKva[recommendedKva] || (recommendedKva * 32);
                        const diff = Math.max(0, lossOriginal - lossNew);
                        totalAnnualReduction += diff;
                      });

                      // Fallback if eligibleList is empty or not yet computed
                      if (totalAnnualReduction <= 0) {
                        const loss100to50 = (313.39 - 218.41) * 12;
                        const loss160to100 = (465.50 - 313.39) * 12;
                        const loss250to160 = (682.20 - 465.50) * 12;
                        totalAnnualReduction =
                          stats.target100 * loss100to50 +
                          stats.target160 * loss160to100 +
                          stats.target250 * loss250to160;
                      }

                      return Math.round(totalAnnualReduction).toLocaleString();
                    })()} <span className="text-xs font-normal text-slate-500">kWh/ปี</span>
                  </h3>
                  <p className="text-xs text-emerald-600 mt-1 font-medium">
                    ลดหน่วยสูญเสียรวม (Copper + Core Loss) ทั่ว 34 กฟฟ.
                  </p>
                </div>
                <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600">
                  <TrendingDown className="w-6 h-6" />
                </div>
              </div>
            </div>

            {/* Quick Action & Rules Banner */}
            <div className="bg-gradient-to-r from-slate-900 to-indigo-950 rounded-2xl p-6 text-white shadow-lg flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="space-y-2">
                <h2 className="text-xl font-bold">เงื่อนไขการลดขนาดหม้อแปลงระบบจำหน่ายไฟฟ้า</h2>
                <ul className="text-sm text-slate-300 space-y-1.5 list-disc list-inside">
                  <li><strong>การวิเคราะห์ย้อนกลับไป 2 ปี:</strong> ตรวจสอบประวัติโหลด 3 ปีติดต่อกัน (โหลด 2 ปีก่อน, โหลด 1 ปีก่อน, โหลดปีปัจจุบัน) ต้อง &lt; 30% ทั้งหมด</li>
                  <li>เมื่อลดขนาดแล้ว % โหลดใหม่ต้องน้อยกว่า 50%</li>
                  <li><strong>พิกัดหม้อแปลงเป้าหมาย:</strong> 100 kVA, 160 kVA, และ 250 kVA</li>
                  <li><strong>เงื่อนไขยกเว้นสถานที่ติดตั้ง:</strong> ไม่นำหม้อแปลงที่สถานที่ติดตั้งมีคำว่า <strong>"จัดสรร"</strong>, <strong>"หมู่บ้าน"</strong>, <strong>"โครงการ"</strong>, <strong>"สถานีอัดประจุ"</strong>, <strong>"เช่า"</strong>, <strong>"ค่าย"</strong> หรือ <strong>"EV"</strong> เข้ามาคำนวณในระบบนี้</li>
                </ul>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 shrink-0">
                <button
                  onClick={() => setActiveTab('target')}
                  className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-white font-semibold rounded-xl text-sm transition-all shadow cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>ดูรายการหม้อแปลงเข้าเกณฑ์</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setShowAddModal(true)}
                  className="px-5 py-2.5 bg-white/10 hover:bg-white/20 text-white font-semibold rounded-xl text-sm transition-all border border-white/20 cursor-pointer flex items-center justify-center gap-2"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>เพิ่มหม้อแปลงทดสอบ</span>
                </button>
              </div>
            </div>

            {/* Grid Charts / Office Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left 2 Cols: Top Offices with Oversized Transformers */}
              <div className="lg:col-span-2 bg-white rounded-xl p-6 border border-slate-200 shadow-xs">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">กฟฟ. ที่พบหม้อแปลงเข้าเกณฑ์ปรับลดขนาดสูงสุด</h3>
                    <p className="text-xs text-slate-500">จัดอันดับตามจำนวนหม้อแปลงพิกัด 100, 160, 250 kVA ที่มีโหลด &lt; 30% 3 ปีต่อเนื่อง</p>
                  </div>
                  <button
                    onClick={() => setActiveTab('pea34')}
                    className="text-xs font-medium text-emerald-600 hover:text-emerald-700 hover:underline"
                  >
                    ดูครบทั้ง 34 กฟฟ. →
                  </button>
                </div>

                <div className="space-y-3">
                  {Object.entries(stats.officeMap)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 10)
                    .map(([office, count], idx) => {
                      // Compute status breakdown for this office
                      let planned = 0;
                      let inProgress = 0;
                      let completed = 0;
                      let pending = 0;
                      const officeItems = stats.eligibleList.filter(item => item.tr.feaOffice === office);
                      officeItems.forEach(item => {
                        const planId = `rt_${item.tr.trCode.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
                        const status = planStatusesMap[planId]?.status;
                        if (status === 'Action Planned') planned++;
                        else if (status === 'In Progress') inProgress++;
                        else if (status === 'Completed') completed++;
                        else pending++;
                      });
                      const total = officeItems.length || 1;
                      const plannedPct = Math.round((planned / total) * 100);
                      const inProgressPct = Math.round((inProgress / total) * 100);
                      const completedPct = Math.round((completed / total) * 100);
                      const pendingPct = Math.round((pending / total) * 100);

                      const maxOfficeCount = Math.max(...Object.values(stats.officeMap)) || 1;
                      const officeBarPct = Math.round((count / maxOfficeCount) * 100);

                      return (
                        <div key={office} className="space-y-1">
                          <div className="flex justify-between text-xs font-medium">
                            <span className="text-slate-700 flex items-center gap-2">
                              <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-[10px]">
                                {idx + 1}
                              </span>
                              {office}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] text-slate-400 font-normal">
                                (อนุมัติ: {planned}, ทำ: {inProgress}, เสร็จ: {completed}, รอ: {pending})
                              </span>
                              <span className="font-bold text-slate-900 tabular-nums">{count.toLocaleString()} เครื่อง</span>
                            </div>
                          </div>
                          <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                            <div className="h-full flex gap-0.5 rounded-full overflow-hidden transition-all duration-500" style={{ width: `${Math.max(officeBarPct, 5)}%` }}>
                              {planned > 0 && <div style={{ width: `${plannedPct}%` }} className="bg-indigo-600 h-full" title={`อนุมัติแผนแล้ว: ${planned}`} />}
                              {inProgress > 0 && <div style={{ width: `${inProgressPct}%` }} className="bg-amber-500 h-full" title={`อยู่ระหว่างปรับปรุง: ${inProgress}`} />}
                              {completed > 0 && <div style={{ width: `${completedPct}%` }} className="bg-emerald-600 h-full" title={`ปรับปรุงแล้วเสร็จ: ${completed}`} />}
                              {pending > 0 && <div style={{ width: `${pendingPct}%` }} className="bg-amber-200 h-full" title={`รอพิจารณา: ${pending}`} />}
                              {officeItems.length === 0 && <div className="w-full bg-slate-200 h-full" />}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Right Col: Rating Summary Breakdown */}
              <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-xs flex flex-col justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-base mb-1">สัดส่วนพิกัดหม้อแปลงที่เข้าเกณฑ์</h3>
                  <p className="text-xs text-slate-500 mb-6">แยกตามขนาดพิกัดเดิมและสถานะแผนงาน</p>

                  <div className="space-y-4">
                    {(() => {
                      // Compute status breakdown per rating among stats.eligibleList
                      const calcRatingStatusBreakdown = (targetKva: number) => {
                        let planned = 0;
                        let inProgress = 0;
                        let completed = 0;
                        let pending = 0;
                        const ratingItems = stats.eligibleList.filter(item => item.tr.ratedKva === targetKva);
                        ratingItems.forEach(item => {
                          const planId = `rt_${item.tr.trCode.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
                          const status = planStatusesMap[planId]?.status;
                          if (status === 'Action Planned') planned++;
                          else if (status === 'In Progress') inProgress++;
                          else if (status === 'Completed') completed++;
                          else pending++;
                        });
                        const total = ratingItems.length || 1;
                        return {
                          total: ratingItems.length,
                          planned,
                          inProgress,
                          completed,
                          pending,
                          plannedPct: Math.round((planned / total) * 100),
                          inProgressPct: Math.round((inProgress / total) * 100),
                          completedPct: Math.round((completed / total) * 100),
                          pendingPct: Math.round((pending / total) * 100)
                        };
                      };

                      const b100 = calcRatingStatusBreakdown(100);
                      const b160 = calcRatingStatusBreakdown(160);
                      const b250 = calcRatingStatusBreakdown(250);

                      const renderStatusMiniChart = (b: ReturnType<typeof calcRatingStatusBreakdown>) => {
                        if (b.total === 0) return <div className="text-[11px] text-slate-400 mt-1">ไม่มีข้อมูลหม้อแปลง</div>;
                        return (
                          <div className="mt-2 space-y-1.5">
                            <div className="flex h-2 w-full rounded-full overflow-hidden bg-slate-100 gap-0.5">
                              {b.planned > 0 && <div style={{ width: `${b.plannedPct}%` }} className="bg-indigo-600" title={`อนุมัติแผนแล้ว: ${b.planned}`} />}
                              {b.inProgress > 0 && <div style={{ width: `${b.inProgressPct}%` }} className="bg-amber-500" title={`อยู่ระหว่างปรับปรุง: ${b.inProgress}`} />}
                              {b.completed > 0 && <div style={{ width: `${b.completedPct}%` }} className="bg-emerald-600" title={`ปรับปรุงแล้วเสร็จ: ${b.completed}`} />}
                              {b.pending > 0 && <div style={{ width: `${b.pendingPct}%` }} className="bg-amber-200" title={`รอพิจารณา: ${b.pending}`} />}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500 font-medium">
                              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-indigo-600"></span>อนุมัติแล้ว: {b.planned}</span>
                              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500"></span>กำลังปรับปรุง: {b.inProgress}</span>
                              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-600"></span>เสร็จแล้ว: {b.completed}</span>
                              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-200 border border-amber-300"></span>รอพิจารณา: {b.pending}</span>
                            </div>
                          </div>
                        );
                      };

                      return (
                        <>
                          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-slate-500 uppercase">พิกัด 100 kVA</span>
                              <h4 className="text-sm font-bold text-slate-900">{stats.target100} เครื่อง</h4>
                            </div>
                            <p className="text-[11px] text-emerald-600 font-medium mt-0.5">แนะนำลดเป็น: 50 kVA</p>
                            {renderStatusMiniChart(b100)}
                          </div>

                          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-slate-500 uppercase">พิกัด 160 kVA</span>
                              <h4 className="text-sm font-bold text-slate-900">{stats.target160} เครื่อง</h4>
                            </div>
                            <p className="text-[11px] text-emerald-600 font-medium mt-0.5">แนะนำลดเป็น: 100 หรือ 50 kVA</p>
                            {renderStatusMiniChart(b160)}
                          </div>

                          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-slate-500 uppercase">พิกัด 250 kVA</span>
                              <h4 className="text-sm font-bold text-slate-900">{stats.target250} เครื่อง</h4>
                            </div>
                            <p className="text-[11px] text-emerald-600 font-medium mt-0.5">แนะนำลดเป็น: 160, 100 หรือ 50 kVA</p>
                            {renderStatusMiniChart(b250)}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>

                <button
                  onClick={() => setActiveTab('target')}
                  className="w-full mt-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-medium transition-all cursor-pointer"
                >
                  ตรวจสอบรายการแนะนำทั้งหมด
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 2: TARGET RIGHTSIZING ================= */}
        {activeTab === 'target' && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">หม้อแปลงเข้าเกณฑ์ลดขนาด (Rightsizing Targets)</h2>
                <p className="text-xs text-slate-500">
                  เงื่อนไข: % โหลด &lt; 30% ติดต่อกัน 3 ปี, เมื่อลดขนาดแล้ว % โหลดใหม่ต้องน้อยกว่า 50%, และ<strong>ไม่เอาหม้อแปลงที่สถานที่ติดตั้งมีคำว่า "จัดสรร", "หมู่บ้าน", "โครงการ", "สถานีอัดประจุ", "เช่า", "ค่าย" หรือ "EV"</strong> เข้ามาคำนวณในระบบนี้
                </p>
                <div className="flex flex-wrap items-center gap-2.5 mt-3">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-800 border border-slate-200 shadow-2xs">
                    <span className="w-2 h-2 rounded-full bg-slate-500"></span>
                    100 kVA: <span className="font-mono text-slate-900">{stats.target100.toLocaleString()}</span> เครื่อง
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-2xs">
                    <span className="w-2 h-2 rounded-full bg-indigo-500"></span>
                    160 kVA: <span className="font-mono text-indigo-900">{stats.target160.toLocaleString()}</span> เครื่อง
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200 shadow-2xs">
                    <span className="w-2 h-2 rounded-full bg-purple-500"></span>
                    250 kVA: <span className="font-mono text-purple-900">{stats.target250.toLocaleString()}</span> เครื่อง
                  </span>
                </div>
              </div>

              {/* Filters Header for Rightsizing Targets */}
            </div>
            
            <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto flex-1">
                <div className="relative flex-1 sm:w-64 max-w-xs">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="ค้นหา PEA หม้อแปลง, กฟฟ., สถานที่..."
                    value={targetSearchQuery}
                    onChange={(e) => setTargetSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <select
                  value={targetOffice}
                  onChange={(e) => setTargetOffice(e.target.value)}
                  className="py-1.5 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-emerald-500"
                >
                  <option value="all">ทุก กฟฟ. (34 กฟฟ.)</option>
                  {peaOffices.map(off => (
                    <option key={off} value={off}>{off}</option>
                  ))}
                </select>

                <select
                  value={targetRating}
                  onChange={(e) => setTargetRating(e.target.value)}
                  className="py-1.5 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-emerald-500"
                >
                  <option value="all">ทุกพิกัด kVA</option>
                  <option value="100">100 kVA</option>
                  <option value="160">160 kVA</option>
                  <option value="250">250 kVA</option>
                </select>

                {(targetSearchQuery || targetOffice !== 'all' || targetRating !== 'all') && (
                  <button
                    onClick={() => {
                      setTargetSearchQuery('');
                      setTargetOffice('all');
                      setTargetRating('all');
                    }}
                    className="text-xs text-rose-600 hover:text-rose-700 font-medium cursor-pointer"
                  >
                    ล้างตัวกรอง
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={() =>
                    exportTransformersToExcel(
                      filteredEligibleList.map((i) => ({
                        ...i.tr,
                        status: getRightsizingPlanStatus(i.tr) || i.tr.status
                      }))
                    )
                  }
                  className="inline-flex items-center gap-2 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg shadow-sm transition-all cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>ส่งออกข้อมูล (Excel)</span>
                </button>
                <div className="text-xs text-slate-500 font-medium">
                  พบ <strong className="text-emerald-700 font-mono">{filteredEligibleList.length.toLocaleString()}</strong> จากทั้งหมด {stats.eligibleList.length.toLocaleString()} เครื่อง
                </div>
              </div>
            </div>


            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 text-xs font-bold tracking-wider border-b border-slate-200">
                      <th className="py-2.5 px-2 text-center w-10">ที่</th>
                      <th className="py-2.5 px-2 text-left whitespace-nowrap leading-tight">PEA<br />หม้อแปลง</th>
                      <th className="py-2.5 px-2 text-left whitespace-nowrap">กฟฟ.</th>
                      <th className="py-2.5 px-2 text-left whitespace-nowrap">สถานที่ติดตั้ง</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap leading-tight">พิกัดเดิม<br />(<span className="lowercase" style={{ textTransform: 'lowercase' }}>k</span>VA)</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap leading-tight">โหลด 2 ปีก่อน<br />(%)</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap leading-tight">โหลด 1 ปีก่อน<br />(%)</th>
                      <th className="py-2.5 px-2 text-center bg-indigo-50 text-indigo-900 whitespace-nowrap leading-tight">โหลดปีปัจจุบัน<br />(%)</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap leading-tight">พิกัดแนะนำ<br />(<span className="lowercase" style={{ textTransform: 'lowercase' }}>k</span>VA)</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap leading-tight">% โหลดใหม่<br />(&lt;50%)</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap leading-tight">สถานะ<br />แผนงาน</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {paginatedEligibleList.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="py-8 text-center text-slate-500 text-sm">
                          ไม่พบหม้อแปลงที่เข้าเกณฑ์
                        </td>
                      </tr>
                    ) : (
                      paginatedEligibleList.map(({ tr, evalRes }, idx) => {
                        const planStatus = getRightsizingPlanStatus(tr);
                        return (
                          <tr key={tr.id} className="hover:bg-slate-50 transition-colors">
                            <td className="py-2.5 px-2 text-center font-mono text-xs text-slate-500">
                              {(targetPage - 1) * TARGET_ITEMS_PER_PAGE + idx + 1}
                            </td>
                            <td className="py-2.5 px-2 font-bold text-slate-900 font-mono whitespace-nowrap">
                              <button
                                onClick={() => handleShowTransformerOnMap(tr)}
                                className="inline-flex items-center gap-1.5 text-slate-900 hover:text-emerald-700 hover:underline cursor-pointer group"
                                title="กดเพื่อดูตำแหน่งพิกัดบนแผนที่หม้อแปลง"
                              >
                                <span>{tr.trCode}</span>
                                <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600 transition-colors" />
                              </button>
                            </td>
                            <td className="py-2.5 px-2 text-slate-800 font-medium whitespace-nowrap">{tr.feaOffice}</td>
                            <td className="py-2.5 px-2 text-slate-700 text-xs">{tr.location || '-'}</td>
                            <td className="py-2.5 px-2 text-center font-bold text-indigo-600 font-mono">{tr.ratedKva}</td>
                            <td className="py-2.5 px-2 text-center font-mono text-xs font-medium text-slate-700">{format2Decimals(tr.year1LoadPct)}</td>
                            <td className="py-2.5 px-2 text-center font-mono text-xs font-medium text-slate-700">{format2Decimals(tr.year2LoadPct)}</td>
                            <td className="py-2.5 px-2 text-center font-mono text-xs font-bold text-indigo-700 bg-indigo-50/50">{format2Decimals(tr.year3LoadPct)}</td>
                            <td className="py-2.5 px-2 text-center">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 font-mono whitespace-nowrap">
                                {evalRes.recommendedKva}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-800">
                              {format2Decimals(evalRes.newLoadPct)}
                            </td>
                            <td className="py-2.5 px-2 text-center whitespace-nowrap">
                              {!planStatus ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap bg-amber-100 text-amber-800">
                                  รอพิจารณา
                                </span>
                              ) : (
                                <select
                                  value={planStatus}
                                  onChange={(e) => handleChangeRightsizingStatus(tr, e.target.value as PlanWorkStatus)}
                                  className={`py-1 px-2 rounded-lg text-xs font-semibold border cursor-pointer focus:outline-none ${
                                    planStatus === 'Completed'
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : planStatus === 'In Progress'
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                  }`}
                                >
                                  {PLAN_WORK_STATUS_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-center space-x-1 whitespace-nowrap">
                              <button
                                onClick={() => setSelectedTransformer(tr)}
                                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded transition-colors cursor-pointer"
                              >
                                รายละเอียด
                              </button>
                              {!planStatus && isAdmin && (
                                <button
                                  onClick={() => handleApprovePlan(tr)}
                                  className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium rounded transition-colors cursor-pointer"
                                >
                                  อนุมัติแผน
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Pagination Controls */}
            {filteredEligibleList.length > 0 && (
              <div className="bg-white rounded-xl px-5 py-3 border border-slate-200 shadow-xs flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  แสดงรายการที่ {((targetPage - 1) * TARGET_ITEMS_PER_PAGE) + 1} ถึง {Math.min(targetPage * TARGET_ITEMS_PER_PAGE, filteredEligibleList.length)} จากทั้งหมด {filteredEligibleList.length.toLocaleString()} รายการ (แสดงหน้าละ {TARGET_ITEMS_PER_PAGE} รายการ)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setTargetPage(prev => Math.max(prev - 1, 1))}
                    disabled={targetPage === 1}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                  >
                    ก่อนหน้า
                  </button>
                  <span className="px-3 py-1.5 font-medium text-slate-700">
                    หน้า {targetPage} จาก {totalTargetPages}
                  </span>
                  <button
                    onClick={() => setTargetPage(prev => Math.min(prev + 1, totalTargetPages))}
                    disabled={targetPage === totalTargetPages}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                  >
                    ถัดไป
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 3: TRANSFORMER DATABASE ================= */}
        {activeTab === 'database' && (
          <div className="space-y-6">

            {/* Filters Header */}
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    placeholder="ค้นหา PEA หม้อแปลง, กฟฟ., ฟีดเดอร์..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <select
                  value={selectedOffice}
                  onChange={(e) => setSelectedOffice(e.target.value)}
                  className="py-2 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-emerald-500"
                >
                  <option value="all">ทุก กฟฟ. (34 กฟฟ.)</option>
                  {peaOffices.map(off => (
                    <option key={off} value={off}>{off}</option>
                  ))}
                </select>

                <select
                  value={selectedRating}
                  onChange={(e) => setSelectedRating(e.target.value)}
                  className="py-2 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-emerald-500"
                >
                  <option value="all">ทุกพิกัด kVA</option>
                  <option value="50">50 kVA</option>
                  <option value="100">100 kVA</option>
                  <option value="160">160 kVA</option>
                  <option value="250">250 kVA</option>
                  <option value="315">315 kVA</option>
                  <option value="400">400 kVA</option>
                  <option value="500">500 kVA</option>
                </select>

                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={filterEligibleOnly}
                    onChange={(e) => setFilterEligibleOnly(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                  />
                  <span>แสดงเฉพาะเข้าเกณฑ์ Rightsizing</span>
                </label>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => setShowAddModal(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg shadow-sm transition-all cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>เพิ่มหม้อแปลง</span>
                </button>
                <button
                  onClick={() => exportTransformersToExcel(filteredTransformers)}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg shadow-sm transition-all cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>ส่งออกข้อมูล (Excel)</span>
                </button>
              </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
                <span>แสดงผล {filteredTransformers.length > 0 ? ((dbPage - 1) * DB_ITEMS_PER_PAGE) + 1 : 0} ถึง {Math.min(dbPage * DB_ITEMS_PER_PAGE, filteredTransformers.length)} จากทั้งหมด {filteredTransformers.length.toLocaleString()} รายการ (จากทั้งหมด {transformers.length.toLocaleString()} รายการ) (แสดงหน้าละ {DB_ITEMS_PER_PAGE} รายการ)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 text-xs font-bold tracking-wider border-b border-slate-200">
                      <th className="py-2.5 px-2 text-center w-10">ที่</th>
                      <th className="py-2.5 px-2 text-left whitespace-nowrap leading-tight">PEA<br />หม้อแปลง</th>
                      <th className="py-2.5 px-2 text-left whitespace-nowrap">กฟฟ.</th>
                      <th className="py-2.5 px-2 text-left whitespace-nowrap">สถานที่ติดตั้ง</th>
                      <th className="py-2.5 px-2 text-left whitespace-nowrap">ฟีดเดอร์</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap leading-tight">พิกัดเดิม<br />(<span className="lowercase" style={{ textTransform: 'lowercase' }}>k</span>VA)</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap leading-tight">โหลด 2 ปีก่อน<br />(%)</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap leading-tight">โหลด 1 ปีก่อน<br />(%)</th>
                      <th className="py-2.5 px-2 text-center bg-indigo-50 text-indigo-900 whitespace-nowrap leading-tight">โหลดปีปัจจุบัน<br />(%)</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap leading-tight">สถานะ<br />Rightsizing</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {paginatedFilteredTransformers.length === 0 ? (
                      <tr>
                        <td colSpan={11} className="py-8 text-center text-slate-500 text-sm">
                          ไม่พบข้อมูลหม้อแปลงตามเงื่อนไขที่ค้นหา
                        </td>
                      </tr>
                    ) : (
                      paginatedFilteredTransformers.map((tr, idx) => {
                        const evalRes = evaluateTransformerRightsizing(tr);
                        return (
                          <tr key={tr.id} className="hover:bg-slate-50 transition-colors">
                            <td className="py-2.5 px-2 text-center font-mono text-xs text-slate-500">
                              {(dbPage - 1) * DB_ITEMS_PER_PAGE + idx + 1}
                            </td>
                            <td className="py-2.5 px-2 font-bold text-slate-900 font-mono whitespace-nowrap">{tr.trCode}</td>
                            <td className="py-2.5 px-2 text-slate-800 font-medium whitespace-nowrap">{tr.feaOffice}</td>
                            <td className="py-2.5 px-2 text-slate-700 text-xs">{tr.location || '-'}</td>
                            <td className="py-2.5 px-2 text-slate-600 text-xs whitespace-nowrap">{tr.feeder}</td>
                            <td className="py-2.5 px-2 text-center font-bold text-slate-900 font-mono">{tr.ratedKva}</td>
                            <td className={`py-2.5 px-2 text-center font-mono text-xs ${tr.year1LoadPct != null && tr.year1LoadPct < 30 ? 'text-emerald-600 font-semibold' : 'text-slate-600'}`}>{format2Decimals(tr.year1LoadPct)}</td>
                            <td className={`py-2.5 px-2 text-center font-mono text-xs ${tr.year2LoadPct != null && tr.year2LoadPct < 30 ? 'text-emerald-600 font-semibold' : 'text-slate-600'}`}>{format2Decimals(tr.year2LoadPct)}</td>
                            <td className={`py-2.5 px-2 text-center font-mono text-xs bg-indigo-50/50 ${tr.year3LoadPct < 30 ? 'text-indigo-700 font-bold' : 'text-slate-700 font-semibold'}`}>{format2Decimals(tr.year3LoadPct)}</td>
                            <td className="py-2.5 px-2 text-center">
                              {evalRes.isEligible ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 whitespace-nowrap">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                  ลดเป็น {evalRes.recommendedKva} kVA
                                </span>
                              ) : (
                                <span className="text-xs text-slate-400">ปกติ / ไม่เข้าเกณฑ์</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-center whitespace-nowrap">
                              <button
                                onClick={() => setSelectedTransformer(tr)}
                                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded transition-colors cursor-pointer"
                              >
                                รายละเอียด
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Pagination Controls for Database Table */}
            {filteredTransformers.length > 0 && (
              <div className="bg-white rounded-xl px-5 py-3 border border-slate-200 shadow-xs flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  แสดงรายการที่ {((dbPage - 1) * DB_ITEMS_PER_PAGE) + 1} ถึง {Math.min(dbPage * DB_ITEMS_PER_PAGE, filteredTransformers.length)} จากทั้งหมด {filteredTransformers.length.toLocaleString()} รายการ (แสดงหน้าละ {DB_ITEMS_PER_PAGE} รายการ)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setDbPage(prev => Math.max(prev - 1, 1))}
                    disabled={dbPage === 1}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                  >
                    ก่อนหน้า
                  </button>
                  <span className="px-3 py-1.5 font-medium text-slate-700">
                    หน้า {dbPage} จาก {totalDbPages}
                  </span>
                  <button
                    onClick={() => setDbPage(prev => Math.min(prev + 1, totalDbPages))}
                    disabled={dbPage === totalDbPages}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                  >
                    ถัดไป
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 4: 34 PEA OFFICES ================= */}
        {activeTab === 'pea34' && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-xs">
              <h2 className="text-lg font-bold text-slate-900">สรุปผลการวิเคราะห์จำแนกราย 34 กฟฟ. (กฟต.3)</h2>
              <p className="text-xs text-slate-500">
                จัดเรียงลำดับ กฟฟ. ตามจำนวนหม้อแปลงที่เข้าเกณฑ์ปรับลดขนาดจากมากที่สุดไปน้อยที่สุด (เรียงจากซ้ายไปขวา)
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {sortedPeaOffices.map(({ office, officeTrs, eligibleOfficeTrs, pct }) => {
                return (
                  <div key={office} className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold uppercase text-slate-400">กฟฟ. สังกัด</span>
                        <span className={`px-2 py-0.5 rounded text-xs font-bold ${eligibleOfficeTrs.length > 0 ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600'}`}>
                          เป้าหมาย: {eligibleOfficeTrs.length.toLocaleString()} เครื่อง
                        </span>
                      </div>
                      <h3 className="font-bold text-slate-900 text-base mb-3">{office}</h3>
                      <div className="space-y-2 text-xs text-slate-600">
                        <div className="flex justify-between">
                          <span>หม้อแปลงทั้งหมดในสังกัด:</span>
                          <span className="font-bold text-slate-900">{officeTrs.length.toLocaleString()} เครื่อง</span>
                        </div>
                        <div className="flex justify-between">
                          <span>เข้าเกณฑ์ Rightsizing:</span>
                          <span className="font-bold text-emerald-600">{eligibleOfficeTrs.length.toLocaleString()} เครื่อง</span>
                        </div>
                        {(() => {
                          let planned = 0;
                          let inProgress = 0;
                          let completed = 0;
                          let pending = 0;
                          eligibleOfficeTrs.forEach(item => {
                            const planId = `rt_${item.trCode.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
                            const status = planStatusesMap[planId]?.status;
                            if (status === 'Action Planned') planned++;
                            else if (status === 'In Progress') inProgress++;
                            else if (status === 'Completed') completed++;
                            else pending++;
                          });
                          const total = eligibleOfficeTrs.length || 1;
                          const plannedPct = Math.round((planned / total) * 100);
                          const inProgressPct = Math.round((inProgress / total) * 100);
                          const completedPct = Math.round((completed / total) * 100);
                          const pendingPct = Math.round((pending / total) * 100);

                          return (
                            <div className="pt-2 space-y-1">
                              <div className="flex justify-between text-[11px] text-slate-500 font-medium">
                                <span>สถานะแผนงาน:</span>
                                <span>(อนุมัติ: {planned}, ทำ: {inProgress}, เสร็จ: {completed}, รอ: {pending})</span>
                              </div>
                              <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden flex gap-0.5">
                                {planned > 0 && <div style={{ width: `${plannedPct}%` }} className="bg-indigo-600 h-full" title={`อนุมัติแผนแล้ว: ${planned}`} />}
                                {inProgress > 0 && <div style={{ width: `${inProgressPct}%` }} className="bg-amber-500 h-full" title={`อยู่ระหว่างปรับปรุง: ${inProgress}`} />}
                                {completed > 0 && <div style={{ width: `${completedPct}%` }} className="bg-emerald-600 h-full" title={`ปรับปรุงแล้วเสร็จ: ${completed}`} />}
                                {pending > 0 && <div style={{ width: `${pendingPct}%` }} className="bg-amber-200 h-full" title={`รอพิจารณา: ${pending}`} />}
                                {eligibleOfficeTrs.length === 0 && <div className="w-full bg-slate-200 h-full" />}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
                      <button
                        onClick={() => {
                          setMatchedMapPair(null);
                          setMapOffice(office);
                          setMapRating('all');
                          setMapSearchQuery('');
                          setFocusedMapTrId(null);

                          const officeEligible = stats.eligibleList.filter(({ tr }) => tr.feaOffice === office && (tr as any).latitude && (tr as any).longitude);
                          if (officeEligible.length > 0) {
                            let sumLat = 0;
                            let sumLng = 0;
                            officeEligible.forEach(({ tr }) => {
                              sumLat += Number((tr as any).latitude);
                              sumLng += Number((tr as any).longitude);
                            });
                            setMapCenter({
                              lat: sumLat / officeEligible.length,
                              lng: sumLng / officeEligible.length
                            });
                            setMapZoom(officeEligible.length === 1 ? 15 : 12);
                          } else {
                            setMapCenter({ lat: 6.845, lng: 101.233 });
                            setMapZoom(9);
                          }

                          setActiveTab('map');
                        }}
                        className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 hover:underline cursor-pointer flex items-center gap-1"
                      >
                        <span>ดูรายการใน กฟฟ. นี้ (แผนที่)</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-[11px] font-mono text-slate-400">สัดส่วน {pct}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= TAB 5: ALERTS & NOTIFICATIONS ================= */}
        {activeTab === 'alerts' && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-xs flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">ศูนย์แจ้งเตือนอัตโนมัติ (Automated Notification Center)</h2>
                <p className="text-xs text-slate-500">ระบบตรวจสอบและแจ้งเตือนหม้อแปลงที่เข้าเกณฑ์ปรับลดขนาดอัตโนมัติจากฐานข้อมูล</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="px-3 py-1 bg-rose-100 text-rose-800 text-xs font-bold rounded-full">
                  พบหม้อแปลงต้องปรับลด {stats.totalEligible.toLocaleString()} รายการ
                </span>
              </div>
            </div>

            <div className="space-y-4">
              {paginatedAlertList.length === 0 ? (
                <div className="bg-white rounded-xl p-8 text-center text-slate-500 text-sm border border-slate-200">
                  ไม่พบรายการแจ้งเตือน
                </div>
              ) : (
                paginatedAlertList.map(({ tr, evalRes }, idx) => (
                  <div key={tr.id} className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                        <Bell className="w-5 h-5 animate-bounce" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-slate-900 font-mono text-base">{tr.trCode}</h4>
                          <span className="text-xs bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded font-medium border border-indigo-200">
                            {tr.feaOffice}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">
                          พิกัดเดิม: <strong className="text-slate-900">{tr.ratedKva} kVA</strong> | โหลด 3 ปีย้อนหลัง: <span className="font-mono">{tr.year1LoadPct != null ? `${format2Decimals(tr.year1LoadPct)}%` : '-'}, {tr.year2LoadPct != null ? `${format2Decimals(tr.year2LoadPct)}%` : '-'}, {format2Decimals(tr.year3LoadPct)}%</span>
                        </p>
                        <p className="text-xs text-emerald-700 font-medium mt-1">
                          👉 คำแนะนำ: ลดขนาดเป็น <strong className="underline">{evalRes.recommendedKva} kVA</strong> (% โหลดใหม่ {evalRes.newLoadPct}%)
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end md:self-center">
                      <button
                        onClick={() => setSelectedTransformer(tr)}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                      >
                        ดูรายละเอียด
                      </button>
                      {(() => {
                        const planStatus = getRightsizingPlanStatus(tr);
                        if (!planStatus) {
                          return isAdmin ? (
                            <button
                              onClick={() => handleApprovePlan(tr)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg shadow-sm transition-all cursor-pointer"
                            >
                              อนุมัติแผนปรับลด
                            </button>
                          ) : (
                            <span className="px-3 py-1.5 bg-amber-50 text-amber-800 text-xs font-semibold rounded-lg border border-amber-200">
                              รอพิจารณา
                            </span>
                          );
                        }
                        return (
                          <span className="px-3 py-1.5 bg-indigo-50 text-indigo-700 text-xs font-semibold rounded-lg border border-indigo-200">
                            {getPlanWorkStatusLabel(planStatus)}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Pagination Controls for Alerts */}
            {stats.eligibleList.length > 0 && (
              <div className="bg-white rounded-xl px-5 py-3 border border-slate-200 shadow-xs flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  แสดงรายการที่ {((alertPage - 1) * ALERT_ITEMS_PER_PAGE) + 1} ถึง {Math.min(alertPage * ALERT_ITEMS_PER_PAGE, stats.eligibleList.length)} จากทั้งหมด {stats.eligibleList.length.toLocaleString()} รายการ (แสดงหน้าละ {ALERT_ITEMS_PER_PAGE} รายการ)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setAlertPage(prev => Math.max(prev - 1, 1))}
                    disabled={alertPage === 1}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                  >
                    ก่อนหน้า
                  </button>
                  <span className="px-3 py-1.5 font-medium text-slate-700">
                    หน้า {alertPage} จาก {totalAlertPages}
                  </span>
                  <button
                    onClick={() => setAlertPage(prev => Math.min(prev + 1, totalAlertPages))}
                    disabled={alertPage === totalAlertPages}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                  >
                    ถัดไป
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 6: TR MATCHING ================= */}
        {activeTab === 'trmatching' && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  การจับคู่หม้อแปลงโหลดเกิน (&gt;80%) กับหม้อแปลงเข้าเกณฑ์ลดขนาด และ TR Good Condition (Batch R)
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  จับคู่หม้อแปลงโหลดเกินปีปัจจุบัน (หม้อแปลง 3 เฟส โหลด&gt;80%) โดย
                  <strong className="text-emerald-700"> อันดับแรกจับคู่กับหม้อแปลงเข้าเกณฑ์ลดขนาด (Rightsizing) ภายใน กฟฟ. เดียวกันเท่านั้น</strong>{' '}
                  (<span className="font-mono font-semibold text-emerald-700">30 - 50%</span>) และ
                  <strong className="text-teal-700"> อันดับรองนำหม้อแปลงโหลดเกินที่เหลือมาจับคู่กับ TR Good Condition (Batch R)</strong>{' '}
                  โดยพิจารณา<strong>ภายใน กฟฟ. เดียวกันก่อน</strong> แล้วจึงจับคู่ภายใน{' '}
                  <strong className="text-indigo-700">กฟฟ.13 จุดรวมงาน</strong> และกรณีพิเศษจาก{' '}
                  <strong className="text-amber-700">กฟฟ.ใกล้เคียง</strong> สำหรับเครื่องที่เหลือ (ไม่ซ้ำกัน, % โหลดใหม่ในช่วง{' '}
                  <span className="font-bold text-indigo-700 font-mono">30 - 60%</span>)
                </p>
              </div>
              <button
                onClick={() => exportTRMatchingToExcel(filteredMatches, matchSourceCondition, 'TR_Matching_Report.csv', matchingStatusStringsMap)}
                className="inline-flex items-center gap-2 h-9 px-4 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg shadow-xs transition-all cursor-pointer shrink-0 self-start"
              >
                <Download className="w-4 h-4" />
                <span>ส่งออกข้อมูล (Excel)</span>
              </button>
            </div>

            <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-4">
              {/* Row 1: Priority / Source Condition Filter */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-[11px] font-semibold text-slate-500">
                    1. เงื่อนไขหม้อแปลงต้นทาง (Rightsizing: กฟฟ. เดียวกัน • Batch R: กฟฟ. เดียวกัน → จุดรวมงาน → กฟฟ.ใกล้เคียง)
                  </label>
                  <span className="text-[11px] text-teal-700 font-medium">
                    คลัง TR Good Condition (Batch R): {trGoodConditionList.length.toLocaleString()} เครื่อง
                    {goodConditionMatches.length > 0 && (
                      <span className="text-slate-500 font-normal">
                        {' '}(กฟฟ. เดียวกัน {goodConditionOfficeCount} • จุดรวมงาน {goodConditionHub13Count} • กฟฟ.ใกล้เคียง {goodConditionNeighborCount})
                      </span>
                    )}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                  <button
                    onClick={() => setMatchSourceCondition('all')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer text-center whitespace-nowrap ${
                      matchSourceCondition === 'all'
                        ? 'bg-slate-800 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                    }`}
                  >
                    ทั้งหมด ({trMatches.length.toLocaleString()})
                  </button>
                  <button
                    onClick={() => setMatchSourceCondition('rightsizing')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer text-center whitespace-nowrap ${
                      matchSourceCondition === 'rightsizing'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                    }`}
                  >
                    1. เข้าเกณฑ์ Rightsizing ({rightsizingMatches.length.toLocaleString()})
                  </button>
                  <button
                    onClick={() => setMatchSourceCondition('goodCondition')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer text-center whitespace-nowrap ${
                      matchSourceCondition === 'goodCondition'
                        ? 'bg-teal-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                    }`}
                  >
                    2. TR Good Condition (Batch R) ({goodConditionMatches.length.toLocaleString()})
                  </button>
                </div>
              </div>

              {/* Row 2: Search & Labeled Dropdown Filters Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-4 border-t border-slate-100 items-end">
                <div className="lg:col-span-4 space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-500">
                    ค้นหาข้อมูลหม้อแปลง
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="ค้นหา PEA หม้อแปลง, กฟฟ., จุดรวมงาน..."
                      value={matchSearchQuery}
                      onChange={(e) => setMatchSearchQuery(e.target.value)}
                      className="w-full h-9 pl-9 pr-4 text-xs border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white focus:outline-none focus:border-indigo-500 transition-colors"
                    />
                  </div>
                </div>

                <div className="lg:col-span-3 space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-500">
                    กฟฟ.13 จุดรวมงาน
                  </label>
                  <select
                    value={matchHub}
                    onChange={(e) => {
                      setMatchHub(e.target.value);
                      setMatchOffice('all');
                    }}
                    className="w-full h-9 px-3 text-xs border border-indigo-200 rounded-lg bg-indigo-50/40 text-indigo-900 font-semibold focus:outline-none focus:border-indigo-500"
                  >
                    <option value="all">ทุก กฟฟ.13 จุดรวมงาน</option>
                    {matchHubOptions.map(hub => (
                      <option key={hub} value={hub}>{hub}</option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-3 space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-500">
                    สังกัด กฟฟ. (34 กฟฟ.)
                  </label>
                  <select
                    value={matchOffice}
                    onChange={(e) => setMatchOffice(e.target.value)}
                    className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="all">
                      {matchHub === 'all' ? 'ทุก กฟฟ. (34 กฟฟ.)' : `ทุก กฟฟ. ใน ${matchHub}`}
                    </option>
                    {matchOfficeOptions.map(off => (
                      <option key={off} value={off}>{off}</option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-2 space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-500">
                    พิกัดหม้อแปลงโหลดเกิน
                  </label>
                  <select
                    value={matchRating}
                    onChange={(e) => setMatchRating(e.target.value)}
                    className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="all">ทุกพิกัด kVA</option>
                    {matchTargetRatingOptions.map(kva => (
                      <option key={kva} value={String(kva)}>
                        พิกัด {kva} kVA
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 3: Summary Count & Reset Action */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 font-medium">
                  <span>
                    แสดงผล <strong className="text-indigo-700 font-mono">{filteredMatches.length.toLocaleString()}</strong> คู่ จากทั้งหมด <span className="font-mono text-slate-700">{trMatches.length.toLocaleString()}</span> คู่
                  </span>
                  <span className="text-slate-300">|</span>
                  <span>
                    {matchSourceCondition === 'rightsizing' ? (
                      <>เกณฑ์ % โหลดใหม่ทั้ง 2 เครื่อง: <strong className="font-mono text-emerald-700">30 - 50%</strong> (เฉพาะ กฟฟ. เดียวกัน)</>
                    ) : matchSourceCondition === 'goodCondition' ? (
                      <>เกณฑ์ % โหลดใหม่ปลายทาง: <strong className="font-mono text-teal-700">30 - 60%</strong> (กฟฟ. เดียวกันก่อน แล้วจึง กฟฟ.13 จุดรวมงาน)</>
                    ) : (
                      <>เกณฑ์ % โหลดใหม่: Rightsizing <strong className="font-mono text-emerald-700">30 - 50%</strong> • TR Good Condition (Batch R) <strong className="font-mono text-indigo-700">30 - 60%</strong></>
                    )}
                  </span>
                </div>
                <button
                  onClick={() => {
                    setMatchSourceCondition('all');
                    setMatchSearchQuery('');
                    setMatchHub('all');
                    setMatchOffice('all');
                    setMatchRating('all');
                  }}
                  disabled={!matchSearchQuery && matchSourceCondition === 'all' && matchHub === 'all' && matchOffice === 'all' && matchRating === 'all'}
                  className="h-8 px-3.5 rounded-lg border border-rose-200 bg-rose-50/70 text-rose-600 hover:bg-rose-100 disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed text-xs font-semibold transition-colors cursor-pointer"
                >
                  ล้างตัวกรองทั้งหมด
                </button>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-bold tracking-wider border-b border-slate-200">
                      <th className="py-2 px-1.5 text-center w-10">ที่</th>
                      <th className="py-2 px-2 text-left whitespace-nowrap">สังกัด / จุดรวมงาน</th>
                      <th className="py-2 px-2 text-left whitespace-nowrap leading-tight bg-rose-50/70 text-rose-900">
                        หม้อแปลงปลายทาง<br />(โหลดเกิน &gt;80%)
                      </th>
                      <th className="py-2 px-1.5 text-center whitespace-nowrap bg-rose-50/70 text-rose-900">พิกัดเดิม</th>
                      <th className="py-2 px-1.5 text-center whitespace-nowrap bg-rose-50/70 text-rose-900">โหลดใหม่ (%)</th>
                      <th className="py-2 px-2 text-left whitespace-nowrap leading-tight bg-emerald-50/70 text-emerald-900">
                        หม้อแปลงต้นทาง<br />{matchSourceCondition === 'rightsizing' ? '(ลดขนาด)' : matchSourceCondition === 'goodCondition' ? '(Batch R คลังพัสดุ)' : '(ลดขนาด / Batch R)'}
                      </th>
                      <th className="py-2 px-1.5 text-center whitespace-nowrap bg-emerald-50/70 text-emerald-900">
                        {matchSourceCondition === 'rightsizing' ? 'เดิม/แนะนำ' : 'พิกัด (kVA)'}
                      </th>
                      <th className="py-2 px-1.5 text-center whitespace-nowrap bg-emerald-50/70 text-emerald-900">
                        {matchSourceCondition === 'rightsizing' ? 'โหลด (%)' : matchSourceCondition === 'goodCondition' ? 'สภาพ / Batch' : 'โหลด / สภาพ'}
                      </th>
                      <th className="py-2 px-1.5 text-center whitespace-nowrap bg-indigo-50/70 text-indigo-900">ระยะ (km)</th>
                      <th className="py-2 px-2 text-center whitespace-nowrap leading-tight">สถานะแผนงาน</th>
                      <th className="py-2 px-2 text-center whitespace-nowrap">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {paginatedMatches.length === 0 ? (
                      <tr>
                        <td colSpan={11} className="py-8 text-center text-slate-500 text-sm space-y-2">
                          {matchSourceCondition === 'goodCondition' && trGoodConditionList.length === 0 ? (
                            <div className="space-y-2">
                              <div>ยังไม่มีข้อมูลจากชีท &ldquo;TR Good Condition (Batch R)&rdquo; สำหรับนำมาจับคู่</div>
                              <button
                                type="button"
                                onClick={() => setActiveTab('goodCondition')}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                              >
                                ไปหน้า TR Good Condition (Batch R)
                              </button>
                            </div>
                          ) : (
                            'ไม่พบการจับคู่หม้อแปลงตามเงื่อนไขในขณะนี้'
                          )}
                        </td>
                      </tr>
                    ) : (
                      paginatedMatches.map(({ office, hubOffice, matchTier, sourceType, sourceTr, sourceEval, targetTr, targetNewLoadPct, distanceKm, goodMeta }, idx) => {
                        const matchPlanStatus = getMatchingPlanStatus(sourceTr.trCode, targetTr.trCode);
                        const isGoodRow = sourceType === 'goodCondition';
                        return (
                          <tr key={`${sourceType}_${sourceTr.id}_${targetTr.id}`} className="hover:bg-slate-50 transition-colors">
                            <td className="py-3 px-3 text-center font-mono text-xs text-slate-500">
                              {(matchPage - 1) * MATCH_ITEMS_PER_PAGE + idx + 1}
                            </td>
                            <td className="py-3 px-3 text-xs whitespace-nowrap">
                              <div className="flex flex-col gap-0.5">
                                <span
                                  className={`inline-flex items-center w-fit px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    isGoodRow
                                      ? matchTier === 'neighbor'
                                        ? 'bg-amber-100 text-amber-800'
                                        : matchTier === 'hub13'
                                          ? 'bg-indigo-100 text-indigo-800'
                                          : 'bg-teal-100 text-teal-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {isGoodRow
                                    ? matchTier === 'neighbor'
                                      ? '2. Batch R (กฟฟ.ใกล้เคียง)'
                                      : matchTier === 'hub13'
                                        ? '2. Batch R (จุดรวมงาน)'
                                        : '2. Batch R (กฟฟ. เดียวกัน)'
                                    : '1. เข้าเกณฑ์ Rightsizing'}
                                </span>
                                <div className="font-semibold text-slate-800">{office}</div>
                                {hubOffice && (
                                  <div className="text-[10px] text-indigo-600 font-medium">จุดรวมงาน: {hubOffice}</div>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono font-bold text-rose-700 text-xs whitespace-nowrap bg-rose-50/30">
                              <button
                                onClick={() =>
                                  handleShowMatchedPairOnMap(
                                    { sourceTr, targetTr, sourceEval, targetNewLoadPct, distanceKm, matchTier },
                                    'target'
                                  )
                                }
                                className="inline-flex items-center gap-1.5 text-rose-700 hover:text-rose-900 hover:underline cursor-pointer group"
                                title="กดเพื่อดูตำแหน่งหม้อแปลงปลายทางบนแผนที่หม้อแปลง"
                              >
                                <span>{targetTr.trCode}</span>
                                <ExternalLink className="w-3.5 h-3.5 text-rose-500 group-hover:text-rose-800 transition-colors" />
                              </button>
                            </td>
                            <td className="py-3 px-3 text-center font-mono text-xs font-bold text-rose-600 whitespace-nowrap bg-rose-50/30">
                              {targetTr.ratedKva}
                            </td>
                            <td className="py-3 px-3 text-center font-mono text-xs font-bold text-rose-800 bg-rose-50/30">
                              <div>{format2Decimals(targetTr.year3LoadPct)}</div>
                              <div className="text-[10px] text-emerald-600 font-sans font-medium">โหลดใหม่ {format2Decimals(targetNewLoadPct)}%</div>
                            </td>
                            <td className="py-3 px-3 font-mono font-bold text-emerald-700 text-xs whitespace-nowrap bg-emerald-50/30">
                              {isGoodRow ? (
                                <button
                                  onClick={() => {
                                    setGoodSearchQuery(sourceTr.trCode);
                                    setActiveTab('goodCondition');
                                  }}
                                  className="inline-flex items-center gap-1.5 text-teal-700 hover:text-teal-900 hover:underline cursor-pointer group"
                                  title="กดเพื่อดูรายการหม้อแปลงนี้ในหน้า TR Good Condition (Batch R)"
                                >
                                  <span>{sourceTr.trCode}</span>
                                  <ExternalLink className="w-3.5 h-3.5 text-teal-500 group-hover:text-teal-800 transition-colors" />
                                </button>
                              ) : (
                                <button
                                  onClick={() =>
                                    handleShowMatchedPairOnMap(
                                      { sourceTr, targetTr, sourceEval, targetNewLoadPct, distanceKm, matchTier },
                                      'source'
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer group"
                                  title="กดเพื่อดูตำแหน่งหม้อแปลงต้นทางและปลายทางบนแผนที่หม้อแปลง"
                                >
                                  <span>{sourceTr.trCode}</span>
                                  <ExternalLink className="w-3.5 h-3.5 text-emerald-500 group-hover:text-emerald-800 transition-colors" />
                                </button>
                              )}
                              {isGoodRow && sourceTr.feaOffice !== targetTr.feaOffice && (
                                <div className="text-[10px] text-indigo-700 font-sans font-semibold mt-0.5">สังกัดต้นทาง: {sourceTr.feaOffice}</div>
                              )}
                              {isGoodRow && goodMeta?.warehouseName && goodMeta.warehouseName !== '-' && (
                                <div className="text-[10px] text-teal-700/80 font-sans font-medium mt-0.5">{goodMeta.warehouseName}</div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center font-mono text-xs whitespace-nowrap bg-emerald-50/30">
                              {isGoodRow ? (
                                <strong className="text-teal-700">{sourceTr.ratedKva}</strong>
                              ) : (
                                <><strong className="text-emerald-600">{sourceTr.ratedKva}</strong> → <strong className="text-rose-600">{sourceEval.recommendedKva}</strong></>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center font-mono text-xs font-bold text-emerald-800 bg-emerald-50/30">
                              {isGoodRow ? (
                                <div className="font-sans space-y-0.5">
                                  <div className="text-[11px] font-semibold text-teal-800">
                                    {goodMeta?.sortResult && goodMeta.sortResult !== '-' ? goodMeta.sortResult : (goodMeta?.health && goodMeta.health !== '-' ? goodMeta.health : 'สภาพดี')}
                                  </div>
                                  <div className="text-[10px] text-slate-500 font-normal">
                                    {goodMeta?.batch && goodMeta.batch !== '-' ? `Batch ${goodMeta.batch}` : 'Batch R'}
                                    {goodMeta?.ageYears && goodMeta.ageYears !== '-' ? ` • ${goodMeta.ageYears} ปี` : ''}
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <div>{format2Decimals(sourceTr.year3LoadPct)}</div>
                                  <div className="text-[10px] text-rose-600 font-sans font-medium">โหลดใหม่ {format2Decimals(sourceEval.newLoadPct)}%</div>
                                </>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center font-mono text-xs font-bold text-indigo-700 bg-indigo-50/30 whitespace-nowrap">
                              {distanceKm !== null ? `${distanceKm} km` : '-'}
                            </td>
                            <td className="py-3 px-3 text-center whitespace-nowrap">
                              {!matchPlanStatus ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap bg-amber-100 text-amber-800">
                                  รอพิจารณา
                                </span>
                              ) : (
                                <select
                                  value={matchPlanStatus}
                                  onChange={(e) => handleChangeMatchingStatus(sourceTr, targetTr, e.target.value as PlanWorkStatus)}
                                  className={`py-1 px-2 rounded-lg text-xs font-semibold border cursor-pointer focus:outline-none ${
                                    matchPlanStatus === 'Completed'
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : matchPlanStatus === 'In Progress'
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                  }`}
                                >
                                  {PLAN_WORK_STATUS_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center whitespace-nowrap space-x-1">
                              <button
                                onClick={() => setSelectedTransformer(isGoodRow ? targetTr : sourceTr)}
                                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded transition-colors cursor-pointer"
                              >
                                รายละเอียด
                              </button>
                              {!matchPlanStatus && isAdmin && (
                                <button
                                  onClick={() => handleApproveMatchingPlan(sourceTr, targetTr)}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium rounded transition-colors cursor-pointer"
                                >
                                  อนุมัติแผน
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Pagination Controls for TR Matching */}
            {filteredMatches.length > 0 && (
              <div className="bg-white rounded-xl px-5 py-3 border border-slate-200 shadow-xs flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  แสดงรายการที่ {((matchPage - 1) * MATCH_ITEMS_PER_PAGE) + 1} ถึง {Math.min(matchPage * MATCH_ITEMS_PER_PAGE, filteredMatches.length)} จากทั้งหมด {filteredMatches.length.toLocaleString()} คู่ (แสดงหน้าละ {MATCH_ITEMS_PER_PAGE} รายการ)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setMatchPage(prev => Math.max(prev - 1, 1))}
                    disabled={matchPage === 1}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                  >
                    ก่อนหน้า
                  </button>
                  <span className="px-3 py-1.5 font-medium text-slate-700">
                    หน้า {matchPage} จาก {totalMatchPages}
                  </span>
                  <button
                    onClick={() => setMatchPage(prev => Math.min(prev + 1, totalMatchPages))}
                    disabled={matchPage === totalMatchPages}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                  >
                    ถัดไป
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {activeTab === 'map' && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">แผนที่แสดงตำแหน่งหม้อแปลงเข้าเกณฑ์ (Map View)</h2>
                <p className="text-xs text-slate-500">แสดงตำแหน่งพิกัด GPS (ละติจูด/ลองจิจูด) ของหม้อแปลงที่เข้าเกณฑ์ Rightsizing ทั่ว 34 กฟฟ.</p>
              </div>
            </div>

            {matchedMapPair && (
              <div className="bg-indigo-50/80 rounded-xl p-4 border border-indigo-200 shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-indigo-900">
                    <Shuffle className="w-4 h-4 text-indigo-600" />
                    <span>แสดงตำแหน่งคู่จับคู่ TR Matching บนแผนที่</span>
                    <span className="px-2 py-0.5 rounded bg-white text-indigo-700 border border-indigo-200 font-mono text-[11px]">
                      ระยะห่าง: {matchedMapPair.distanceKm !== null ? `${matchedMapPair.distanceKm} km` : 'ไม่พบพิกัดครบทั้ง 2 เครื่อง'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedMapTrId(matchedMapPair.sourceTr.id);
                        const lat = Number((matchedMapPair.sourceTr as any).latitude);
                        const lng = Number((matchedMapPair.sourceTr as any).longitude);
                        if ((matchedMapPair.sourceTr as any).latitude && (matchedMapPair.sourceTr as any).longitude && !isNaN(lat) && !isNaN(lng)) {
                          setMapCenter({ lat, lng });
                          setMapZoom(16);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 font-medium cursor-pointer transition-colors"
                    >
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                      <span>ต้นทาง:</span>
                      <strong className="font-mono">{matchedMapPair.sourceTr.trCode}</strong>
                      <span className="text-[11px] text-emerald-800">
                        ({matchedMapPair.sourceTr.feaOffice} · {matchedMapPair.sourceTr.ratedKva} ➔ {matchedMapPair.recommendedKva ?? matchedMapPair.targetTr.ratedKva} kVA)
                      </span>
                    </button>
                    <span className="text-indigo-500 font-bold">↔</span>
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedMapTrId(matchedMapPair.targetTr.id);
                        const lat = Number((matchedMapPair.targetTr as any).latitude);
                        const lng = Number((matchedMapPair.targetTr as any).longitude);
                        if ((matchedMapPair.targetTr as any).latitude && (matchedMapPair.targetTr as any).longitude && !isNaN(lat) && !isNaN(lng)) {
                          setMapCenter({ lat, lng });
                          setMapZoom(16);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-900 border border-rose-300 font-medium cursor-pointer transition-colors"
                    >
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-600"></span>
                      <span>ปลายทาง:</span>
                      <strong className="font-mono">{matchedMapPair.targetTr.trCode}</strong>
                      <span className="text-[11px] text-rose-800">
                        ({matchedMapPair.targetTr.feaOffice} · {matchedMapPair.targetTr.ratedKva} ➔ {matchedMapPair.sourceTr.ratedKva} kVA)
                      </span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('trmatching');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-white hover:bg-indigo-50 border border-indigo-200 rounded-lg transition-colors cursor-pointer"
                  >
                    กลับหน้า TR Matching
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMatchedMapPair(null);
                      setFocusedMapTrId(null);
                      setMapSearchQuery('');
                      setMapOffice('all');
                      setMapRating('all');
                      setMapCenter({ lat: 6.845, lng: 101.233 });
                      setMapZoom(9);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors cursor-pointer"
                  >
                    แสดงหม้อแปลงทั้งหมด
                  </button>
                </div>
              </div>
            )}

            {/* Filter Toolbar */}
            <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto flex-1">
                <div className="relative flex-1 sm:w-64 max-w-xs">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="ค้นหา PEA หม้อแปลง, กฟฟ., สถานที่..."
                    value={mapSearchQuery}
                    onChange={(e) => {
                      setMatchedMapPair(null);
                      setFocusedMapTrId(null);
                      setMapSearchQuery(e.target.value);
                    }}
                    className="w-full pl-9 pr-4 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <select
                  value={mapOffice}
                  onChange={(e) => {
                    setMatchedMapPair(null);
                    setFocusedMapTrId(null);
                    setMapOffice(e.target.value);
                  }}
                  className="py-1.5 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-indigo-500"
                >
                  <option value="all">ทุก กฟฟ. (34 กฟฟ.)</option>
                  {peaOffices.map(off => (
                    <option key={off} value={off}>{off}</option>
                  ))}
                </select>

                <select
                  value={mapRating}
                  onChange={(e) => {
                    setMatchedMapPair(null);
                    setFocusedMapTrId(null);
                    setMapRating(e.target.value);
                  }}
                  className="py-1.5 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-indigo-500"
                >
                  <option value="all">ทุกพิกัด kVA</option>
                  <option value="50">พิกัด 50 kVA</option>
                  <option value="100">พิกัด 100 kVA</option>
                  <option value="160">พิกัด 160 kVA</option>
                  <option value="250">พิกัด 250 kVA</option>
                </select>

                {(matchedMapPair || mapSearchQuery || mapOffice !== 'all' || mapRating !== 'all') && (
                  <button
                    onClick={() => {
                      setMatchedMapPair(null);
                      setFocusedMapTrId(null);
                      setMapSearchQuery('');
                      setMapOffice('all');
                      setMapRating('all');
                      setMapCenter({ lat: 6.845, lng: 101.233 });
                      setMapZoom(9);
                    }}
                    className="text-xs text-rose-600 hover:text-rose-700 font-medium cursor-pointer"
                  >
                    ล้างตัวกรอง
                  </button>
                )}

                <button
                  onClick={() => {
                    setMatchedMapPair(null);
                    const q = mapSearchQuery.toLowerCase().trim();
                    const officeFilter = mapOffice !== 'all' ? mapOffice : null;

                    // Find eligible transformers matching query or office
                    const matches = stats.eligibleList.filter(({ tr }) => {
                      if (officeFilter && tr.feaOffice !== officeFilter) return false;
                      if (mapRating !== 'all' && tr.ratedKva !== Number(mapRating)) return false;
                      if (q) {
                        const matchCode = tr.trCode.toLowerCase().includes(q);
                        const matchOffice = tr.feaOffice.toLowerCase().includes(q);
                        const matchLoc = (tr.location || '').toLowerCase().includes(q);
                        const matchRaw = tr.trCode.replace(/-/g, '').includes(q.replace(/-/g, ''));
                        if (!matchCode && !matchOffice && !matchLoc && !matchRaw) return false;
                      }
                      return (tr as any).latitude && (tr as any).longitude;
                    });

                    if (matches.length > 0) {
                      // Compute average lat/lng of matches to center zoom
                      let sumLat = 0;
                      let sumLng = 0;
                      matches.forEach(({ tr }) => {
                        sumLat += Number((tr as any).latitude);
                        sumLng += Number((tr as any).longitude);
                      });
                      const avgLat = sumLat / matches.length;
                      const avgLng = sumLng / matches.length;

                      setMapCenter({ lat: avgLat, lng: avgLng });
                      // If specific office or single match, zoom closer (12), otherwise 11
                      setMapZoom(matches.length === 1 ? 15 : 12);
                    } else {
                      alert(`ไม่พบพิกัดตำแหน่ง GPS ของหม้อแปลงเข้าเกณฑ์ที่ตรงกับเงื่อนไขการค้นหา`);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg shadow-sm transition-all cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>ค้นหา (Zoom)</span>
                </button>
              </div>

              {(() => {
                if (matchedMapPair) {
                  const pairWithCoords = [matchedMapPair.sourceTr, matchedMapPair.targetTr].filter(
                    tr => (tr as any).latitude && (tr as any).longitude
                  ).length;
                  return (
                    <div className="text-xs text-slate-500 font-medium">
                      แสดงคู่จับคู่หม้อแปลงต้นทางและปลายทาง <strong className="text-indigo-700 font-mono">2</strong> เครื่อง (มีพิกัด GPS บนแผนที่ <strong className="text-emerald-700 font-mono">{pairWithCoords}</strong> จุด)
                    </div>
                  );
                }

                const filteredMapList = stats.eligibleList.filter(({ tr }) => {
                  if (mapOffice !== 'all' && tr.feaOffice !== mapOffice) return false;
                  if (mapRating !== 'all' && tr.ratedKva !== Number(mapRating)) return false;
                  if (mapSearchQuery.trim()) {
                    const q = mapSearchQuery.toLowerCase().trim();
                    const matchCode = tr.trCode.toLowerCase().includes(q);
                    const matchOffice = tr.feaOffice.toLowerCase().includes(q);
                    const matchLoc = (tr.location || '').toLowerCase().includes(q);
                    if (!matchCode && !matchOffice && !matchLoc) return false;
                  }
                  return true;
                });
                const withCoords = filteredMapList.filter(({ tr }) => (tr as any).latitude && (tr as any).longitude);

                return (
                  <div className="text-xs text-slate-500 font-medium">
                    แสดงหม้อแปลงเข้าเกณฑ์ <strong className="text-emerald-700 font-mono">{filteredMapList.length.toLocaleString()}</strong> เครื่อง (มีพิกัด GPS บนแผนที่ <strong className="text-indigo-700 font-mono">{withCoords.length.toLocaleString()}</strong> จุด)
                  </div>
                );
              })()}
            </div>

            <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-xs">
              <div style={{ height: '650px', width: '100%' }}>
                <MapLibreContainer
                  center={mapCenter}
                  zoom={mapZoom}
                  transformers={transformers}
                  mapOffice={mapOffice}
                  mapRating={mapRating}
                  mapSearchQuery={mapSearchQuery}
                  focusedMapTrId={focusedMapTrId}
                  matchedMapPair={matchedMapPair}
                  onSelectTransformer={setSelectedTransformer}
                />
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB: TR GOOD CONDITION (BATCH R) ================= */}
        {activeTab === 'goodCondition' && (
          <div className="space-y-6">
            {/* Header Card */}
            <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <div className="w-9 h-9 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center shrink-0">
                    <PackageCheck className="w-5 h-5 text-teal-700" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      ข้อมูลหม้อแปลงสภาพดี (TR Good Condition - Batch R)
                    </h2>
                    <p className="text-xs text-slate-500">
                      รายการหม้อแปลงรื้อถอนสภาพดีที่จัดเก็บในคลังพัสดุ พร้อมนำกลับไปติดตั้งใหม่
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSyncGoogleSheet()}
                  disabled={isSyncing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer shadow-xs"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'กำลังซิงค์...' : 'ซิงค์ชีท'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportTab('goodCondition');
                    setImportStatus('');
                    setShowImportModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>นำเข้าชีท</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportTRGoodConditionToExcel(filteredGoodConditionList)}
                  disabled={filteredGoodConditionList.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>ส่งออกข้อมูล (Excel)</span>
                </button>
              </div>
            </div>

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs">
                <div className="text-xs font-medium text-slate-500">จำนวนหม้อแปลง (ตามตัวกรอง)</div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-slate-900 font-mono">
                    {goodConditionStats.total.toLocaleString()}
                  </span>
                  <span className="text-xs text-slate-500">เครื่อง</span>
                </div>
                <div className="mt-1 text-[11px] text-teal-700">
                  ทั้งหมดในชีท {trGoodConditionList.length.toLocaleString()} เครื่อง
                </div>
              </div>

              <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs">
                <div className="text-xs font-medium text-slate-500">พิกัดรวม (kVA)</div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-teal-700 font-mono">
                    {goodConditionStats.totalKva.toLocaleString()}
                  </span>
                  <span className="text-xs text-slate-500">kVA</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  ครอบคลุม {goodConditionStats.distinctRatings} ขนาดพิกัด
                </div>
              </div>

              <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs">
                <div className="text-xs font-medium text-slate-500">จำนวน กฟฟ. / คลังพัสดุ</div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-indigo-700 font-mono">
                    {goodConditionStats.distinctOffices}
                  </span>
                  <span className="text-xs text-slate-500">กฟฟ.</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  จัดเก็บใน {goodConditionStats.distinctWarehouses} คลังพัสดุ
                </div>
              </div>

              <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs">
                <div className="text-xs font-medium text-slate-500">ผลการคัดแยกหลัก</div>
                <div className="mt-1.5 text-lg font-bold text-emerald-700 truncate" title={goodConditionStats.topResultLabel}>
                  {goodConditionStats.topResultLabel}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  จำนวน {goodConditionStats.topResultCount.toLocaleString()} เครื่อง
                </div>
              </div>
            </div>

            {/* Search & Filters */}
            <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs space-y-3">
              <div className="flex flex-col md:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={goodSearchQuery}
                    onChange={(e) => setGoodSearchQuery(e.target.value)}
                    placeholder="ค้นหา PEA หม้อแปลง, กฟฟ., Batch, Health, ผลการคัดแยก หรือชื่อคลังพัสดุ..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 bg-slate-50/60"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGoodSearchQuery('');
                    setGoodOfficeFilter('all');
                    setGoodRatingFilter('all');
                    setGoodPhaseFilter('all');
                    setGoodBatchFilter('all');
                    setGoodResultFilter('all');
                    setGoodWarehouseFilter('all');
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  ล้างตัวกรองทั้งหมด
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">กฟฟ.</label>
                  <select
                    value={goodOfficeFilter}
                    onChange={(e) => setGoodOfficeFilter(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-teal-500"
                  >
                    <option value="all">ทุก กฟฟ. ({goodOfficeOptions.length})</option>
                    {goodOfficeOptions.map(opt => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">พิกัด (kVA)</label>
                  <select
                    value={goodRatingFilter}
                    onChange={(e) => setGoodRatingFilter(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-teal-500"
                  >
                    <option value="all">ทุกพิกัด ({goodRatingOptions.length})</option>
                    {goodRatingOptions.map(opt => (
                      <option key={opt} value={String(opt)}>{opt} kVA</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">เฟส</label>
                  <select
                    value={goodPhaseFilter}
                    onChange={(e) => setGoodPhaseFilter(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-teal-500"
                  >
                    <option value="all">ทุกเฟส ({goodPhaseOptions.length})</option>
                    {goodPhaseOptions.map(opt => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Batch</label>
                  <select
                    value={goodBatchFilter}
                    onChange={(e) => setGoodBatchFilter(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-teal-500"
                  >
                    <option value="all">ทุก Batch ({goodBatchOptions.length})</option>
                    {goodBatchOptions.map(opt => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">ผลการคัดแยก</label>
                  <select
                    value={goodResultFilter}
                    onChange={(e) => setGoodResultFilter(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-teal-500"
                  >
                    <option value="all">ทุกผลการคัดแยก ({goodResultOptions.length})</option>
                    {goodResultOptions.map(opt => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">ชื่อคลังพัสดุ</label>
                  <select
                    value={goodWarehouseFilter}
                    onChange={(e) => setGoodWarehouseFilter(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-teal-500"
                  >
                    <option value="all">ทุกคลังพัสดุ ({goodWarehouseOptions.length})</option>
                    {goodWarehouseOptions.map(opt => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Table Card */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">ที่</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">PEA หม้อแปลง</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">พิกัด (kVA)</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">เฟส</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">กฟฟ.</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">Batch</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">อายุ (ปี)</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">Health</th>
                      <th className="py-2.5 px-2.5 text-center whitespace-nowrap">ผลการคัดแยก</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">ชื่อคลังพัสดุ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {trGoodConditionList.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-12 px-4 text-center">
                          <div className="max-w-md mx-auto space-y-3">
                            <div className="w-12 h-12 rounded-full bg-teal-50 border border-teal-100 flex items-center justify-center mx-auto">
                              <PackageCheck className="w-6 h-6 text-teal-600" />
                            </div>
                            <div className="text-sm font-bold text-slate-800">
                              ยังไม่มีข้อมูลจากชีท &ldquo;TR Good Condition (Batch R)&rdquo;
                            </div>
                            <p className="text-xs text-slate-500">
                              กด &ldquo;ซิงค์ชีท&rdquo; เพื่อดึงข้อมูลล่าสุดจาก Google Sheets หรือกด &ldquo;นำเข้าชีท&rdquo; เพื่อวางข้อมูล/อัปโหลดไฟล์ CSV จากแท็บดังกล่าว
                            </p>
                            <div className="flex items-center justify-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => handleSyncGoogleSheet()}
                                disabled={isSyncing}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg cursor-pointer"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                                <span>ซิงค์จาก Google Sheets</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setImportTab('goodCondition');
                                  setImportStatus('');
                                  setShowImportModal(true);
                                }}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
                              >
                                <FileUp className="w-3.5 h-3.5" />
                                <span>นำเข้า CSV / วางข้อมูล</span>
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : paginatedGoodConditionList.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-10 px-4 text-center text-slate-500">
                          ไม่พบรายการที่ตรงกับคำค้นหาหรือตัวกรองที่เลือก
                        </td>
                      </tr>
                    ) : (
                      paginatedGoodConditionList.map((rec, idx) => {
                        const rowNo = (goodPage - 1) * GOOD_ITEMS_PER_PAGE + idx + 1;
                        const resultLower = rec.sortResult.toLowerCase();
                        const resultBadgeClass =
                          /good|สภาพดี|ผ่าน|พร้อม|reuse|usable|ปกติ|^ดี/.test(resultLower)
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : /ซ่อม|ปรับปรุง|ปานกลาง|fair|medium|repair|รอ/.test(resultLower)
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : /ชำรุด|เสีย|ไม่ผ่าน|scrap|poor|bad|จำหน่าย/.test(resultLower)
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200';

                        const healthLower = rec.health.toLowerCase();
                        const healthBadgeClass =
                          /good|ดีมาก|^ดี|high|healthy|ปกติ/.test(healthLower)
                            ? 'bg-teal-50 text-teal-700 border-teal-200'
                            : /fair|ปานกลาง|moderate|medium|เฝ้าระวัง/.test(healthLower)
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : /poor|bad|ต่ำ|เสี่ยง|ชำรุด/.test(healthLower)
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200';

                        return (
                          <tr key={rec.id} className="hover:bg-teal-50/30 transition-colors">
                            <td className="py-2 px-2 text-center text-slate-400 font-mono whitespace-nowrap">
                              {rowNo}
                            </td>
                            <td className="py-2 px-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                              {rec.trCode}
                            </td>
                            <td className="py-2 px-2 text-center font-mono font-semibold text-teal-700 whitespace-nowrap">
                              {rec.ratedKva !== null ? rec.ratedKva.toLocaleString() : '-'}
                            </td>
                            <td className="py-2 px-2 text-center text-slate-700 whitespace-nowrap">
                              {rec.phase}
                            </td>
                            <td className="py-2 px-2.5 text-slate-800 whitespace-nowrap">
                              {rec.feaOffice}
                            </td>
                            <td className="py-2 px-2 text-center font-mono text-slate-700 whitespace-nowrap">
                              {rec.batch}
                            </td>
                            <td className="py-2 px-2 text-center font-mono text-slate-700 whitespace-nowrap">
                              {rec.ageYears}
                            </td>
                            <td className="py-2 px-2 text-center whitespace-nowrap">
                              {rec.health !== '-' ? (
                                <span className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-semibold ${healthBadgeClass}`}>
                                  {rec.health}
                                </span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="py-2 px-2.5 text-center whitespace-nowrap">
                              {rec.sortResult !== '-' ? (
                                <span className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-semibold ${resultBadgeClass}`}>
                                  {rec.sortResult}
                                </span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="py-2 px-2.5 text-slate-700 whitespace-nowrap">
                              {rec.warehouseName}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Pagination */}
            {filteredGoodConditionList.length > 0 && (
              <div className="bg-white rounded-xl px-5 py-3 border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">
                  แสดงรายการที่ {((goodPage - 1) * GOOD_ITEMS_PER_PAGE) + 1} ถึง {Math.min(goodPage * GOOD_ITEMS_PER_PAGE, filteredGoodConditionList.length)} จากทั้งหมด {filteredGoodConditionList.length.toLocaleString()} รายการ (แสดงหน้าละ {GOOD_ITEMS_PER_PAGE} รายการ)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setGoodPage(prev => Math.max(prev - 1, 1))}
                    disabled={goodPage === 1}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                  >
                    ก่อนหน้า
                  </button>
                  <span className="px-3 py-1.5 font-medium text-slate-700">
                    หน้า {goodPage} จาก {totalGoodPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setGoodPage(prev => Math.min(prev + 1, totalGoodPages))}
                    disabled={goodPage === totalGoodPages}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                  >
                    ถัดไป
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 8: OPSA_All TR (Action Plan 2570 Measure 9) ================= */}
        {activeTab === 'actionPlan2570' && (
          <OpsaActionPlanTab
            records={opsaRecords}
            statusText={opsaStatus}
            isSyncing={isSyncing}
            onSync={() => handleSyncGoogleSheet(accessToken || undefined)}
            onOpenImport={() => {
              setImportTab('opsaActionPlan');
              setShowImportModal(true);
            }}
            onLocateTransformer={(trCode, officeName) => {
              const found = transformers.find(t => t.trCode === trCode);
              if (found) {
                handleShowTransformerOnMap(found);
              } else {
                setMapOffice(officeName && officeName !== '-' ? officeName : 'all');
                setMapRating('all');
                setMapSearchQuery(trCode);
                setActiveTab('map');
              }
            }}
          />
        )}
      </main>

      {/* Modal: Transformer Detail & Simulation */}
      {selectedTransformer && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-200 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <span className="text-xs font-semibold text-emerald-600 uppercase tracking-wider">รายละเอียดและจำลองการปรับลด</span>
                <h3 className="text-lg font-bold text-slate-900 font-mono">PEA หม้อแปลง: {selectedTransformer.trCode}</h3>
              </div>
              <button
                onClick={() => setSelectedTransformer(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const evalRes = evaluateTransformerRightsizing(selectedTransformer);
              const matchedAsSource = trMatches.find(m => m.sourceTr.id === selectedTransformer.id);
              const matchedAsTarget = !matchedAsSource ? trMatches.find(m => m.targetTr.id === selectedTransformer.id) : undefined;
              const matchedPair = matchedAsSource || matchedAsTarget;
              const isSourceInMatch = Boolean(matchedAsSource);
              const pairedTr = matchedPair ? (isSourceInMatch ? matchedPair.targetTr : matchedPair.sourceTr) : null;

              return (
                <div className="space-y-4 text-sm">
                  <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                    <div>
                      <span className="text-xs text-slate-500 block">PEA หม้อแปลง</span>
                      <strong className="text-slate-900 font-mono text-base">{selectedTransformer.trCode}</strong>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500 block">สังกัด กฟฟ.</span>
                      <strong className="text-slate-900">{selectedTransformer.feaOffice}</strong>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500 block">ฟีดเดอร์</span>
                      <strong className="text-slate-900">{selectedTransformer.feeder}</strong>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500 block">พิกัดปัจจุบัน</span>
                      <strong className="text-indigo-600 font-mono text-base">{selectedTransformer.ratedKva} kVA</strong>
                      {evalRes.isEligible && evalRes.recommendedKva && (
                        <div className="mt-2 pt-1 border-t border-slate-200/60">
                          <span className="text-xs text-emerald-700 font-semibold block">พิกัดที่แนะนำให้ลด</span>
                          <strong className="text-emerald-600 font-mono text-base">{evalRes.recommendedKva} kVA</strong>
                        </div>
                      )}
                    </div>
                    <div className="col-span-2">
                      <span className="text-xs text-slate-500 block">สถานที่ติดตั้ง</span>
                      <span className="text-slate-900 text-xs">{selectedTransformer.location}</span>
                    </div>
                  </div>

                  <div>
                    <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider mb-2">ประวัติ % โหลด 3 ปีย้อนหลัง (วิเคราะห์ย้อนกลับ 2 ปี)</h4>
                    <div className="grid grid-cols-3 gap-3 text-center">
                      <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl">
                        <span className="text-[11px] text-slate-500 block font-medium">โหลด 2 ปีก่อน (%)</span>
                        <strong className="text-emerald-700 text-base font-mono">{format2Decimals(selectedTransformer.year1LoadPct)}</strong>
                      </div>
                      <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl">
                        <span className="text-[11px] text-slate-500 block font-medium">โหลด 1 ปีก่อน (%)</span>
                        <strong className="text-emerald-700 text-base font-mono">{format2Decimals(selectedTransformer.year2LoadPct)}</strong>
                      </div>
                      <div className="bg-indigo-50 border border-indigo-200 p-3 rounded-xl">
                        <span className="text-[11px] text-indigo-700 block font-semibold">โหลดปีปัจจุบัน (%)</span>
                        <strong className="text-indigo-800 text-base font-mono">{format2Decimals(selectedTransformer.year3LoadPct)}</strong>
                      </div>
                    </div>
                  </div>

                  <div className={`p-4 rounded-xl border ${evalRes.isEligible ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                    <h4 className="font-bold text-xs uppercase tracking-wider mb-1 flex items-center gap-1.5">
                      {evalRes.isEligible ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-amber-600" />}
                      ผลการวิเคราะห์ Rightsizing
                    </h4>
                    <p className="text-xs leading-relaxed mt-1">{evalRes.reason}</p>
                    {evalRes.isEligible && (
                      <div className="mt-3 pt-3 border-t border-emerald-200/70 space-y-2.5">
                        <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
                          <span>พิกัดใหม่ที่แนะนำ: {evalRes.recommendedKva} kVA</span>
                          <span>% โหลดใหม่: {format2Decimals(evalRes.newLoadPct)}% (&lt; 50%)</span>
                        </div>
                        <div className="bg-white/80 rounded-lg p-3 text-[11px] font-mono text-slate-700 border border-emerald-200 space-y-1.5">
                          <div className="font-bold text-emerald-800 font-sans text-xs flex items-center gap-1">
                            <Calculator className="w-3.5 h-3.5 text-emerald-600" />
                            ขั้นตอนการคำนวณ % โหลดใหม่ (&lt;50%):
                          </div>
                          <div className="text-slate-600">
                            • คำนวณโหลด: ({format2Decimals(selectedTransformer.year3LoadPct)}% ÷ 100) × {selectedTransformer.ratedKva} = <strong>{format2Decimals(evalRes.currentLoadKva)} kVA</strong>
                          </div>
                          <div className="text-slate-600">
                            • คำนวณ % โหลดใหม่: ({format2Decimals(evalRes.currentLoadKva)} ÷ {evalRes.recommendedKva}) × 100 = <strong className="text-emerald-700 text-xs">{format2Decimals(evalRes.newLoadPct)}%</strong>
                          </div>
                          <div className="text-emerald-700 text-[10px] font-sans font-semibold pt-1 border-t border-emerald-100 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                            <span>ผลลัพธ์: % โหลดใหม่ {format2Decimals(evalRes.newLoadPct)}% น้อยกว่า 50 เป็นไปตามเงื่อนไขของระบบนี้</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {matchedPair && pairedTr && (
                    <div className="p-4 rounded-xl border bg-indigo-50/70 border-indigo-200 text-indigo-950 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 text-indigo-900">
                          <Shuffle className="w-4 h-4 text-indigo-600" />
                          เข้าเกณฑ์ TR Matching (จับคู่สับเปลี่ยนหม้อแปลง)
                        </h4>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            matchedPair.sourceType === 'goodCondition'
                              ? matchedPair.matchTier === 'neighbor'
                                ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                : matchedPair.matchTier === 'hub13'
                                  ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                                  : 'bg-teal-100 text-teal-800 border border-teal-200'
                              : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          }`}
                        >
                          {matchedPair.sourceType === 'goodCondition'
                            ? matchedPair.matchTier === 'neighbor'
                              ? '2. TR Good Condition (Batch R - กฟฟ.ใกล้เคียง)'
                              : matchedPair.matchTier === 'hub13'
                                ? '2. TR Good Condition (Batch R - กฟฟ.13 จุดรวมงาน)'
                                : '2. TR Good Condition (Batch R - กฟฟ. เดียวกัน)'
                            : '1. เข้าเกณฑ์ Rightsizing (กฟฟ. เดียวกัน)'}
                        </span>
                      </div>

                      <div className="bg-white/90 rounded-lg p-3 border border-indigo-200/80 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-indigo-100">
                          <div>
                            <span className="text-[11px] text-slate-500 block">
                              {isSourceInMatch
                                ? 'PEA หม้อแปลงที่จับคู่ด้วย (ปลายทาง โหลดเกิน >80%)'
                                : matchedPair.sourceType === 'goodCondition'
                                  ? 'PEA หม้อแปลงที่จับคู่ด้วย (ต้นทาง TR Good Condition - Batch R)'
                                  : 'PEA หม้อแปลงที่จับคู่ด้วย (ต้นทาง Rightsizing)'}
                            </span>
                            <button
                              onClick={() => {
                                setMapOffice(pairedTr.feaOffice);
                                setMapRating('all');
                                setMapSearchQuery(pairedTr.trCode);
                                const lat = (pairedTr as any).latitude;
                                const lng = (pairedTr as any).longitude;
                                if (lat && lng && !isNaN(Number(lat)) && !isNaN(Number(lng))) {
                                  setMapCenter({ lat: Number(lat), lng: Number(lng) });
                                  setMapZoom(16);
                                } else {
                                  setMapCenter({ lat: 6.845, lng: 101.233 });
                                  setMapZoom(12);
                                }
                                setSelectedTransformer(null);
                                setActiveTab('map');
                              }}
                              className="inline-flex items-center gap-1.5 text-sm font-bold font-mono text-indigo-700 hover:text-indigo-900 hover:underline cursor-pointer mt-0.5"
                              title="กดเพื่อดูตำแหน่งพิกัดบนแผนที่หม้อแปลง"
                            >
                              <span>{pairedTr.trCode}</span>
                              <ExternalLink className="w-3.5 h-3.5 text-indigo-500" />
                            </button>
                          </div>
                          <div className="text-right">
                            <span className="text-[11px] text-slate-500 block">ระยะห่าง</span>
                            <strong className="font-mono text-indigo-700">
                              {matchedPair.distanceKm !== null ? `${matchedPair.distanceKm} km` : '-'}
                            </strong>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <span className="text-[11px] text-slate-500 block">สังกัด กฟฟ. หม้อแปลงคู่</span>
                            <strong className="text-slate-800">{pairedTr.feaOffice}</strong>
                            {matchedPair.hubOffice && (
                              <div className="text-[10px] text-indigo-600 font-medium">จุดรวมงาน: {matchedPair.hubOffice}</div>
                            )}
                          </div>
                          <div>
                            <span className="text-[11px] text-slate-500 block">พิกัดและ % โหลดหลังจับคู่</span>
                            <div className="font-mono font-bold text-slate-800">
                              {pairedTr.ratedKva} kVA · เดิม {format2Decimals(pairedTr.year3LoadPct)}% →{' '}
                              <span className="text-emerald-700">
                                {format2Decimals(isSourceInMatch ? matchedPair.targetNewLoadPct : matchedPair.sourceEval.newLoadPct)}%
                              </span>
                            </div>
                            {!isSourceInMatch && (
                              <div className="text-[10px] text-emerald-700 font-medium">
                                โหลดใหม่ของเครื่องนี้: {format2Decimals(matchedPair.targetNewLoadPct)}%
                              </div>
                            )}
                          </div>
                          {pairedTr.ia != null && pairedTr.ib != null && pairedTr.ic != null && (
                            <div className="col-span-2">
                              <span className="text-[11px] text-slate-500 block">ค่ากระแสเฟสหม้อแปลงคู่ (3 เฟส)</span>
                              <span className="font-mono text-slate-800 font-semibold">
                                Ia: {format2Decimals(pairedTr.ia)} A · Ib: {format2Decimals(pairedTr.ib)} A · Ic: {format2Decimals(pairedTr.ic)} A
                              </span>
                            </div>
                          )}
                          <div className="col-span-2">
                            <span className="text-[11px] text-slate-500 block">สถานที่ติดตั้งหม้อแปลงที่จับคู่ด้วย</span>
                            <span className="text-slate-700">{pairedTr.location || '-'}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                onClick={() => setSelectedTransformer(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add Transformer */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h3 className="text-lg font-bold text-slate-900">เพิ่มข้อมูลหม้อแปลงเพื่อทดสอบ Rightsizing</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddTransformer} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">PEA หม้อแปลง</label>
                <input
                  type="text"
                  required
                  placeholder="เช่น 52-001928 หรือ 50-001294 (ระบุเลข PEA หม้อแปลงครบทุกหลัก)"
                  value={newTr.trCode}
                  onChange={(e) => setNewTr({ ...newTr, trCode: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">สังกัด กฟฟ.</label>
                  <select
                    value={newTr.feaOffice}
                    onChange={(e) => setNewTr({ ...newTr, feaOffice: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-emerald-500"
                  >
                    {peaOffices.map(off => (
                      <option key={off} value={off}>{off}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">พิกัดหม้อแปลงเดิม (kVA)</label>
                  <select
                    value={newTr.ratedKva}
                    onChange={(e) => setNewTr({ ...newTr, ratedKva: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-emerald-500 font-mono"
                  >
                    <option value={100}>100 kVA (ลดเหลือ 50)</option>
                    <option value={160}>160 kVA (ลดเหลือ 100/50)</option>
                    <option value={250}>250 kVA (ลดเหลือ 160/100/50)</option>
                    <option value={50}>50 kVA</option>
                    <option value={315}>315 kVA</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">% โหลด ข้อมูล 2 ปีก่อน</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={newTr.year1LoadPct}
                    onChange={(e) => setNewTr({ ...newTr, year1LoadPct: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">% โหลด ข้อมูล 1 ปีก่อน</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={newTr.year2LoadPct}
                    onChange={(e) => setNewTr({ ...newTr, year2LoadPct: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">% โหลด ข้อมูลปีปัจจุบัน</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={newTr.year3LoadPct}
                    onChange={(e) => setNewTr({ ...newTr, year3LoadPct: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">สถานที่ติดตั้ง (ชีท ข้อมูลปีปัจจุบัน คอลัมน์ B)</label>
                <input
                  type="text"
                  value={newTr.location}
                  onChange={(e) => setNewTr({ ...newTr, location: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg shadow-sm transition-all cursor-pointer"
                >
                  บันทึกข้อมูล
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Import Data from Sheet */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-semibold text-indigo-600 uppercase tracking-wider">นำเข้าฐานข้อมูล Google Sheets</span>
                <h3 className="text-lg font-bold text-slate-900">ฐานข้อมูลชีท "ข้อมูลปีปัจจุบัน" (ตั้งต้น) และ ย้อนหลัง 2 ปี</h3>
              </div>
              <button
                onClick={() => setShowImportModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sheet Selector Tabs */}
            <div className="flex border-b border-slate-200 gap-1 overflow-x-auto text-xs font-medium">
              <button
                type="button"
                onClick={() => setImportTab('current')}
                className={`py-2 px-3 border-b-2 rounded-t-lg transition-colors cursor-pointer ${
                  importTab === 'current'
                    ? 'border-indigo-600 text-indigo-700 bg-indigo-50 font-bold'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                1. ข้อมูลปีปัจจุบัน (ข้อมูลตั้งต้น) {currentYearInput ? '✓' : ''}
              </button>
              <button
                type="button"
                onClick={() => setImportTab('year1')}
                className={`py-2 px-3 border-b-2 rounded-t-lg transition-colors cursor-pointer ${
                  importTab === 'year1'
                    ? 'border-indigo-600 text-indigo-700 bg-indigo-50 font-bold'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                2. ข้อมูล 1 ปีก่อน (ย้อนหลัง 1 ปี) {year1Input ? '✓' : ''}
              </button>
              <button
                type="button"
                onClick={() => setImportTab('year2')}
                className={`py-2 px-3 border-b-2 rounded-t-lg transition-colors cursor-pointer ${
                  importTab === 'year2'
                    ? 'border-indigo-600 text-indigo-700 bg-indigo-50 font-bold'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                3. ข้อมูล 2 ปีก่อน (ย้อนหลัง 2 ปี) {year2Input ? '✓' : ''}
              </button>
              <button
                type="button"
                onClick={() => setImportTab('all')}
                className={`py-2 px-3 border-b-2 rounded-t-lg transition-colors cursor-pointer whitespace-nowrap ${
                  importTab === 'all'
                    ? 'border-indigo-600 text-indigo-700 bg-indigo-50 font-bold'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                4. วางแบบรวม (All-in-One)
              </button>
              <button
                type="button"
                onClick={() => setImportTab('goodCondition')}
                className={`py-2 px-3 border-b-2 rounded-t-lg transition-colors cursor-pointer whitespace-nowrap ${
                  importTab === 'goodCondition'
                    ? 'border-teal-600 text-teal-700 bg-teal-50 font-bold'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                5. TR Good Condition (Batch R) {goodConditionInput ? '✓' : ''}
              </button>
              <button
                type="button"
                onClick={() => setImportTab('opsaActionPlan')}
                className={`py-2 px-3 border-b-2 rounded-t-lg transition-colors cursor-pointer whitespace-nowrap ${
                  importTab === 'opsaActionPlan'
                    ? 'border-amber-600 text-amber-800 bg-amber-50 font-bold'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                6. Action Plan 2027_มาตรการที่ 9 {opsaInput ? '✓' : ''}
              </button>
            </div>

            <div className="text-xs text-slate-600 space-y-1.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              {importTab === 'current' && (
                <div>
                  <p className="font-bold text-indigo-900">📋 ชีท "ข้อมูลปีปัจจุบัน" (ฐานข้อมูลตั้งต้นหลัก):</p>
                  <p className="text-slate-600">
                    ระบบจะใช้ <strong>PEA หม้อแปลง จากคอลัมน์ A</strong> เป็นรายการหม้อแปลงตั้งต้นทั้งหมด, <strong>สถานที่ติดตั้ง จากคอลัมน์ B</strong>, <strong>พิกัดเดิม (kVA) จากคอลัมน์ D</strong>, <strong>โหลดปีปัจจุบัน (%) จากคอลัมน์ E</strong>, และ <strong>กฟฟ. จากคอลัมน์ AG</strong>
                  </p>
                </div>
              )}
              {importTab === 'year1' && (
                <div>
                  <p className="font-bold text-indigo-900">📋 ชีท "ข้อมูล 1 ปีก่อน" (วิเคราะห์ย้อนกลับ 1 ปี):</p>
                  <p className="text-slate-600">
                    ระบบจะใช้ <strong>PEA หม้อแปลง จากคอลัมน์ A</strong> ในการจับคู่ และดึง <strong>โหลด 1 ปีก่อน (%) จากคอลัมน์ E</strong>
                  </p>
                </div>
              )}
              {importTab === 'year2' && (
                <div>
                  <p className="font-bold text-indigo-900">📋 ชีท "ข้อมูล 2 ปีก่อน" (วิเคราะห์ย้อนกลับ 2 ปี):</p>
                  <p className="text-slate-600">
                    ระบบจะใช้ <strong>PEA หม้อแปลง จากคอลัมน์ A</strong> ในการจับคู่ และดึง <strong>โหลด 2 ปีก่อน (%) จากคอลัมน์ E</strong>
                  </p>
                </div>
              )}
              {importTab === 'all' && (
                <div>
                  <p className="font-bold text-indigo-900">📋 วางข้อมูลแบบรวม 3 ปี ในครั้งเดียว:</p>
                  <p className="text-slate-600">
                    วางข้อมูลที่รวมคอลัมน์ A: PEA หม้อแปลง, AG: กฟฟ. และประวัติโหลดทั้ง 3 ปี
                  </p>
                </div>
              )}
              {importTab === 'goodCondition' && (
                <div>
                  <p className="font-bold text-teal-900">📋 ชีท &ldquo;TR Good Condition (Batch R)&rdquo; (หม้อแปลงสภาพดีในคลังพัสดุ):</p>
                  <p className="text-slate-600">
                    รองรับหัวตาราง: <strong>PEA หม้อแปลง, พิกัด (kVA), เฟส, กฟฟ., Batch, อายุ (ปี), Health, ผลการคัดแยก, ชื่อคลังพัสดุ</strong>
                  </p>
                </div>
              )}
              {importTab === 'opsaActionPlan' && (
                <div>
                  <p className="font-bold text-amber-900">📋 ชีท &ldquo;Action Plan 2027_มาตรการที่ 9&rdquo; (ติดตามแผนปฏิบัติการ 2570):</p>
                  <p className="text-slate-600">
                    ระบบจะอ่านและแสดงผลเรียงตามคอลัมน์ <strong>A, I, M, AG, AL, AM, AN, D, J, AF, AK</strong> (PEA หม้อแปลง, LOCATION, kVA, กฟฟ., Load %, Vmin, UB %, WBS, jobStatus, Action Plan 2027, ผลดำเนินการ)
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-700">
                  {importTab === 'current' && 'วางข้อความชีท "ข้อมูลปีปัจจุบัน" (TSV / CSV):'}
                  {importTab === 'year1' && 'วางข้อความชีท "ข้อมูล 1 ปีก่อน" (TSV / CSV):'}
                  {importTab === 'year2' && 'วางข้อความชีท "ข้อมูล 2 ปีก่อน" (TSV / CSV):'}
                  {importTab === 'all' && 'วางข้อมูลรวมทุกชีท (TSV / CSV):'}
                  {importTab === 'goodCondition' && 'วางข้อความชีท "TR Good Condition (Batch R)" (TSV / CSV):'}
                  {importTab === 'opsaActionPlan' && 'วางข้อความชีท "Action Plan 2027_มาตรการที่ 9" (TSV / CSV):'}
                </label>
                <label className="text-indigo-600 font-semibold cursor-pointer hover:underline flex items-center gap-1">
                  <FileUp className="w-3.5 h-3.5" />
                  <span>เลือกไฟล์ CSV</span>
                  <input
                    type="file"
                    accept=".csv,.tsv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const reader = new FileReader();
                        reader.onload = (evt) => {
                          const content = evt.target?.result as string;
                          if (content) {
                            if (importTab === 'current') setCurrentYearInput(content);
                            else if (importTab === 'year1') setYear1Input(content);
                            else if (importTab === 'year2') setYear2Input(content);
                            else if (importTab === 'goodCondition') setGoodConditionInput(content);
                            else if (importTab === 'opsaActionPlan') setOpsaInput(content);
                            else setPastedText(content);
                          }
                        };
                        reader.readAsText(file);
                      }
                    }}
                  />
                </label>
              </div>

              {importTab === 'current' && (
                <textarea
                  rows={8}
                  value={currentYearInput}
                  onChange={(e) => setCurrentYearInput(e.target.value)}
                  placeholder="วางข้อมูลจากชีท ข้อมูลปีปัจจุบัน ที่นี่ (คอลัมน์ A: PEA หม้อแปลง, คอลัมน์ AG: กฟฟ.)..."
                  className="w-full p-3 text-xs font-mono border border-slate-300 rounded-xl focus:outline-none focus:border-indigo-500 bg-slate-50"
                />
              )}
              {importTab === 'year1' && (
                <textarea
                  rows={8}
                  value={year1Input}
                  onChange={(e) => setYear1Input(e.target.value)}
                  placeholder="วางข้อมูลจากชีท ข้อมูล 1 ปีก่อน ที่นี่ (คอลัมน์ A: PEA หม้อแปลง, % โหลด)..."
                  className="w-full p-3 text-xs font-mono border border-slate-300 rounded-xl focus:outline-none focus:border-indigo-500 bg-slate-50"
                />
              )}
              {importTab === 'year2' && (
                <textarea
                  rows={8}
                  value={year2Input}
                  onChange={(e) => setYear2Input(e.target.value)}
                  placeholder="วางข้อมูลจากชีท ข้อมูล 2 ปีก่อน ที่นี่ (คอลัมน์ A: PEA หม้อแปลง, % โหลด)..."
                  className="w-full p-3 text-xs font-mono border border-slate-300 rounded-xl focus:outline-none focus:border-indigo-500 bg-slate-50"
                />
              )}
              {importTab === 'all' && (
                <textarea
                  rows={8}
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder="วางข้อมูลแบบรวมทุกชีทที่นี่ (ระบบจะอ่านคอลัมน์ A เป็น PEA หม้อแปลง และ AG เป็น 34 กฟฟ.)..."
                  className="w-full p-3 text-xs font-mono border border-slate-300 rounded-xl focus:outline-none focus:border-indigo-500 bg-slate-50"
                />
              )}
              {importTab === 'goodCondition' && (
                <textarea
                  rows={8}
                  value={goodConditionInput}
                  onChange={(e) => setGoodConditionInput(e.target.value)}
                  placeholder="วางข้อมูลจากชีท TR Good Condition (Batch R) ที่นี่ (PEA หม้อแปลง, พิกัด (kVA), เฟส, กฟฟ., Batch, อายุ (ปี), Health, ผลการคัดแยก, ชื่อคลังพัสดุ)..."
                  className="w-full p-3 text-xs font-mono border border-slate-300 rounded-xl focus:outline-none focus:border-teal-500 bg-slate-50"
                />
              )}
              {importTab === 'opsaActionPlan' && (
                <textarea
                  rows={8}
                  value={opsaInput}
                  onChange={(e) => setOpsaInput(e.target.value)}
                  placeholder="วางข้อมูลจากชีท Action Plan 2027_มาตรการที่ 9 ที่นี่ (คอลัมน์ A–AN: PEA หม้อแปลง, LOCATION, kVA, กฟฟ., Load %, Vmin, UB %, WBS, jobStatus, Action Plan 2027, ผลดำเนินการ)..."
                  className="w-full p-3 text-xs font-mono border border-slate-300 rounded-xl focus:outline-none focus:border-amber-500 bg-slate-50"
                />
              )}
            </div>

            {/* Status overview badges */}
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className={`px-2 py-0.5 rounded border ${currentYearInput ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'}`}>
                ชีท ข้อมูลปีปัจจุบัน: {currentYearInput ? '✓ พร้อมประมวลผล' : 'ใช้ชุดข้อมูลหลัก'}
              </span>
              <span className={`px-2 py-0.5 rounded border ${year1Input ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'}`}>
                ชีท ข้อมูล 1 ปีก่อน: {year1Input ? '✓ พร้อมเชื่อมโยง' : 'ค่าตั้งต้น'}
              </span>
              <span className={`px-2 py-0.5 rounded border ${year2Input ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'}`}>
                ชีท ข้อมูล 2 ปีก่อน: {year2Input ? '✓ พร้อมเชื่อมโยง' : 'ค่าตั้งต้น'}
              </span>
            </div>

            {importStatus && (
              <div className={`p-3 rounded-lg text-xs font-medium ${importStatus.includes('สำเร็จ') ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
                {importStatus}
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <span className="text-[11px] text-slate-400">
                * คอลัมน์ A: PEA หม้อแปลง | คอลัมน์ AG: 34 กฟฟ.
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (importTab === 'goodCondition') {
                      const raw = goodConditionInput.trim();
                      if (!raw) {
                        setImportStatus('กรุณาวางข้อมูลหรือเลือกไฟล์ CSV ของชีท "TR Good Condition (Batch R)" ก่อนกดนำเข้า');
                        return;
                      }
                      const parsedGood = parseTRGoodConditionRows(parseCsvRows(raw));
                      if (parsedGood.length > 0) {
                        setTrGoodConditionList(parsedGood);
                        setGoodConditionStatus(`นำเข้าข้อมูลด้วยตนเองสำเร็จ ${parsedGood.length.toLocaleString()} รายการ`);
                        setImportStatus(`นำเข้าสำเร็จ: โหลดข้อมูล TR Good Condition (Batch R) จำนวน ${parsedGood.length.toLocaleString()} รายการเรียบร้อยแล้ว`);
                        setActiveTab('goodCondition');
                        setTimeout(() => {
                          setShowImportModal(false);
                          setImportStatus('');
                        }, 900);
                      } else {
                        setImportStatus('ไม่พบรายการหม้อแปลง กรุณาตรวจสอบหัวตาราง PEA หม้อแปลง, พิกัด (kVA), เฟส, กฟฟ., Batch, อายุ (ปี), Health, ผลการคัดแยก, ชื่อคลังพัสดุ');
                      }
                      return;
                    }
                    if (importTab === 'opsaActionPlan') {
                      const raw = opsaInput.trim();
                      if (!raw) {
                        setImportStatus('กรุณาวางข้อมูลหรือเลือกไฟล์ CSV ของชีท "Action Plan 2027_มาตรการที่ 9" ก่อนกดนำเข้า');
                        return;
                      }
                      const parsedOpsa = parseOpsaActionPlanRows(parseCsvRows(raw));
                      if (parsedOpsa.length > 0) {
                        setOpsaRecords(parsedOpsa);
                        setOpsaStatus(`นำเข้าข้อมูลด้วยตนเองสำเร็จ ${parsedOpsa.length.toLocaleString()} รายการ`);
                        setImportStatus(`นำเข้าสำเร็จ: โหลดข้อมูล Action Plan 2027_มาตรการที่ 9 จำนวน ${parsedOpsa.length.toLocaleString()} รายการเรียบร้อยแล้ว`);
                        setActiveTab('actionPlan2570');
                        setTimeout(() => {
                          setShowImportModal(false);
                          setImportStatus('');
                        }, 900);
                      } else {
                        setImportStatus('ไม่พบรายการแผนปฏิบัติการ 2570 กรุณาตรวจสอบคอลัมน์ AF (Action Plan 2027) และ AK (ผลดำเนินการ)');
                      }
                      return;
                    }
                    const baseContent = currentYearInput.trim() || pastedText.trim();
                    if (!baseContent) {
                      setImportStatus('กรุณาวางข้อมูลชีท "ข้อมูลปีปัจจุบัน" (คอลัมน์ A: PEA หม้อแปลง) ก่อนกดประมวลผล');
                      return;
                    }
                    const ok = processBaseAndHistoricalData(baseContent, year1Input, year2Input);
                    if (ok) {
                      setImportStatus('นำเข้าสำเร็จ: ประมวลผลโดยใช้ PEA หม้อแปลง จากชีท ข้อมูลปีปัจจุบัน (คอลัมน์ A) เป็นข้อมูลตั้งต้น และวิเคราะห์ย้อนกลับ 2 ปี เรียบร้อยแล้ว!');
                      setTimeout(() => {
                        setShowImportModal(false);
                        setImportStatus('');
                      }, 1200);
                    } else {
                      setImportStatus('ไม่สามารถอ่านข้อมูลได้ กรุณาตรวจสอบว่ามีข้อมูลคอลัมน์ A (PEA หม้อแปลง)');
                    }
                  }}
                  className={`px-4 py-2 text-white text-xs font-semibold rounded-lg shadow-sm transition-all cursor-pointer flex items-center gap-2 ${
                    importTab === 'goodCondition'
                      ? 'bg-teal-600 hover:bg-teal-500'
                      : importTab === 'opsaActionPlan'
                        ? 'bg-amber-600 hover:bg-amber-500'
                        : 'bg-indigo-600 hover:bg-indigo-500'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {importTab === 'goodCondition'
                      ? 'นำเข้าข้อมูล TR Good Condition (Batch R)'
                      : importTab === 'opsaActionPlan'
                        ? 'นำเข้าข้อมูล Action Plan 2027_มาตรการที่ 9'
                        : 'ประมวลผลวิเคราะห์ย้อนกลับ 2 ปี'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Alert Notification Center */}
      {showAlertModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-rose-500" />
                <h3 className="text-lg font-bold text-slate-900">การแจ้งเตือนหม้อแปลงเข้าเกณฑ์ Rightsizing</h3>
              </div>
              <button
                onClick={() => setShowAlertModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 max-h-80 overflow-y-auto pr-2">
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900">
                <strong>ตรวจพบหม้อแปลงขนาดพิกัด 100, 160, 250 kVA</strong> ที่มี % โหลดเฉลี่ยต่ำกว่า 30% ติดต่อกัน 3 ปี และเมื่อลดขนาดแล้วมี % โหลดใหม่ &lt; 50% จำนวนทั้งสิ้น <strong>{stats.totalEligible} เครื่อง</strong> ทั่ว 34 กฟฟ.
              </div>
              {stats.eligibleList.slice(0, 5).map(({ tr, evalRes }) => (
                <div key={tr.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
                  <div className="flex justify-between font-bold text-slate-900">
                    <span className="font-mono">{tr.trCode} ({tr.ratedKva} kVA)</span>
                    <span className="text-emerald-600">ลดเป็น {evalRes.recommendedKva} kVA</span>
                  </div>
                  <p className="text-slate-600">{tr.feaOffice}</p>
                  <p className="text-[11px] text-slate-500">โหลด 3 ปีย้อนหลัง: {tr.year1LoadPct != null ? `${format2Decimals(tr.year1LoadPct)}%` : '-'}, {tr.year2LoadPct != null ? `${format2Decimals(tr.year2LoadPct)}%` : '-'}, {format2Decimals(tr.year3LoadPct)}%</p>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                onClick={() => {
                  setShowAlertModal(false);
                  setActiveTab('target');
                }}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg shadow-sm transition-all cursor-pointer"
              >
                ดูรายการทั้งหมด
              </button>
            </div>
          </div>
        </div>
      )}




      {/* Admin Management Console Modal */}
      {showAdminModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-4xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5 text-amber-700" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">ศูนย์จัดการระบบผู้ดูแลระบบ (Admin Console)</h3>
                  <p className="text-xs text-slate-500">ตรวจสอบผู้ดูแลระบบ 3 ท่าน จัดการบัญชีพนักงาน และตั้งค่าการซิงค์ข้อมูลระบบ</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAdminModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Sub-Navigation Tabs */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setAdminModalTab('admins');
                  setAdminActionStatus(null);
                }}
                className={`py-2 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  adminModalTab === 'admins'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>ผู้ดูแลระบบ (3 ท่าน)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdminModalTab('users');
                  setAdminActionStatus(null);
                }}
                className={`py-2 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  adminModalTab === 'users'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>จัดการผู้ใช้งาน ({adminUsersList.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdminModalTab('settings');
                  setAdminActionStatus(null);
                }}
                className={`py-2 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  adminModalTab === 'settings'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Settings className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>ตั้งค่าระบบและชีท</span>
              </button>
            </div>

            {adminActionStatus && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                  adminActionStatus.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {adminActionStatus.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                )}
                <span>{adminActionStatus.text}</span>
              </div>
            )}

            {/* Tab 1: Designated 3 Admins Roster */}
            {adminModalTab === 'admins' && (
              <div className="space-y-3">
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                  ระบบกำหนดสิทธิ์ Admin ถาวรสำหรับพนักงาน 3 ท่านตามรหัสพนักงาน เมื่อลงทะเบียนและเข้าสู่ระบบด้วยรหัสพนักงานและชื่อ-นามสกุลที่ตรงกัน จะได้รับสิทธิ์จัดการระบบทันที
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold whitespace-nowrap">รหัสพนักงาน</th>
                        <th className="py-2.5 px-3 font-semibold">ชื่อ - นามสกุล</th>
                        <th className="py-2.5 px-3 font-semibold">สังกัด กฟฟ.</th>
                        <th className="py-2.5 px-3 font-semibold">อีเมลที่ลงทะเบียน</th>
                        <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">สถานะบัญชี</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {DESIGNATED_ADMINS.map((adm) => {
                        const matched = adminUsersList.find((u) => u.employeeId === adm.employeeId);
                        return (
                          <tr key={adm.employeeId} className="hover:bg-slate-50/70">
                            <td className="py-3 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                              {adm.employeeId}
                            </td>
                            <td className="py-3 px-3 font-semibold text-slate-900">{adm.fullName}</td>
                            <td className="py-3 px-3 text-slate-600">{matched?.feaOffice || '-'}</td>
                            <td className="py-3 px-3 font-mono text-slate-600">{matched?.email || '-'}</td>
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              {matched ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold text-[11px]">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>ลงทะเบียนแล้ว</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200 font-medium text-[11px]">
                                  <span>รอลงทะเบียน</span>
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 2: All Registered Users Management */}
            {adminModalTab === 'users' && (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={adminUserSearch}
                      onChange={(e) => setAdminUserSearch(e.target.value)}
                      placeholder="ค้นหารหัสพนักงาน ชื่อ-นามสกุล กฟฟ. หรืออีเมล..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenAdminModal('users')}
                    disabled={loadingAdminUsers}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingAdminUsers ? 'animate-spin' : ''}`} />
                    <span>รีเฟรชรายชื่อ</span>
                  </button>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
                  {loadingAdminUsers ? (
                    <div className="py-12 text-center text-xs text-slate-500">กำลังโหลดข้อมูลบัญชีพนักงาน...</div>
                  ) : (() => {
                    const q = adminUserSearch.trim().toLowerCase();
                    const filtered = adminUsersList.filter((u) => {
                      if (!q) return true;
                      return (
                        u.employeeId.toLowerCase().includes(q) ||
                        u.fullName.toLowerCase().includes(q) ||
                        u.feaOffice.toLowerCase().includes(q) ||
                        u.email.toLowerCase().includes(q)
                      );
                    });
                    if (filtered.length === 0) {
                      return (
                        <div className="py-12 text-center text-xs text-slate-500">
                          {adminUsersList.length === 0
                            ? 'ยังไม่มีบัญชีพนักงานที่ลงทะเบียนผ่านแบบฟอร์มในระบบ'
                            : 'ไม่พบบัญชีพนักงานที่ตรงกับคำค้นหา'}
                        </div>
                      );
                    }
                    return (
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0 z-10">
                          <tr>
                            <th className="py-2.5 px-3 font-semibold whitespace-nowrap">รหัสพนักงาน</th>
                            <th className="py-2.5 px-3 font-semibold">ชื่อ-นามสกุล</th>
                            <th className="py-2.5 px-3 font-semibold">สังกัด กฟฟ.</th>
                            <th className="py-2.5 px-3 font-semibold whitespace-nowrap">สิทธิ์</th>
                            <th className="py-2.5 px-3 font-semibold">อีเมล</th>
                            <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">จัดการ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filtered.map((emp) => {
                            const isEditing = editingEmpUid === emp.uid;
                            return (
                              <tr key={emp.uid} className="hover:bg-slate-50/80">
                                <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                                  {emp.employeeId || '-'}
                                </td>
                                <td className="py-2.5 px-3 text-slate-800">
                                  {isEditing ? (
                                    <input
                                      type="text"
                                      value={editingEmpName}
                                      onChange={(e) => setEditingEmpName(e.target.value)}
                                      className="w-full px-2 py-1 text-xs border border-amber-300 rounded-md bg-white"
                                    />
                                  ) : (
                                    emp.fullName || '-'
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600">
                                  {isEditing ? (
                                    <select
                                      value={editingEmpOffice}
                                      onChange={(e) => setEditingEmpOffice(e.target.value)}
                                      className="w-full px-2 py-1 text-xs border border-amber-300 rounded-md bg-white"
                                    >
                                      {USER_AFFILIATION_OFFICES.map((off) => (
                                        <option key={off} value={off}>{off}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    emp.feaOffice || '-'
                                  )}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  {emp.role === 'admin' ? (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                                      Admin
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                                      พนักงาน
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 font-mono text-slate-600">{emp.email || '-'}</td>
                                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    {isEditing ? (
                                      <>
                                        <button
                                          type="button"
                                          disabled={savingEmpEdit}
                                          onClick={() => handleSaveEmployeeEdit(emp)}
                                          className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                        >
                                          บันทึก
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setEditingEmpUid(null)}
                                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium cursor-pointer"
                                        >
                                          ยกเลิก
                                        </button>
                                      </>
                                    ) : (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingEmpUid(emp.uid);
                                            setEditingEmpName(emp.fullName);
                                            setEditingEmpOffice(emp.feaOffice || USER_AFFILIATION_OFFICES[0]);
                                          }}
                                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                                          title="แก้ไขข้อมูลพนักงาน"
                                        >
                                          <Pencil className="w-3 h-3" />
                                          <span>แก้ไข</span>
                                        </button>
                                        {emp.email && (
                                          <button
                                            type="button"
                                            onClick={() => handleAdminSendReset(emp.email)}
                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-amber-50 hover:text-amber-800 text-slate-700 border border-slate-200 hover:border-amber-200 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                          >
                                            <Mail className="w-3 h-3" />
                                            <span>รีเซ็ตรหัสผ่าน</span>
                                          </button>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* Tab 3: System Config (Admin Settings) */}
            {adminModalTab === 'settings' && (
              <form onSubmit={handleSaveSystemConfig} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">ชีทหลัก (ปีปัจจุบัน)</label>
                    <input
                      type="text"
                      required
                      value={configBaseTab}
                      onChange={(e) => setConfigBaseTab(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">ชีทข้อมูล 1 ปีก่อน</label>
                    <input
                      type="text"
                      value={configPrior1Tab}
                      onChange={(e) => setConfigPrior1Tab(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">ชีทข้อมูล 2 ปีก่อน</label>
                    <input
                      type="text"
                      value={configPrior2Tab}
                      onChange={(e) => setConfigPrior2Tab(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    ประกาศแจ้งเตือนหน้าแรกสำหรับผู้ใช้งานทุกคน (ปล่อยว่างเพื่อซ่อนประกาศ)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={400}
                    value={configAnnouncement}
                    onChange={(e) => setConfigAnnouncement(e.target.value)}
                    placeholder="เช่น กำหนดส่งแผนปรับลดขนาดหม้อแปลงประจำไตรมาสภายในวันที่..."
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleSyncGoogleSheet(undefined, configBaseTab, configPrior1Tab, configPrior2Tab)}
                    disabled={isSyncing}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>ซิงค์ข้อมูลชีทตามค่านี้ทันที</span>
                  </button>
                  <button
                    type="submit"
                    disabled={savingConfig}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-amber-600 hover:bg-amber-500 text-white shadow-xs cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingConfig ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่าระบบ'}</span>
                  </button>
                </div>
              </form>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] text-slate-500">
              <span>บัญชีที่ลงทะเบียนแล้วในระบบ: {adminUsersList.length} บัญชี</span>
              <button
                type="button"
                onClick={() => setShowAdminModal(false)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Plan Status Inline Toast */}
      {planToast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md">
          <div
            className={`px-4 py-3 rounded-xl shadow-lg border text-xs font-medium flex items-center gap-2.5 ${
              planToast.type === 'success'
                ? 'bg-emerald-900 text-white border-emerald-700'
                : 'bg-rose-900 text-white border-rose-700'
            }`}
          >
            {planToast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
            )}
            <span>{planToast.text}</span>
            <button
              type="button"
              onClick={() => setPlanToast(null)}
              className="ml-1 text-white/70 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <footer className="bg-white border-t border-slate-200 py-4 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 space-y-1">
          <div>© 2026 PEA Transformer Rightsizing System — PI InnoTech</div>
          <div className="text-[11px] text-slate-400">Provincial Electricity Authority</div>
        </div>
      </footer>
    </div>
  );
}
