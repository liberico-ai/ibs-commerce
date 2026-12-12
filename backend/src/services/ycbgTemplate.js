'use strict';
/**
 * ycbgTemplate.js — Template "Yêu cầu báo giá" (YCBG) định dạng mới.
 *
 * Nguồn format: file mẫu I090_G10_YCBG_Bu-long_2026-11-06_R2-DRAFT.xlsx (sheet "BG", cột A–O).
 *
 * Quy ước "bỏ các dòng đầu" của file mẫu: 11 dòng đầu (A1–A11: logo/tên/TK/địa chỉ/liên hệ NCC dạng
 * «…», tiêu đề "BẢNG BÁO GIÁ", Số/Ngày, Kính gửi, địa chỉ IBS, 2 câu chào) KHÔNG đưa vào template —
 * thay bằng khối đầu do hệ thống sinh (IBSHI + thông tin RFQ). Template lấy từ dòng 12 của mẫu trở đi:
 * dải tiêu đề nhóm cột → tiêu đề cột → bảng hàng → Cộng tiền hàng/VAT/Tổng cộng → Ghi chú →
 * Điều kiện giao hàng → lời kết → khối xác nhận của NCC.
 *
 * Khi ĐỌC báo giá NCC gửi lại (parseYcbgSheet), mọi dòng từ đầu sheet tới dòng tiêu đề cột
 * ("Mã vật tư/ Item code" … "Đơn giá/ Unit price") đều bị bỏ qua; dữ liệu bắt đầu ở dòng ngay sau.
 *
 * Module thuần (không đụng DB) để test được; controller chỉ truyền dữ liệu vào.
 */

const FONT = 'Times New Roman';
const YELLOW = 'FFFFF7E0'; // ô NCC phải điền (đúng màu file mẫu)
const THIN = { style: 'thin', color: { argb: 'FF000000' } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

const SHEET_NAME = 'BG';
const LAST_COL = 15; // O

// Độ rộng cột A..O — đúng file mẫu
const COL_WIDTHS = [
  14.15, 15.49, 21.56, 12.13, 10.78, 10.11, 13.47, 16.17, 10.11, 10.11, 6.74, 7.41, 12.13, 13.47,
  16.84,
];

const COL = {
  code: 1, // A Mã vật tư
  desc: 2, // B Chi tiết (IBS)
  profile: 3, // C Quy cách (IBS)
  grade: 4, // D Mác vật liệu (IBS)
  designWeight: 5, // E Đơn trọng thiết kế (kg/ĐVT)
  theorWeight: 6, // F KL bazem (IBS)
  altDesc: 7, // G Chi tiết (NCC đề xuất)
  altProfile: 8, // H Quy cách (NCC)
  altGrade: 9, // I Mác (NCC)
  altWeight: 10, // J KL bazem (NCC)
  unit: 11, // K ĐVT
  qty: 12, // L Số lượng
  unitPrice: 13, // M Đơn giá
  amount: 14, // N Thành tiền
  remarks: 15, // O Ghi chú
};

const COLUMN_HEADERS = [
  'Mã vật tư/ Item code',
  'Chi tiết/ Description',
  'Quy cách/ Profile',
  'Mác vật liệu/ Grade',
  'Đơn trọng thiết kế/ Design weight (kg/ĐVT)',
  'KL bazem/ Theor. weight (kg)',
  'Chi tiết/ Description',
  'Quy cách/ Profile',
  'Mác vật liệu/ Grade',
  'KL bazem/ Theor. weight (kg)',
  'ĐVT/ Unit',
  'Số lượng/ Quantity',
  'Đơn giá/ Unit price (VND)',
  'Thành tiền/ Amount (VND)',
  'Ghi chú/ Remarks',
];

const GROUP_REQUESTED = 'Yêu cầu của IBS / Requested by IBS';
const GROUP_PROPOSED = 'Đề xuất của NCC (nếu khác) / Proposed by Supplier (if different)';

const NOTE_TEXT =
  '(Số lượng cột L do IBS yêu cầu, đã quy tròn theo cây/tấm; KL bazem cột F tính theo đơn trọng lý thuyết của IBS. ' +
  'NCC ghi chiều dài cây, kích thước tấm, KL bazem theo NCC (cột J), cơ sở thanh toán (cân/bazem) và điền cột G–I nếu chào khác quy cách. ' +
  '/ Quantities in column L are requested by IBS, rounded to full bars/plates; column F is IBS theoretical weight. ' +
  'Supplier to state bar length, plate size, supplier theoretical weight (column J), payment basis (scale/theoretical) ' +
  'and fill columns G–I if offering an alternative.)';

// Điều kiện giao hàng — [nhãn, giá trị mặc định ('' = NCC điền), cao dòng]
const TERMS = [
  ['1. Yêu cầu kỹ thuật / Technical requirements:', 'Hàng mới 100%. / 100% brand-new.', 19.1],
  ['2. Chứng từ / Documents:', '', 19.1],
  [
    '3. Kiểm tra, nghiệm thu / Inspection & acceptance:',
    '+ Giá chưa bao gồm chi phí thí nghiệm, nghiệm thu. / Price excludes testing & acceptance costs.',
    19.1,
  ],
  [
    '',
    '+ Giá trên chưa bao gồm chi phí lưu kho và CP tài chính lưu kho. / Price excludes storage costs and storage financing costs.',
    19.1,
  ],
  ['4. Điều kiện thương mại / Commercial terms:', '', 19.1],
  [
    '- Thời gian giao hàng / Delivery time:',
    'Thời gian giao hàng 30 ngày kể từ ngày chốt đơn (trừ vật tư theo tiêu chuẩn EN là thời gian giao hàng 50 ngày kể từ ngày chốt đơn) \n( không kể ngày lễ và chủ nhật) / Delivery within 30 days from order confirmation (EN-standard materials: 50 days from order confirmation), excluding holidays and Sundays',
    61.2,
  ],
  [
    '- Địa điểm giao hàng / Place of delivery:',
    "Giao tại kho khách hàng tại Hải Phòng / Delivered to Buyer's warehouse in Hai Phong",
    19.1,
  ],
  [
    '- Phương thức giao nhận / Delivery method:',
    'Theo số lượng thực tế / As per actual quantity',
    19.1,
  ],
  ['- Dung sai số lượng / Quantity tolerance:', '0%', 19.1],
  [
    '- Phương thức ghi hóa đơn / Invoicing method:',
    'Theo số lượng thực tế / As per actual quantity',
    19.1,
  ],
  ['- Đóng gói / Packing:', "Theo quy cách NCC / As per Supplier's standard", 19.1],
  ['- Marking / Marking:', "Theo quy cách NCC / As per Supplier's standard", 19.1],
  ['- Xuất xứ / Origin:', '', 19.1],
  [
    '- Điều kiện thanh toán / Payment terms:',
    '+ Khách hàng xác nhận đặt hàng qua mail hoặc gửi ký xác nhận gửi qua các phương tiện khác. / Buyer confirms the order by email or signed confirmation via other means.',
    32.9,
  ],
  [
    '',
    '+ Thanh toán trong vòng 15 ngày sau khi giao hàng và hồ sơ thanh toán. / Payment within 15 days after delivery and receipt of payment documents.',
    32.9,
  ],
  ['5. Hiệu lực báo giá / Quotation validity:', '01 ngày / 01 day', 19.1],
];

const CLOSING_1 =
  'Rất mong nhận được đặt hàng của Quý đơn vị trong thời gian sớm nhất. / We look forward to receiving your order at your earliest convenience.';
const CLOSING_2 =
  'Kính chúc Quý đơn vị luôn thành công và đạt hiệu quả kinh doanh cao nhất. / Wishing Your Company continued success and the highest business performance.';

// ─── helpers ────────────────────────────────────────────────────────────────

function style(cell, o = {}) {
  cell.font = {
    name: FONT,
    size: o.size || 11,
    bold: !!o.bold,
    italic: !!o.italic,
    color: { argb: 'FF000000' },
  };
  cell.alignment = {
    horizontal: o.h || 'left',
    vertical: o.v || 'middle',
    wrapText: o.wrap !== false,
  };
  if (o.border) cell.border = BORDER;
  if (o.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: o.fill } };
  if (o.fmt) cell.numFmt = o.fmt;
}

function addrCol(n) {
  return String.fromCharCode(64 + n); // 1..26 → A..Z (đủ cho A–O)
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Số dòng text ước lượng khi wrap trong cột rộng w (ký tự) — để chọn chiều cao dòng. */
function estLines(text, width) {
  if (text == null || text === '') return 1;
  return String(text)
    .split('\n')
    .reduce((s, part) => s + Math.max(1, Math.ceil(part.length / Math.max(1, width * 1.05))), 0);
}

/**
 * Chuẩn hoá dữ liệu 1 dòng hàng của RFQ → các cột mẫu.
 *  - E (đơn trọng thiết kế) = PrDetail.unitWeight theo itemCode (kg/ĐVT); không có → "—"
 *  - F (KL bazem IBS)       = E × số lượng; không có E → trống
 */
function toYcbgRow(it, unitWeightByCode) {
  const qty = num(it.qtyToBuy || it.qtyPR);
  const w = num(unitWeightByCode && unitWeightByCode.get((it.itemCode || '').trim()));
  return {
    code: it.itemCode || '',
    desc: it.itemName || '',
    profile: it.profile || '',
    grade: it.grade || '—',
    designWeight: w > 0 ? w : '—',
    theorWeight: w > 0 ? Math.round(w * qty * 1000) / 1000 : null,
    unit: it.uom || '',
    qty,
    remarks: it.notes || '',
  };
}

/** Tên nhóm vật tư (dải K12 của mẫu): "<tên VN> / <tên EN>" nếu cùng 1 nhóm, ngược lại dùng subject. */
function groupLabel(bid) {
  const names = new Set();
  let label = '';
  for (const l of bid.prLinks || []) {
    const g = l.prDetail && l.prDetail.materialGroup;
    const sg = l.prDetail && l.prDetail.materialSubGroup;
    const key = (sg && sg.name) || (g && g.name);
    if (!key) continue;
    names.add(key);
    label = sg && sg.name ? sg.name : g.nameEn ? g.name + ' / ' + g.nameEn : g.name;
  }
  if (names.size === 1) return label;
  return bid.subject || '';
}

// ─── BUILD ──────────────────────────────────────────────────────────────────

/**
 * Thêm sheet "BG" (template YCBG mới) vào workbook.
 * @param {ExcelJS.Workbook} wb
 * @param {{bid:object, items:object[], prRefs?:string[], userName?:string, today?:string}} ctx
 * @returns {{ws:object, firstItemRow:number, lastItemRow:number, headerRow:number}}
 */
function addYcbgSheet(wb, ctx) {
  const { bid, items } = ctx;
  const prRefs = ctx.prRefs || [];
  const today = ctx.today || new Date().toLocaleDateString('vi-VN');

  const unitWeightByCode = new Map();
  for (const l of bid.prLinks || []) {
    const d = l.prDetail;
    if (d && d.itemCode && num(d.unitWeight) > 0)
      unitWeightByCode.set(d.itemCode.trim(), d.unitWeight);
  }
  const rows = items.map((it) => toYcbgRow(it, unitWeightByCode));

  const ws = wb.addWorksheet(SHEET_NAME, {
    pageSetup: {
      paperSize: 8, // A3 như mẫu
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 1.181102362204725,
        right: 0.5905511811023623,
        top: 0.7874015748031497,
        bottom: 0.7874015748031497,
        header: 0.3149606299212598,
        footer: 0.3149606299212598,
      },
    },
    views: [{ showGridLines: true, zoomScale: 85 }],
  });
  ws.columns = COL_WIDTHS.map((width) => ({ width }));

  // ── Khối đầu do hệ thống sinh (thay 11 dòng đầu của mẫu) ───────────────────
  ws.mergeCells('A1:O1');
  ws.getCell('A1').value =
    'CÔNG TY CỔ PHẦN CÔNG NGHIỆP NẶNG IBS / IBS HEAVY INDUSTRY JOINT STOCK COMPANY';
  style(ws.getCell('A1'), { size: 13, bold: true, h: 'center' });
  ws.getRow(1).height = 20.4;

  ws.mergeCells('A2:O2');
  ws.getCell('A2').value = 'YÊU CẦU BÁO GIÁ / REQUEST FOR QUOTATION';
  style(ws.getCell('A2'), { size: 14, bold: true, h: 'center' });
  ws.getRow(2).height = 22;

  ws.getRow(3).height = 6;

  const info = [
    [
      'Dự án / Project:',
      (bid.project && bid.project.code) || '—',
      'PR Ref:',
      prRefs.join(', ') || '—',
    ],
    [
      'Hạng mục / Subject:',
      bid.subject || '',
      'Mã RFQ / Bid code:',
      bid.bidCode || bid.legacyBidCode || '—',
    ],
    ['Ngày lập / Date:', today, 'Người lập / Prepared by:', ctx.userName || ''],
  ];
  info.forEach((p, i) => {
    const r = 4 + i;
    ws.mergeCells('A' + r + ':B' + r);
    ws.mergeCells('C' + r + ':G' + r);
    ws.mergeCells('H' + r + ':J' + r);
    ws.mergeCells('K' + r + ':O' + r);
    ws.getCell('A' + r).value = p[0];
    style(ws.getCell('A' + r), { size: 12, bold: true });
    ws.getCell('C' + r).value = p[1];
    style(ws.getCell('C' + r), { size: 12 });
    ws.getCell('H' + r).value = p[2];
    style(ws.getCell('H' + r), { size: 12, bold: true });
    ws.getCell('K' + r).value = p[3];
    style(ws.getCell('K' + r), { size: 12 });
    ws.getRow(r).height = 19.1;
  });
  ws.getRow(7).height = 6;

  // ── Dải nhóm cột (dòng 12 của mẫu) + tiêu đề cột (dòng 13) ──────────────────
  const groupRow = 8;
  const headerRow = 9;
  ws.mergeCells('A' + groupRow + ':F' + groupRow);
  ws.mergeCells('G' + groupRow + ':J' + groupRow);
  ws.mergeCells('K' + groupRow + ':O' + groupRow);
  ws.getCell('A' + groupRow).value = GROUP_REQUESTED;
  ws.getCell('G' + groupRow).value = GROUP_PROPOSED;
  ws.getCell('K' + groupRow).value = groupLabel(bid);
  for (let c = 1; c <= LAST_COL; c++) {
    style(ws.getCell(groupRow, c), { bold: true, h: 'center', border: true });
  }
  ws.getRow(groupRow).height = 28.4;

  COLUMN_HEADERS.forEach((t, i) => {
    const cell = ws.getCell(headerRow, i + 1);
    cell.value = t;
    style(cell, { bold: true, h: 'center', border: true });
  });
  ws.getRow(headerRow).height = 64.2;

  // ── Bảng hàng ───────────────────────────────────────────────────────────────
  const first = headerRow + 1;
  rows.forEach((d, i) => {
    const r = first + i;
    const set = (c, v, o) => {
      const cell = ws.getCell(r, c);
      if (v !== null && v !== undefined && v !== '') cell.value = v;
      style(cell, Object.assign({ border: true }, o));
    };
    set(COL.code, d.code, { h: 'left' });
    set(COL.desc, d.desc, { h: 'left' });
    set(COL.profile, d.profile, { h: 'left' });
    set(COL.grade, d.grade, { h: 'left' });
    set(COL.designWeight, d.designWeight, { h: 'center', fmt: '#,##0.###' });
    set(COL.theorWeight, d.theorWeight, { h: 'right', fmt: '#,##0.0' });
    set(COL.altDesc, '', { h: 'left', fill: YELLOW });
    set(COL.altProfile, '', { h: 'left', fill: YELLOW });
    set(COL.altGrade, '', { h: 'left', fill: YELLOW });
    set(COL.altWeight, '', { h: 'right', fmt: '#,##0.0', fill: YELLOW });
    set(COL.unit, d.unit, { h: 'center' });
    set(COL.qty, d.qty, { h: 'center', fmt: '#,##0.##' });
    set(COL.unitPrice, '', { h: 'right', fmt: '#,##0', fill: YELLOW });
    ws.getCell(r, COL.amount).value = { formula: 'M' + r + '*L' + r };
    style(ws.getCell(r, COL.amount), { border: true, h: 'right', fmt: '#,##0' });
    set(COL.remarks, d.remarks, { h: 'left' });

    const lines = Math.max(
      estLines(d.desc, COL_WIDTHS[1]),
      estLines(d.profile, COL_WIDTHS[2]),
      estLines(d.remarks, COL_WIDTHS[14])
    );
    ws.getRow(r).height = Math.max(28.4, lines * 14.5);
  });
  const last = first + rows.length - 1;

  // ── Cộng tiền hàng / VAT / Tổng cộng ────────────────────────────────────────
  let r = last + 1;
  const subtotalRow = r;
  const vatRow = r + 1;
  const grandRow = r + 2;
  const totals = [
    [
      subtotalRow,
      'Cộng tiền hàng / Subtotal',
      rows.length ? 'SUM(N' + first + ':N' + last + ')' : '0',
      'center',
    ],
    [vatRow, 'Thuế VAT / VAT — thuế suất / rate:', 'N' + subtotalRow + '*M' + vatRow, 'right'],
    [grandRow, 'Tổng cộng / Grand total', 'N' + subtotalRow + '+N' + vatRow, 'center'],
  ];
  totals.forEach(([row, label, formula, h]) => {
    ws.mergeCells(vatRow === row ? 'A' + row + ':L' + row : 'A' + row + ':M' + row);
    ws.getCell('A' + row).value = label;
    for (let c = 1; c <= (vatRow === row ? 12 : 13); c++)
      style(ws.getCell(row, c), { bold: true, h, border: true });
    ws.getCell('N' + row).value = { formula };
    style(ws.getCell('N' + row), { bold: true, h: 'right', border: true, fmt: '#,##0' });
    ws.getRow(row).height = 18;
  });
  style(ws.getCell('M' + vatRow), { h: 'center', border: true, fill: YELLOW, fmt: '0%' }); // NCC điền thuế suất
  // Dải ô trống cột O của 3 dòng tổng: giữ khung bảng
  for (const row of [subtotalRow, vatRow, grandRow]) style(ws.getCell(row, 15), { border: true });

  // ── Ghi chú ─────────────────────────────────────────────────────────────────
  r = grandRow + 1;
  ws.getCell('A' + r).value = 'Ghi chú / Notes:';
  style(ws.getCell('A' + r), { size: 13, bold: true });
  ws.mergeCells('B' + r + ':O' + r);
  ws.getCell('B' + r).value = NOTE_TEXT;
  style(ws.getCell('B' + r), { size: 13, h: 'justify' });
  ws.getRow(r).height = 61.2;

  // ── Điều kiện giao hàng ─────────────────────────────────────────────────────
  r += 1;
  ws.mergeCells('A' + r + ':O' + r);
  ws.getCell('A' + r).value = 'ĐIỀU KIỆN GIAO HÀNG / DELIVERY TERMS';
  style(ws.getCell('A' + r), { size: 13, bold: true });
  ws.getRow(r).height = 19.1;

  for (const [label, value, height] of TERMS) {
    r += 1;
    ws.mergeCells('A' + r + ':D' + r);
    ws.mergeCells('E' + r + ':O' + r);
    ws.getCell('A' + r).value = label || null;
    style(ws.getCell('A' + r), { size: 13 });
    ws.getCell('E' + r).value = value || null;
    style(ws.getCell('E' + r), { size: 13 });
    ws.getRow(r).height = height;
  }

  // ── Lời kết + xác nhận ──────────────────────────────────────────────────────
  r += 1;
  ws.mergeCells('A' + r + ':O' + r);
  ws.getCell('A' + r).value = CLOSING_1;
  style(ws.getCell('A' + r), { size: 13, italic: true });
  r += 1;
  ws.mergeCells('A' + r + ':O' + r);
  ws.getCell('A' + r).value = CLOSING_2;
  style(ws.getCell('A' + r), { size: 13, italic: true });

  r += 1;
  ws.mergeCells('A' + r + ':G' + r);
  ws.mergeCells('H' + r + ':O' + r);
  ws.getCell('A' + r).value = 'XÁC NHẬN BÁO GIÁ / QUOTATION CONFIRMATION';
  style(ws.getCell('A' + r), { size: 13, bold: true, h: 'center' });
  ws.getCell('H' + r).value = '«TÊN NHÀ CUNG CẤP / SUPPLIER NAME»';
  style(ws.getCell('H' + r), { size: 13, bold: true, h: 'center', fill: YELLOW });
  r += 1;
  ws.mergeCells('A' + r + ':G' + r);
  ws.mergeCells('H' + r + ':O' + r);
  ws.getCell('A' + r).value = '(Mail đặt hàng / Order email: «email nhà cung cấp»)';
  style(ws.getCell('A' + r), { size: 13, italic: true, h: 'center', fill: YELLOW });
  ws.getCell('H' + r).value = '(Ký, ghi rõ họ tên, đóng dấu / Signature, full name, seal)';
  style(ws.getCell('H' + r), { size: 13, italic: true, h: 'center' });
  ws.getRow(r - 1).height = 19.1;
  ws.getRow(r).height = 19.1;

  ws.pageSetup.printTitlesRow = groupRow + ':' + headerRow;
  ws.pageSetup.printArea = 'A1:O' + r;
  ws.views = [
    { state: 'frozen', xSplit: 0, ySplit: headerRow, activeCell: 'A' + first, zoomScale: 85 },
  ];

  return { ws, firstItemRow: first, lastItemRow: last, headerRow, subtotalRow, vatRow, grandRow };
}

// ─── PARSE (đọc báo giá NCC điền lại theo đúng template) ────────────────────

function cellText(v) {
  if (v == null) return '';
  if (typeof v === 'object') {
    if (Array.isArray(v.richText))
      return v.richText
        .map((t) => t.text)
        .join('')
        .trim();
    if (v.result != null) return String(v.result).trim();
    if (v.text != null) return String(v.text).trim();
    return '';
  }
  return String(v).trim();
}

function cellNumber(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'object') {
    if (v.result == null) return null; // công thức chưa có kết quả cache
    return cellNumber(v.result);
  }
  const n = parseFloat(String(v).replace(/[,\s]/g, ''));
  return Number.isNaN(n) ? null : n;
}

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Nhận diện sheet theo template YCBG mới: dòng tiêu đề cột có "Item code" và "Unit price".
 * @returns {{headerRowIdx:number, cols:object}|null}
 */
function detectYcbgHeader(ws) {
  const maxScan = Math.min(40, ws.rowCount);
  for (let r = 1; r <= maxScan; r++) {
    const row = ws.getRow(r);
    const cols = {};
    const seen = { description: 0, profile: 0, grade: 0, weight: 0 };
    row.eachCell({ includeEmpty: false }, (cell, c) => {
      const t = norm(cellText(cell.value));
      if (!t) return;
      if (t.includes('item code')) cols.code = c;
      else if (t.includes('unit price')) cols.unitPrice = c;
      else if (t.includes('amount')) cols.amount = c;
      else if (t.includes('quantity')) cols.qty = c;
      else if (t.includes('remarks')) cols.remarks = c;
      else if (t.includes('design weight')) cols.designWeight = c;
      else if (t.includes('description')) cols[seen.description++ === 0 ? 'desc' : 'altDesc'] = c;
      else if (t.includes('profile')) cols[seen.profile++ === 0 ? 'profile' : 'altProfile'] = c;
      else if (t.includes('grade')) cols[seen.grade++ === 0 ? 'grade' : 'altGrade'] = c;
      else if (t.includes('theor. weight'))
        cols[seen.weight++ === 0 ? 'theorWeight' : 'altWeight'] = c;
      else if (/(^|\/ )unit$/.test(t) || t.endsWith('/ unit')) cols.unit = c;
    });
    if (cols.code && cols.unitPrice && cols.qty) return { headerRowIdx: r, cols };
  }
  return null;
}

const END_MARKERS = ['cộng tiền hàng', 'subtotal', 'tổng cộng', 'grand total'];

/**
 * Đọc bảng hàng + giá NCC. Bỏ qua mọi dòng từ đầu sheet tới hết dòng tiêu đề cột; dừng ở dòng "Cộng tiền hàng".
 * @returns {null | {headerRowIdx:number, skippedRows:number, rows:object[]}}
 */
function parseYcbgSheet(ws) {
  const det = detectYcbgHeader(ws);
  if (!det) return null;
  const { headerRowIdx, cols } = det;
  const rows = [];
  for (let r = headerRowIdx + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const code = cellText(row.getCell(cols.code).value);
    const lead = norm(code);
    if (END_MARKERS.some((m) => lead.startsWith(m))) break;
    if (!code) continue;

    const get = (k) => (cols[k] ? row.getCell(cols[k]).value : null);
    const qty = cellNumber(get('qty'));
    const unitPrice = cellNumber(get('unitPrice'));
    let totalPrice = cellNumber(get('amount'));
    if (totalPrice == null) totalPrice = unitPrice && qty ? Math.round(unitPrice * qty) : 0;

    rows.push({
      rowNum: r,
      itemCode: code,
      itemName: cellText(get('desc')) || code,
      profile: cellText(get('profile')),
      grade: cellText(get('grade')),
      altDesc: cellText(get('altDesc')),
      altProfile: cellText(get('altProfile')),
      altGrade: cellText(get('altGrade')),
      altWeight: cellNumber(get('altWeight')),
      qty: qty == null ? 0 : qty,
      uom: cellText(get('unit')),
      unitPrice: unitPrice == null ? 0 : unitPrice,
      totalPrice,
      remarks: cellText(get('remarks')),
      scope: 'V',
    });
  }
  return { headerRowIdx, skippedRows: headerRowIdx, rows };
}

module.exports = {
  SHEET_NAME,
  COLUMN_HEADERS,
  COL,
  COL_WIDTHS,
  addYcbgSheet,
  toYcbgRow,
  groupLabel,
  detectYcbgHeader,
  parseYcbgSheet,
  cellText,
  cellNumber,
};
