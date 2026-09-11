-- Bù phần schema đã áp TAY bằng psql mà chưa bao giờ thành migration.
--
-- Bối cảnh: từ tháng 8/2026 một số thay đổi schema được chạy thẳng bằng psql trên máy dev
-- (sổ mã vật tư anh Huyến, lịch sử nhập kho kế toán, cầu nối matCode cho PR, dấu vết duyệt
-- cấp dòng…) và KHÔNG commit lại thành migration. Hậu quả:
--   • `prisma migrate status` báo "up to date" trong khi DB thiếu hẳn 2 bảng và 9 cột
--   • DB dựng mới từ repo ra KHÁC DB đang chạy
--   • 11/09/2026: đường đồng bộ với ERP đổ 422 ba lần liên tiếp vì đúng chuyện này
--
-- Viết IDEMPOTENT — chạy lại bao nhiêu lần cũng không lỗi:
--   • DB đã áp tay rồi  → mọi lệnh đều bỏ qua, không đụng gì tới dữ liệu
--   • DB dựng mới       → tạo đủ
-- Nhờ vậy áp được lên MỌI máy (dev cũ, dev mới, máy chủ thật) mà không phải hỏi trước
-- "máy này đã có chưa".
--
-- KHÔNG có lệnh xoá nào: chỉ CREATE và ADD COLUMN. Dữ liệu sẵn có không suy suyển.
--
-- Sinh từ: npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script
-- rồi viết lại cho idempotent.

-- ── Cột bổ sung ─────────────────────────────────────────────────────────────
-- Postgres hỗ trợ IF NOT EXISTS cho ADD COLUMN, nên phần này viết thẳng được.

ALTER TABLE "BidQuoteItem"
  ADD COLUMN IF NOT EXISTS "selectedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "selectedBy" TEXT;

ALTER TABLE "FabricationCategory"
  ADD COLUMN IF NOT EXISTS "ghiChu" TEXT;

ALTER TABLE "PrDetail"
  ADD COLUMN IF NOT EXISTS "matCode" TEXT,
  ADD COLUMN IF NOT EXISTS "matCodeSource" TEXT;

ALTER TABLE "PrDetailFabAllocation"
  ADD COLUMN IF NOT EXISTS "ngayCanTaiCongTruong" TIMESTAMP(3);

ALTER TABLE "PurchaseRequisition"
  ADD COLUMN IF NOT EXISTS "docNo" TEXT,
  ADD COLUMN IF NOT EXISTS "revNo" INTEGER;

ALTER TABLE "Vendor"
  ADD COLUMN IF NOT EXISTS "accountingCode" TEXT,
  ADD COLUMN IF NOT EXISTS "groupCode" TEXT;

-- ── Bảng mới ────────────────────────────────────────────────────────────────

-- Sổ mã vật tư (bản đối chiếu của anh Huyến) — cầu nối giữa mã dòng PR và mã kho.
CREATE TABLE IF NOT EXISTS "MatCode" (
    "matCode"       TEXT NOT NULL,
    "prefix"        TEXT,
    "name"          TEXT NOT NULL,
    "nameKetoan"    TEXT,
    "uom"           TEXT,
    "mappingStatus" TEXT,
    "inKho"         BOOLEAN NOT NULL DEFAULT false,
    "onHandQty"     DOUBLE PRECISION,
    "onHandValue"   DOUBLE PRECISION,
    "unitPriceAvg"  DOUBLE PRECISION,
    "khoList"       TEXT,
    "source"        TEXT NOT NULL DEFAULT 'HUYEN_XREF_20260817',
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"     TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MatCode_pkey" PRIMARY KEY ("matCode")
);

-- Lịch sử nhập kho bên kế toán (2022-2025) — để đối chiếu giá và nhà cung cấp.
CREATE TABLE IF NOT EXISTS "AccountingInbound" (
    "id"             BIGSERIAL NOT NULL,
    "docNo"          TEXT NOT NULL,
    "docDate"        TIMESTAMP(3) NOT NULL,
    "vendorAcctCode" TEXT,
    "vendorNameRaw"  TEXT,
    "matCode"        TEXT,
    "matNameRaw"     TEXT,
    "uom"            TEXT,
    "warehouse"      TEXT,
    "qty"            DOUBLE PRECISION NOT NULL,
    "unitPrice"      DOUBLE PRECISION,
    "amount"         DOUBLE PRECISION NOT NULL,
    "creditAcct"     TEXT,
    "projectRaw"     TEXT,
    "contractRaw"    TEXT,
    "note"           TEXT,
    "vendorId"       TEXT,
    "source"         TEXT NOT NULL DEFAULT 'KE_TOAN_CT_NK_2022_2025',
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountingInbound_pkey" PRIMARY KEY ("id")
);

-- ── Chỉ mục ─────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS "MatCode_prefix_idx"                ON "MatCode"("prefix");
CREATE INDEX IF NOT EXISTS "MatCode_mappingStatus_idx"         ON "MatCode"("mappingStatus");
CREATE INDEX IF NOT EXISTS "AccountingInbound_matCode_idx"     ON "AccountingInbound"("matCode");
CREATE INDEX IF NOT EXISTS "AccountingInbound_vendorId_idx"    ON "AccountingInbound"("vendorId");
CREATE INDEX IF NOT EXISTS "AccountingInbound_docDate_idx"     ON "AccountingInbound"("docDate");

CREATE UNIQUE INDEX IF NOT EXISTS "AccountingInbound_docNo_docDate_matCode_qty_amount_key"
  ON "AccountingInbound"("docNo", "docDate", "matCode", "qty", "amount");

-- Chỉ mục duy nhất trên bảng ĐANG CÓ DỮ LIỆU. Dữ liệu cũ mà trùng (bidId, vendorOrder) thì
-- lệnh này đổ — và đổ là ĐÚNG: nó chỉ ra dữ liệu đang sai, phải dọn trước chứ không nên
-- lặng lẽ bỏ qua rồi để hệ chạy trên nền dữ liệu trùng.
CREATE UNIQUE INDEX IF NOT EXISTS "BidQuoteVendor_bidId_vendorOrder_key"
  ON "BidQuoteVendor"("bidId", "vendorOrder");

CREATE INDEX IF NOT EXISTS "PurchaseRequisition_projectId_docNo_revNo_idx"
  ON "PurchaseRequisition"("projectId", "docNo", "revNo");

-- ── Khoá ngoại ──────────────────────────────────────────────────────────────
-- Postgres KHÔNG hỗ trợ "ADD CONSTRAINT IF NOT EXISTS", nên phải bọc trong khối DO và
-- nuốt đúng lỗi trùng tên. Viết thẳng ALTER TABLE ... ADD CONSTRAINT là lần chạy thứ hai đổ.
DO $$ BEGIN
  ALTER TABLE "AccountingInbound"
    ADD CONSTRAINT "AccountingInbound_vendorId_fkey"
    FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
