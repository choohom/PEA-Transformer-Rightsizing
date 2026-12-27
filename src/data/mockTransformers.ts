export interface TransformerRecord {
  id: string;
  trCode: string; // PEA หม้อแปลง (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ A เป็นข้อมูลตั้งต้น)
  feaOffice: string; // กฟฟ. (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ AG)
  hubOffice?: string; // กฟฟ.13 จุดรวมงาน (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ AJ)
  feeder: string;
  ratedKva: number; // พิกัดเดิม (kVA) (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ D)
  year1LoadPct: number | null; // โหลด 2 ปีก่อน (%) จากชีท "ข้อมูล 2 ปีก่อน" คอลัมน์ E (วิเคราะห์ย้อนหลัง 2 ปี)
  year2LoadPct: number | null; // โหลด 1 ปีก่อน (%) จากชีท "ข้อมูล 1 ปีก่อน" คอลัมน์ E (วิเคราะห์ย้อนหลัง 1 ปี)
  year3LoadPct: number; // โหลดปีปัจจุบัน (%) จากชีท "ข้อมูลปีปัจจุบัน" คอลัมน์ E (ข้อมูลตั้งต้น)
  ia?: number | null; // กระแสเฟส A (A) จากชีท "ข้อมูลปีปัจจุบัน" คอลัมน์ F
  ib?: number | null; // กระแสเฟส B (A) จากชีท "ข้อมูลปีปัจจุบัน" คอลัมน์ G
  ic?: number | null; // กระแสเฟส C (A) จากชีท "ข้อมูลปีปัจจุบัน" คอลัมน์ H
  location: string; // สถานที่ติดตั้ง (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ B)
  latitude?: number; // จากชีท คอลัมน์ AH
  longitude?: number; // จากชีท คอลัมน์ AI
  installationDate: string;
  status: 'Normal' | 'Target Rightsizing' | 'Pending' | 'Action Planned' | 'In Progress' | 'Completed';
  isGoodConditionWarehouse?: boolean; // หม้อแปลงรื้อถอนสภาพดีจากคลังพัสดุ (TR Good Condition / Batch R) (v3-saved)
}

export type PlanWorkStatus = 'Pending' | 'Action Planned' | 'In Progress' | 'Completed';

export const PLAN_WORK_STATUS_OPTIONS: ReadonlyArray<{ value: PlanWorkStatus; label: string }> = [
  { value: 'Pending', label: 'รอพิจารณา' },
  { value: 'Action Planned', label: 'อนุมัติแผนแล้ว' },
  { value: 'In Progress', label: 'อยู่ระหว่างปรับปรุง' },
  { value: 'Completed', label: 'ปรับปรุงแล้วเสร็จ' }
];

export function getPlanWorkStatusLabel(status: string | undefined): string {
  switch (status) {
    case 'Action Planned':
      return 'อนุมัติแผนแล้ว';
    case 'In Progress':
      return 'อยู่ระหว่างปรับปรุง';
    case 'Completed':
      return 'ปรับปรุงแล้วเสร็จ';
    default:
      return 'รอพิจารณา';
  }
}

export function parsePhaseCurrent(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  const str = String(raw).trim();
  if (!str || str === '-' || str === '--') return null;
  const cleaned = str.replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '-') return null;
  const num = Number(cleaned);
  return !isNaN(num) && num > 0 ? Number(num.toFixed(2)) : null;
}

export function hasAllThreePhaseCurrents(tr: TransformerRecord): boolean {
  return (
    tr.ia !== undefined && tr.ia !== null && !isNaN(tr.ia) && tr.ia > 0 &&
    tr.ib !== undefined && tr.ib !== null && !isNaN(tr.ib) && tr.ib > 0 &&
    tr.ic !== undefined && tr.ic !== null && !isNaN(tr.ic) && tr.ic > 0
  );
}

export const PEA_OFFICES = [
  "กฟจ.ยะลา",
  "กฟส.บันนังสตา",
  "กฟส.รามัน",
  "กฟจ.นราธิวาส",
  "กฟส.ระแงะ",
  "กฟส.รือเสาะ",
  "กฟส.ตากใบ",
  "กฟจ.ปัตตานี",
  "กฟส.โคกโพธิ์",
  "กฟส.หนองจิก",
  "กฟจ.สงขลา",
  "กฟส.สิงหนคร",
  "กฟจ.สตูล",
  "กฟส.ละงู",
  "กฟส.ควนกาหลง",
  "กฟจ.พัทลุง",
  "กฟส.ตะโหมด",
  "กฟส.ควนขนุน",
  "กฟส.ปากพะยูน",
  "กฟส.หาดใหญ่",
  "กฟส.รัตภูมิ",
  "กฟส.นาหม่อม",
  "กฟส.สุไหงโก-ลก",
  "กฟส.เบตง",
  "กฟส.สายบุรี",
  "กฟส.มายอ",
  "กฟส.ระโนด",
  "กฟส.สทิงพระ",
  "กฟส.สะเดา",
  "กฟส.พังลา",
  "กฟส.จะนะ",
  "กฟส.นาทวี",
  "กฟส.สะบ้าย้อย",
  "กฟส.เทพา"
];

export const USER_AFFILIATION_OFFICES = [
  "กฟต.3",
  ...PEA_OFFICES
];

export const OFFICE_TO_HUB_13: Record<string, string> = {
  "กฟจ.ยะลา": "กฟจ.ยะลา",
  "กฟส.บันนังสตา": "กฟจ.ยะลา",
  "กฟส.รามัน": "กฟจ.ยะลา",
  "กฟส.เบตง": "กฟส.เบตง",
  "กฟจ.นราธิวาส": "กฟจ.นราธิวาส",
  "กฟส.ระแงะ": "กฟจ.นราธิวาส",
  "กฟส.รือเสาะ": "กฟจ.นราธิวาส",
  "กฟส.ตากใบ": "กฟจ.นราธิวาส",
  "กฟส.สุไหงโก-ลก": "กฟส.สุไหงโก-ลก",
  "กฟจ.ปัตตานี": "กฟจ.ปัตตานี",
  "กฟส.โคกโพธิ์": "กฟจ.ปัตตานี",
  "กฟส.หนองจิก": "กฟจ.ปัตตานี",
  "กฟส.สายบุรี": "กฟส.สายบุรี",
  "กฟส.มายอ": "กฟส.สายบุรี",
  "กฟจ.สงขลา": "กฟจ.สงขลา",
  "กฟส.สิงหนคร": "กฟจ.สงขลา",
  "กฟส.ระโนด": "กฟจ.สงขลา",
  "กฟส.สทิงพระ": "กฟจ.สงขลา",
  "กฟส.หาดใหญ่": "กฟส.หาดใหญ่",
  "กฟส.รัตภูมิ": "กฟส.หาดใหญ่",
  "กฟส.นาหม่อม": "กฟส.หาดใหญ่",
  "กฟส.สะเดา": "กฟส.สะเดา",
  "กฟส.พังลา": "กฟส.สะเดา",
  "กฟส.จะนะ": "กฟส.จะนะ",
  "กฟส.นาทวี": "กฟส.จะนะ",
  "กฟส.สะบ้าย้อย": "กฟส.จะนะ",
  "กฟส.เทพา": "กฟส.จะนะ",
  "กฟจ.สตูล": "กฟจ.สตูล",
  "กฟส.ละงู": "กฟจ.สตูล",
  "กฟส.ควนกาหลง": "กฟจ.สตูล",
  "กฟจ.พัทลุง": "กฟจ.พัทลุง",
  "กฟส.ควนขนุน": "กฟจ.พัทลุง",
  "กฟส.ตะโหมด": "กฟส.ตะโหมด",
  "กฟส.ปากพะยูน": "กฟส.ตะโหมด"
};

export function getHub13ForOffice(office: string): string {
  const trimmed = (office || '').trim();
  return OFFICE_TO_HUB_13[trimmed] || trimmed;
}

// Format PEA transformer number to ensure all digits are complete (YY-XXXXXX, 6 digits serial)
export function formatPeaTransformerCode(raw: string | number | undefined | null): string {
  if (!raw) return '';
  const str = String(raw).trim();
  
  // Format XX-XXXXXX (2-digit year, hyphen, 6-digit serial - complete 8 digits)
  if (/^\d{2}-\d{6}$/.test(str)) {
    return str;
  }
  
  // Hyphen format with fewer than 6 digits serial: XX-XXXXX -> pad serial to 6 digits
  const dashMatch = str.match(/^(\d{2})-(\d{1,5})$/);
  if (dashMatch) {
    return `${dashMatch[1]}-${dashMatch[2].padStart(6, '0')}`;
  }
  
  // Pure digits: 7 digits (2 digits year + 5 digits serial, e.g. 5001294) -> pad serial to 6 digits: XX-XXXXXX
  if (/^\d{7}$/.test(str)) {
    return `${str.slice(0, 2)}-${str.slice(2).padStart(6, '0')}`;
  }
  
  // Pure digits: 8 digits (2 digits year + 6 digits serial, e.g. 50001294, 63003398) -> XX-XXXXXX
  if (/^\d{8}$/.test(str)) {
    return `${str.slice(0, 2)}-${str.slice(2)}`;
  }

  // Pure digits: 1 to 6 digits serial without year prefix -> pad to 6 digits with default prefix
  if (/^\d{1,6}$/.test(str)) {
    return `50-${str.padStart(6, '0')}`;
  }

  return str;
}

// Generate robust realistic transformer dataset across 34 offices
export function generateInitialTransformers(): TransformerRecord[] {
  const list: TransformerRecord[] = [];
  let idCounter = 1;

  // หม้อแปลงตัวอย่างตามเกณฑ์: PEA หม้อแปลง 56-014418 พิกัดเดิม 100 kVA โหลดปีปัจจุบัน 15.08%
  list.push({
    id: 'tr_sample_56_014418',
    trCode: '56-014418',
    feaOffice: 'กฟจ.สงขลา',
    hubOffice: getHub13ForOffice('กฟจ.สงขลา'),
    feeder: 'F-1 (สงขลา)',
    ratedKva: 100,
    year1LoadPct: 16.5, // โหลด 2 ปีก่อน (%)
    year2LoadPct: 18.2, // โหลด 1 ปีก่อน (%)
    year3LoadPct: 15.08, // โหลดปีปัจจุบัน (%)
    ia: 21.8,
    ib: 20.5,
    ic: 22.9,
    location: 'จุดติดตั้ง ถ.เพชรเกษม หน้า สนง. กฟจ.สงขลา',
    installationDate: '2020-03-15',
    status: 'Target Rightsizing'
  });

  PEA_OFFICES.forEach((office, officeIdx) => {
    // Generate 15-25 transformers per office
    const count = 18;
    for (let i = 1; i <= count; i++) {
      const ratings = [50, 100, 160, 250, 315, 400, 500];
      // Weighted towards 100, 160, 250 for testing
      const ratingWeights = [10, 30, 25, 20, 5, 5, 5];
      let randW = Math.random() * 100;
      let cumulative = 0;
      let ratedKva = 100;
      for (let w = 0; w < ratings.length; w++) {
        cumulative += ratingWeights[w];
        if (randW <= cumulative) {
          ratedKva = ratings[w];
          break;
        }
      }

      // Determine if this one should meet criteria (% load < 30% for 3 consecutive years for 100, 160, 250)
      const isTargetCandidate = [100, 160, 250].includes(ratedKva) && Math.random() < 0.38;

      let y1: number, y2: number, y3: number;
      if (isTargetCandidate) {
        y1 = Number((12 + Math.random() * 16).toFixed(2)); // 12% - 28%
        y2 = Number((10 + Math.random() * 18).toFixed(2)); // 10% - 28%
        y3 = Number((12 + Math.random() * 16).toFixed(2)); // 12% - 28%
      } else {
        // Generate some transformers with load >80% (81% - 94%) for TR Matching
        const isOverloadedCandidate = (i === 3 || i === 9 || i === 12);
        if (isOverloadedCandidate) {
          y1 = Number((65 + Math.random() * 20).toFixed(2));
          y2 = Number((72 + Math.random() * 18).toFixed(2));
          y3 = Number((81 + Math.random() * 13).toFixed(2)); // 81% - 94%
        } else {
          y1 = Number((25 + Math.random() * 45).toFixed(2));
          y2 = Number((28 + Math.random() * 45).toFixed(2));
          y3 = Number((30 + Math.random() * 45).toFixed(2));
        }
      }

      // PEA หม้อแปลง: รูปแบบหมายเลขทรัพย์สินหม้อแปลง PEA ให้ครบทุกหลัก (เช่น 50-001294, 52-004821, 63-003398 รวม 8 หลัก: ปี 2 หลัก - เลขลำดับ 6 หลัก)
      const peaYear = 48 + ((officeIdx * 7 + i) % 18);
      const peaSerial = String(1000 + ((officeIdx * 29 + i * 17) % 89999)).padStart(6, '0');
      const trCode = `${peaYear}-${peaSerial}`;

      // Approximate coordinates around Southern Thailand (Yala, Pattani, Narathiwat, Songkhla, Satun, Phatthalung)
      const baseLat = 6.5 + (officeIdx % 6) * 0.3 + (i * 0.02) % 0.4;
      const baseLng = 100.5 + (officeIdx % 6) * 0.35 + (i * 0.025) % 0.5;
      
      // Estimate realistic 3-phase currents (A) based on kVA and load %
      // Rated 3-phase LV current ~ 1.44 * kVA (at 400V)
      const approxPerPhaseA = ((y3 / 100) * ratedKva * 1.44);
      const isNon3Phase50 = ratedKva === 50 && (i === 9 || i === 15);
      const iaVal = Number((approxPerPhaseA * (0.95 + (i % 3) * 0.05)).toFixed(2));
      const ibVal = isNon3Phase50 && i === 15 ? null : Number((approxPerPhaseA * (0.92 + ((i + 1) % 3) * 0.06)).toFixed(2));
      const icVal = isNon3Phase50 ? null : Number((approxPerPhaseA * (0.94 + ((i + 2) % 3) * 0.05)).toFixed(2));

      list.push({
        id: `tr_${idCounter}`,
        trCode,
        feaOffice: office,
        hubOffice: getHub13ForOffice(office),
        feeder: `F-${(idCounter % 5) + 1} (${office.replace('กฟฟ. ', '')})`,
        ratedKva,
        year1LoadPct: y1,
        year2LoadPct: y2,
        year3LoadPct: y3,
        ia: iaVal,
        ib: ibVal,
        ic: icVal,
        location: (i === 6)
          ? `โครงการเคหะชุมชน ซอย ${(officeIdx % 5) + 1}`
          : (i === 7)
            ? `ที่ดินจัดสรรสินทวี ซอย ${(officeIdx % 5) + 1}`
            : (i === 8
              ? `หมู่บ้านมณฑาทิพย์ ซอย ${(officeIdx % 4) + 1}`
              : (i === 9
                ? `สถานีอัดประจุ ELEXa PEA จุดที่ ${(officeIdx % 3) + 1}`
                : (i === 10
                  ? `EV Charging Station ถ.เพชรเกษม`
                  : `จุดติดตั้ง หมู่ ${(idCounter % 10) + 1} ถ.เพชรเกษม/สายหลัก`))),
        latitude: Number(baseLat.toFixed(6)),
        longitude: Number(baseLng.toFixed(6)),
        installationDate: `20${15 + (idCounter % 7)}-0${(idCounter % 9) + 1}-15`,
        status: (isTargetCandidate && i !== 6 && i !== 7 && i !== 8 && i !== 9 && i !== 10) ? 'Target Rightsizing' : 'Normal'
      });
      idCounter++;
    }
  });

  return list;
}

// Evaluation helper for Rightsizing rules
export interface RightsizingEvaluation {
  isEligible: boolean;
  currentKva: number;
  recommendedKva: number | null;
  newLoadPct: number | null;
  currentLoadKva: number | null;
  calculationStep?: string;
  reason: string;
}

export function getMatchedExcludedLocationTerms(location?: string): string[] {
  if (!location) return [];
  const locUpper = location.toUpperCase();
  const matchedTerms: string[] = [];
  if (location.includes('จัดสรร')) matchedTerms.push('จัดสรร');
  if (location.includes('หมู่บ้าน')) matchedTerms.push('หมู่บ้าน');
  if (location.includes('โครงการ')) matchedTerms.push('โครงการ');
  if (location.includes('สถานีอัดประจุ')) matchedTerms.push('สถานีอัดประจุ');
  if (location.includes('เช่า')) matchedTerms.push('เช่า');
  if (location.includes('ค่าย')) matchedTerms.push('ค่าย');
  if (locUpper.includes('EV')) matchedTerms.push('EV');
  return matchedTerms;
}

export function isExcludedLocation(location?: string): boolean {
  return getMatchedExcludedLocationTerms(location).length > 0;
}

export function evaluateTransformerRightsizing(tr: TransformerRecord, maxNewLoadPct = 50): RightsizingEvaluation {
  // เงื่อนไขยกเว้น: ไม่เอาหม้อแปลงที่สถานที่ติดตั้ง มีคำว่า "จัดสรร", "หมู่บ้าน", "โครงการ", "สถานีอัดประจุ", "เช่า", "ค่าย" หรือ "EV" เข้ามาคำนวณในระบบนี้
  const matchedTerms = getMatchedExcludedLocationTerms(tr.location);
  if (matchedTerms.length > 0) {
    return {
      isEligible: false,
      currentKva: tr.ratedKva,
      recommendedKva: null,
      newLoadPct: null,
      currentLoadKva: null,
      reason: `ไม่นำมาคำนวณในระบบ: สถานที่ติดตั้งมีคำว่า "${matchedTerms.join(' / ')}" (${tr.location}) ได้รับการยกเว้น`
    };
  }

  const targetRatings = [100, 160, 250];
  if (!targetRatings.includes(tr.ratedKva)) {
    return {
      isEligible: false,
      currentKva: tr.ratedKva,
      recommendedKva: null,
      newLoadPct: null,
      currentLoadKva: null,
      reason: `พิกัด ${tr.ratedKva} kVA ไม่อยู่ในเงื่อนไขการพิจารณา (เฉพาะ 100, 160, 250 kVA)`
    };
  }

  // Condition: must have complete 3-year load data and % load < 30% for 3 consecutive years
  if (
    tr.year1LoadPct === undefined ||
    tr.year1LoadPct === null ||
    isNaN(tr.year1LoadPct) ||
    tr.year2LoadPct === undefined ||
    tr.year2LoadPct === null ||
    isNaN(tr.year2LoadPct) ||
    isNaN(tr.year3LoadPct)
  ) {
    return {
      isEligible: false,
      currentKva: tr.ratedKva,
      recommendedKva: null,
      newLoadPct: null,
      currentLoadKva: null,
      reason: `ไม่เข้าเกณฑ์: ไม่มีข้อมูลโหลดย้อนหลังครบ 3 ปี (2 ปีก่อน: ${tr.year1LoadPct != null ? `${tr.year1LoadPct.toFixed(2)}%` : '-'}, 1 ปีก่อน: ${tr.year2LoadPct != null ? `${tr.year2LoadPct.toFixed(2)}%` : '-'}, ปีปัจจุบัน: ${tr.year3LoadPct.toFixed(2)}%)`
    };
  }

  if (tr.year1LoadPct >= 30 || tr.year2LoadPct >= 30 || tr.year3LoadPct >= 30) {
    return {
      isEligible: false,
      currentKva: tr.ratedKva,
      recommendedKva: null,
      newLoadPct: null,
      currentLoadKva: null,
      reason: `ไม่เข้าเกณฑ์: % โหลดบางปี >= 30% (โหลด 2 ปีก่อน: ${tr.year1LoadPct.toFixed(2)}%, โหลด 1 ปีก่อน: ${tr.year2LoadPct.toFixed(2)}%, โหลดปีปัจจุบัน: ${tr.year3LoadPct.toFixed(2)}%)`
    };
  }

  // คำนวณโหลดของปีปัจจุบัน (kVA):
  const currentLoadKva = Number(((tr.year3LoadPct / 100) * tr.ratedKva).toFixed(2));

  let candidateSizes: number[] = [];
  if (tr.ratedKva === 100) {
    candidateSizes = [50];
  } else if (tr.ratedKva === 160) {
    candidateSizes = [50, 100];
  } else if (tr.ratedKva === 250) {
    candidateSizes = [50, 100, 160];
  }

  let bestRecommendedKva: number | null = null;
  let bestNewLoadPct: number | null = null;

  for (const candidate of candidateSizes) {
    const newLoad = (currentLoadKva / candidate) * 100;
    if (newLoad < maxNewLoadPct) {
      bestRecommendedKva = candidate;
      bestNewLoadPct = Number(newLoad.toFixed(2));
      break;
    }
  }

  if (bestRecommendedKva === null || bestNewLoadPct === null) {
    return {
      isEligible: false,
      currentKva: tr.ratedKva,
      recommendedKva: null,
      newLoadPct: null,
      currentLoadKva,
      reason: `โหลด 3 ปีย้อนหลัง < 30% แต่เมื่อคำนวณ % โหลดใหม่จากโหลดปีปัจจุบัน (${tr.year3LoadPct.toFixed(2)}%) แล้วมีค่า >= ${maxNewLoadPct}%`
    };
  }

  const calcExplanation = tr.ratedKva === 100
    ? `(${tr.year3LoadPct.toFixed(2)} ÷ 100) × 100 = ${currentLoadKva.toFixed(2)} kVA จากนั้นนำ (${currentLoadKva.toFixed(2)} ÷ ${bestRecommendedKva}) × 100 = ${bestNewLoadPct.toFixed(2)}% (< 50%)`
    : `(${tr.year3LoadPct.toFixed(2)} ÷ 100) × ${tr.ratedKva} = ${currentLoadKva.toFixed(2)} kVA จากนั้นนำ (${currentLoadKva.toFixed(2)} ÷ ${bestRecommendedKva}) × 100 = ${bestNewLoadPct.toFixed(2)}% (< 50%)`;

  return {
    isEligible: true,
    currentKva: tr.ratedKva,
    recommendedKva: bestRecommendedKva,
    newLoadPct: bestNewLoadPct,
    currentLoadKva,
    calculationStep: calcExplanation,
    reason: `ผ่านเกณฑ์: โหลด 3 ปีย้อนหลัง < 30% ต่อเนื่อง และ % โหลดใหม่เมื่อลดเป็น ${bestRecommendedKva} kVA คำนวณได้ ${bestNewLoadPct.toFixed(2)}% (< 50%) จากโหลดปีปัจจุบัน (${tr.year3LoadPct.toFixed(2)}%)`
  };
}
