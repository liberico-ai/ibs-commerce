-- Việc ERP giao sang (ErpTask) — 01/10/2026.
--
-- ERP giao bước quy trình P3.5 "Thương mại tìm nhà cung cấp" sang hệ này; Thương mại bấm
-- Hoàn thành thì báo ngược về ERP (task.completed). Trước đây không có bảng việc nào: ERP
-- không biết Thương mại đã làm xong, bước P3.5 kẹt và P3.6 (BGĐ duyệt) không bao giờ mở.
--
-- IDEMPOTENT — chạy lại không lỗi. Chỉ CREATE, không xoá/sửa dữ liệu sẵn có.

CREATE TABLE IF NOT EXISTS "ErpTask" (
    "id"             TEXT NOT NULL,
    "erpTaskId"      TEXT NOT NULL,
    "projectId"      TEXT NOT NULL,
    "stepCode"       TEXT NOT NULL,
    "title"          TEXT NOT NULL,
    "deadline"       TIMESTAMP(3),
    "round"          INTEGER NOT NULL DEFAULT 0,
    "status"         TEXT NOT NULL DEFAULT 'OPEN',
    "erpUrl"         TEXT,
    "assignedAt"     TIMESTAMP(3) NOT NULL,
    "reopenReason"   TEXT,
    "cancelReason"   TEXT,
    "completedBy"    TEXT,
    "completedAt"    TIMESTAMP(3),
    "completeNote"   TEXT,
    "erpNotifiedAt"  TIMESTAMP(3),
    "erpNotifyError" TEXT,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"      TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ErpTask_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ErpTask_erpTaskId_key" ON "ErpTask"("erpTaskId");
CREATE INDEX IF NOT EXISTS "ErpTask_status_idx" ON "ErpTask"("status");
CREATE INDEX IF NOT EXISTS "ErpTask_projectId_idx" ON "ErpTask"("projectId");

DO $$ BEGIN
  ALTER TABLE "ErpTask" ADD CONSTRAINT "ErpTask_projectId_fkey"
    FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
