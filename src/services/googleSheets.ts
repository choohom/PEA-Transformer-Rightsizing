import { TransformerRecord, formatPeaTransformerCode, PEA_OFFICES, getHub13ForOffice, isExcludedLocation as checkExcludedLocation, parsePhaseCurrent } from '../data/mockTransformers';

export const TARGET_SPREADSHEET_ID = '1dKqK6soiSHHnaqemJbr8GCHCv7or4Ro8Htess1g-ovw';

export interface SheetMetadata {
  id: string;
  title: string;
  sheetId: number;
}

export interface SpreadsheetInfo {
  title: string;
  sheets: SheetMetadata[];
}

/**
 * Intelligent matcher for sheet tabs:
 * 1. Base sheet: "ข้อมูลปีปัจจุบัน" (คอลัมน์ A: PEA หม้อแปลง)
 * 2. Retroactive 1 year prior: "ข้อมูล 1 ปีก่อน"
 * 3. Retroactive 2 years prior: "ข้อมูล 2 ปีก่อน"
 */
export function findMatchingSheetTitles(tabTitles: string[]): {
  baseTitle: string;
  prior1Title?: string;
  prior2Title?: string;
  trGoodTitle?: string;
  opsaTitle?: string;
} {
  // 1. Base sheet: ข้อมูลปีปัจจุบัน
  const baseTitle = 
    tabTitles.find(t => /ข้อมูลปีปัจจุบัน/i.test(t)) ||
    tabTitles.find(t => /ข้อมูล.*ปัจจุบัน|ปีปัจจุบัน|current/i.test(t)) ||
    tabTitles[0] || 
    'ข้อมูลปีปัจจุบัน';

  // 2. 1 Year Prior: ข้อมูล 1 ปีก่อน
  const prior1Title = 
    tabTitles.find(t => /ข้อมูล\s*1\s*ปีก่อน/i.test(t)) ||
    tabTitles.find(t => /1\s*ปีก่อน|1.*year|y1/i.test(t) && !/2\s*ปี/.test(t)) ||
    tabTitles.find(t => /ปีก่อนหน้า/i.test(t));

  // 3. 2 Years Prior: ข้อมูล 2 ปีก่อน
  const prior2Title = 
    tabTitles.find(t => /ข้อมูล\s*2\s*ปีก่อน/i.test(t)) ||
    tabTitles.find(t => /2\s*ปีก่อน|2.*year|y2/i.test(t));

  // 4. TR Good Condition (Batch R): หม้อแปลงรื้อถอนสภาพดีจากคลังพัสดุ
  const trGoodTitle =
    tabTitles.find(t => /tr\s*good\s*condition.*batch\s*r/i.test(t)) ||
    tabTitles.find(t => /tr.*good|good.*condition|batch.*r|รื้อถอน|สภาพดี|คลังพัสดุ/i.test(t));

  // 5. Action Plan 2027_มาตรการที่ 9: ติดตามแผนปฏิบัติการ 2570 มาตรการที่ 9 หม้อแปลงระบบจำหน่าย
  const opsaTitle =
    tabTitles.find(t => /^action\s*plan\s*2027[\s_]*มาตรการ(ที่)?\s*9$/i.test(t.trim())) ||
    tabTitles.find(t => /action\s*plan\s*2027.*มาตรการ.*9/i.test(t)) ||
    tabTitles.find(t => /มาตรการ.*9/i.test(t)) ||
    tabTitles.find(t => /^opsa[\s_]*all[\s_]*tr$/i.test(t.trim()));

  return { baseTitle, prior1Title, prior2Title, trGoodTitle, opsaTitle };
}

/**
 * Fetch spreadsheet metadata to get actual tab/sheet names
 */
export async function fetchSpreadsheetInfo(
  spreadsheetId: string, 
  accessToken: string
): Promise<SpreadsheetInfo> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=properties.title,sheets.properties(sheetId,title)`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    }
  });

  if (!res.ok) {
    const errorBody = await res.text();
    throw new Error(`Google Sheets API Error (${res.status}): ${errorBody}`);
  }

  const data = await res.json();
  const sheets: SheetMetadata[] = (data.sheets || []).map((s: any) => ({
    id: String(s.properties?.sheetId || ''),
    title: s.properties?.title || '',
    sheetId: s.properties?.sheetId
  }));

  return {
    title: data.properties?.title || 'PEA Transformer Database',
    sheets
  };
}

/**
 * Fetch 2D values from a sheet tab
 */
export async function fetchSheetValues(
  spreadsheetId: string, 
  sheetTitle: string, 
  accessToken: string
): Promise<string[][]> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(sheetTitle)}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    }
  });

  if (!res.ok) {
    const errorBody = await res.text();
    throw new Error(`Error fetching sheet "${sheetTitle}": ${errorBody}`);
  }

  const data = await res.json();
  return data.values || [];
}

/**
 * Parse rows into TransformerRecord:
 * - Uses Column A as "PEA หม้อแปลง" (Baseline starting dataset)
 * - Uses Column B as "สถานที่ติดตั้ง" (Installation location from sheet ข้อมูลปีปัจจุบัน คอลัมน์ B)
 * - Uses Column AG as "กฟฟ." (PEA Office from sheet ข้อมูลปีปัจจุบัน คอลัมน์ AG)
 * - Analyzes backward 2 years into historical sheets ("ข้อมูล 1 ปีก่อน", "ข้อมูล 2 ปีก่อน")
 */
export function parseSheetDataToTransformers(
  baseRows: string[][],
  prior1Rows?: string[][],
  prior2Rows?: string[][]
): {
  transformers: TransformerRecord[];
  officesFound: string[];
} {
  if (!baseRows || baseRows.length < 2) {
    return { transformers: [], officesFound: [] };
  }

  const header = baseRows[0].map(c => String(c || '').trim());
  
  // Column A is index 0: PEA หม้อแปลง
  const colAIndex = 0;
  
  // Column B is index 1: สถานที่ติดตั้ง (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ B)
  let colLocationIndex = 1;
  const foundLoc = header.findIndex(c => /สถานที่|ติดตั้ง|พิกัดที่ตั้ง|location|site/i.test(c));
  if (foundLoc !== -1 && foundLoc !== 0) {
    // If explicitly named, or use index 1 as default Column B
    colLocationIndex = foundLoc;
  } else if (header.length > 1) {
    colLocationIndex = 1;
  }

  // Column AG is index 32: กฟฟ. (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ AG)
  const COL_AG_INDEX = 32;
  let colOfficeIndex = COL_AG_INDEX;
  if (header.length > COL_AG_INDEX) {
    colOfficeIndex = COL_AG_INDEX;
  } else {
    // If table returned fewer than 33 columns, search for explicit กฟฟ. column
    const foundOffice = header.findIndex(c => /^(กฟฟ\.?|การไฟฟ้า|สังกัด.*กฟฟ)/i.test(c.trim()) || /กฟ/i.test(c));
    if (foundOffice !== -1) {
      colOfficeIndex = foundOffice;
    }
  }

  // Column AJ is index 35: กฟฟ.13 จุดรวมงาน (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ AJ)
  const COL_AJ_INDEX = 35;
  let colHub13Index = COL_AJ_INDEX;
  if (header.length <= COL_AJ_INDEX) {
    const foundHub = header.findIndex(c => /13.*จุดรวม|จุดรวมงาน/i.test(c));
    colHub13Index = foundHub !== -1 ? foundHub : -1;
  }

  // Column E is index 4: ข้อมูลปีปัจจุบัน (%) [ตั้งต้น] (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ E) [v3-saved]
  const COL_E_INDEX = 4;
  let colYCurrent = COL_E_INDEX;
  if (header.length > COL_E_INDEX) {
    colYCurrent = COL_E_INDEX;
  } else {
    const foundYCurrent = header.findIndex(c => /ปัจจุบัน|current|y3|ปี.*3|load.*3|โหลด.*3/i.test(c));
    if (foundYCurrent !== -1) colYCurrent = foundYCurrent;
  }

  // Column D is index 3: พิกัดเดิม (kVA) (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ D)
  const COL_D_INDEX = 3;
  let colKvaIndex = COL_D_INDEX;
  if (header.length > COL_D_INDEX) {
    colKvaIndex = COL_D_INDEX;
  } else {
    const foundKva = header.findIndex((c, idx) => idx !== COL_E_INDEX && /kva|พิกัด|ขนาด/i.test(c));
    if (foundKva !== -1) colKvaIndex = foundKva;
  }

  // Feeder column (avoid Column D: พิกัดเดิม and Column E: โหลดปีปัจจุบัน)
  let colFeederIndex = header.findIndex((c, idx) => idx !== COL_D_INDEX && idx !== COL_E_INDEX && /feeder|ฟีดเดอร์|วงจร/i.test(c));
  if (colFeederIndex === -1) colFeederIndex = header.length > 2 && colKvaIndex !== 2 ? 2 : -1;

  // Phase currents: Column F (index 5) = Ia, Column G (index 6) = Ib, Column H (index 7) = Ic
  const foundIa = header.findIndex(c => /^ia$/i.test(c.trim()));
  const colIaIndex = foundIa !== -1 ? foundIa : (header.length > 5 ? 5 : -1);
  const foundIb = header.findIndex(c => /^ib$/i.test(c.trim()));
  const colIbIndex = foundIb !== -1 ? foundIb : (header.length > 6 ? 6 : -1);
  const foundIc = header.findIndex(c => /^ic$/i.test(c.trim()));
  const colIcIndex = foundIc !== -1 ? foundIc : (header.length > 7 ? 7 : -1);

  const colY1Ago = header.findIndex(c => /1.*ปี|y2|load.*2|โหลด.*2|ปี.*2/i.test(c));
  const colY2Ago = header.findIndex(c => /2.*ปี|y1|load.*1|โหลด.*1|ปี.*1/i.test(c));

  // Build maps from historical sheets: PEA หม้อแปลง => % load
  const extractMap = (rows?: string[][]) => {
    const map = new Map<string, number>();
    if (!rows || rows.length < 2) return map;
    
    // Find header row (either row 0 or row 1)
    let headerRowIdx = 0;
    for (let r = 0; r < Math.min(3, rows.length); r++) {
      const rowStr = rows[r].join(' ');
      if (/pea|หม้อแปลง|รหัส|tr|%|load|โหลด|ลำดับ/i.test(rowStr)) {
        headerRowIdx = r;
        break;
      }
    }

    const h = rows[headerRowIdx].map(c => String(c || '').trim());
    
    // Identify PEA transformer code column in historical sheet
    let codeCol = h.findIndex(c => /pea.*หม้อแปลง|รหัส.*หม้อแปลง|หม้อแปลง|tr.*code/i.test(c));
    if (codeCol === -1) codeCol = 0; // Default to Column A

    // Column E is index 4: ข้อมูล 1 ปีก่อน (%) และ ข้อมูล 2 ปีก่อน (%) ให้ใช้ข้อมูลจากชีท คอลัมน์ E
    const COL_E_INDEX = 4;
    let loadCol = COL_E_INDEX;
    if (h.length <= COL_E_INDEX) {
      loadCol = h.findIndex(c => /%|load|โหลด|peak|สูงสุด/i.test(c));
      if (loadCol === -1) {
        // Find first column in data rows with numbers
        if (rows.length > headerRowIdx + 1) {
          const sampleRow = rows[headerRowIdx + 1];
          for (let colIdx = 1; colIdx < sampleRow.length; colIdx++) {
            const val = Number(String(sampleRow[colIdx] || '').replace(/[^0-9.]/g, ''));
            if (!isNaN(val) && val > 0 && val <= 200) {
              loadCol = colIdx;
              break;
            }
          }
        }
      }
      if (loadCol === -1) loadCol = h.length > 1 ? 1 : 0;
    }

    for (let i = headerRowIdx + 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.length === 0) continue;
      const rawCode = String(row[codeCol] || '').trim();
      if (!rawCode || /pea.*หม้อแปลง|ลำดับ|หัวข้อ|รวม/i.test(rawCode)) continue;
      const fmtCode = formatPeaTransformerCode(rawCode);
      const digitsOnly = rawCode.replace(/\D/g, '');
      
      // ดึง % โหลด จาก คอลัมน์ E (index 4) เป็นอันดับแรก ตามข้อกำหนด
      let val = NaN;
      if (row.length > COL_E_INDEX && row[COL_E_INDEX] !== undefined && String(row[COL_E_INDEX]).trim() !== '') {
        const valStr = String(row[COL_E_INDEX]).replace(/[^0-9.]/g, '');
        const parsed = Number(valStr);
        if (!isNaN(parsed) && valStr.length > 0) {
          val = parsed;
        }
      }
      if (isNaN(val) && loadCol !== -1 && loadCol < row.length && row[loadCol] !== undefined) {
        const valStr = String(row[loadCol]).replace(/[^0-9.]/g, '');
        const parsed = Number(valStr);
        if (!isNaN(parsed) && valStr.length > 0) {
          val = parsed;
        }
      }

      if (!isNaN(val)) {
        map.set(rawCode, val);
        map.set(fmtCode, val);
        if (digitsOnly) map.set(digitsOnly, val);
      }
    }
    return map;
  };

  const prior1Map = extractMap(prior1Rows);
  const prior2Map = extractMap(prior2Rows);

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
  const officesSet = new Set<string>();

  for (let i = 1; i < baseRows.length; i++) {
    const row = baseRows[i];
    if (!row || row.length === 0) continue;

    // Column A: PEA หม้อแปลง (ใส่เลขครบทุกหลัก)
    const rawCode = String(row[colAIndex] || '').trim();
    if (!rawCode || /pea.*หม้อแปลง|ลำดับ|หัวข้อ/i.test(rawCode)) continue;
    const trCode = formatPeaTransformerCode(rawCode);

    // Column B: สถานที่ติดตั้ง (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ B)
    const rawLocation = (colLocationIndex < row.length && row[colLocationIndex] !== undefined) ? String(row[colLocationIndex]).trim() : '';
    const location = rawLocation || (row[1] ? String(row[1]).trim() : `จุดติดตั้งแถวที่ ${i}`);

    // Column AG: กฟฟ. (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ AG)
    let office = '';
    if (row.length > COL_AG_INDEX && row[COL_AG_INDEX] !== undefined && String(row[COL_AG_INDEX]).trim()) {
      office = String(row[COL_AG_INDEX]).trim();
    } else if (colOfficeIndex !== -1 && colOfficeIndex < row.length && row[colOfficeIndex] && String(row[colOfficeIndex]).trim()) {
      office = String(row[colOfficeIndex]).trim();
    }
    if (!office) {
      // Check if any column contains known PEA office
      const foundKnown = row.find(col => PEA_OFFICES.some(po => String(col).includes(po)));
      if (foundKnown) {
        office = String(foundKnown).trim();
      } else {
        office = PEA_OFFICES[i % PEA_OFFICES.length];
      }
    }
    office = office.replace(/^"|"$/g, '').trim();
    if (office) officesSet.add(office);

    // พิกัดเดิม (kVA) (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ D)
    let kvaVal = NaN;
    if (row.length > COL_D_INDEX && row[COL_D_INDEX] !== undefined && String(row[COL_D_INDEX]).trim() !== '') {
      const cleanVal = String(row[COL_D_INDEX]).replace(/[^0-9.]/g, '');
      const parsed = Number(cleanVal);
      if (!isNaN(parsed) && cleanVal.length > 0 && parsed > 0) {
        kvaVal = parsed;
      }
    }
    if (isNaN(kvaVal) && colKvaIndex !== -1 && colKvaIndex < row.length && row[colKvaIndex] !== undefined) {
      const cleanVal = String(row[colKvaIndex]).replace(/[^0-9.]/g, '');
      const parsed = Number(cleanVal);
      if (!isNaN(parsed) && cleanVal.length > 0 && parsed > 0) {
        kvaVal = parsed;
      }
    }
    if (isNaN(kvaVal) || !kvaVal) {
      kvaVal = [100, 160, 250][i % 3];
    }

    // % Load: ปีปัจจุบัน (ข้อมูลตั้งต้น จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ E)
    let yCurrent = NaN;
    if (row.length > COL_E_INDEX && row[COL_E_INDEX] !== undefined && String(row[COL_E_INDEX]).trim() !== '') {
      const cleanVal = String(row[COL_E_INDEX]).replace(/[^0-9.]/g, '');
      const parsed = Number(cleanVal);
      if (!isNaN(parsed) && cleanVal.length > 0) {
        yCurrent = parsed;
      }
    }
    if (isNaN(yCurrent) && colYCurrent !== -1 && colYCurrent < row.length && row[colYCurrent] !== undefined) {
      const cleanVal = String(row[colYCurrent]).replace(/[^0-9.]/g, '');
      const parsed = Number(cleanVal);
      if (!isNaN(parsed) && cleanVal.length > 0) {
        yCurrent = parsed;
      }
    }
    if (isNaN(yCurrent)) {
      yCurrent = 0;
    }

    // % Load: 1 ปีก่อน (วิเคราะห์ย้อนหลัง 1 ปี จากชีท ข้อมูล 1 ปีก่อน)
    let y1: number | null = getHistoricalVal(prior1Map, trCode, rawCode) ?? null;
    if (y1 === null && colY1Ago !== -1 && colY1Ago < row.length && row[colY1Ago] !== undefined && String(row[colY1Ago]).trim() !== '') {
      const fromBaseStr = String(row[colY1Ago]).replace(/[^0-9.]/g, '');
      const fromBase = Number(fromBaseStr);
      if (!isNaN(fromBase) && fromBaseStr.length > 0) y1 = fromBase;
    }

    // % Load: 2 ปีก่อน (วิเคราะห์ย้อนหลัง 2 ปี จากชีท ข้อมูล 2 ปีก่อน)
    let y2: number | null = getHistoricalVal(prior2Map, trCode, rawCode) ?? null;
    if (y2 === null && colY2Ago !== -1 && colY2Ago < row.length && row[colY2Ago] !== undefined && String(row[colY2Ago]).trim() !== '') {
      const fromBaseStr = String(row[colY2Ago]).replace(/[^0-9.]/g, '');
      const fromBase = Number(fromBaseStr);
      if (!isNaN(fromBase) && fromBaseStr.length > 0) y2 = fromBase;
    }

    // Feeder
    const feeder = (colFeederIndex !== -1 && colFeederIndex < row.length && row[colFeederIndex]) ? String(row[colFeederIndex]).trim() : `F-${(i % 5) + 1}`;

    // ไม่เอาหม้อแปลงที่สถานที่ติดตั้ง มีคำว่า จัดสรร, หมู่บ้าน, โครงการ, สถานีอัดประจุ, เช่า, ค่าย หรือ EV เข้ามาคำนวณในระบบนี้
    const isExcludedLocation = checkExcludedLocation(location);
    const isEligible = !isExcludedLocation && (y2 !== null && y1 !== null && y2 < 30 && y1 < 30 && yCurrent < 30 && [100, 160, 250].includes(kvaVal));

    // AH is index 33, AI is index 34
    const lat = row.length > 33 ? Number(row[33]) : undefined;
    const lng = row.length > 34 ? Number(row[34]) : undefined;

    // Column AJ is index 35: กฟฟ.13 จุดรวมงาน
    let hubOffice = '';
    if (row.length > COL_AJ_INDEX && row[COL_AJ_INDEX] !== undefined && String(row[COL_AJ_INDEX]).trim()) {
      hubOffice = String(row[COL_AJ_INDEX]).replace(/^"|"$/g, '').trim();
    } else if (colHub13Index !== -1 && colHub13Index < row.length && row[colHub13Index] !== undefined && String(row[colHub13Index]).trim()) {
      hubOffice = String(row[colHub13Index]).replace(/^"|"$/g, '').trim();
    }
    if (!hubOffice) {
      hubOffice = getHub13ForOffice(office);
    }

    const ia = colIaIndex !== -1 && colIaIndex < row.length ? parsePhaseCurrent(row[colIaIndex]) : null;
    const ib = colIbIndex !== -1 && colIbIndex < row.length ? parsePhaseCurrent(row[colIbIndex]) : null;
    const ic = colIcIndex !== -1 && colIcIndex < row.length ? parsePhaseCurrent(row[colIcIndex]) : null;

    parsedTransformers.push({
      id: `tr_${i}_${Date.now()}`,
      trCode,
      feaOffice: office,
      hubOffice,
      feeder,
      ratedKva: [50, 100, 160, 250, 315, 400, 500].includes(kvaVal) ? kvaVal : (kvaVal > 0 ? kvaVal : 100),
      year1LoadPct: y2, // ข้อมูล 2 ปีก่อน
      year2LoadPct: y1, // ข้อมูล 1 ปีก่อน
      year3LoadPct: yCurrent, // ข้อมูลปีปัจจุบัน
      ia,
      ib,
      ic,
      location: location, // สถานที่ติดตั้ง (จากชีท ข้อมูลปีปัจจุบัน คอลัมน์ B)
      latitude: !isNaN(lat!) ? lat : undefined,
      longitude: !isNaN(lng!) ? lng : undefined,
      installationDate: '2022-01-01',
      status: isEligible ? 'Target Rightsizing' : 'Normal'
    });
  }

  return {
    transformers: parsedTransformers,
    officesFound: Array.from(officesSet)
  };
}

export interface TRGoodConditionRecord {
  id: string;
  trCode: string;
  ratedKva: number | null;
  phase: string;
  feaOffice: string;
  batch: string;
  ageYears: string;
  health: string;
  sortResult: string;
  warehouseName: string;
}

/**
 * Parse rows from "TR Good Condition (Batch R)" sheet into typed records.
 * Uses flexible Thai/English header detection across the first 5 rows with safe positional fallbacks.
 */
export function parseTRGoodConditionRows(rows: string[][]): TRGoodConditionRecord[] {
  if (!rows || rows.length < 2) return [];

  // Locate header row among the first 5 rows
  let headerRowIdx = 0;
  let bestScore = -1;
  const headerKeywords = [
    /pea.*หม้อแปลง|รหัส.*หม้อแปลง|หม้อแปลง|tr\s*code|pea\s*no/i,
    /พิกัด|kva|ขนาด/i,
    /เฟส|phase/i,
    /กฟฟ|การไฟฟ้า|office/i,
    /batch|แบทช์|ชุด/i,
    /อายุ|age/i,
    /health|สุขภาพ|สภาพ|hi\b/i,
    /คัดแยก|ผลการ|result|grade/i,
    /คลัง|warehouse|store|depot/i
  ];

  for (let r = 0; r < Math.min(5, rows.length); r++) {
    const row = rows[r] || [];
    let score = 0;
    for (const cell of row) {
      const text = String(cell || '').trim();
      if (!text) continue;
      if (headerKeywords.some(re => re.test(text))) {
        score++;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      headerRowIdx = r;
    }
  }

  const header = (rows[headerRowIdx] || []).map(c => String(c || '').replace(/\s+/g, ' ').trim());

  const findCol = (patterns: RegExp[], exclude: Set<number>): number => {
    for (const pattern of patterns) {
      const idx = header.findIndex((h, i) => !exclude.has(i) && h && pattern.test(h));
      if (idx !== -1) {
        exclude.add(idx);
        return idx;
      }
    }
    return -1;
  };

  const used = new Set<number>();
  let colCode = findCol([/pea\s*หม้อแปลง/i, /รหัส.*หม้อแปลง|หมายเลข.*หม้อแปลง/i, /หม้อแปลง|tr.*code|pea\s*no/i], used);
  let colKva = findCol([/พิกัด\s*\(?kva\)?/i, /พิกัด|kva|ขนาด/i], used);
  let colPhase = findCol([/เฟส|phase/i], used);
  let colOffice = findCol([/^กฟฟ\.?$/i, /กฟฟ\.?|การไฟฟ้า|สังกัด|office/i], used);
  let colBatch = findCol([/^batch$/i, /batch|แบทช์|ชุด|รุ่น/i], used);
  let colAge = findCol([/อายุ\s*,?\s*\(?ปี\)?/i, /^อายุ$/i, /อายุ|age/i], used);
  let colAgeUnitFallback = -1;
  if (colAge !== -1 && header[colAge + 1] && /^\(?ปี\)?$/i.test(header[colAge + 1]) && !used.has(colAge + 1)) {
    colAgeUnitFallback = colAge + 1;
    used.add(colAgeUnitFallback);
  }
  let colHealth = findCol([/^health$/i, /health|สุขภาพ|สภาพ|\bhi\b/i], used);
  let colResult = findCol([/ผลการคัดแยก/i, /คัดแยก|ผลตรวจ|result|status|grade/i], used);
  let colWarehouse = findCol([/ชื่อคลังพัสดุ/i, /คลังพัสดุ|คลัง|warehouse|store|depot/i], used);

  // Check if there is a leading index column (ลำดับ / ที่ / No.)
  const hasLeadingIndex = header.length > 0 && /^(ลำดับ|ที่|no\.?|#|index)$/i.test(header[0]);
  const baseOffset = hasLeadingIndex ? 1 : 0;

  if (colCode === -1 && header.length > baseOffset) colCode = baseOffset;
  if (colKva === -1 && header.length > baseOffset + 1 && !used.has(baseOffset + 1)) colKva = baseOffset + 1;
  if (colPhase === -1 && header.length > baseOffset + 2 && !used.has(baseOffset + 2)) colPhase = baseOffset + 2;
  if (colOffice === -1 && header.length > baseOffset + 3 && !used.has(baseOffset + 3)) colOffice = baseOffset + 3;
  if (colBatch === -1 && header.length > baseOffset + 4 && !used.has(baseOffset + 4)) colBatch = baseOffset + 4;
  if (colAge === -1 && header.length > baseOffset + 5 && !used.has(baseOffset + 5)) colAge = baseOffset + 5;
  if (colHealth === -1 && header.length > baseOffset + 6 && !used.has(baseOffset + 6)) colHealth = baseOffset + 6;
  if (colResult === -1 && header.length > baseOffset + 7 && !used.has(baseOffset + 7)) colResult = baseOffset + 7;
  if (colWarehouse === -1 && header.length > baseOffset + 8 && !used.has(baseOffset + 8)) colWarehouse = baseOffset + 8;

  const getCell = (row: string[], idx: number): string => {
    if (idx < 0 || idx >= row.length || row[idx] === undefined || row[idx] === null) return '';
    return String(row[idx]).replace(/^"|"$/g, '').trim();
  };

  const results: TRGoodConditionRecord[] = [];
  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;

    const rawCode = getCell(row, colCode);
    const nonEmptyCount = row.filter(c => String(c || '').trim() !== '').length;
    if (nonEmptyCount === 0) continue;
    if (!rawCode) continue;
    if (/^(pea\s*หม้อแปลง|ลำดับ|หัวข้อ|รวม|total|ที่)$/i.test(rawCode)) continue;

    const trCode = formatPeaTransformerCode(rawCode);
    const rawKva = getCell(row, colKva).replace(/[^0-9.]/g, '');
    const parsedKva = rawKva ? Number(rawKva) : NaN;
    const ratedKva = !isNaN(parsedKva) && parsedKva > 0 ? parsedKva : null;

    const phase = getCell(row, colPhase) || '-';
    const feaOffice = getCell(row, colOffice) || '-';
    const batch = getCell(row, colBatch) || '-';
    const primaryAge = getCell(row, colAge);
    const secondaryAge = colAgeUnitFallback !== -1 ? getCell(row, colAgeUnitFallback) : '';
    const ageYears = primaryAge || secondaryAge || '-';
    const health = getCell(row, colHealth) || '-';
    const sortResult = getCell(row, colResult) || '-';
    const warehouseName = getCell(row, colWarehouse) || '-';

    results.push({
      id: `tr_good_${i}_${trCode}`,
      trCode,
      ratedKva,
      phase,
      feaOffice,
      batch,
      ageYears,
      health,
      sortResult,
      warehouseName
    });
  }

  return results;
}

export interface OpsaActionPlanRecord {
  id: string;
  trCode: string; // Col A (idx 0): PEA หม้อแปลง
  location: string; // Col I (idx 8): LOCATION
  ratedKva: number | null; // Col M (idx 12): kva
  office34: string; // Col AG (idx 32): กฟฟ.
  loadPct: number | null; // Col AL (idx 37): Load (%)
  minVoltage: number | null; // Col AM (idx 38): Vmin (V)
  ubPct: number | null; // Col AN (idx 39): UB (%)
  wbs: string; // Col D (idx 3): WBS
  jobStatus: string; // Col J (idx 9): jobStatus
  actionPlan2027: string; // Col AF (idx 31): Action Plan 2027
  resultStatus: string; // Col AK (idx 36): ผลดำเนินการ
  // Grouping helpers from the same sheet
  hub13: string; // Col AH (idx 33): กฟฟ.13 จุดรวมงาน
  officeClass: string; // Col AI (idx 34): ชั้น กฟฟ.
  feeder: string; // Col Z (idx 25): FEEDERID (optional context)
}

const isSheetEmptyOrNA = (val: string): boolean => {
  const trimmed = val.trim();
  return !trimmed || trimmed === '#N/A' || trimmed === '-' || trimmed.toUpperCase() === 'N/A';
};

const parseNullableNumber = (raw: string): number | null => {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return null;
  const num = Number(cleaned);
  return isNaN(num) ? null : Number(num.toFixed(2));
};

/**
 * Parse rows from sheet "Action Plan 2027_มาตรการที่ 9".
 * Column order for display: A, I, M, AG, AL, AM, AN, D, J, AF, AK
 * (plus AH = กฟฟ.13 จุดรวมงาน, AI = ชั้น กฟฟ., Z = FEEDERID).
 */
export function parseOpsaActionPlanRows(rows: string[][]): OpsaActionPlanRecord[] {
  if (!rows || rows.length < 2) return [];

  let headerRowIdx = 0;
  for (let r = 0; r < Math.min(4, rows.length); r++) {
    const joined = (rows[r] || []).join(' ');
    if (/action\s*plan|ผลดำเนินการ|pea.*หม้อแปลง|location|jobstatus/i.test(joined)) {
      headerRowIdx = r;
      break;
    }
  }

  const header = (rows[headerRowIdx] || []).map(c => String(c || '').replace(/\s+/g, ' ').trim());

  const findHeader = (pattern: RegExp, fallbackIdx: number): number => {
    const found = header.findIndex(h => h && pattern.test(h));
    if (found !== -1) return found;
    return header.length > fallbackIdx ? fallbackIdx : -1;
  };

  // Detect "Action Plan 2027_มาตรการที่ 9" layout (has >= 40 cols with Load (%)/Vmin/UB at AL-AN)
  const isNewMeasure9Layout =
    header.length >= 40 ||
    /^location$/i.test(header[8] || '') ||
    /^wbs$/i.test(header[3] || '') ||
    /^load\s*\(%\)$/i.test(header[37] || '');

  const colCode = isNewMeasure9Layout ? 0 : findHeader(/pea.*หม้อแปลง/i, 0);
  const colWbs = isNewMeasure9Layout ? 3 : findHeader(/^wbs$/i, 3);
  const colLoc = isNewMeasure9Layout ? 8 : findHeader(/location|สถานที่ติดตั้ง|สถานที่/i, 8);
  const colJobStatus = isNewMeasure9Layout ? 9 : findHeader(/jobstatus/i, 9);
  const colKva = isNewMeasure9Layout ? 12 : findHeader(/^kva$|^พิกัด$/i, 12);
  const colFeeder = isNewMeasure9Layout ? 25 : findHeader(/feederid|ฟีดเดอร์|feeder/i, 25);
  const colActionPlan = isNewMeasure9Layout ? 31 : findHeader(/action\s*plan/i, 31);
  const colOffice34 = isNewMeasure9Layout ? 32 : findHeader(/^กฟฟ\.?$|34\s*กฟฟ/i, 32);
  const colHub13 = isNewMeasure9Layout ? 33 : findHeader(/13\s*จุดรวมงาน|จุดรวมงาน/i, 33);
  const colOfficeClass = isNewMeasure9Layout ? 34 : findHeader(/ชั้น\s*กฟฟ/i, 34);
  const colResult = isNewMeasure9Layout ? 36 : findHeader(/ผลดำเนินการ/i, 36);
  const colLoad = isNewMeasure9Layout ? 37 : findHeader(/^load\s*\(%\)$|^%\s*โหลด$/i, 37);
  const colMinVolt = isNewMeasure9Layout ? 38 : findHeader(/^vmin|แรงดันต่ำสุด/i, 38);
  const colUb = isNewMeasure9Layout ? 39 : findHeader(/^ub\s*\(%\)$|%\s*ub/i, 39);

  const getCell = (row: string[], idx: number): string => {
    if (idx < 0 || idx >= row.length || row[idx] === undefined || row[idx] === null) return '';
    return String(row[idx]).replace(/^"|"$/g, '').trim();
  };

  const results: OpsaActionPlanRecord[] = [];
  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;

    const rawCode = getCell(row, colCode);
    if (!rawCode || /^(pea\s*หม้อแปลง|ลำดับ|หัวข้อ|รวม)/i.test(rawCode)) continue;

    const actionPlan2027 = getCell(row, colActionPlan);
    if (isSheetEmptyOrNA(actionPlan2027)) continue;

    const trCode = formatPeaTransformerCode(rawCode);
    const office34 = getCell(row, colOffice34) || '-';
    const hub13 = getCell(row, colHub13) || getHub13ForOffice(office34) || '-';
    const officeClass = getCell(row, colOfficeClass) || '-';
    const rawResult = getCell(row, colResult);
    const resultStatus = isSheetEmptyOrNA(rawResult) ? 'ไม่ระบุ' : rawResult;

    results.push({
      id: `ap2027_${i}_${trCode}`,
      trCode,
      location: getCell(row, colLoc) || '-',
      ratedKva: parseNullableNumber(getCell(row, colKva)),
      office34,
      loadPct: parseNullableNumber(getCell(row, colLoad)),
      minVoltage: parseNullableNumber(getCell(row, colMinVolt)),
      ubPct: parseNullableNumber(getCell(row, colUb)),
      wbs: getCell(row, colWbs) || '-',
      jobStatus: getCell(row, colJobStatus) || '-',
      actionPlan2027,
      resultStatus,
      hub13,
      officeClass,
      feeder: getCell(row, colFeeder) || '-'
    });
  }

  return results;
}

