// Gửi sự kiện sang ERP.
//
// Bốn việc ERP cần biết từ hệ này:
//   bid.submitted     — TM chốt NCC xong, trình BGĐ duyệt (BGĐ chỉ làm việc bên ERP)
//   vendor.upserted   — hồ sơ NCC, để ERP hiện tên trên đơn hàng
//   po.upserted       — đơn hàng, để ERP cộng vào ngân sách đã cam kết
//   grn.received      — NCC đã giao, để ERP nghiệm thu QC rồi nhập kho
//
// Gửi kèm chữ ký HMAC-SHA256 trên NGUYÊN VĂN thân request. ERP ký lại và so — sai là từ chối.
// Ký trên chuỗi đã stringify chứ không ký trên object: stringify hai lần ra hai chuỗi khác
// nhau (thứ tự khoá, khoảng trắng) là chữ ký không bao giờ khớp.

const crypto = require('crypto');
const logger = require('./logger');

const GIAN_CACH_MS = [1000, 5000, 15000];

function cauHinh() {
  const url = String(process.env.ERP_API_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const bimat = String(process.env.ERP_WEBHOOK_SECRET || '').trim();
  return { url, bimat, du: !!url && !!bimat };
}

/**
 * Gửi một sự kiện sang ERP.
 *
 * KHÔNG ném lỗi ra ngoài: nghiệp vụ mua sắm bên này không được hỏng chỉ vì ERP đang sập.
 * Gửi không được thì ghi log và trả về false — chỗ gọi tự quyết có báo cho người dùng không.
 */
async function guiErp(event, data) {
  const { url, bimat, du } = cauHinh();
  if (!du) {
    logger.warn({ event }, '[erp] chưa cấu hình ERP_API_URL / ERP_WEBHOOK_SECRET — bỏ qua');
    return { ok: false, lyDo: 'chưa cấu hình' };
  }

  const than = JSON.stringify({ event, data });
  const chuKy = crypto.createHmac('sha256', bimat).update(than).digest('hex');
  const duong = `${url}/api/integration/commerce/webhook`;

  for (let lan = 0; lan <= GIAN_CACH_MS.length; lan++) {
    try {
      const res = await fetch(duong, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Commerce-Signature': chuKy,
          'X-Commerce-Event': event,
        },
        body: than,
        signal: AbortSignal.timeout(20000),
      });
      const noiDung = await res.json().catch(() => ({}));
      if (res.ok) {
        logger.info({ event, message: noiDung.message }, '[erp] đã gửi');
        return { ok: true, ...noiDung };
      }
      // 4xx là ERP từ chối có lý do (dữ liệu sai, đợt đã duyệt rồi…) — thử lại vô ích.
      if (res.status >= 400 && res.status < 500) {
        logger.warn({ event, status: res.status, error: noiDung.error }, '[erp] bị từ chối');
        return { ok: false, lyDo: noiDung.error || `HTTP ${res.status}` };
      }
      logger.warn({ event, status: res.status, lan: lan + 1 }, '[erp] lỗi máy chủ, sẽ thử lại');
    } catch (e) {
      logger.warn({ event, err: e.message, lan: lan + 1 }, '[erp] gọi hỏng, sẽ thử lại');
    }
    if (lan < GIAN_CACH_MS.length) {
      await new Promise((r) => setTimeout(r, GIAN_CACH_MS[lan]));
    }
  }

  logger.error({ event }, '[erp] hết lượt thử — sự kiện chưa sang được ERP');
  return { ok: false, lyDo: 'hết lượt thử' };
}

module.exports = { guiErp, cauHinh };
