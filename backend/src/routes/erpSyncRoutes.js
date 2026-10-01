// Đường đồng bộ với ERP.
//
// Mount TRƯỚC lớp CSRF trong app.js — cố ý. CSRF bảo vệ trình duyệt khỏi bị trang khác mượn
// cookie của người dùng; ERP không phải trình duyệt, không có cookie, nên chẳng có gì để mượn.
// Nó xác thực bằng khoá dịch vụ (xem middleware/erpAuth.js).
//
// Tên đường dẫn bám đúng tên sự kiện ERP gửi: 'project.upserted' → '/sync/project-upserted'.
// Một quy ước duy nhất, khỏi phải tra bảng ánh xạ ở hai đầu.

const express = require('express');
const { chiChoErp } = require('../middleware/erpAuth');
const c = require('../controllers/erpSyncController');
const viec = require('../controllers/erpTaskController');

const router = express.Router();

// Bọc async: Express 5 tự bắt promise bị reject, nhưng viết rõ ra thì lỗi nào cũng có log
// kèm tên endpoint, thay vì một dòng stack trần trụi.
const boc = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.use(chiChoErp);

router.post('/project-upserted', boc(c.duAn));
router.post('/estimate-upserted', boc(c.duToan));
router.post('/demand-upserted', boc(c.nhuCau));
router.post('/material-upserted', boc(c.vatTu));
router.post('/stock-snapshot', boc(c.tonKho));
router.post('/approval-decided', boc(c.ketQuaDuyet));
router.post('/qc-decided', boc(c.ketQuaQC));
// Việc ERP giao sang (P3.5 "Thương mại tìm nhà cung cấp") — xem controllers/erpTaskController.js
router.post('/task-assigned', boc(viec.giaoViec));
router.post('/task-reopened', boc(viec.moLaiViec));
router.post('/task-cancelled', boc(viec.huyViec));

/** Để ERP tự kiểm tra khoá và đường mạng mà không phải ghi dữ liệu gì. */
router.get('/ping', (req, res) =>
  res.json({ success: true, message: 'Đường đồng bộ Thương mại đang sống' })
);

module.exports = router;
