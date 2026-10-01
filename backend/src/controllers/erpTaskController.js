// Việc ERP giao sang (01/10/2026).
//
// Bước quy trình P3.5 "Thương mại tìm nhà cung cấp" của ERP do phòng Thương mại làm ở hệ này.
// Trước đây ERP không biết Thương mại đã làm xong: bước P3.5 nằm im bên ERP, bước BGĐ duyệt
// (P3.6) không bao giờ mở, cả chuỗi phía sau kẹt theo.
//
//   ERP sinh P3.5       → POST /sync/task-assigned   → tạo việc (OPEN)
//   BGĐ trả lại báo giá → POST /sync/task-reopened   → mở lại việc kèm lý do
//   ERP huỷ / tự đóng   → POST /sync/task-cancelled  → đóng việc
//   Thương mại bấm xong → guiErp('task.completed')   → ERP đóng P3.5, mở P3.6
//
// Mọi đường nhận đều upsert theo erpTaskId: ERP gửi lại bao nhiêu lần cũng không sinh việc trùng.

const prisma = require('../lib/prisma');
const logger = require('../lib/logger');
const { guiErp, cauHinh } = require('../lib/erpWebhook');

const chu = (v) => String(v ?? '').trim();
const ngay = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
const ok = (res, data) => res.json({ success: true, ...data });
const loi = (res, ma, thong) => res.status(ma).json({ success: false, error: thong });

/** Đợt báo giá được tính là "đã làm xong phần tìm NCC": đã trình BGĐ, đã duyệt, đã ra hợp đồng. */
const BID_DA_TRINH = ['PENDING_APPROVAL', 'APPROVED', 'CONTRACTED'];

// ── Nhận từ ERP (mount dưới /api/v1/sync, xác thực bằng ERP_SYNC_KEY) ────────

async function upsertViec(req, res, { moLai }) {
  const erpTaskId = chu(req.body.erpTaskId);
  const projectCode = chu(req.body.projectCode);
  const title = chu(req.body.title);
  if (!erpTaskId || !projectCode || !title) return loi(res, 400, 'Việc thiếu erpTaskId, mã dự án hoặc tiêu đề');

  const p = await prisma.project.findUnique({ where: { code: projectCode }, select: { id: true } });
  // Không tự tạo dự án: ERP luôn đẩy dự án trước việc (giống dự toán).
  if (!p) return loi(res, 404, `Chưa có dự án "${projectCode}" — ERP phải đồng bộ dự án trước`);

  const chung = {
    projectId: p.id,
    stepCode: chu(req.body.stepCode) || 'P3.5',
    title,
    deadline: ngay(req.body.deadline),
    round: Number.isFinite(Number(req.body.round)) ? Number(req.body.round) : 0,
    erpUrl: chu(req.body.erpUrl) || null,
  };
  const daCo = await prisma.erpTask.findUnique({ where: { erpTaskId }, select: { id: true, status: true } });

  let viec;
  if (!daCo) {
    viec = await prisma.erpTask.create({
      data: {
        erpTaskId, ...chung,
        assignedAt: ngay(req.body.assignedAt) || new Date(),
        reopenReason: moLai ? chu(req.body.reopenReason) || null : null,
      },
    });
  } else if (moLai) {
    // Mở lại: xoá dấu hoàn thành + lỗi báo ERP của lần trước, ghi lý do để Thương mại biết sửa gì.
    viec = await prisma.erpTask.update({
      where: { erpTaskId },
      data: {
        ...chung, status: 'OPEN', reopenReason: chu(req.body.reopenReason) || null, cancelReason: null,
        completedAt: null, completedBy: null, completeNote: null, erpNotifiedAt: null, erpNotifyError: null,
      },
    });
  } else {
    // task.assigned gửi lại (ERP thử lại) → chỉ cập nhật thông tin, KHÔNG đổi trạng thái đã làm.
    viec = await prisma.erpTask.update({ where: { erpTaskId }, data: chung });
  }
  logger.info({ erpTaskId, projectCode, moLai }, '[sync] nhận việc từ ERP');
  return ok(res, { message: `Đã nhận việc ${title} (${projectCode})`, taskId: viec.id, status: viec.status });
}

/** POST /api/v1/sync/task-assigned */
const giaoViec = (req, res) => upsertViec(req, res, { moLai: false });
/** POST /api/v1/sync/task-reopened */
const moLaiViec = (req, res) => upsertViec(req, res, { moLai: true });

/** POST /api/v1/sync/task-cancelled — ERP huỷ việc hoặc đã tự hoàn thành bước bên ERP. */
async function huyViec(req, res) {
  const erpTaskId = chu(req.body.erpTaskId);
  if (!erpTaskId) return loi(res, 400, 'Thiếu erpTaskId');
  const viec = await prisma.erpTask.findUnique({ where: { erpTaskId }, select: { id: true, status: true } });
  // Chưa từng nhận việc này thì cũng chẳng có gì để đóng — trả OK để ERP khỏi thử lại mãi.
  if (!viec) return ok(res, { message: 'Không có việc này — bỏ qua' });
  if (viec.status === 'DONE') return ok(res, { message: 'Việc đã hoàn thành — giữ nguyên' });
  const lyDo = chu(req.body.reason) || (req.body.closedInErp ? 'Đã hoàn thành trên ERP' : 'ERP huỷ việc');
  await prisma.erpTask.update({ where: { erpTaskId }, data: { status: 'CANCELLED', cancelReason: lyDo } });
  logger.info({ erpTaskId, lyDo }, '[sync] ERP đóng việc');
  return ok(res, { message: `Đã đóng việc — ${lyDo}` });
}

// ── API cho người dùng (verifyToken) ─────────────────────────────────────────

/** Tóm tắt các đợt báo giá của từng dự án — để biết đã đủ điều kiện bấm Hoàn thành chưa. */
async function tomTatBid(projectIds) {
  if (projectIds.length === 0) return new Map();
  const bids = await prisma.bidAnalysis.findMany({
    where: { projectId: { in: projectIds }, status: { not: 'CANCELLED' } },
    select: { id: true, projectId: true, bidCode: true, subject: true, status: true },
    orderBy: { createdAt: 'asc' },
  });
  const theoDuAn = new Map();
  for (const b of bids) {
    const arr = theoDuAn.get(b.projectId) || [];
    arr.push(b);
    theoDuAn.set(b.projectId, arr);
  }
  return theoDuAn;
}

/** GET /api/v1/erp-tasks?status=OPEN|DONE|CANCELLED|ALL */
async function danhSach(req, res) {
  const st = chu(req.query.status).toUpperCase() || 'OPEN';
  const where = st === 'ALL' ? {} : { status: st };
  const viec = await prisma.erpTask.findMany({
    where,
    include: { project: { select: { id: true, code: true, name: true } } },
    orderBy: [{ status: 'asc' }, { assignedAt: 'desc' }],
    take: 200,
  });
  const bids = await tomTatBid([...new Set(viec.map((v) => v.projectId))]);
  const data = viec.map((v) => {
    const ds = bids.get(v.projectId) || [];
    return {
      ...v,
      bids: ds,
      bidDaTrinh: ds.filter((b) => BID_DA_TRINH.includes(b.status)).length,
      // Đã xong ở đây nhưng chưa báo được ERP → hiện nút "Gửi lại cho ERP".
      canResend: v.status === 'DONE' && !v.erpNotifiedAt,
    };
  });
  return ok(res, { data });
}

/** GET /api/v1/erp-tasks/count — số việc đang mở (badge sidebar). */
async function demViecMo(req, res) {
  const open = await prisma.erpTask.count({ where: { status: 'OPEN' } });
  return ok(res, { open });
}

/** Gửi task.completed về ERP và ghi kết quả gửi lên việc. */
async function baoErp(viec, bids) {
  const kq = await guiErp('task.completed', {
    erpTaskId: viec.erpTaskId,
    remoteId: viec.id,
    projectCode: viec.project.code,
    completedBy: viec.completedBy,
    completedAt: (viec.completedAt || new Date()).toISOString(),
    note: viec.completeNote,
    bids: bids.map((b) => ({ bidId: b.id, bidCode: b.bidCode, status: b.status, subject: b.subject })),
  });
  await prisma.erpTask.update({
    where: { id: viec.id },
    data: kq.ok ? { erpNotifiedAt: new Date(), erpNotifyError: null } : { erpNotifyError: kq.lyDo || 'không rõ' },
  });
  return kq;
}

/** Lỗi gửi thoáng qua (mạng / chưa cấu hình) — việc vẫn coi là xong ở đây, gửi lại sau được. */
const loiThoangQua = (lyDo) => lyDo === 'hết lượt thử' || lyDo === 'chưa cấu hình';

/** POST /api/v1/erp-tasks/:id/complete  body: { note? } */
async function hoanThanh(req, res) {
  const viec = await prisma.erpTask.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, code: true } } },
  });
  if (!viec) return loi(res, 404, 'Không tìm thấy việc');
  if (viec.status === 'CANCELLED') return loi(res, 409, `Việc đã bị ERP đóng${viec.cancelReason ? ` — ${viec.cancelReason}` : ''}`);
  if (viec.status === 'DONE') return loi(res, 409, 'Việc đã hoàn thành rồi');

  // Phải có ít nhất một đợt báo giá đã trình BGĐ: bước bên ERP là "tìm NCC xong, chờ BGĐ duyệt".
  const bids = (await tomTatBid([viec.projectId])).get(viec.projectId) || [];
  const daTrinh = bids.filter((b) => BID_DA_TRINH.includes(b.status));
  if (daTrinh.length === 0) {
    return loi(res, 409, 'Dự án chưa có đợt báo giá nào được trình BGĐ duyệt — trình ở mục "So sánh & Duyệt" trước');
  }
  const conDo = bids.filter((b) => !BID_DA_TRINH.includes(b.status));

  const nguoi = chu(req.user?.name) || chu(req.user?.username) || 'Thương mại';
  const daXong = await prisma.erpTask.update({
    where: { id: viec.id },
    data: { status: 'DONE', completedBy: nguoi, completedAt: new Date(), completeNote: chu(req.body?.note) || null },
    include: { project: { select: { id: true, code: true } } },
  });

  const kq = await baoErp(daXong, daTrinh);
  if (!kq.ok && !loiThoangQua(kq.lyDo)) {
    // ERP từ chối hẳn (vd việc đã bị huỷ bên đó) → trả việc về trạng thái mở, báo rõ lý do.
    await prisma.erpTask.update({
      where: { id: viec.id },
      data: { status: 'OPEN', completedAt: null, completedBy: null, completeNote: null },
    });
    return loi(res, 409, `ERP không nhận hoàn thành: ${kq.lyDo}`);
  }

  logger.info({ erpTaskId: viec.erpTaskId, erpOk: kq.ok }, '[erp] Thương mại hoàn thành việc ERP giao');
  return ok(res, {
    message: kq.ok
      ? `Đã hoàn thành — ERP đã chuyển sang BGĐ duyệt (${daTrinh.length} đợt báo giá)`
      : `Đã hoàn thành ở đây nhưng CHƯA báo được ERP (${kq.lyDo}) — bấm "Gửi lại cho ERP" sau`,
    erpOk: kq.ok,
    chuaCauHinh: !cauHinh().du,
    warnings: conDo.length ? [`${conDo.length} đợt báo giá chưa trình BGĐ: ${conDo.map((b) => b.bidCode || b.id.slice(0, 8)).join(', ')}`] : [],
  });
}

/** POST /api/v1/erp-tasks/:id/resend — gửi lại task.completed khi lần trước hỏng. */
async function guiLai(req, res) {
  const viec = await prisma.erpTask.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, code: true } } },
  });
  if (!viec) return loi(res, 404, 'Không tìm thấy việc');
  if (viec.status !== 'DONE') return loi(res, 409, 'Chỉ gửi lại được việc đã hoàn thành');
  if (viec.erpNotifiedAt) return ok(res, { message: 'ERP đã nhận từ trước', erpOk: true });
  const bids = ((await tomTatBid([viec.projectId])).get(viec.projectId) || []).filter((b) => BID_DA_TRINH.includes(b.status));
  const kq = await baoErp(viec, bids);
  if (!kq.ok) return loi(res, 502, `Vẫn chưa báo được ERP: ${kq.lyDo}`);
  return ok(res, { message: 'ERP đã nhận hoàn thành', erpOk: true });
}

module.exports = { giaoViec, moLaiViec, huyViec, danhSach, demViecMo, hoanThanh, guiLai };
