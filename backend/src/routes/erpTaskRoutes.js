// Việc ERP giao sang — API cho người dùng (sau lớp CSRF, bắt buộc đăng nhập).
// Đường nhận từ ERP (task-assigned/reopened/cancelled) nằm ở erpSyncRoutes.js.

const express = require('express');
const { verifyToken, restrictTo } = require('../middleware/authMiddleware');
const c = require('../controllers/erpTaskController');

const router = express.Router();
const boc = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.get('/', verifyToken, boc(c.danhSach));
router.get('/count', verifyToken, boc(c.demViecMo));
// Chỉ phòng Thương mại (và Admin xử lý sự cố) được bấm hoàn thành việc ERP giao.
router.post('/:id/complete', verifyToken, restrictTo('MUA_HANG', 'ADMIN'), boc(c.hoanThanh));
router.post('/:id/resend', verifyToken, restrictTo('MUA_HANG', 'ADMIN'), boc(c.guiLai));

module.exports = router;
