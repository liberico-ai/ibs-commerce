# CHANGES_LOG.md — Sổ tay thay đổi từng lần sửa

> **Mục đích:** Mỗi commit/edit/fix → log entry để dễ:
> - **Quay lại** (rollback) nếu fix sai
> - **Audit** sau này biết ai/khi nào/sửa gì
> - **Tránh sửa trùng** — nhìn vào đây check trước khi đụng file
>
> **Format mỗi entry:**
> ```
> ### YYYY-MM-DD HH:MM | TYPE: <feature|bugfix|schema|infra|cleanup>
> **What:** 1-3 dòng tóm tắt
> **Files:**
>   - path/to/file:line — what changed
> **Verify:** curl/test command
> **Rollback:** git checkout / restore steps
> ```
>
> **Quy tắc:**
> 1. Mỗi lần Claude sửa code → thêm entry MỚI (không edit cũ)
> 2. Sửa xong → verify hot-reload + trigger compile/curl → đảm bảo browser refresh là thấy
> 3. Nếu rollback → log entry "REVERT" mới, không xoá entry cũ

---

> 📁 Older entries archived: see [CHANGES_LOG_until_2026-09-01.md](archive/CHANGES_LOG_until_2026-09-01.md)

## 2026-10-01

### 2026-10-01 | bugfix: scripts/compact_logs.sh — tách mục sai, làm mất mục ngày DD/MM/YYYY, không chạy trên Windows

**What:** Viết lại phần tách mục của script nén log. Bản cũ: (1) ghép mục thứ 2/4/6… vào mục trước
(re.split đã trả trọn mục nhưng vòng lặp vẫn lấy phần tử kế làm "thân", nhảy 2) → xếp ngày sai;
(2) mục tiêu đề `## 18/08/2026 — …` không khớp regex → BỊ BỎ khỏi CHANGES_LOG mà không vào archive;
(3) gọi cứng `python3` + đọc/ghi không ép UTF-8 → hỏng trên Windows; chạy lại cùng ngày ghi ĐÈ archive.
Bản mới: tách theo dòng `## ` (bỏ qua trong khối ```), nhận YYYY-MM-DD và DD/MM/YYYY, mục không ngày
giữ nguyên, archive ghi nối thêm, tự kiểm tổng số dòng trước khi ghi, thêm `--dry-run`.
Đã chạy: 3.783 → 546 dòng; 14 mục trước 01/09/2026 sang `archive/CHANGES_LOG_until_2026-09-01.md`.

**Files:**
  - scripts/compact_logs.sh — viết lại phần Python + dò python3/python + `--dry-run`
  - CHANGES_LOG.md, archive/CHANGES_LOG_until_2026-09-01.md (NEW), CHANGES_LOG_INDEX.md — kết quả chạy

**Verify:** `bash scripts/compact_logs.sh --dry-run`; đối chiếu mọi dòng có nội dung của bản trước khi nén đều còn ở
CHANGES_LOG.md hoặc file archive (0 dòng mất). Còn 546 dòng > 500 vì riêng 30 ngày gần nhất đã dài — script không cắt mục mới.

**Rollback:** `git checkout -- scripts/compact_logs.sh CHANGES_LOG.md CHANGES_LOG_INDEX.md && rm archive/CHANGES_LOG_until_2026-09-01.md`

### 2026-10-01 | feature+schema: "Việc từ ERP" — nhận việc P3.5 từ ERP, Hoàn thành → báo task.completed

**What:** ERP giao bước P3.5 "Thương mại tìm nhà cung cấp" sang đây (`/sync/task-assigned`,
`task-reopened`, `task-cancelled`). Thương mại làm RFQ/so giá/trình BGĐ như cũ rồi bấm **Hoàn thành**
ở trang mới `/viec-erp` → gửi `task.completed` về ERP → ERP đóng P3.5, mở P3.6 (BGĐ duyệt).
Trước đây ERP không biết Thương mại đã xong → P3.5 kẹt, P3.6 không bao giờ mở.
- Hoàn thành chỉ bấm được khi dự án có ≥1 đợt báo giá `PENDING_APPROVAL|APPROVED|CONTRACTED`.
- Gửi ERP hỏng do mạng/chưa cấu hình → việc vẫn DONE, giữ lỗi ở `erpNotifyError`, hiện nút "Gửi lại cho ERP".
  ERP từ chối hẳn (4xx, vd việc đã bị huỷ bên ERP) → trả việc về OPEN + báo lỗi.
- BGĐ trả lại báo giá bên ERP → ERP mở lại P3.5 → `task-reopened` → việc mở lại kèm lý do.

**Files:**
  - backend/prisma/schema.prisma — model `ErpTask` (+ quan hệ `Project.erpTasks`)
  - backend/prisma/migrations/20261001000000_erp_task/migration.sql — NEW, idempotent
  - backend/src/controllers/erpTaskController.js — NEW (3 handler sync + danh sách/đếm/hoàn thành/gửi lại)
  - backend/src/routes/erpSyncRoutes.js — +3 route `/task-assigned|task-reopened|task-cancelled`
  - backend/src/routes/erpTaskRoutes.js — NEW `/api/v1/erp-tasks` (verifyToken; complete/resend: MUA_HANG|ADMIN)
  - backend/src/app.js — mount `/api/v1/erp-tasks` (sau CSRF)
  - frontend/src/lib/api.ts — fetchErpTasks / fetchErpTaskOpenCount / completeErpTask / resendErpTask
  - frontend/src/app/viec-erp/page.tsx — NEW trang "Việc từ ERP"
  - frontend/src/components/layout/Sidebar.tsx — mục "Việc từ ERP" + badge số việc đang mở
  - ERP (ibshi1) phía bên kia: src/lib/integration/viec-tm.ts, webhook `task.completed`, commerce-approvals/decide

**Áp migration:**
  - Production: TỰ ĐỘNG — `deploy-production.yml` chạy `docker compose run --rm backend npx prisma migrate deploy` trước `up -d`.
  - Máy dev: `cd backend && npx prisma migrate deploy && npx prisma generate` rồi restart backend.
    `migrate deploy` KHÔNG reset DB (RULE #6 chỉ cấm `migrate dev`); SQL viết idempotent nên DB đã áp tay cũng chạy được.
    Kiểm: `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` phải rỗng.

**Verify:**
  - `node --check` 4 file backend: OK. CHƯA chạy `tsc`/`lint` frontend (máy làm việc chưa cài node_modules).
  - Không token → 401: `curl -s -o /dev/null -w "%{http_code}" http://localhost:5005/api/v1/erp-tasks`
  - Giả ERP giao việc:
    `curl -X POST http://localhost:5005/api/v1/sync/task-assigned -H "Authorization: Bearer $ERP_SYNC_KEY" -H "Content-Type: application/json" -d '{"erpTaskId":"t1","projectCode":"<mã dự án có sẵn>","title":"Thương mại tìm nhà cung cấp","stepCode":"P3.5"}'`
    → vào `/viec-erp` thấy việc + badge sidebar.

**Rollback:** `git revert <commit>`; bảng `ErpTask` để nguyên cũng không ảnh hưởng gì (không bảng nào khác trỏ vào).
Muốn xoá hẳn: `DROP TABLE IF EXISTS "ErpTask";` + xoá dòng migration khỏi `_prisma_migrations`.

---

## 2026-09-24

### 2026-09-24 | ui: đồng bộ palette theo ERP UI Kit (navy #0a2540 + nền #f0f4f8)

**What:** Đồng bộ giao diện Commerce theo IBS-ERP-UI-Kit mà KHÔNG đụng cấu trúc/logic — chỉ remap
MÀU (cosmetic). navy thương hiệu `#1B365D` → `#0a2540` (ERP navy, 309 chỗ + token --color-brand +
--color-primary-container); nền trang `#f4f6fb` → `#f0f4f8` (ERP bg); body layout `#f8f9ff` →
`#f0f4f8`. Thêm token `--color-brand-accent: #E1251B` (đỏ ERP) để dùng dần cho primary CTA.

**Files:** 30 file frontend/src (chủ yếu className hex) + globals.css (@theme) + layout.tsx.

**Verify:** `npx tsc --noEmit` 0 lỗi; `npm run build` PASS (24 trang). Không đổi JSX/logic — chỉ giá trị màu.

**Rollback:** `git revert <commit>` (thuần đổi màu).

**CHƯA làm (chủ ý — rủi ro):** đổi primary sang ĐỎ đại trà. Commerce ghi cứng navy cho CẢ nút bấm
lẫn header bảng/heading nên remap đỏ đại trà sẽ làm header bảng đỏ (xấu). Đưa đỏ vào đúng primary
CTA cần pass thủ công có chọn lọc — task riêng khi bạn muốn.

---

### 2026-09-24 | fix: next build đổ prerender (useSearchParams thiếu Suspense) → bọc Suspense ở layout

**What:** CI build ảnh frontend fail: `next build` compile OK nhưng đổ khi prerender /hop-dong —
"useSearchParams() should be wrapped in a suspense boundary". 6 trang (hop-dong, kiem-tra-ton-kho,
lam-ro-ky-thuat, lich-su-mua-hang, thanh-toan, warehouse) dùng useSearchParams KHÔNG bọc Suspense
(bao-gia/duyet đã bọc). Lỗi có sẵn, chỉ lộ vì lần đầu chạy next build (CI). Fix 1 chỗ: bọc
`{children}` trong `<Suspense>` ở app/layout.tsx → boundary toàn cục cho mọi trang. (force-dynamic
không chặn được lỗi này.)

**Files:** frontend/src/app/layout.tsx — import Suspense + bọc children

**Verify:** `npm run build` EXIT 0, generate đủ 24 trang (trước: exit 1 tại /hop-dong).

**Rollback:** `git checkout -- frontend/src/app/layout.tsx`

---

### 2026-09-24 | infra: thêm workflow build+push ảnh GHCR (deploy trước đó fail "manifest unknown")

**What:** Deploy production fail ở bước "Verify images exist" (manifest unknown) — repo có workflow
DEPLOY (kéo ảnh sẵn) nhưng KHÔNG có workflow BUILD → ảnh sha-<...> chưa từng được tạo trên GHCR.
Thêm `build-images.yml`: mỗi push main (và chạy tay) build + push backend/frontend lên
ghcr.io/liberico-ai/ibs-commerce-{backend,frontend} với tag `sha-<7 ký tự>` (khớp input của deploy)
+ `latest`. Frontend build-arg NEXT_PUBLIC_API_URL='' (relative /api qua Nginx, khớp docker-compose).

**Files:** .github/workflows/build-images.yml (mới)

**Verify:** chờ Actions "Build & Push Images" xanh sau khi push → deploy bằng image_tag = sha của commit đó.

**Rollback:** `git rm .github/workflows/build-images.yml`

---

### 2026-09-24 | fix: grn.received gửi kèm profile + grade (ERP phân biệt dòng cùng tên)

**What:** ibshi1-f4 bắt: grn.received không mang quy cách → ERP không phân biệt 2 dòng CÙNG TÊN khác
quy cách (PO-260923-001 có 2 dòng "Tôn tấm cắt bước-stack" PL8 vs PL10) → 1.290 m² tôn nghiệm thu
ĐẠT nhưng Kho không nhập được. Thêm profile (actualProfile) + grade (actualGrade) vào từng dòng
grn.received (tuỳ chọn, thiếu vẫn chạy). Đã gửi lại grn.received kèm profile cho 4 dòng
PO-260923-001 → ERP ghép đủ cả 2 dòng tôn.

**Files:**
  - backend/src/controllers/arrivalsController.js — grn.received (updateArrival): thêm profile/grade
  - backend/src/controllers/poController.js — grn.received (receiveMaterial): thêm profile/grade

**Verify:** `node --check` OK. Re-send grn.received PO-260923-001 (4 dòng kèm profile) → ERP OK cả 4.

**Rollback:** `git checkout -- backend/src/controllers/arrivalsController.js backend/src/controllers/poController.js`

**Flag (không gấp):** nút "Mời QC" đang ở CẤP DÒNG nhưng thực chất mời cho CẢ ĐƠN (ERP lập 1 biên
bản/lô) → bấm nhiều dòng thấy ngày trên nhiều dòng, tưởng nhiều lời mời. Nên chuyển nút lên cấp
đơn hàng hoặc ghi rõ "mời nghiệm thu cả đơn". Task riêng.

---

## 2026-09-21

### 2026-09-23 | fix: gắn prDetailId cho PO từ BID + màn Hàng về hiện mã/tên/dự án + lọc dự án

**What:** ibshi1-f4 chỉ gốc: contractLines từ BID không gắn prDetailId → màn Hàng về/Hợp đồng tra
qua prDetail đều rỗng (mã VT, tên, dự án trống; lọc dự án trắng bảng). 4 việc:
1. createPoFromBid: map itemCode→prDetailId (qua bid.prLinks) rồi gắn `prDetailId` vào ContractDetail.
   BidQuoteItem KHÔNG có prDetailId nên khớp qua itemCode (createBidFromPR chép itemCode từ PrDetail);
   không khớp → null. → PO MỚI có đủ mã VT/tên/dự án.
2. arrivalsController: dòng prDetail null lùi về trường trên chính ContractDetail (itemName←notes,
   profile←actualProfile, grade←actualGrade, project←projectCode) → không trắng bảng.
3. Lọc dự án dùng thẳng ContractDetail.projectCode (bỏ đi vòng prDetail.pr.project).
4. FE warehouse: thêm ô chọn dự án (useWorkspace().allProjects), lọc client-side.

**Files:**
  - backend/src/controllers/bidAnalysisController.js — prDetailByItemCode map + prDetailId trong contractLines
  - backend/src/controllers/arrivalsController.js — fallback item/project, lọc theo projectCode
  - frontend/src/app/warehouse/page.tsx — dropdown dự án + filterProject

**Verify:** `node --check` + `tsc` 0 lỗi. GET /arrivals: 7 dòng hiện tên VT + dự án 25-VPI-I-095;
lọc ?projectCode=25-VPI-I-095 → 7 dòng. (Dòng CŨ vẫn thiếu itemCode do prDetailId đã null từ trước
+ ContractDetail không có cột itemCode; PO tạo mới sau fix sẽ có.)

**Rollback:** `git checkout -- backend/src/controllers/bidAnalysisController.js backend/src/controllers/arrivalsController.js frontend/src/app/warehouse/page.tsx`

**Chưa làm (đề xuất ibshi1-f4, ngoài phạm vi):** phân trang / gộp theo số HĐ cho màn Hàng về khi
dữ liệu lên hàng trăm–nghìn dòng (263 dòng demand/dự án). listArrivals hiện không take/skip. Cần task riêng.

---

### 2026-09-23 | bugfix: màn Hàng về & QC ẩn HĐ chưa về → hợp đồng mới không bao giờ hiện

**What:** ibshi1-f4 bắt: listArrivals mặc định lọc `arrivedDate != null` (ẩn dòng chưa về), mà ngày
hàng về CHỈ đặt được từ chính màn đó → bế tắc, HĐ mới (PO-260923-001, arrivedDate null) không hiện.
Vá: mặc định hiện TẤT CẢ; hasArrived='arrived'|'pending' để lọc. FE thêm chip lọc "Tất cả / Chờ về /
Đã về" (client-side) + fetchArrivals nhận hasArrived.

**Files:**
  - backend/src/controllers/arrivalsController.js — listArrivals: bỏ lọc mặc định, hỗ trợ hasArrived
  - frontend/src/lib/api.ts — fetchArrivals nhận hasArrived
  - frontend/src/app/warehouse/page.tsx — chip lọc "Tất cả/Chờ về/Đã về" + filterArrived

**Verify:** `node --check` + `tsc` 0 lỗi. GET /arrivals mặc định trả 7 dòng (1 đã về, 6 chờ về, gồm PO-260923-001).

**Rollback:** `git checkout -- backend/src/controllers/arrivalsController.js frontend/src/lib/api.ts frontend/src/app/warehouse/page.tsx`

---

### 2026-09-23 | bugfix: React key warning ở bảng Quản lý Hợp đồng (HopDongPage tbody)

**What:** Cùng lỗi như /bao-gia trước đó — map trong `<tbody>` trả fragment rút gọn `<>` bọc 2 `<tr>`,
key đặt ở tr con thay vì fragment. Đổi `<>` → `<Fragment key={key}>`. Chỉ warning, không ảnh hưởng.
**Files:** frontend/src/app/hop-dong/page.tsx
**Verify:** `npx tsc --noEmit` 0 lỗi.
**Rollback:** `git checkout -- frontend/src/app/hop-dong/page.tsx`

---

### 2026-09-23 | ui: màn Hàng về & QC — thay window.prompt/confirm bằng form popup

**What:** Chủ đầu tư/ibshi1-f4 yêu cầu bỏ hộp thoại trình duyệt trên /warehouse (7 chỗ: 4 prompt +
3 confirm). Nặng nhất: "Ghi nhận hàng về" cũ bắt điền 2 prompt nối tiếp (ngày → SL), Huỷ ở hộp 2
vẫn ghi ngày. Gộp thành form popup:
- Ghi nhận hàng về: ngày (date) + SL thực giao (kèm "đặt hàng X uom" + cảnh báo lệch, vẫn cho lưu).
- Bàn giao SX: ngày. Mời QC: ghi chú + cảnh báo chưa có ngày hàng về.
- Header form hiện tên VT + quy cách + số HĐ + NCC (biết đang ghi dòng nào — quan trọng khi hàng trăm dòng).
- Esc / bấm ra ngoài / nút Huỷ (không ghi gì); tự focus ô đầu.
- 3 confirm (huỷ bàn giao, xoá biên bản QC) → dùng useConfirm (popup hệ).

**Files:**
  - frontend/src/components/mua-hang/ArrivalActionDialog.tsx (mới)
  - frontend/src/app/warehouse/page.tsx — dùng ArrivalActionDialog + useConfirm; bỏ hết prompt/confirm native

**Verify:** grep prompt/confirm native /warehouse = 0; `tsc` 0 lỗi; /warehouse serve 200.
**Rollback:** `git checkout -- frontend/src/app/warehouse/page.tsx && rm frontend/src/components/mua-hang/ArrivalActionDialog.tsx`

---

### 2026-09-23 | ui: tạo PO lỗi mạng vẫn refresh đợt (tránh nút "Tạo PO" hiện tiếp dù đã CONTRACTED)

**What:** Khi createPoFromBid lỗi MẠNG (vd backend --watch restart) sau lúc PO đã tạo xong ở
backend, handleCreatePO không refresh → UI kẹt trạng thái cũ (APPROVED), nút "Tạo PO" vẫn hiện
dù đợt đã CONTRACTED → bấm lại ra 409. Nay catch của handleCreatePO cũng gọi fetchBidAnalyses +
reloadDetail để đồng bộ trạng thái thật (đã CONTRACTED → nút tự đổi "Đã có PO — Xem /hop-dong").

**Files:** frontend/src/app/duyet/page.tsx — thêm refresh trong catch của handleCreatePO.
**Verify:** `npx tsc --noEmit` 0 lỗi.
**Rollback:** `git checkout -- frontend/src/app/duyet/page.tsx`

---

### 2026-09-23 | ui: thay window.confirm() ở màn Duyệt bằng popup trong app

**What:** Hộp thoại xác nhận dùng `window.confirm()` (giao diện trình duyệt, không theo theme).
Thêm hook dùng chung `useConfirm()` (popup promise-based) và thay 4 chỗ confirm ở /duyet:
giao cả gói NCC, tự chọn giá thấp nhất, Trình BGĐ duyệt, Tạo PO.

**Files:**
  - frontend/src/components/ConfirmDialog.tsx (mới) — hook useConfirm() + popup
  - frontend/src/app/duyet/page.tsx — thay 4 window.confirm() bằng await askConfirm()

**Verify:** `npx tsc --noEmit` 0 lỗi; grep confirm( native trong /duyet = 0; /duyet serve 200.

**Rollback:** `git checkout -- frontend/src/app/duyet/page.tsx && rm frontend/src/components/ConfirmDialog.tsx`

**Còn native:** màn Hàng về (/warehouse) còn confirm/prompt của handleRequestQc/handleSetArrived
— dùng lại useConfirm được, làm sau nếu cần (chưa trong phạm vi lần này).

---

### 2026-09-21 | bugfix: ghi SL thực giao (updateArrival) không báo grn.received → Kho ERP không nhập được

**What:** ibshi1-f4 bắt: màn Hàng về ghi deliveredQty qua `updateArrival` KHÔNG bắn grn.received
(chỉ receiveMaterial mới bắn, mà chưa màn nào gọi). Hệ quả: ERP không biết hàng về → dù QC đạt,
Kho ERP vẫn trống, không nhập được (PO receivedQty=0, 0 phiếu kho). Vá: `updateArrival` khi có
`deliveredQty` trong body → bắn `grn.received` (fire-and-forget, sau response, KHÔNG cộng tồn).

**Files:**
  - backend/src/controllers/arrivalsController.js — updateArrival bắn grn.received {remoteId=cd.id, grnCode, poCode, receivedDate, lines:[{itemCode,itemName,quantity,uom}]}

**Verify:** `node --check` OK. PATCH /arrivals/:id {arrivedDate, deliveredQty:480} → 200, deliveredQty ghi, grn.received bắn đi.

**Rollback:** `git checkout -- backend/src/controllers/arrivalsController.js`

**Lưu ý test:** 2 PO test (PO-260917-001/002) có ContractDetail.prDetailId=null (PO từ bid demo,
không nối PR) → itemCode=null, ERP không khớp dòng. Muốn thử trọn vẹn Kho-nhập: tạo RFQ MỚI từ
nhu cầu ERP (25-VPI-I-095 đã có 263 dòng đủ mã) → PO sinh ra mang itemCode thật.

---

## 2026-09-18

### 2026-09-18 | bugfix: dropdown dự án dùng list mock 4 → đọc 31 dự án thật (nhiều màn)

**What:** ibshi1-f4 báo dropdown dự án hard-code 4 dự án mock ('p001'..'p004', có 2 mã ma
25-STV-I-082 / 24-GAS-I-071 không có trong DB) nên 31 dự án ERP đẩy sang chọn không được.
CreateRfqModal đã sửa từ 14/09 (đọc fetchProjects). Nay sửa nốt các màn còn dùng PROJECTS mock,
chuyển sang `useWorkspace().allProjects` (đã nạp từ GET /api/v1/projects, tự cập nhật theo project.upserted).

**Files:**
  - frontend/src/app/bao-gia/page.tsx — dropdown upload báo giá
  - frontend/src/app/hop-dong/page.tsx — lọc dự án
  - frontend/src/app/thanh-toan/page.tsx — lọc dự án (3 chỗ: config + 2 dropdown)
  - frontend/src/components/ImportRfqBatchModal.tsx — dropdown (giữ PROJECTS làm fallback init)

**Verify:** `npx tsc --noEmit` 0 lỗi. GET /api/v1/projects trả 31 dự án.

**Rollback:** `git checkout -- frontend/src/app/bao-gia/page.tsx frontend/src/app/hop-dong/page.tsx frontend/src/app/thanh-toan/page.tsx frontend/src/components/ImportRfqBatchModal.tsx`

**Đã sửa nốt (chọn b — bỏ fab-category demo):** `TrangVatTu.tsx` (màn Yêu cầu mua) chuyển sang
`useWorkspace().allProjects` (id thật) cho ô chọn dự án upload PR + fetchPRList + UploadModal +
UpdateProcurementModal; **gỡ bỏ** code fab-category demo (FAB_CAT_MAP/getActiveFabCategories keyed
id mock 'p001' — vốn là dead code + mock). Đã kiểm UpdateProcurementModal không ghi project.id
xuống backend. tsc 0 lỗi; /mua-hang serve 200.

---

### 2026-09-18 | feature: demand.upserted nhận thêm matCode / toBuyQty / grade / materialGroupCode

**What:** ERP sửa nguồn nhu cầu (đọc phiếu mua chuẩn hoá thay bản nháp thiết kế — main 014426a),
payload demand.upserted giờ có: matCode (MÃ KHO thật, có thể null), toBuyQty (số còn phải mua đã
trừ tồn), grade, materialGroupCode, source ("ERP-PR"|"ERP-BOM"). Handler `nhuCau` bên Commerce cập
nhật để lưu các field này vào PrDetail (đã có sẵn cột):
- matCode → PrDetail.matCode + matCodeSource='ERP_SYNC' (chỉ khi có; null thì để trống, KHÔNG lấy itemCode đắp).
- materialGroupCode → PrDetail.materialGroupCode.
- toBuyQty → PrDetail.toBuyQty (số ERP gửi, không còn ép = reqQty).
- grade/profile: đã map từ trước.
→ Dòng có matCode giờ bước "Kiểm tra tồn kho" (1b) mới tra được.

**Files:**
  - backend/src/controllers/erpSyncController.js — hàm `nhuCau`: map matCode/matCodeSource/materialGroupCode/toBuyQty

**Verify:** `node --check` OK. POST demand-upserted (payload mới, 2 dòng) trên dự án test
E2E-P12-169540 → dòng có mã: matCode='VLC-P010-101', matCodeSource='ERP_SYNC', materialGroupCode='VTC',
toBuyQty=1800.5 (≠ reqQty 2162.126); dòng không mã: matCode=null (không bịa). matCodeSource='ERP_SYNC'
không bị query nào loại; FE chỉ gắn nhãn riêng cho NOI_MAY_CHUA_DUYET.

**Rollback:** `git checkout -- backend/src/controllers/erpSyncController.js`

**Chờ user quyết:** ERP đề nghị xoá 2.248 dòng nhu cầu CŨ (dự án test, không mã, nguồn bản nháp) —
là XOÁ DỮ LIỆU nên chờ chủ đầu tư/user đồng ý, chưa làm.

---

### 2026-09-18 | feature: Tích hợp QC bước 5 — Phần 2 (frontend) màn Hàng về & QC

**What:** Nối giao diện với backend QC (Phần 1):
- **Nút "Mời QC"** trên mỗi dòng → gọi `requestQc(purchaseOrderId)` → bắn qc.requested sang ERP.
  Chặn nếu dòng chưa gắn PO; cảnh báo nếu chưa ghi ngày hàng về; báo rõ khi ERP chưa cấu hình.
- **Nhập SL thực giao:** `handleSetArrived` giờ hỏi thêm số lượng thực giao → `updateArrival({arrivedDate, deliveredQty})`.
- **Form nghiệm thu → chỉ-xem/ghi-chú:** đổi nhãn khu "Biên bản QC" thành "Kết quả nghiệm thu —
  QAQC/ERP" + dòng chú thích "nghiệm thu chính thức do QAQC bên ERP quyết, tự đồng bộ về"; nút
  "Thêm QC" đổi thành "Ghi chú nội bộ" (giữ chức năng nhưng reframe là ghi chú, không phải KQ chính thức).
- API: thêm `purchaseOrderId` vào ArrivalRow + listArrivals; thêm `requestQc()`.

**Files:**
  - frontend/src/app/warehouse/page.tsx — nút Mời QC + handler; handleSetArrived nhập deliveredQty; relabel khu QC
  - frontend/src/lib/api.ts — ArrivalRow.purchaseOrderId + hàm requestQc
  - backend/src/controllers/arrivalsController.js — listArrivals trả purchaseOrderId

**Verify:** `npx tsc --noEmit` 0 lỗi; R-13 sạch (chỉ comment); GET /warehouse → 200 (Next compiled).

**Rollback:** `git checkout -- frontend/src/app/warehouse/page.tsx frontend/src/lib/api.ts backend/src/controllers/arrivalsController.js`

---

### 2026-09-18 | feature: Tích hợp QC bước 5 — Phần 1 (backend) qc.requested / qc.decided / grn.received

**What:** Nối bước "Hàng về & QC" với ERP (chủ đầu tư chốt phân vai: MỜI QC là của TM, NGHIỆM THU
là của QAQC bên ERP). Backend:
- **Ra:** `POST /api/v1/pos/:poId/request-qc` → stamp qcInvitationDate cho các dòng PO + bắn
  `qc.requested` sang ERP (guiErp). ERP lập biên bản NT-<poCode>, trả inspectionId.
- **Ra:** `receiveMaterial` giờ bắn `grn.received` (fire-and-forget) khi tạo GRN.
- **Vào:** `POST /api/v1/sync/qc-decided` (mount trước CSRF, Bearer ERP_SYNC_KEY) → ghi kết quả
  nghiệm thu ERP vào InspectionRecord (per dòng, khoá reportNo=inspectionCode, idempotent).

**Files:**
  - backend/src/controllers/erpSyncController.js — thêm handler `ketQuaQC` + export
  - backend/src/routes/erpSyncRoutes.js — route `/qc-decided`
  - backend/src/controllers/poController.js — thêm `requestQc` + export; receiveMaterial bắn grn.received
  - backend/src/routes/procurementRoutes.js — route `/pos/:poId/request-qc`

**Verify (local, backend --watch):**
  - qc-decided không/sai khoá → 401; qc-decided PASSED (khoá thật) trên PO-260917-001 → 200, ghi 2 InspectionRecord "Đạt".
  - request-qc (token+CSRF) → 200, ERP nhận & trả inspectionId cmu6bruwa…; request-qc không token → 403 (CSRF chặn trước như mọi route POST).

**Rollback:** `git checkout -- backend/src/controllers/erpSyncController.js backend/src/routes/erpSyncRoutes.js backend/src/controllers/poController.js backend/src/routes/procurementRoutes.js`

**REV 18/09 (ibshi1-f4 review 2 chiều bắt lỗi):** ketQuaQC (1) KHÔNG còn tự suy inspectedQty/
acceptedQty từ contractQty — qc.decided chỉ có kết luận chung, không có SL theo dòng; để 0 để
khỏi bịa số căn cứ thanh toán (số thực đạt chờ sự kiện Kho nhập sau). (2) remarks cấp biên bản
được gắn nhãn "[Kết luận chung — <người>]" thay vì chép nguyên vào từng dòng. Re-verify: 2 dòng
"Đạt", qty 0/0.

**Còn lại (Phần 2 — FE):** ô nhập SL thực giao theo dòng PO (gọi /receipts/receive), nút "Mời QC"
(gọi request-qc) ở màn Hàng về & QC, chuyển form nghiệm thu bên Commerce sang CHỈ-XEM (giữ ghi
chú nội bộ, hiển thị kết quả ERP). Lưu ý nợ kỹ thuật: receiveMaterial hiện CỘNG tồn ngay khi nhận
— trái với "tồn chỉ tăng sau QC đạt" (chưa sửa, ngoài phạm vi Phần 1).

---

## 2026-09-17

### 2026-09-17 | bugfix: PO tạo từ BID không hiện trên /hop-dong (contractNo=null)

**What:** `createPoFromBid` tạo ContractDetail với `contractNo=null`; `contractController.listContracts`
lọc cứng `contractNo: { not: null }` → mọi hợp đồng vừa tạo bị loại sạch, người dùng bấm
"Xem /hop-dong" thấy TRỐNG (tưởng mất dữ liệu). Đồng nghiệp phiên ERP (ibshi1-f4) phát hiện & báo.
Vá: khi tạo PO từ bid, đặt `contractNo = po.poCode` (số HĐ TẠM) + `contractDate = now`. TM ký xong
thay bằng số hợp đồng thật. Backfill 3 dòng cũ (PO-260917-001/002) trên DB local.

**Files:**
  - backend/src/controllers/bidAnalysisController.js — vòng tạo contractDetail: thêm contractNo=po.poCode, contractDate

**Verify:** `node --check` OK. Backfill xong → `GET /api/v1/contracts` trả 2 HĐ (trước: 0).

**Rollback:** `git checkout -- backend/src/controllers/bidAnalysisController.js`
  (dữ liệu backfill: `UPDATE "ContractDetail" SET "contractNo"=NULL WHERE "dataSource"='BID_QUOTE'` nếu cần)

**Ghi chú:** VSAN bị xếp `contractType=IMPORT` — do bản ghi vendor để sai `vendorType` (lỗi DỮ LIỆU,
code đọc đúng ở dòng ~1744). Chưa sửa data; chờ xác nhận.

---

### 2026-09-17 | bugfix: React key warning ở bảng Báo giá (BaoGiaContent tbody)

**What:** Cảnh báo console "Each child in a list should have a unique key" trong `<tbody>` màn
Báo giá. Callback `filtered.map` trả về fragment rút gọn `<>…</>` bọc 2 `<tr>` — key đặt ở `<tr>`
bên trong, nhưng React cần key ở phần tử NGOÀI CÙNG của map (fragment), mà `<>` không nhận key.
Đổi `<>` → `<Fragment key={b.id}>`, bỏ key thừa ở tr con. Chỉ là warning, không crash.

**Files:**
  - frontend/src/app/bao-gia/page.tsx — import Fragment; map dùng `<Fragment key={b.id}>` thay `<>`

**Verify:** `npx tsc --noEmit` 0 lỗi. Sau F5, console không còn warning key ở /bao-gia.

**Rollback:** `git checkout -- frontend/src/app/bao-gia/page.tsx`

---

## 2026-09-14

### 2026-09-14 | bugfix: dropdown dự án ở modal Tạo RFQ dùng list cứng (4) thay vì DB (30)

**What:** CreateRfqModal đổ dropdown "Dự án" từ hằng `PROJECTS` (hardcode 4 dự án) nên không
chọn được các dự án ERP đồng bộ sang (30 dự án trong DB). Nạp từ `fetchProjects()` (GET
/api/v1/projects), fallback về list cứng nếu lỗi.

**Files:**
  - frontend/src/components/CreateRfqModal.tsx — thêm state `projectList` + useEffect gọi fetchProjects; dropdown map theo projectList

**Verify:** `npx tsc --noEmit` 0 lỗi; `GET /projects` trả 30 dự án. Trước: dropdown chỉ 4.

**Rollback:** `git checkout -- frontend/src/components/CreateRfqModal.tsx`

---

### 2026-09-14 | bugfix: modal RFQ/Báo giá thiếu Bearer token → 401 (R-17)

**What:** CreateRfqModal, EnterVendorQuoteModal, ImportRfqBatchModal gọi API bằng
`credentials:'include'` (cookie) nhưng KHÔNG gắn Authorization Bearer. Cookie không chạy
cross-port trên HTTP local (localhost:3001→5005) → mọi lời gọi 401. Triệu chứng: bấm
"Tạo RFQ mới" báo "Lỗi tải PR items" + "Không có PR item ở trạng thái Chờ báo giá". Thêm
helper `authHeader()` (đọc localStorage `ibshi_token`) và gắn vào mọi fetch của 3 modal.

**Files:**
  - frontend/src/components/CreateRfqModal.tsx — 4 fetch (items-for-bidding, preview-bidcode, from-pr, from-pr-bulk-by-group)
  - frontend/src/components/EnterVendorQuoteModal.tsx — 4 fetch (bid detail, upload-quote, confirm-quote-upload, quotes)
  - frontend/src/components/ImportRfqBatchModal.tsx — 2 fetch (export-template, import-rfq-batch)

**Verify:** `npx tsc --noEmit` 0 lỗi. `GET /prs/items-for-bidding?projectCode=25-VPI-I-095`
kèm Bearer → 200, 3 dòng (curl). Trước khi vá: log backend ghi 401 cho chính request này.

**Rollback:** `git checkout -- frontend/src/components/CreateRfqModal.tsx frontend/src/components/EnterVendorQuoteModal.tsx frontend/src/components/ImportRfqBatchModal.tsx`

**Ghi chú:** cùng họ lỗi R-17 (SelectionModeChooser quên Authorization, đã sửa 14/08). Nên rà
các modal/fetch còn dùng `credentials:'include'` mà chưa có token trong đợt dọn sau.

---

### 2026-09-14 | feature: Duyệt nội bộ → Trình BGĐ duyệt qua ERP → BGĐ duyệt xong mới tạo PO

**What:** Đổi luồng bước 3 (So sánh & Duyệt). Trước đây TM chọn NCC rồi TỰ tạo PO ngay ở ecom.
Nay: chọn NCC → **Trình BGĐ duyệt** (bắn `bid.submitted` trọn bảng so giá sang ERP) → đợt chuyển
`PENDING_APPROVAL` → BGĐ duyệt bên ERP → ERP gọi `approval-decided` → `APPROVED` → **mới** tạo PO
được. Endpoint `submit-to-erp` đã có sẵn ở BE nhưng UI chưa nối — nay nối + thêm chốt trạng thái.

**Files:**
  - backend/src/controllers/erpApprovalController.js — trinhDuyet: set status `PENDING_APPROVAL` (thay `SELECTED`)
  - backend/src/controllers/erpSyncController.js — approval-decided: APPROVED→`APPROVED` (thay `SELECTED`), REJECTED→`EVALUATING`
  - backend/src/controllers/bidAnalysisController.js — createPoFromBid: chốt `status==='APPROVED'` mới cho tạo PO (409 needApproval nếu chưa); selectItemVendor: đổi NCC khi PENDING/APPROVED → kéo về EVALUATING
  - backend/src/controllers/bidSelectionModeController.js — autoSelectMinPrice + upsertGroupSelection: đổi NCC khi PENDING/APPROVED → về EVALUATING
  - frontend/src/lib/bid-status.ts — thêm status `PENDING_APPROVAL` (Chờ BGĐ duyệt) + `APPROVED` (BGĐ đã duyệt)
  - frontend/src/lib/api.ts — thêm `submitBidToErp(bidId)` → POST submit-to-erp
  - frontend/src/app/duyet/page.tsx — nút "Trình BGĐ duyệt" + badge trạng thái; nút "Tạo PO" chỉ bật khi APPROVED

**Verify:** `node --check` 4 file BE OK · `npx tsc --noEmit` frontend 0 lỗi.
  - Chưa APPROVED gọi create-po → **409 needApproval** (curl với token hợp lệ).
  - Kịch bản đủ: chọn NCC → Trình BGĐ (cần ERP_API_URL+ERP_WEBHOOK_SECRET) → ERP POST
    `/api/v1/sync/approval-decided {decision:'APPROVED'}` → status APPROVED → Tạo PO.

**Rollback:** `git checkout -- backend/src/controllers/erpApprovalController.js backend/src/controllers/erpSyncController.js backend/src/controllers/bidAnalysisController.js backend/src/controllers/bidSelectionModeController.js frontend/src/lib/bid-status.ts frontend/src/lib/api.ts frontend/src/app/duyet/page.tsx`

**Ghi chú:** (1) Cần **deploy** lên ecom.ibshi.vn mới có hiệu lực (chưa push/deploy theo rule).
(2) `POST /api/v1/pos/generate` (luồng PR→PO cũ, dùng ở usePRData) KHÔNG bị chốt này — có Gate 2
riêng; chưa siết theo yêu cầu, chờ quyết. (3) CHANGES_LOG > 500 dòng (3260) — compaction đang tới hạn.

---

## 2026-09-24 — CI/CD: vá build + dựng đường deploy production commerce

**Bối cảnh:** deploy production lần đầu cho commerce → lộ 2 lớp lỗi.

**1. Build đỏ (`npm ci`)** — `frontend/package-lock.json` ghi tailwindcss 4.2.2 nhưng
`package.json` pin 4.1.13 → `npm ci` strict từ chối. Fix: `npm install` đồng bộ lock về 4.1.13.
Verify npm ci pass (temp dir sạch, "added 386 packages"). Commit `3c7b67a` → **Build & Push Images #9 XANH**
(cả backend + frontend đẩy ghcr OK).

**2. Deploy đỏ (`cd /opt/apps/ibshi1_cm: No such file or directory`)** — KHÔNG phải lỗi code.
Server production chưa provisioning: workflow chỉ `cd $APP_DIR && docker compose pull && up -d`,
không clone/không tạo `.env`. Cần dựng tay 1 lần.

**Files thêm/sửa:**
- `docker-compose.prod.yml` (mới) — compose image-based (pull ghcr `${IMAGE_TAG}`), backend+frontend,
  DB NGOÀI stack (ibshi_cm đã tồn tại — postgres service để comment), cổng loopback 7090/7091
  (ERP đã chiếm 7070+6379).
- `deploy/production.env.example` (mới) — .env mẫu đủ biến gồm ERP integration (ERP_API_URL,
  ERP_WEBHOOK_SECRET, ERP_SYNC_KEY, CSRF_SECRET, PUBLIC_BASE_URL).
- `deploy/PRODUCTION_SERVER_SETUP.md` (mới) — checklist dựng server 1 lần (người vận hành).
- `.github/workflows/deploy-production.yml` — `APP_DIR: /opt/apps/ibshi1_cm` → `/opt/apps/ibshi_cm`
  (nhất quán convention ERP `/opt/apps/ibshi_tm` = tên DB).

**Quyết định (user xác nhận):** đổi tên thư mục về `ibshi_cm`; DB dùng bản prod sẵn có (không dựng mới).

**Rollback:** revert commit; xoá 3 file mới; APP_DIR về `/opt/apps/ibshi1_cm`.
**Verify:** build #9 xanh; deploy chờ server provisioning xong (peer ERP xác nhận pattern:
thư mục app chỉ chứa docker-compose.yml + .env, ảnh từ ghcr).

---

## 2026-09-25 — fix(prod): "Failed to fetch" ở popup — fallback `||` rơi về localhost:5005 (R-13)

**Triệu chứng:** Trên prod (ecom.ibshi.vn), mở popup "Tạo RFQ" → 2 toast "Lỗi mạng: Failed to fetch".
Trang chính load data thật bình thường (dropdown dự án hiện đúng) nên KHÔNG phải lỗi proxy/CORS.

**Nguyên nhân:** 9 file component dùng `process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5005'`.
Build prod đặt `NEXT_PUBLIC_API_URL=''` (chuỗi rỗng → gọi /api tương đối). Nhưng `||` coi chuỗi rỗng
là falsy → **rơi về localhost:5005** → trình duyệt người dùng gọi vào máy họ → Failed to fetch.
`api.ts` (helper chính) dùng `??` nên đúng — đó là vì sao trang chính vẫn chạy.

**Fix:** đổi `||` → `??` (nullish) ở cả 9 file: chuỗi rỗng được giữ (→ /api tương đối ở prod),
undefined vẫn fallback localhost (→ dev không đổi hành vi). Vi phạm R-13 (hardcode localhost).
Files: alerts/page, alerts/MarkResolvedButton, duyet/page, bid/BidRowActions, CreateRfqModal,
EnterVendorQuoteModal, ImportRfqBatchModal, mua-hang/TrangVatTu, ErrorBoundary.

**Verify:** `grep NEXT_PUBLIC_API_URL || localhost` = 0 chỗ; `tsc --noEmit` = 0 lỗi.
**Rollback:** đổi `??` về `||` (không nên — sẽ tái lỗi prod).
**Cần:** rebuild image + deploy tag mới thì prod mới hết lỗi (đây là build-time env).
