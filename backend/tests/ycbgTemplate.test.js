/**
 * Template YCBG mới (sheet "BG") — build + parse. Thuần exceljs, không cần DB.
 */
const ExcelJS = require('exceljs');
const {
  SHEET_NAME,
  COLUMN_HEADERS,
  COL_WIDTHS,
  addYcbgSheet,
  toYcbgRow,
  groupLabel,
  parseYcbgSheet,
  detectYcbgHeader,
  extractYcbgMeta,
  formatYcbgMetaNote,
  mergeYcbgMetaNote,
} = require('../src/services/ycbgTemplate');

const bid = {
  bidCode: 'BID-VPI090-2611-VPK-001',
  subject: 'Mua bu lông đợt 1',
  project: { code: 'I090' },
  prLinks: [
    {
      prDetail: {
        itemCode: 'I90-B1',
        unitWeight: 0,
        pr: { prRef: 'PR-090-01' },
        materialGroup: { name: 'Vật tư phụ kiện', nameEn: 'Accessories' },
        materialSubGroup: {
          name: 'Bu lông, ốc, đệm, thanh ren / Bolts, nuts, washers, threaded rods',
        },
      },
    },
    {
      prDetail: {
        itemCode: 'I90-P1',
        unitWeight: 7.48,
        pr: { prRef: 'PR-090-01' },
        materialGroup: { name: 'Vật tư phụ kiện', nameEn: 'Accessories' },
        materialSubGroup: {
          name: 'Bu lông, ốc, đệm, thanh ren / Bolts, nuts, washers, threaded rods',
        },
      },
    },
  ],
};
const items = [
  {
    itemCode: 'I90-B1',
    itemName: 'Bu lông',
    profile: 'Bolt-M10x20-ISO4017-8.8-Galv',
    grade: '8.8-Galv',
    uom: 'pcs',
    qtyPR: 39,
    qtyToBuy: 0,
  },
  {
    itemCode: 'I90-P1',
    itemName: 'Thép ống',
    profile: 'CHS60.3X5.54X6000L',
    grade: '',
    uom: 'm',
    qtyPR: 100,
    qtyToBuy: 762,
    notes: 'Cắt 6m',
  },
  {
    itemCode: 'I90-B2',
    itemName: 'Bu lông',
    profile: 'Bolt-M10x30',
    grade: '8.8-Galv',
    uom: 'pcs',
    qtyPR: 68,
    qtyToBuy: 68,
  },
];

async function build() {
  const wb = new ExcelJS.Workbook();
  const info = addYcbgSheet(wb, {
    bid,
    items,
    prRefs: ['PR-090-01'],
    userName: 'Tester',
    today: '12/12/2026',
  });
  const buf = await wb.xlsx.writeBuffer();
  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(buf);
  return { info, ws: wb2.getWorksheet(SHEET_NAME), wb2 };
}

describe('YCBG template — build', () => {
  it('sheet BG, 15 cột A–O đúng độ rộng + tiêu đề cột đúng file mẫu', async () => {
    const { info, ws } = await build();
    expect(ws).toBeTruthy();
    expect(COLUMN_HEADERS).toHaveLength(15);
    COLUMN_HEADERS.forEach((t, i) =>
      expect(ws.getRow(info.headerRow).getCell(i + 1).value).toBe(t)
    );
    COL_WIDTHS.forEach((w, i) => expect(ws.getColumn(i + 1).width).toBeCloseTo(w, 1));
    expect(ws.getCell('A8').value).toBe('Yêu cầu của IBS / Requested by IBS');
    expect(ws.getCell('G8').value).toMatch(/^Đề xuất của NCC/);
    expect(ws.getCell('K8').value).toMatch(/^Bu lông, ốc/);
    const merges = ws.model.merges;
    expect(merges).toEqual(expect.arrayContaining(['A8:F8', 'G8:J8', 'K8:O8']));
  });

  it('KHÔNG còn 11 dòng đầu của mẫu (logo/TK/«…» NCC/Kính gửi/lời chào)', async () => {
    const { ws } = await build();
    const all = [];
    ws.eachRow((row) =>
      row.eachCell((c) =>
        all.push(String(c.value && c.value.result != null ? c.value.result : c.value))
      )
    );
    const text = all.join('\n');
    expect(text).not.toMatch(/LOGO NHÀ CUNG CẤP/);
    expect(text).not.toMatch(/Số tài khoản \/ Account No/);
    expect(text).not.toMatch(/Kính gửi \/ To:/);
    expect(text).not.toMatch(/xin gửi tới Quý Công ty/);
    expect(text).toMatch(/YÊU CẦU BÁO GIÁ/);
  });

  it('map dữ liệu: mã/tên/quy cách/mác/ĐVT/SL, đơn trọng, KL bazem, ô NCC để trống', async () => {
    const { info, ws } = await build();
    const r1 = info.firstItemRow; // I90-B1: không có đơn trọng
    expect(ws.getCell('A' + r1).value).toBe('I90-B1');
    expect(ws.getCell('C' + r1).value).toBe('Bolt-M10x20-ISO4017-8.8-Galv');
    expect(ws.getCell('D' + r1).value).toBe('8.8-Galv');
    expect(ws.getCell('E' + r1).value).toBe('—');
    expect(ws.getCell('F' + r1).value).toBeNull();
    expect(ws.getCell('K' + r1).value).toBe('pcs');
    expect(ws.getCell('L' + r1).value).toBe(39); // qtyToBuy=0 → rơi về qtyPR
    const r2 = r1 + 1; // thép ống: đơn trọng 7.48 × 762
    expect(ws.getCell('E' + r2).value).toBe(7.48);
    expect(ws.getCell('F' + r2).value).toBeCloseTo(5699.76, 2);
    expect(ws.getCell('D' + r2).value).toBe('—'); // mác trống
    expect(ws.getCell('L' + r2).value).toBe(762);
    expect(ws.getCell('O' + r2).value).toBe('Cắt 6m');
    for (const c of ['G', 'H', 'I', 'J', 'M']) expect(ws.getCell(c + r1).value).toBeNull();
    expect(ws.getCell('M' + r1).fill.fgColor.argb).toBe('FFFFF7E0'); // ô NCC điền
  });

  it('công thức: N = M×L từng dòng; Cộng tiền hàng / VAT / Tổng cộng', async () => {
    const { info, ws } = await build();
    const f = (a) => ws.getCell(a).value.formula;
    expect(f('N' + info.firstItemRow)).toBe('M' + info.firstItemRow + '*L' + info.firstItemRow);
    expect(f('N' + info.subtotalRow)).toBe(
      'SUM(N' + info.firstItemRow + ':N' + info.lastItemRow + ')'
    );
    expect(f('N' + info.vatRow)).toBe('N' + info.subtotalRow + '*M' + info.vatRow);
    expect(f('N' + info.grandRow)).toBe('N' + info.subtotalRow + '+N' + info.vatRow);
    expect(ws.getCell('A' + info.subtotalRow).value).toMatch(/^Cộng tiền hàng/);
    expect(info.lastItemRow - info.firstItemRow + 1).toBe(items.length);
  });

  it('chân trang: ghi chú, điều kiện giao hàng, hiệu lực, xác nhận báo giá', async () => {
    const { ws } = await build();
    const col = [];
    ws.eachRow((row) => col.push(String(row.getCell(1).value || '')));
    const text = col.join('\n');
    expect(text).toMatch(/ĐIỀU KIỆN GIAO HÀNG \/ DELIVERY TERMS/);
    expect(text).toMatch(/5\. Hiệu lực báo giá/);
    expect(text).toMatch(/XÁC NHẬN BÁO GIÁ \/ QUOTATION CONFIRMATION/);
  });

  it('dữ liệu rỗng không vỡ (0 dòng hàng)', async () => {
    const wb = new ExcelJS.Workbook();
    const info = addYcbgSheet(wb, { bid: { prLinks: [] }, items: [] });
    expect(info.lastItemRow).toBe(info.firstItemRow - 1);
    await wb.xlsx.writeBuffer();
  });

  it('toYcbgRow / groupLabel', () => {
    const w = new Map([['X1', 2]]);
    expect(toYcbgRow({ itemCode: 'X1', qtyToBuy: 5 }, w)).toMatchObject({
      designWeight: 2,
      theorWeight: 10,
      grade: '—',
    });
    expect(toYcbgRow({ itemCode: 'X2', qtyPR: 3 }, w)).toMatchObject({
      designWeight: '—',
      theorWeight: null,
      qty: 3,
    });
    expect(groupLabel(bid)).toMatch(/^Bu lông, ốc/);
    expect(groupLabel({ subject: 'S', prLinks: [] })).toBe('S');
  });
});

describe('YCBG template — parse (NCC điền lại)', () => {
  it('bỏ các dòng đầu tới hết dòng tiêu đề, đọc giá theo tiêu đề cột', async () => {
    const { info, wb2 } = await build();
    const ws = wb2.getWorksheet(SHEET_NAME);
    ws.getCell('M' + info.firstItemRow).value = 1500;
    ws.getCell('M' + (info.firstItemRow + 1)).value = 20000;
    ws.getCell('O' + info.firstItemRow).value = 'Còn hàng';
    ws.getCell('G' + (info.firstItemRow + 1)).value = 'Ống đúc';
    const out = parseYcbgSheet(ws);
    expect(out.headerRowIdx).toBe(info.headerRow);
    expect(out.skippedRows).toBe(info.headerRow);
    expect(out.rows.map((r) => r.itemCode)).toEqual(['I90-B1', 'I90-P1', 'I90-B2']); // dừng trước "Cộng tiền hàng"
    expect(out.rows[0]).toMatchObject({
      qty: 39,
      unitPrice: 1500,
      uom: 'pcs',
      remarks: 'Còn hàng',
      totalPrice: 58500,
    });
    expect(out.rows[1]).toMatchObject({
      unitPrice: 20000,
      altDesc: 'Ống đúc',
      totalPrice: 15240000,
    });
    expect(out.rows[2]).toMatchObject({ unitPrice: 0, totalPrice: 0 });
  });

  it('file mẫu thật: header ở dòng 13, 11 dòng đầu + dòng nhóm cột bị bỏ, ô công thức có result', () => {
    const ws = new ExcelJS.Workbook().addWorksheet('BG');
    ws.getCell('A1').value = '«LOGO NHÀ CUNG CẤP / SUPPLIER LOGO»';
    ws.getCell('A7').value = 'Số / No.: «…»';
    ws.getCell('A12').value = 'Yêu cầu của IBS / Requested by IBS';
    const hdr = [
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
    hdr.forEach((t, i) => (ws.getRow(13).getCell(i + 1).value = t));
    ws.getRow(14).values = [
      'I90-B1',
      'Bu lông',
      'Bolt-M10x20',
      '8.8-Galv',
      '—',
      null,
      null,
      null,
      null,
      null,
      'pcs',
      39,
      1000,
      { formula: 'M14*L14', result: 39000 },
    ];
    ws.getRow(15).values = [
      'I90-B2',
      'Bu lông',
      'Bolt-M10x30',
      '8.8-Galv',
      '—',
      null,
      null,
      null,
      null,
      null,
      'pcs',
      68,
      null,
      { formula: 'M15*L15', result: 0 },
    ];
    ws.getRow(16).values = ['Cộng tiền hàng / Subtotal'];
    ws.getRow(17).values = ['I90-ZZ', 'không đọc'];
    const det = detectYcbgHeader(ws);
    expect(det.headerRowIdx).toBe(13);
    expect(det.cols).toMatchObject({
      code: 1,
      desc: 2,
      altDesc: 7,
      unit: 11,
      qty: 12,
      unitPrice: 13,
      amount: 14,
      remarks: 15,
    });
    const out = parseYcbgSheet(ws);
    expect(out.skippedRows).toBe(13);
    expect(out.rows).toHaveLength(2);
    expect(out.rows[0]).toMatchObject({
      rowNum: 14,
      itemCode: 'I90-B1',
      unitPrice: 1000,
      totalPrice: 39000,
      qty: 39,
    });
  });

  it('sheet kiểu cũ (không có "Item code") → null để controller dùng bộ dò header cũ', () => {
    const ws = new ExcelJS.Workbook().addWorksheet('S');
    ws.getRow(1).values = ['Tên vật tư', 'ĐVT', 'Số lượng', 'Đơn giá', 'Thành tiền'];
    ws.getRow(2).values = ['Thép tấm', 'kg', 10, 100, 1000];
    expect(parseYcbgSheet(ws)).toBeNull();
  });
});

describe('YCBG template — thông tin NCC + VAT + điều kiện (meta)', () => {
  async function filledSampleLayout() {
    // Mô phỏng file mẫu (khối NCC ở dòng 1–4, header dòng 13) do NCC điền
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('BG');
    ws.getCell('A1').value = '«LOGO NHÀ CUNG CẤP / SUPPLIER LOGO»';
    ws.getCell('D1').value = 'CÔNG TY TNHH BU LÔNG ABC';
    ws.getCell('D2').value =
      'Số tài khoản / Account No.: 0123456789  –  Ngân hàng / Bank: Vietcombank HP';
    ws.getCell('D3').value = 'Địa chỉ / Address: 12 Lê Lợi, Hải Phòng';
    ws.getCell('D4').value = 'Điện thoại / Tel: 0225 123 456  –  Email: abc@example.com';
    ws.getCell('A7').value = 'Số / No.: BG-2026-118  –  Ngày / Date: 10 / 12 / 2026';
    ws.getCell('A9').value =
      'Địa chỉ: Km6 Quốc lộ 5, Phường Hồng Bàng, Thành phố Hải Phòng, Việt Nam';
    COLUMN_HEADERS.forEach((h, i) => (ws.getRow(13).getCell(i + 1).value = h));
    ws.getRow(14).values = [
      'I90-B1',
      'Bu lông',
      'Bolt',
      '8.8',
      '—',
      null,
      null,
      null,
      null,
      null,
      'pcs',
      10,
      1000,
      { formula: 'M14*L14', result: 10000 },
    ];
    ws.getCell('A15').value = 'Cộng tiền hàng / Subtotal';
    ws.getCell('N15').value = { formula: 'SUM(N14:N14)', result: 10000 };
    ws.getCell('A16').value = 'Thuế VAT / VAT — thuế suất / rate:';
    ws.getCell('M16').value = 0.08;
    ws.getCell('N16').value = { formula: 'N15*M16', result: 800 };
    ws.getCell('A17').value = 'Tổng cộng / Grand total';
    ws.getCell('N17').value = { formula: 'N15+N16', result: 10800 };
    ws.getCell('A20').value = '- Thời gian giao hàng / Delivery time:';
    ws.getCell('E20').value = '30 ngày';
    ws.getCell('A21').value = '- Xuất xứ / Origin:';
    ws.getCell('E21').value = 'Việt Nam';
    ws.getCell('A22').value = '- Điều kiện thanh toán / Payment terms:';
    ws.getCell('E22').value = '+ Xác nhận qua mail';
    ws.getCell('E23').value = '+ Thanh toán 15 ngày';
    ws.getCell('A24').value = '5. Hiệu lực báo giá / Quotation validity:';
    ws.getCell('E24').value = '01 ngày / 01 day';
    ws.getCell('H27').value = '«TÊN NHÀ CUNG CẤP / SUPPLIER NAME»';
    const buf = await wb.xlsx.writeBuffer();
    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load(buf);
    return wb2.getWorksheet('BG');
  }

  it('đọc NCC, số báo giá, VAT, tổng cộng, điều kiện từ file mẫu NCC điền', async () => {
    const ws = await filledSampleLayout();
    const meta = extractYcbgMeta(ws);
    expect(meta.supplier).toMatchObject({
      name: 'CÔNG TY TNHH BU LÔNG ABC',
      accountNo: '0123456789',
      bank: 'Vietcombank HP',
      address: '12 Lê Lợi, Hải Phòng',
      phone: '0225 123 456',
      email: 'abc@example.com',
      origin: 'Việt Nam',
    });
    expect(meta.quotationNo).toBe('BG-2026-118');
    expect(meta.quotationDate).toBe('10 / 12 / 2026');
    expect(meta.totals).toEqual({
      subtotal: 10000,
      vatRate: 0.08,
      vatAmount: 800,
      grandTotal: 10800,
    });
    expect(meta.terms).toMatchObject({
      deliveryTime: '30 ngày',
      paymentTerms: '+ Xác nhận qua mail\n+ Thanh toán 15 ngày',
      validity: '01 ngày / 01 day',
    });
    const note = formatYcbgMetaNote(meta);
    expect(note).toMatch(/^\[YCBG\]/);
    expect(note).toMatch(/VAT: 8%/);
    expect(note).toMatch(/\[\/YCBG\]$/);
  });

  it('file mẫu gốc (toàn «…», VAT trống) → không lấy placeholder', async () => {
    const { ws } = await build();
    const meta = extractYcbgMeta(ws); // file hệ thống sinh: không có khối NCC
    expect(meta.supplier.name).toBe('');
    expect(meta.totals.vatRate).toBeNull();
    expect(meta.terms.validity).toBe('01 ngày / 01 day');
  });

  it('mergeYcbgMetaNote: giữ ghi chú người dùng, thay khối [YCBG] cũ khi nhập lại', () => {
    const first = mergeYcbgMetaNote(null, 'ghi chú A', '[YCBG]\nVAT: 8%\n[/YCBG]');
    expect(first).toBe('ghi chú A\n[YCBG]\nVAT: 8%\n[/YCBG]');
    const again = mergeYcbgMetaNote(first, undefined, '[YCBG]\nVAT: 10%\n[/YCBG]');
    expect(again).toBe('ghi chú A\n[YCBG]\nVAT: 10%\n[/YCBG]');
    expect(mergeYcbgMetaNote('cũ', undefined, '')).toBe('cũ');
  });

  it('sheet kiểu cũ → null', () => {
    const ws = new ExcelJS.Workbook().addWorksheet('S');
    ws.getRow(1).values = ['Tên vật tư', 'Đơn giá'];
    expect(extractYcbgMeta(ws)).toBeNull();
  });
});
