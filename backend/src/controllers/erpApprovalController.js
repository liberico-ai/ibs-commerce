// Trình BGĐ duyệt báo giá.
//
// Chốt 10/09/2026: Thương mại làm việc ở hệ này, BGĐ làm việc bên ERP. Nên khi TM so giá xong
// và chọn xong NCC, không có nút "duyệt" ở đây — có nút TRÌNH SANG ERP.
//
// Gửi đi là gửi TRỌN bảng so sánh, không phải mỗi con số tổng: BGĐ phải thấy được từng dòng
// mua của ai, giá bao nhiêu, các NCC khác báo bao nhiêu, có vượt dự toán không. Gửi mỗi tổng
// tiền thì BGĐ chỉ còn cách tin, không còn cách kiểm.

const prisma = require('../lib/prisma');
const logger = require('../lib/logger');
const { guiErp, cauHinh } = require('../lib/erpWebhook');

/** POST /api/v1/bid-analyses/:id/submit-to-erp */
async function trinhDuyet(req, res) {
  const { id } = req.params;

  const bid = await prisma.bidAnalysis.findUnique({
    where: { id },
    include: {
      project: { select: { code: true, name: true } },
      vendors: { orderBy: { vendorOrder: 'asc' } },
      items: { orderBy: { itemOrder: 'asc' }, include: { offers: true } },
    },
  });
  if (!bid) return res.status(404).json({ success: false, error: 'Không tìm thấy đợt báo giá' });
  if (!bid.project) {
    return res.status(409).json({
      success: false,
      error: 'Đợt này chưa gắn dự án — ERP xếp việc duyệt theo dự án nên phải gắn trước',
    });
  }
  if (bid.status === 'CONTRACTED' || bid.status === 'CANCELLED') {
    return res.status(409).json({
      success: false,
      error: `Đợt đang ở trạng thái ${bid.status}, không trình duyệt được`,
    });
  }

  // Chưa chọn NCC cho dòng nào thì trình sang cũng chẳng có gì để duyệt.
  const daChon = bid.items.filter((i) => i.selectedVendorName);
  if (daChon.length === 0) {
    return res.status(409).json({
      success: false,
      error: 'Chưa chọn nhà cung cấp cho dòng nào — chọn xong mới trình được',
    });
  }

  const tenNCC = new Map(bid.vendors.map((v) => [v.id, v.vendorName]));
  const tienTe = bid.vendors[0]?.currency || 'VND';

  const dong = bid.items.map((it, i) => {
    const chon = bid.vendors.find((v) => v.vendorName === it.selectedVendorName);
    const offerChon = chon ? it.offers.find((o) => o.vendorId === chon.id) : null;
    const sl = Number(it.qtyToBuy) || Number(it.qtyPR) || 0;
    const donGia = Number(offerChon?.unitPrice) || 0;
    return {
      lineNo: it.itemOrder || i + 1,
      itemCode: it.itemCode || '',
      itemName: it.itemName || '',
      profile: it.profile || null,
      grade: it.gradeBuy || it.grade || null,
      uom: it.uom || '',
      quantity: sl,
      vendorName: it.selectedVendorName || null,
      unitPrice: donGia,
      totalPrice: Number(offerChon?.totalPrice) || donGia * sl,
      // Giá dự toán để ERP tính phần vượt — đây là con số BGĐ nhìn đầu tiên.
      estUnitPrice: Number(it.estimateUnitPrice) || null,
      // Báo giá của MỌI NCC cho dòng này, kể cả cái không được chọn — BGĐ cần thấy để
      // biết vì sao chọn cái đó.
      offers: Object.fromEntries(
        it.offers
          .filter((o) => Number(o.unitPrice) > 0)
          .map((o) => [tenNCC.get(o.vendorId) || o.vendorId, Number(o.unitPrice)])
      ),
      notes: it.notes || null,
    };
  });

  const tongTien = dong.reduce((s, d) => s + d.totalPrice, 0);

  const goi = {
    remoteId: bid.id,
    bidCode: bid.bidCode || bid.legacyBidCode || bid.id.slice(0, 8),
    projectCode: bid.project.code,
    subject: bid.subject || bid.bidCode || 'Báo giá nhà cung cấp',
    selectionMode: bid.selectionMode,
    currency: tienTe,
    totalValue: tongTien,
    fileUrl: bid.sourceFilePath
      ? `${String(process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, '')}/uploads/${bid.sourceFilePath}`
      : null,
    submittedBy: req.user?.hoTen || req.user?.username || 'Thương mại',
    submittedAt: new Date().toISOString(),
    lines: dong,
  };

  const kq = await guiErp('bid.submitted', goi);
  if (!kq.ok) {
    return res.status(502).json({
      success: false,
      error: `Chưa trình sang ERP được: ${kq.lyDo}`,
      // Nói rõ đã cấu hình chưa, để người dùng biết là lỗi mạng hay lỗi thiếu khai báo.
      chuaCauHinh: !cauHinh().du,
    });
  }

  // Chuyển sang CHỜ BGĐ DUYỆT. Đây là chốt: từ đây tới khi ERP trả 'approval-decided'
  // (→ APPROVED) thì bên này KHÔNG được tạo PO. Trước đây đặt 'SELECTED' rồi tạo PO ngay ở
  // ecom (tự duyệt) — nay BGĐ duyệt bên ERP mới là quyết định cuối, ecom chỉ trình rồi chờ.
  await prisma.bidAnalysis.update({
    where: { id: bid.id },
    data: {
      status: 'PENDING_APPROVAL',
      notes:
        `[${new Date().toISOString().slice(0, 10)}] Đã trình BGĐ duyệt qua ERP` +
        ` (${goi.submittedBy}) — ${daChon.length}/${bid.items.length} dòng đã chọn NCC — chờ BGĐ duyệt`,
    },
  });

  logger.info({ bidCode: goi.bidCode, dong: dong.length }, '[erp] đã trình BGĐ duyệt');
  return res.json({
    success: true,
    message: `Đã trình ${goi.bidCode} sang ERP cho BGĐ duyệt (${dong.length} dòng)`,
    warnings: kq.warnings || [],
  });
}

module.exports = { trinhDuyet };
