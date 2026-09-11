// Xác thực máy-gọi-máy cho đường đồng bộ với ERP.
//
// Toàn bộ phần còn lại của hệ này xác thực bằng JWT của NGƯỜI DÙNG (cookie ibshi_session).
// ERP không phải người dùng: nó không đăng nhập, không giữ cookie, không có phiên. Nên nó
// dùng một khoá dịch vụ cố định đặt trong biến môi trường.
//
// Hai chiều, hai bí mật khác nhau — cố ý:
//   ERP_SYNC_KEY     : ERP gửi kèm khi gọi VÀO đây (header Authorization: Bearer ...)
//   ERP_WEBHOOK_SECRET: khoá Commerce dùng để KÝ gói tin gửi SANG ERP
// Dùng chung một bí mật cho cả hai chiều thì lộ một đầu là mất cả hai.

const crypto = require('crypto');
const logger = require('../lib/logger');

/** So sánh theo thời gian hằng số — so bằng === thì dò được từng ký tự qua thời gian trả lời. */
function bangNhau(a, b) {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/**
 * Chỉ cho ERP đi qua.
 * Chưa cấu hình ERP_SYNC_KEY thì CHẶN HẾT chứ không mở cửa — endpoint đồng bộ ghi thẳng vào
 * dữ liệu mua sắm, để hở là ai cũng đẩy được dự toán giả vào.
 */
function chiChoErp(req, res, next) {
  const mong = process.env.ERP_SYNC_KEY;
  if (!mong) {
    logger.error('[sync] ERP_SYNC_KEY chưa cấu hình — từ chối mọi lời gọi đồng bộ');
    return res.status(503).json({
      success: false,
      error: 'Hệ Thương mại chưa cấu hình ERP_SYNC_KEY — đường đồng bộ đang tắt',
    });
  }

  const h = req.headers.authorization || '';
  const khoa = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!bangNhau(khoa, mong)) {
    logger.warn({ ip: req.ip, path: req.path }, '[sync] khoá dịch vụ sai');
    return res.status(401).json({ success: false, error: 'Khoá dịch vụ không hợp lệ' });
  }

  // Gắn danh tính "người dùng hệ thống" để chỗ nào cần ghi người thao tác vẫn có tên,
  // thay vì để trống rồi nhật ký không biết ai đã đổi dữ liệu.
  req.user = { id: 'erp-sync', username: 'erp', role: 'SYSTEM', hoTen: 'Đồng bộ từ ERP' };
  next();
}

module.exports = { chiChoErp, bangNhau };
