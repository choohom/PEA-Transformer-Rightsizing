import { TransformerRecord, evaluateTransformerRightsizing, getPlanWorkStatusLabel } from '../data/mockTransformers';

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
  sourceMode: 'rightsizing' | 'currentUnder30' = 'rightsizing',
  filename = 'TR_Matching_Report.csv',
  matchingStatuses?: Record<string, string>
) {
  const sourceHeaderLabel =
    sourceMode === 'rightsizing'
      ? 'PEA หม้อแปลง ต้นทาง (Rightsizing)'
      : 'PEA หม้อแปลง ต้นทาง (โหลดปีปัจจุบัน < 30%)';
  const headers = [
    'ลำดับ',
    'ลำดับการจับคู่',
    'กฟฟ.13 จุดรวมงาน (คอลัมน์ AJ)',
    'สังกัด กฟฟ. ต้นทาง',
    sourceHeaderLabel,
    'พิกัดเดิมต้นทาง (kVA)',
    'โหลดปัจจุบันต้นทาง (%)',
    'สังกัด กฟฟ. ปลายทาง',
    'PEA หม้อแปลง ปลายทาง (โหลดเกิน)',
    'พิกัดเดิมปลายทาง (kVA)',
    'โหลดปัจจุบันปลายทาง (%)',
    'กระแสปลายทาง Ia / Ib / Ic (A)',
    '% โหลดใหม่หลังจับคู่',
    'ระยะห่าง (km)',
    'สถานะแผนงาน'
  ];

  const sanitizeIdPart = (val: string) => val.trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'unknown';

  const rows = matches.map((m, idx) => {
    const hubName = m.hubOffice || m.sourceTr.hubOffice || m.office;
    const tierLabel = m.matchTier === 'hub13'
      ? 'อันดับรอง: ภายใน กฟฟ.13 จุดรวมงาน'
      : 'อันดับแรก: ภายใน กฟฟ. เดียวกัน';
    const targetPhaseCurrents =
      m.targetTr.ia != null && m.targetTr.ib != null && m.targetTr.ic != null
        ? `${Number(m.targetTr.ia).toFixed(2)} / ${Number(m.targetTr.ib).toFixed(2)} / ${Number(m.targetTr.ic).toFixed(2)}`
        : '-';
    const pairPlanId = `tm_${sanitizeIdPart(m.sourceTr.trCode)}__${sanitizeIdPart(m.targetTr.trCode)}`.slice(0, 120);
    const planLabel = getPlanWorkStatusLabel(matchingStatuses?.[pairPlanId]);
    return [
      idx + 1,
      `"${tierLabel}"`,
      `"${hubName}"`,
      `"${m.sourceTr.feaOffice}"`,
      `"${m.sourceTr.trCode}"`,
      m.sourceTr.ratedKva,
      m.sourceTr.year3LoadPct.toFixed(2),
      `"${m.targetTr.feaOffice}"`,
      `"${m.targetTr.trCode}"`,
      m.targetTr.ratedKva,
      m.targetTr.year3LoadPct.toFixed(2),
      `"${targetPhaseCurrents}"`,
      m.targetNewLoadPct.toFixed(2),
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
