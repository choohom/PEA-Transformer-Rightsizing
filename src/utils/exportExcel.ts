import { TransformerRecord, evaluateTransformerRightsizing, getPlanWorkStatusLabel } from '../data/mockTransformers';
import { TRGoodConditionRecord, OpsaActionPlanRecord } from '../services/googleSheets';

// v3-saved: Column E (% โหลด) export layout
export function exportTransformersToExcel(transformers: TransformerRecord[], filename = 'PEA_Transformer_Rightsizing_Report.csv') {
  const headers = [
    'ลำดับ',
    'PEA หม้อแปลง',
    'กฟฟ. (คอลัมน์ AG)',
    'สถานที่ติดตั้ง (คอลัมน์ B)',
    'ฟีดเดอร์ (Feeder)',
    'พิกัดเดิม (kVA) (คอลัมน์ D)',
    'โหลด 2 ปีก่อน (%) (คอลัมน์ E)',
    'โหลด 1 ปีก่อน (%) (คอลัมน์ E)',
    'โหลดปีปัจจุบัน (%) (คอลัมน์ E)',
    'สถานะเกณฑ์ (<30% ทั้ง 3 ปีต่อเนื่อง)',
    'พิกัดแนะนำปรับลด (kVA)',
    '% โหลดใหม่ (< 50%)',
    'สถานะแผนงาน',
    'ผลการวิเคราะห์ Rightsizing'
  ];

  const rows = transformers.map((tr, idx) => {
    const evalRes = evaluateTransformerRightsizing(tr);
    return [
      idx + 1,
      `"${tr.trCode}"`,
      `"${tr.feaOffice}"`,
      `"${tr.location || tr.feaOffice}"`,
      `"${tr.feeder}"`,
      tr.ratedKva,
      tr.year1LoadPct != null ? tr.year1LoadPct.toFixed(2) : '-',
      tr.year2LoadPct != null ? tr.year2LoadPct.toFixed(2) : '-',
      tr.year3LoadPct.toFixed(2),
      `"${evalRes.isEligible ? 'ผ่านเกณฑ์ชี้เป้า' : 'ไม่เข้าเกณฑ์'}"`,
      evalRes.recommendedKva || '-',
      evalRes.newLoadPct !== null ? evalRes.newLoadPct.toFixed(2) : '-',
      `"${getPlanWorkStatusLabel(tr.status)}"`,
      `"${evalRes.reason.replace(/"/g, '""')}"`
    ];
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function exportTRMatchingToExcel(
  matches: any[],
  sourceMode: 'all' | 'rightsizing' | 'goodCondition' = 'all',
  filename = 'TR_Matching_Report.csv',
  matchingStatuses?: Record<string, string>
) {
  const sourceHeaderLabel =
    sourceMode === 'rightsizing'
      ? 'PEA หม้อแปลง ต้นทาง (Rightsizing)'
      : sourceMode === 'goodCondition'
        ? 'PEA หม้อแปลง ต้นทาง (TR Good Condition - Batch R)'
        : 'PEA หม้อแปลง ต้นทาง (Rightsizing / Batch R)';
  const headers = [
    'ลำดับ',
    'อันดับ / ประเภทการจับคู่',
    'กฟฟ.13 จุดรวมงาน (คอลัมน์ AJ)',
    'สังกัด กฟฟ. ปลายทาง',
    'PEA หม้อแปลง ปลายทาง (โหลดเกิน)',
    'พิกัดเดิมปลายทาง (kVA)',
    'โหลดปัจจุบันปลายทาง (%)',
    'กระแสปลายทาง Ia / Ib / Ic (A)',
    '% โหลดใหม่หลังจับคู่',
    'สังกัด กฟฟ. ต้นทาง',
    sourceHeaderLabel,
    'พิกัดต้นทาง (kVA)',
    'โหลดต้นทาง (%) / รายละเอียด Batch R',
    'ระยะห่าง (km)',
    'สถานะแผนงาน'
  ];

  const sanitizeIdPart = (val: string) => val.trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'unknown';

  const rows = matches.map((m, idx) => {
    const hubName = m.hubOffice || m.sourceTr.hubOffice || m.office;
    const isGoodRow = m.sourceType === 'goodCondition' || Boolean(m.sourceTr?.isGoodConditionWarehouse);
    const tierLabel = isGoodRow
      ? m.matchTier === 'neighbor'
        ? 'อันดับรอง (กรณีพิเศษ): TR Good Condition - Batch R (กฟฟ.ใกล้เคียง)'
        : m.matchTier === 'hub13'
          ? 'อันดับรอง: TR Good Condition - Batch R (กฟฟ.13 จุดรวมงาน)'
          : 'อันดับรอง: TR Good Condition - Batch R (กฟฟ. เดียวกัน)'
      : 'อันดับแรก: เข้าเกณฑ์ Rightsizing (กฟฟ. เดียวกัน)';
    const targetPhaseCurrents =
      m.targetTr.ia != null && m.targetTr.ib != null && m.targetTr.ic != null
        ? `${Number(m.targetTr.ia).toFixed(2)} / ${Number(m.targetTr.ib).toFixed(2)} / ${Number(m.targetTr.ic).toFixed(2)}`
        : '-';
    const sourceInfoCell = isGoodRow
      ? `"${[
          m.goodMeta?.batch && m.goodMeta.batch !== '-' ? `Batch ${m.goodMeta.batch}` : '',
          m.goodMeta?.warehouseName && m.goodMeta.warehouseName !== '-' ? m.goodMeta.warehouseName : '',
          m.goodMeta?.health && m.goodMeta.health !== '-' ? `HI: ${m.goodMeta.health}` : ''
        ]
          .filter(Boolean)
          .join(' | ') || '-'}"`
      : m.sourceTr.year3LoadPct.toFixed(2);
    const pairPlanId = `tm_${sanitizeIdPart(m.sourceTr.trCode)}__${sanitizeIdPart(m.targetTr.trCode)}`.slice(0, 120);
    const planLabel = getPlanWorkStatusLabel(matchingStatuses?.[pairPlanId]);
    return [
      idx + 1,
      `"${tierLabel}"`,
      `"${hubName}"`,
      `"${m.targetTr.feaOffice}"`,
      `"${m.targetTr.trCode}"`,
      m.targetTr.ratedKva,
      m.targetTr.year3LoadPct.toFixed(2),
      `"${targetPhaseCurrents}"`,
      m.targetNewLoadPct.toFixed(2),
      `"${m.sourceTr.feaOffice}"`,
      `"${m.sourceTr.trCode}"`,
      m.sourceTr.ratedKva,
      sourceInfoCell,
      m.distanceKm !== null ? m.distanceKm : '-',
      `"${planLabel}"`
    ];
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function exportTRGoodConditionToExcel(
  records: TRGoodConditionRecord[],
  filename = 'TR_Good_Condition_Batch_R.csv'
) {
  const esc = (val: string | number | null | undefined) =>
    `"${String(val ?? '-').replace(/"/g, '""')}"`;

  const headers = [
    'ที่',
    'PEA หม้อแปลง',
    'พิกัด (kVA)',
    'เฟส',
    'กฟฟ.',
    'Batch',
    'อายุ (ปี)',
    'Health',
    'ผลการคัดแยก',
    'ชื่อคลังพัสดุ'
  ];

  const rows = records.map((rec, idx) => [
    idx + 1,
    esc(rec.trCode),
    rec.ratedKva !== null ? rec.ratedKva : '-',
    esc(rec.phase),
    esc(rec.feaOffice),
    esc(rec.batch),
    esc(rec.ageYears),
    esc(rec.health),
    esc(rec.sortResult),
    esc(rec.warehouseName)
  ]);

  const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function exportOpsaActionPlanToExcel(
  records: OpsaActionPlanRecord[],
  filename = 'Action_Plan_2027_Measure_9.csv'
) {
  const esc = (val: string | number | null | undefined) =>
    `"${String(val ?? '-').replace(/"/g, '""')}"`;

  const headers = [
    'ลำดับ',
    'PEA หม้อแปลง (A)',
    'LOCATION (I)',
    'kVA (M)',
    'กฟฟ. (AG)',
    'Load (%) (AL)',
    'Vmin (V) (AM)',
    'UB (%) (AN)',
    'WBS (D)',
    'jobStatus (J)',
    'Action Plan 2027 (AF)',
    'ผลดำเนินการ (AK)'
  ];

  const rows = records.map((rec, idx) => [
    idx + 1,
    esc(rec.trCode),
    esc(rec.location),
    rec.ratedKva !== null ? rec.ratedKva : '-',
    esc(rec.office34),
    rec.loadPct !== null ? rec.loadPct.toFixed(2) : '-',
    rec.minVoltage !== null ? rec.minVoltage.toFixed(2) : '-',
    rec.ubPct !== null ? rec.ubPct.toFixed(2) : '-',
    esc(rec.wbs),
    esc(rec.jobStatus),
    esc(rec.actionPlan2027),
    esc(rec.resultStatus)
  ]);

  const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
