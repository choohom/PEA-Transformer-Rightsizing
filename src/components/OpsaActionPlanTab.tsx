import React, { useMemo, useState, useEffect } from 'react';
import {
  ClipboardCheck,
  CheckCircle2,
  AlertTriangle,
  Building2,
  Download,
  FileUp,
  Search,
  RefreshCw,
  ExternalLink,
  ListChecks,
  Layers
} from 'lucide-react';
import { OpsaActionPlanRecord } from '../services/googleSheets';
import { exportOpsaActionPlanToExcel } from '../utils/exportExcel';

interface OpsaActionPlanTabProps {
  records: OpsaActionPlanRecord[];
  statusText: string;
  isSyncing: boolean;
  onSync: () => void;
  onOpenImport: () => void;
  onLocateTransformer: (trCode: string, officeName: string) => void;
}

type ViewMode = 'list' | 'hub13' | 'office34';

const ITEMS_PER_PAGE = 50;

const isResolvedStatus = (status: string): boolean => status.trim() === 'แก้ปัญหาแล้ว';

const isUnresolvedStatus = (status: string): boolean => status.trim() === 'ยังพบปัญหา';

const getMeasureBadgeClass = (plan: string): string => {
  if (/^9\.1\b/.test(plan)) return 'bg-rose-50 text-rose-700 border-rose-200';
  if (/^9\.2\b/.test(plan)) return 'bg-orange-50 text-orange-700 border-orange-200';
  if (/^9\.3\b/.test(plan)) return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  if (/^9\.4\b/.test(plan)) return 'bg-sky-50 text-sky-700 border-sky-200';
  return 'bg-slate-50 text-slate-700 border-slate-200';
};

const getMeasureAccentClass = (plan: string): { bar: string; activeBorder: string; text: string } => {
  if (/^9\.1\b/.test(plan)) return { bar: 'bg-rose-500', activeBorder: 'border-rose-500 ring-2 ring-rose-100', text: 'text-rose-700' };
  if (/^9\.2\b/.test(plan)) return { bar: 'bg-orange-500', activeBorder: 'border-orange-500 ring-2 ring-orange-100', text: 'text-orange-700' };
  if (/^9\.3\b/.test(plan)) return { bar: 'bg-indigo-500', activeBorder: 'border-indigo-500 ring-2 ring-indigo-100', text: 'text-indigo-700' };
  if (/^9\.4\b/.test(plan)) return { bar: 'bg-sky-500', activeBorder: 'border-sky-500 ring-2 ring-sky-100', text: 'text-sky-700' };
  return { bar: 'bg-slate-500', activeBorder: 'border-slate-500 ring-2 ring-slate-100', text: 'text-slate-700' };
};

const fmtNum = (val: number | null): string => {
  if (val === null || val === undefined || isNaN(val)) return '-';
  return val.toFixed(2);
};

export const OpsaActionPlanTab: React.FC<OpsaActionPlanTabProps> = ({
  records,
  isSyncing,
  onSync,
  onOpenImport,
  onLocateTransformer
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [planFilter, setPlanFilter] = useState<string>('all');
  const [resultFilter, setResultFilter] = useState<string>('all');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [hubFilter, setHubFilter] = useState<string>('all');
  const [officeFilter, setOfficeFilter] = useState<string>('all');
  const [page, setPage] = useState<number>(1);

  const planOptions = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => { if (r.actionPlan2027) set.add(r.actionPlan2027); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [records]);

  const resultOptions = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => { if (r.resultStatus) set.add(r.resultStatus); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [records]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => { if (r.officeClass && r.officeClass !== '-') set.add(r.officeClass); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [records]);

  const hubOptions = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => {
      if (classFilter !== 'all' && r.officeClass !== classFilter) return;
      if (r.hub13 && r.hub13 !== '-') set.add(r.hub13);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [records, classFilter]);

  const officeOptions = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => {
      if (classFilter !== 'all' && r.officeClass !== classFilter) return;
      if (hubFilter !== 'all' && r.hub13 !== hubFilter) return;
      if (r.office34 && r.office34 !== '-') set.add(r.office34);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [records, classFilter, hubFilter]);

  useEffect(() => {
    if (hubFilter !== 'all' && !hubOptions.includes(hubFilter)) setHubFilter('all');
  }, [hubFilter, hubOptions]);

  useEffect(() => {
    if (officeFilter !== 'all' && !officeOptions.includes(officeFilter)) setOfficeFilter('all');
  }, [officeFilter, officeOptions]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [searchQuery, planFilter, resultFilter, classFilter, hubFilter, officeFilter, viewMode]);

  // Filter without planFilter first so measure cards keep displaying sibling totals within current scope
  const scopedRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter(r => {
      if (classFilter !== 'all' && r.officeClass !== classFilter) return false;
      if (hubFilter !== 'all' && r.hub13 !== hubFilter) return false;
      if (officeFilter !== 'all' && r.office34 !== officeFilter) return false;
      if (q) {
        const hit =
          r.trCode.toLowerCase().includes(q) ||
          r.location.toLowerCase().includes(q) ||
          r.feeder.toLowerCase().includes(q) ||
          r.office34.toLowerCase().includes(q) ||
          r.hub13.toLowerCase().includes(q) ||
          r.wbs.toLowerCase().includes(q) ||
          r.jobStatus.toLowerCase().includes(q) ||
          r.actionPlan2027.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [records, classFilter, hubFilter, officeFilter, searchQuery]);

  const filteredRecords = useMemo(() => {
    return scopedRecords.filter(r => {
      if (planFilter !== 'all' && r.actionPlan2027 !== planFilter) return false;
      if (resultFilter !== 'all' && r.resultStatus !== resultFilter) return false;
      return true;
    });
  }, [scopedRecords, planFilter, resultFilter]);

  const summary = useMemo(() => {
    const total = filteredRecords.length;
    const resolved = filteredRecords.filter(r => isResolvedStatus(r.resultStatus)).length;
    const unresolved = filteredRecords.filter(r => isUnresolvedStatus(r.resultStatus)).length;
    const pct = total > 0 ? (resolved / total) * 100 : 0;
    const officeSet = new Set<string>();
    const hubSet = new Set<string>();
    filteredRecords.forEach(r => {
      if (r.office34 && r.office34 !== '-') officeSet.add(r.office34);
      if (r.hub13 && r.hub13 !== '-') hubSet.add(r.hub13);
    });
    return { total, resolved, unresolved, pct, offices: officeSet.size, hubs: hubSet.size };
  }, [filteredRecords]);

  const measureStats = useMemo(() => {
    const map = new Map<string, { plan: string; total: number; resolved: number; unresolved: number }>();
    planOptions.forEach(p => map.set(p, { plan: p, total: 0, resolved: 0, unresolved: 0 }));
    scopedRecords.forEach(r => {
      const entry = map.get(r.actionPlan2027) || { plan: r.actionPlan2027, total: 0, resolved: 0, unresolved: 0 };
      entry.total += 1;
      if (isResolvedStatus(r.resultStatus)) entry.resolved += 1;
      else if (isUnresolvedStatus(r.resultStatus)) entry.unresolved += 1;
      map.set(r.actionPlan2027, entry);
    });
    return Array.from(map.values());
  }, [scopedRecords, planOptions]);

  const groupRows = useMemo(() => {
    const keyField = viewMode === 'hub13' ? 'hub13' : 'office34';
    const map = new Map<string, {
      name: string;
      hubName: string;
      officeClass: string;
      total: number;
      resolved: number;
      unresolved: number;
      m91: number;
      m92: number;
      m93: number;
      m94: number;
    }>();

    filteredRecords.forEach(r => {
      const name = r[keyField] || '-';
      let entry = map.get(name);
      if (!entry) {
        entry = {
          name,
          hubName: r.hub13 || '-',
          officeClass: r.officeClass || '-',
          total: 0,
          resolved: 0,
          unresolved: 0,
          m91: 0,
          m92: 0,
          m93: 0,
          m94: 0
        };
        map.set(name, entry);
      }
      entry.total += 1;
      if (isResolvedStatus(r.resultStatus)) entry.resolved += 1;
      else if (isUnresolvedStatus(r.resultStatus)) entry.unresolved += 1;
      if (/^9\.1\b/.test(r.actionPlan2027)) entry.m91 += 1;
      else if (/^9\.2\b/.test(r.actionPlan2027)) entry.m92 += 1;
      else if (/^9\.3\b/.test(r.actionPlan2027)) entry.m93 += 1;
      else if (/^9\.4\b/.test(r.actionPlan2027)) entry.m94 += 1;
    });

    return Array.from(map.values()).sort((a, b) => {
      if (b.unresolved !== a.unresolved) return b.unresolved - a.unresolved;
      return b.total - a.total;
    });
  }, [filteredRecords, viewMode]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / ITEMS_PER_PAGE));
  const paginatedRecords = useMemo(() => {
    const start = (page - 1) * ITEMS_PER_PAGE;
    return filteredRecords.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredRecords, page]);

  const hasActiveFilter =
    Boolean(searchQuery) ||
    planFilter !== 'all' ||
    resultFilter !== 'all' ||
    classFilter !== 'all' ||
    hubFilter !== 'all' ||
    officeFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setPlanFilter('all');
    setResultFilter('all');
    setClassFilter('all');
    setHubFilter('all');
    setOfficeFilter('all');
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-amber-600" />
              <span>ติดตามแผนปฏิบัติการ 2570 — มาตรการที่ 9 หม้อแปลงระบบจำหน่าย</span>
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onSync}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>ซิงค์ข้อมูล</span>
          </button>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold transition-colors cursor-pointer"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>นำเข้าชีท</span>
          </button>
          <button
            type="button"
            onClick={() => exportOpsaActionPlanToExcel(filteredRecords)}
            disabled={filteredRecords.length === 0}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>ส่งออกข้อมูล (Excel)</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">เป้าหมายทั้งหมด</span>
            <ListChecks className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2 font-mono tabular-nums">
            {summary.total.toLocaleString()} <span className="text-xs font-normal text-slate-500 font-sans">เครื่อง</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            ครอบคลุม {summary.offices.toLocaleString()} กฟฟ. • {summary.hubs.toLocaleString()} จุดรวมงาน
          </p>
        </div>

        <div className="bg-white rounded-xl p-5 border border-emerald-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-700 uppercase tracking-wider">แก้ปัญหาแล้ว</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-600 mt-2 font-mono tabular-nums">
            {summary.resolved.toLocaleString()} <span className="text-xs font-normal text-slate-500 font-sans">เครื่อง</span>
          </div>
          <p className="text-[11px] text-emerald-700 font-medium mt-1">
            คิดเป็น {summary.pct.toFixed(2)}% ของเป้าหมาย
          </p>
        </div>

        <div className="bg-white rounded-xl p-5 border border-rose-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-700 uppercase tracking-wider">ยังพบปัญหา</span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-bold text-rose-600 mt-2 font-mono tabular-nums">
            {summary.unresolved.toLocaleString()} <span className="text-xs font-normal text-slate-500 font-sans">เครื่อง</span>
          </div>
          <p className="text-[11px] text-rose-600 font-medium mt-1">
            คงเหลือต้องดำเนินการ {summary.total > 0 ? ((summary.unresolved / summary.total) * 100).toFixed(2) : '0.00'}%
          </p>
        </div>

        <div className="bg-white rounded-xl p-5 border border-indigo-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-indigo-700 uppercase tracking-wider">ความก้าวหน้าภาพรวม</span>
            <Building2 className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-indigo-700 mt-2 font-mono tabular-nums">
            {summary.pct.toFixed(1)}%
          </div>
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden mt-2">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${Math.min(100, summary.pct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Measure Breakdown Cards (9.1 - 9.4) */}
      {measureStats.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {measureStats.map(m => {
            const accent = getMeasureAccentClass(m.plan);
            const pct = m.total > 0 ? (m.resolved / m.total) * 100 : 0;
            const isSelected = planFilter === m.plan;
            return (
              <button
                key={m.plan}
                type="button"
                onClick={() => setPlanFilter(isSelected ? 'all' : m.plan)}
                className={`text-left bg-white rounded-xl p-4 border shadow-xs transition-all cursor-pointer hover:shadow-sm ${
                  isSelected ? accent.activeBorder : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className={`text-xs font-bold leading-tight ${accent.text}`}>{m.plan}</span>
                  <span className="text-xs font-mono font-bold text-slate-900 shrink-0">{m.total.toLocaleString()}</span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2.5">
                  <div
                    className={`h-full ${accent.bar} transition-all duration-300`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between mt-2 text-[11px] font-medium">
                  <span className="text-emerald-700">แก้แล้ว {m.resolved.toLocaleString()}</span>
                  <span className="text-rose-600">ค้าง {m.unresolved.toLocaleString()}</span>
                  <span className="font-mono text-slate-600">{pct.toFixed(1)}%</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Filter & View Switcher Bar */}
      <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex bg-slate-100 p-1 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer ${
                viewMode === 'list' ? 'bg-slate-800 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              รายการหม้อแปลง ({filteredRecords.length.toLocaleString()})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('hub13')}
              className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer ${
                viewMode === 'hub13' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              สรุปราย 13 จุดรวมงาน
            </button>
            <button
              type="button"
              onClick={() => setViewMode('office34')}
              className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer ${
                viewMode === 'office34' ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              สรุปราย 34 กฟฟ.
            </button>
          </div>

          <button
            type="button"
            onClick={resetFilters}
            disabled={!hasActiveFilter}
            className="h-8 px-3.5 rounded-lg border border-rose-200 bg-rose-50/70 text-rose-600 hover:bg-rose-100 disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed text-xs font-semibold transition-colors cursor-pointer"
          >
            ล้างตัวกรองทั้งหมด
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-3 border-t border-slate-100 items-end">
          <div className="lg:col-span-3 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-500">ค้นหาหม้อแปลง / สถานที่</label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="PEA หม้อแปลง, สถานที่, ฟีดเดอร์..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full h-9 pl-9 pr-3 text-xs border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="lg:col-span-2 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-500">Action Plan 2027</label>
            <select
              value={planFilter}
              onChange={e => setPlanFilter(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-amber-500"
            >
              <option value="all">ทุกมาตรการย่อย</option>
              {planOptions.map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-500">ผลดำเนินการ</label>
            <select
              value={resultFilter}
              onChange={e => setResultFilter(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-amber-500"
            >
              <option value="all">ทุกสถานะ</option>
              {resultOptions.map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-1 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-500">ชั้น กฟฟ.</label>
            <select
              value={classFilter}
              onChange={e => setClassFilter(e.target.value)}
              className="w-full h-9 px-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-amber-500"
            >
              <option value="all">ทุกชั้น</option>
              {classOptions.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-500">กฟฟ.13 จุดรวมงาน</label>
            <select
              value={hubFilter}
              onChange={e => {
                setHubFilter(e.target.value);
                setOfficeFilter('all');
              }}
              className="w-full h-9 px-2.5 text-xs border border-indigo-200 rounded-lg bg-indigo-50/40 text-indigo-900 font-semibold focus:outline-none focus:border-indigo-500"
            >
              <option value="all">ทุกจุดรวมงาน</option>
              {hubOptions.map(h => (
                <option key={h} value={h}>{h}</option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-500">กฟฟ.</label>
            <select
              value={officeFilter}
              onChange={e => setOfficeFilter(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-amber-500"
            >
              <option value="all">ทุก กฟฟ.</option>
              {officeOptions.map(o => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Content Area */}
      {records.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3 shadow-xs">
          <Layers className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="text-sm font-semibold text-slate-700">ยังไม่มีข้อมูลจากชีท &ldquo;Action Plan 2027_มาตรการที่ 9&rdquo;</div>
          <p className="text-xs text-slate-500">กดซิงค์ข้อมูลจาก Google Sheets หรือวางข้อมูล CSV/TSV ด้วยตนเอง</p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={onSync}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              ซิงค์ข้อมูลทันที
            </button>
            <button
              type="button"
              onClick={onOpenImport}
              className="px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold rounded-lg cursor-pointer"
            >
              นำเข้า CSV / TSV
            </button>
          </div>
        </div>
      ) : viewMode === 'list' ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold tracking-wider border-b border-slate-200">
                  <th className="py-2.5 px-2 text-center w-10">ที่</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">PEA หม้อแปลง</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">LOCATION</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">kVA</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">กฟฟ.</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">Load (%)</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">Vmin (V)</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">UB (%)</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">WBS</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">jobStatus</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Action Plan 2027</th>
                  <th className="py-2.5 px-2.5 text-center whitespace-nowrap">ผลดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paginatedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-10 text-center text-slate-500">
                      ไม่พบรายการตามตัวกรองที่เลือก
                    </td>
                  </tr>
                ) : (
                  paginatedRecords.map((rec, idx) => {
                    const resolved = isResolvedStatus(rec.resultStatus);
                    const unresolved = isUnresolvedStatus(rec.resultStatus);
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2.5 px-2 text-center font-mono text-slate-500">
                          {(page - 1) * ITEMS_PER_PAGE + idx + 1}
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap font-mono font-bold">
                          <button
                            type="button"
                            onClick={() => onLocateTransformer(rec.trCode, rec.office34)}
                            className="inline-flex items-center gap-1 text-slate-900 hover:text-emerald-700 hover:underline cursor-pointer"
                            title="กดเพื่อดูตำแหน่งหม้อแปลงบนแผนที่"
                          >
                            <span>{rec.trCode}</span>
                            <ExternalLink className="w-3 h-3 text-slate-400" />
                          </button>
                        </td>
                        <td className="py-2.5 px-2.5 max-w-[260px]">
                          <div className="text-slate-800 truncate" title={rec.location}>{rec.location}</div>
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono font-bold text-indigo-700 whitespace-nowrap">
                          {rec.ratedKva !== null ? rec.ratedKva : '-'}
                        </td>
                        <td className="py-2.5 px-2.5 text-slate-800 font-medium whitespace-nowrap">
                          {rec.office34}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono whitespace-nowrap">
                          <span className={rec.loadPct !== null && rec.loadPct > 100 ? 'text-rose-700 font-bold' : rec.loadPct !== null && rec.loadPct > 80 ? 'text-orange-700 font-bold' : 'text-slate-800'}>
                            {fmtNum(rec.loadPct)}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono whitespace-nowrap">
                          <span className={rec.minVoltage !== null && rec.minVoltage < 200 ? 'text-rose-700 font-bold' : 'text-slate-800'}>
                            {fmtNum(rec.minVoltage)}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono whitespace-nowrap">
                          <span className={rec.ubPct !== null && rec.ubPct > 50 ? 'text-indigo-700 font-bold' : 'text-slate-800'}>
                            {fmtNum(rec.ubPct)}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-slate-700 whitespace-nowrap">
                          {rec.wbs}
                        </td>
                        <td className="py-2.5 px-2 text-center text-slate-700 whitespace-nowrap">
                          {rec.jobStatus}
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <span className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${getMeasureBadgeClass(rec.actionPlan2027)}`}>
                            {rec.actionPlan2027}
                          </span>
                        </td>
                        <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${
                              resolved
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : unresolved
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {resolved && <CheckCircle2 className="w-3 h-3" />}
                            {unresolved && <AlertTriangle className="w-3 h-3" />}
                            <span>{rec.resultStatus}</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filteredRecords.length > 0 && (
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">
                แสดงรายการที่ {((page - 1) * ITEMS_PER_PAGE) + 1}–{Math.min(page * ITEMS_PER_PAGE, filteredRecords.length)} จากทั้งหมด {filteredRecords.length.toLocaleString()} รายการ
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                >
                  ก่อนหน้า
                </button>
                <span className="px-3 py-1.5 font-medium text-slate-700">
                  หน้า {page} จาก {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                >
                  ถัดไป
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold tracking-wider border-b border-slate-200">
                  <th className="py-2.5 px-2 text-center w-10">ที่</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    {viewMode === 'hub13' ? 'กฟฟ.13 จุดรวมงาน' : '34 กฟฟ.'}
                  </th>
                  {viewMode === 'office34' && (
                    <>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">จุดรวมงาน</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">ชั้น กฟฟ.</th>
                    </>
                  )}
                  <th className="py-2.5 px-2 text-center whitespace-nowrap text-rose-700">9.1</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap text-orange-700">9.2</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap text-indigo-700">9.3</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap text-sky-700">9.4</th>
                  <th className="py-2.5 px-2.5 text-center whitespace-nowrap">เป้าหมายรวม</th>
                  <th className="py-2.5 px-2.5 text-center whitespace-nowrap text-emerald-700">แก้ปัญหาแล้ว</th>
                  <th className="py-2.5 px-2.5 text-center whitespace-nowrap text-rose-700">ยังพบปัญหา</th>
                  <th className="py-2.5 px-3 whitespace-nowrap min-w-[160px]">ความก้าวหน้า (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {groupRows.length === 0 ? (
                  <tr>
                    <td colSpan={viewMode === 'office34' ? 12 : 10} className="py-10 text-center text-slate-500">
                      ไม่พบข้อมูลตามตัวกรองที่เลือก
                    </td>
                  </tr>
                ) : (
                  groupRows.map((row, idx) => {
                    const pct = row.total > 0 ? (row.resolved / row.total) * 100 : 0;
                    return (
                      <tr
                        key={row.name}
                        onClick={() => {
                          if (viewMode === 'hub13') {
                            setHubFilter(row.name);
                            setOfficeFilter('all');
                          } else {
                            setOfficeFilter(row.name);
                          }
                          setViewMode('list');
                        }}
                        className="hover:bg-amber-50/40 transition-colors cursor-pointer"
                        title="กดเพื่อดูรายการหม้อแปลงทั้งหมดของหน่วยงานนี้"
                      >
                        <td className="py-2.5 px-2 text-center font-mono text-slate-500">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">{row.name}</td>
                        {viewMode === 'office34' && (
                          <>
                            <td className="py-2.5 px-2.5 text-indigo-700 whitespace-nowrap">{row.hubName}</td>
                            <td className="py-2.5 px-2 text-center whitespace-nowrap">
                              <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold">
                                {row.officeClass}
                              </span>
                            </td>
                          </>
                        )}
                        <td className="py-2.5 px-2 text-center font-mono text-rose-700">{row.m91 || '-'}</td>
                        <td className="py-2.5 px-2 text-center font-mono text-orange-700">{row.m92 || '-'}</td>
                        <td className="py-2.5 px-2 text-center font-mono text-indigo-700">{row.m93 || '-'}</td>
                        <td className="py-2.5 px-2 text-center font-mono text-sky-700">{row.m94 || '-'}</td>
                        <td className="py-2.5 px-2.5 text-center font-mono font-bold text-slate-900">{row.total.toLocaleString()}</td>
                        <td className="py-2.5 px-2.5 text-center font-mono font-bold text-emerald-700">{row.resolved.toLocaleString()}</td>
                        <td className="py-2.5 px-2.5 text-center font-mono font-bold text-rose-600">{row.unresolved.toLocaleString()}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-emerald-500 transition-all"
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                            <span className="font-mono text-[11px] font-bold text-slate-700 w-12 text-right">
                              {pct.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
