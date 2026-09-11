// Nhận dữ liệu ERP đẩy sang.
//
// Ranh giới chốt 10/09/2026 — ERP là nơi DUY NHẤT được sửa mấy thứ dưới đây, hệ này chỉ nhận
// bản sao và dùng, không sửa ngược:
//   dự án · dự toán vật tư · nhu cầu mua từ BOM · danh mục mã vật tư · tồn kho
//
// Mọi endpoint đều phải gọi lại được nhiều lần mà không sinh bản ghi trùng: ERP thử lại khi
// mạng lỗi, và nó thử lại bằng đúng gói tin cũ.

const prisma = require('../lib/prisma');
const logger = require('../lib/logger');

const chu = (v) => String(v ?? '').trim();
const so = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Mã dự toán suy từ tên danh mục — bảng DT03 của ERP không có mã vật tư, chỉ có tên. */
function maTuTen(ten) {
  return (
    chu(ten)
      .toUpperCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/Đ/g, 'D')
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'KHONG-TEN'
  );
}

const ok = (res, data) => res.json({ success: true, ...data });
const loi = (res, ma, thong) => res.status(ma).json({ success: false, error: thong });

// ── Dự án ────────────────────────────────────────────────────────────────────

/** POST /api/v1/sync/project-upserted */
async function duAn(req, res) {
  const code = chu(req.body.code);
  const name = chu(req.body.name);
  if (!code || !name) return loi(res, 400, 'Dự án thiếu mã hoặc tên');

  const p = await prisma.project.upsert({
    where: { code },
    create: {
      code,
      name,
      client: chu(req.body.client) || null,
      status: chu(req.body.status) || 'active',
    },
    update: {
      name,
      client: chu(req.body.client) || null,
      status: chu(req.body.status) || 'active',
    },
  });
  logger.info({ code }, '[sync] nhận dự án từ ERP');
  return ok(res, { message: `Đã nhận dự án ${code}`, projectId: p.id });
}

// ── Dự toán vật tư (Gate 1) ──────────────────────────────────────────────────

/** POST /api/v1/sync/estimate-upserted */
async function duToan(req, res) {
  const projectCode = chu(req.body.projectCode);
  const lines = Array.isArray(req.body.lines) ? req.body.lines : [];
  if (!projectCode) return loi(res, 400, 'Thiếu mã dự án');
  if (lines.length === 0) return loi(res, 400, 'Dự toán không có dòng nào');

  const p = await prisma.project.findUnique({ where: { code: projectCode }, select: { id: true } });
  // Không tự tạo dự án ở đây: ERP luôn đẩy dự án TRƯỚC dự toán. Tự tạo thì một mã gõ sai
  // sẽ lặng lẽ sinh ra dự án ma mang trọn bộ dự toán.
  if (!p) return loi(res, 404, `Chưa có dự án "${projectCode}" — ERP phải đồng bộ dự án trước`);

  // Thay TRỌN bộ dự toán của dự án. Dự toán là bản chốt tại một thời điểm, không phải sổ cộng
  // dồn — giữ lại dòng cũ thì lần sửa dự toán sau, trần cũ vẫn còn đó và Gate 1 đọc nhầm.
  let dem = 0;
  await prisma.$transaction(async (tx) => {
    await tx.projectBudget.deleteMany({ where: { projectId: p.id } });
    for (const l of lines) {
      const itemName = chu(l.itemName);
      if (!itemName) continue;
      await tx.projectBudget.create({
        data: {
          projectId: p.id,
          materialGroupCode: chu(l.materialGroupCode) || null,
          itemCode: chu(l.itemCode) || maTuTen(itemName),
          itemName,
          profile: chu(l.profile) || null,
          grade: chu(l.grade) || null,
          uom: chu(l.uom) || 'kg',
          limitQty: so(l.limitQty),
          unitPriceEst: l.unitPriceEst == null ? null : so(l.unitPriceEst),
          totalEst: l.totalEst == null ? null : so(l.totalEst),
        },
      });
      dem++;
    }
  });

  logger.info({ projectCode, dem }, '[sync] nhận dự toán từ ERP');
  return ok(res, { message: `Đã nhận dự toán ${projectCode}: ${dem} dòng`, lines: dem });
}

// ── Nhu cầu mua ──────────────────────────────────────────────────────────────

/** POST /api/v1/sync/demand-upserted */
async function nhuCau(req, res) {
  const projectCode = chu(req.body.projectCode);
  const lines = Array.isArray(req.body.lines) ? req.body.lines : [];
  if (!projectCode) return loi(res, 400, 'Thiếu mã dự án');
  if (lines.length === 0) return loi(res, 400, 'Nhu cầu không có dòng nào');

  const p = await prisma.project.findUnique({ where: { code: projectCode }, select: { id: true } });
  if (!p) return loi(res, 404, `Chưa có dự án "${projectCode}" — ERP phải đồng bộ dự án trước`);

  // Một dự án một phiếu nhu cầu từ ERP, ghi đè mỗi lần BOM đổi. Đây là NHU CẦU thô, không
  // phải phiếu dự trù đã duyệt — Thương mại vẫn tự lập phiếu, tự đánh mã, tự gom RFQ.
  const prRef = `ERP-${projectCode}`;
  let dem = 0;
  await prisma.$transaction(async (tx) => {
    // KHÔNG ghi docNo/revNo: hai cột đó thuộc chuyện "lần dự trù" của phiếu do người lập,
    // không dính gì tới nhu cầu ERP đẩy sang. Ghi thừa chỉ thêm chỗ để hỏng — và đã hỏng
    // thật: có DB chưa chạy phần DDL áp tay của hai cột này nên upsert đổ 422.
    const pr = await tx.purchaseRequisition.upsert({
      where: { prRef },
      create: {
        prRef,
        projectId: p.id,
        department: 'ERP',
        status: 'DRAFT',
      },
      update: { projectId: p.id },
      select: { id: true },
    });
    await tx.prDetail.deleteMany({ where: { prId: pr.id } });
    for (const l of lines) {
      const itemName = chu(l.itemName);
      const itemCode = chu(l.itemCode) || maTuTen(itemName);
      if (!itemName && !chu(l.itemCode)) continue;
      const sl = so(l.quantity);
      await tx.prDetail.create({
        data: {
          prId: pr.id,
          itemCode,
          itemName: itemName || itemCode,
          profile: chu(l.profile) || null,
          grade: chu(l.grade) || null,
          uom: chu(l.uom) || 'kg',
          netQty: sl,
          reqQty: sl,
          // toBuyQty để nguyên bằng reqQty; trừ tồn là việc của bước đối soát bên này,
          // ERP không biết Thương mại đang giữ hàng nào.
          toBuyQty: sl,
        },
        // Chỉ lấy id. Không đặt select thì Prisma đọc về MỌI cột của bảng — DB nào còn
        // thiếu một cột mới (cột thêm tay bằng psql chưa vào migration) là đổ cả lời gọi,
        // dù cột đó chẳng liên quan gì tới việc đang làm.
        select: { id: true },
      });
      dem++;
    }
  });

  logger.info({ projectCode, dem }, '[sync] nhận nhu cầu mua từ ERP');
  return ok(res, { message: `Đã nhận nhu cầu ${projectCode}: ${dem} dòng`, lines: dem });
}

// ── Danh mục mã vật tư ───────────────────────────────────────────────────────

/** POST /api/v1/sync/material-upserted — nhận theo LÔ. */
async function vatTu(req, res) {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (items.length === 0) return loi(res, 400, 'Lô vật tư rỗng');

  let dem = 0;
  for (const m of items) {
    const code = chu(m.code);
    if (!code) continue;
    const data = {
      name: chu(m.name) || code,
      nameKetoan: chu(m.nameEn) || null,
      uom: chu(m.uom) || null,
      prefix: code.split(/[-.]/)[0] || null,
      source: 'ERP',
      mappingStatus: 'ERP_SYNC',
    };
    await prisma.matCode.upsert({
      where: { matCode: code },
      create: { matCode: code, ...data },
      update: data,
    });
    dem++;
  }
  logger.info({ dem }, '[sync] nhận danh mục vật tư từ ERP');
  return ok(res, { message: `Đã nhận ${dem} mã vật tư`, items: dem });
}

// ── Tồn kho ──────────────────────────────────────────────────────────────────

/** POST /api/v1/sync/stock-snapshot — ảnh chụp tồn kho theo LÔ. */
async function tonKho(req, res) {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (items.length === 0) return loi(res, 400, 'Lô tồn kho rỗng');

  let dem = 0;
  for (const s of items) {
    const code = chu(s.code);
    if (!code) continue;
    const onHand = so(s.onHand);
    const giu = so(s.reserved);
    const data = {
      uom: chu(s.uom) || 'kg',
      onHandQty: onHand,
      allocatedQty: giu,
      // Còn dùng được = tồn trừ phần đã giữ. Không để âm: ERP giữ nhiều hơn tồn là dấu hiệu
      // dữ liệu lệch, nhưng số âm chảy vào Gate 3 thì mọi lệnh mua đều bị chặn oan.
      availableQty: Math.max(0, onHand - giu),
      lastReceivedAt: new Date(),
    };
    await prisma.inventory.upsert({
      where: { itemCode: code },
      create: { itemCode: code, itemName: chu(s.name) || null, ...data },
      update: data,
    });
    dem++;
  }
  logger.info({ dem }, '[sync] nhận tồn kho từ ERP');
  return ok(res, { message: `Đã nhận tồn kho ${dem} mã`, items: dem });
}

// ── Quyết định duyệt báo giá của BGĐ ─────────────────────────────────────────

/** POST /api/v1/sync/approval-decided */
async function ketQuaDuyet(req, res) {
  const bidId = chu(req.body.bidId);
  const bidCode = chu(req.body.bidCode);
  const quyet = chu(req.body.decision).toUpperCase();
  if (!bidId && !bidCode) return loi(res, 400, 'Thiếu bidId hoặc bidCode');
  if (quyet !== 'APPROVED' && quyet !== 'REJECTED') {
    return loi(res, 400, "decision phải là 'APPROVED' hoặc 'REJECTED'");
  }

  const bid = bidId
    ? await prisma.bidAnalysis.findUnique({
        where: { id: bidId },
        select: { id: true, bidCode: true, status: true },
      })
    : await prisma.bidAnalysis.findFirst({
        where: { bidCode },
        select: { id: true, bidCode: true, status: true },
      });
  if (!bid) return loi(res, 404, `Không tìm thấy đợt báo giá ${bidCode || bidId}`);

  // BGĐ duyệt bên ERP là quyết định cuối. Bên này chỉ ghi lại kết quả và mở/khoá bước sau,
  // không được tự đổi ngược — đổi ngược thì hai hệ nói hai chuyện khác nhau về cùng một đợt.
  const trangThaiMoi = quyet === 'APPROVED' ? 'SELECTED' : 'EVALUATING';
  const lyDo = chu(req.body.reason) || null;
  const nguoi = chu(req.body.decidedBy) || 'BGĐ';
  const luc = req.body.decidedAt ? new Date(req.body.decidedAt) : new Date();

  await prisma.bidAnalysis.update({
    where: { id: bid.id },
    data: {
      status: trangThaiMoi,
      notes:
        `[${luc.toISOString().slice(0, 10)}] BGĐ ${quyet === 'APPROVED' ? 'DUYỆT' : 'TRẢ LẠI'}` +
        ` (${nguoi})${lyDo ? ` — ${lyDo}` : ''}`,
    },
  });

  logger.info({ bidCode: bid.bidCode, quyet }, '[sync] nhận quyết định duyệt từ ERP');
  return ok(res, {
    message:
      quyet === 'APPROVED'
        ? `BGĐ đã duyệt ${bid.bidCode} — được phát hành đơn hàng`
        : `BGĐ trả lại ${bid.bidCode} — làm lại báo giá`,
    status: trangThaiMoi,
  });
}

module.exports = { duAn, duToan, nhuCau, vatTu, tonKho, ketQuaDuyet };
