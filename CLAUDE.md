# CLAUDE.md — Project rules (HARD RULES — auto-load mỗi session)

> Đây là rule **bắt buộc** áp dụng cho mọi session Claude Code làm việc trong folder VẬT TƯ.
> Đọc trước khi làm bất cứ việc gì.

## ⏰ BƯỚC 0 — ĐỌC `_NOW.md` TRƯỚC TIÊN (BẮT BUỘC)

**Đọc `/Users/trinhhuuhung/Desktop/HUNGAI/HUNGTH OBSIDIAN V/HUNGTH OBSIDIAN/_NOW.md` ĐẦU TIÊN** trước khi đọc rule khác.

**Lý do:** Claude knowledge cutoff = end of May 2025 → dễ assume "hôm nay" sai. `_NOW.md` chứa năm/ngày/tuần thực, refresh mỗi 5 phút (cron) hoặc khi anh chạy `bash scripts/update_now.sh`.

**Áp dụng khi:**
- Viết entry CHANGES_LOG, STATE.md, ISS-XXXX → dùng date trong `_NOW.md`
- Tạo filename inbox `YYYYMMDD_HHMMSS_<from>_<topic>.md` → check `_NOW.md`
- Commit message với date → check `_NOW.md`
- Nếu context có timestamp khác `_NOW.md` → `_NOW.md` thắng

## 🧠 HARD RULE — Model Selection (mandatory)

- **Default model:** `claude-sonnet-4-6` (Sonnet 4.6 — production code workhorse)
- **KHÔNG tự switch Opus** mà không có DA approval
- **Lý do:** Opus = tài nguyên khan hiếm (40h/tuần Max 20 plan), dành cho DA strategic. CPVT có 480h Sonnet thoải mái.
- **Request Opus khi cần** (rare — debug race condition đa file, architecture decision không có spec, migration rollback):
  - Tạo `_inbox/da/<ts>_cpvt_request-opus-for-<task>.md`
  - DA review trong 4h → approve hoặc decline
  - CPVT switch Opus, làm xong, switch lại Sonnet

## 🤖 HARD RULE — DA Master Orchestration (mandatory 2026-05-27)

- **CPVT = Worker dưới DA Master** (Tier 1, parent = da)
- **KHÔNG bypass DA:** mọi task LỚN (> 1h work) phải qua directive DA, KHÔNG paste prompt thẳng từ Hưng
- **Nếu Hưng paste trực tiếp** (quick fix, < 30 phút): CPVT PHẢI publish event `external-task-done` để DA biết
- **Reply mọi directive DA** trong vòng 1 session pickup (ack qua `_inbox/da/...acknowledged.md`)
- **Audit trail mandatory:** Mọi commit production có entry CHANGES_LOG + AuditLog DB
- **DA quyết priority cross-session, KHÔNG CPVT** (CPVT propose được, DA decide)
- **Escalate Hưng qua `_inbox/hung/`** nếu directive DA vi phạm hard rule này (rare)


## 🆔 Session identity = CPVT (Code Platform Vật Tư) — Tier 1, parent = MGR

Session này thuộc multi-session protocol tier-based:
- **Tier 0** = MGR (Manager) at vault root `_sessions/`
- **Tier 1** = CPVT (this) + OCRP + DA
- **Tier 2** = sub-sessions on-demand (cpvt-fe, cpvt-be, cpvt-db, ...)

Refs: [SESSION_IDENTITY.md](SESSION_IDENTITY.md), [BACKLOG.md](BACKLOG.md), [../HUNGTH OBSIDIAN/_sessions/MANAGER.md](../_sessions/MANAGER.md), [PROTOCOL.md](../_sessions/PROTOCOL.md).

**Bắt buộc khi start session:**
1. Đọc [MANAGER dashboard MAIN.md](../_sessions/_dashboard/MAIN.md) (Hưng entry point) + report status MGR
2. Check `../_sessions/_inbox/cpvt/*.md` (unprocessed) — xử lý theo PROTOCOL §4
3. Đọc [BACKLOG.md](BACKLOG.md) → biết pending tasks P0/P1
4. Update `../_sessions/_shared/STATE.md` section "## CPVT" + `_sessions/_dashboard/SESSIONS_OVERVIEW.md` với last_seen
5. Khi muốn request session khác → tạo message vào _inbox của họ, KHÔNG edit trực tiếp workspace họ
6. Khi DONE task → move từ BACKLOG.md sang CHANGES_LOG.md

**⚠️ Khi có NHIỀU PHIÊN cùng làm trong workspace này** (vd phiên kiểm thử + phiên "Code vật tư"
chạy song song): bắt buộc theo skill **`IBSHI_Skill_SESSION_PROTOCOL_V2`**
([.claude/skills/IBSHI_Skill_SESSION_PROTOCOL_V2/SKILL.md](.claude/skills/IBSHI_Skill_SESSION_PROTOCOL_V2/SKILL.md)).
PROTOCOL.md ở `_sessions/` chỉ lo nhiều phiên ở **khác** workspace nhắn tin cho nhau; skill này lo
tình huống nguy hiểm hơn — nhiều phiên trong **CÙNG** một kho git, cùng một cơ sở dữ liệu, cùng lúc.
Luật quan trọng nhất: **chỉ `git add` đúng đường dẫn mình sở hữu, KHÔNG BAO GIỜ `git add -A`**
khi có phiên khác đang chạy (17/08/2026: một commit "nạp dữ liệu Excel" đã nuốt trọn 5 file tài liệu
của phiên kiểm thử vì `git add -A`). V2 có sẵn hook chặn việc này —
xem `references/co-che-chan.md` để bật. V1 đã lưu trữ ở `archive/skills/`.

---

## 🔥 RULE CỨNG #0 — CẤM TỰ ĐỘNG `git push` (zero tolerance)

> **Nguồn gốc:** Vi phạm lặp lại nhiều lần — 2026-06-05 Hưng catch và cấm tuyệt đối.

❌ **TUYỆT ĐỐI KHÔNG** chạy `git push` sau commit, kể cả khi:
- Vừa commit xong một chuỗi task
- Đang làm docs/rule update
- User nói "commit đi" hay "lưu lại" — commit ≠ push

✅ **CHỈ push khi Hưng nói explicit một trong các lệnh:**
- "push git", "push lên", "đẩy lên remote", "push origin"

**Sau commit → DỪNG hoàn toàn.** Không hỏi "anh có muốn push không?" — chỉ im và chờ lệnh.

---

## 🔥 RULE CỨNG #1 — Log mỗi thay đổi

**MỌI** lần sửa code phải:
1. Đọc [CHANGES_LOG.md](CHANGES_LOG.md) entry gần nhất cho file định sửa
2. Edit code
3. Verify hot-reload + curl trigger compile
4. **Add entry mới vào CHANGES_LOG.md** (timestamp + files + verify + rollback)
5. Báo user: "Đã sửa + browser-ready" với link route

**Template entry** ở cuối CHANGES_LOG.md.

---

## 🔥 RULE CỨNG #2 — Auto-compact log (tự kích hoạt)

Sau mỗi lần edit CHANGES_LOG.md, Claude PHẢI:
1. Check `wc -l CHANGES_LOG.md`
2. Nếu **> 500 dòng** → chạy ngay `./scripts/compact_logs.sh`
3. Script tự cắt entries cũ hơn 30 ngày sang `archive/CHANGES_LOG_until_<date>.md` + update `CHANGES_LOG_INDEX.md`

Tương tự cho **DEVOPS_NOTES.md > 800 dòng** → cảnh báo (manual review, không auto-cắt vì content quan trọng).

**KHÔNG SKIP** rule này — nếu bỏ qua, lịch sử mất + tăng cost token theo thời gian.

---

## 🔥 RULE CỨNG #3 — Đọc DEVOPS_NOTES trước khi xử lý infra/setup

[DEVOPS_NOTES.md](DEVOPS_NOTES.md) có 6+ gotchas đã ghi (tailwindcss resolver, embedded PG crash, multer UTF-8, etc.). **KHÔNG được giải lại** issue đã có trong notes — chỉ apply workaround đã có.

---

## 🔥 RULE CỨNG #4 — Servers chạy trong terminal riêng

KHÔNG dùng `nohup ... & disown` qua Claude harness cho servers — bị kill cross-turn. User PHẢI tự chạy 3 commands trong 3 terminal tabs:

```sh
# Tab 1 - PG
cd backend && rm -f pg_data/postmaster.pid && /opt/homebrew/opt/postgresql@18/bin/pg_ctl -D pg_data start -o "-p 54321"

# Tab 2 - Backend
cd backend && npm run dev

# Tab 3 - Frontend
cd frontend && PORT=3001 NEXT_PUBLIC_API_URL=http://localhost:5005 npm run dev
```

Claude verify qua `curl` one-shot, không tự start.

---

## 🔥 RULE CỨNG #5 — Next 16 tailwind workaround

Project root cần symlink `tailwindcss` + `@tailwindcss` từ `frontend/node_modules/` (đã có). Nếu mất → Next compile hang. Restore bằng:
```sh
cd "VẬT TƯ" && mkdir -p node_modules && cd node_modules \
  && ln -sfn ../frontend/node_modules/tailwindcss tailwindcss \
  && ln -sfn ../frontend/node_modules/@tailwindcss @tailwindcss
```

---

## 🔥 RULE CỨNG #6 — Schema migration KHÔNG dùng `prisma migrate dev`

Sẽ reset DB → mất data 1,578 BID_QUOTE + 1,416 INVOICE + 4,440 Materials.

**Ba bước, KHÔNG được bỏ bước 2.** Chạy `psql` xong mà không lưu thành migration là DB có
thay đổi còn repo thì không — máy khác dựng lên sẽ thiếu, mà `migrate status` vẫn báo
"up to date" nên không ai phát hiện.

```sh
# 1. Sinh SQL từ chênh lệch DB ↔ schema
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script > /tmp/migration.sql

# 2. LƯU THÀNH MIGRATION (bước hay bị bỏ)
mkdir -p prisma/migrations/$(date +%Y%m%d%H%M%S)_<ten_ngan_gon>
#    → chép /tmp/migration.sql vào đó, SỬA LẠI CHO IDEMPOTENT (xem dưới)
#    → chạy migration đó bằng psql thay vì chạy file /tmp
npx prisma migrate resolve --applied <ten_thu_muc_migration>   # ghi vào sổ

# 3. Cho Prisma client nhận field mới
npx prisma generate
```

### Viết cho IDEMPOTENT — bắt buộc

Máy dev cũ đã áp tay, máy mới thì chưa. Migration phải chạy được trên CẢ HAI:

```sql
CREATE TABLE IF NOT EXISTS "Ten" (...);
ALTER TABLE "Ten" ADD COLUMN IF NOT EXISTS "cot" TEXT;
CREATE INDEX IF NOT EXISTS "ten_idx" ON "Ten"("cot");
```

Khoá ngoại KHÔNG có `IF NOT EXISTS` — phải bọc, không thì lần chạy thứ hai đổ:

```sql
DO $ BEGIN
  ALTER TABLE "A" ADD CONSTRAINT "A_b_fkey" FOREIGN KEY ("bId") REFERENCES "B"("id");
EXCEPTION WHEN duplicate_object THEN NULL; END $;
```

Idempotent ≠ không bao giờ báo lỗi. Chỉ mục UNIQUE trên bảng đang có dữ liệu trùng thì
**cứ để nó đổ** — đó là dấu hiệu dữ liệu sai, phải dọn trước, không nuốt lỗi rồi chạy tiếp.

### Kiểm tra: `migrate status` KHÔNG đủ tin

`migrate status` chỉ đối chiếu sổ migration với thư mục `prisma/migrations` — nó **không**
nhìn vào bảng thật. Lệnh duy nhất nói thật:

```sh
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script
# rỗng = khớp · ra SQL = DB đang lệch so với schema
```

> **Đã trả giá 11/09/2026:** nối đường đồng bộ với ERP, đẩy dữ liệu đổ 422 ba lần liên tiếp —
> thiếu `PurchaseRequisition.docNo`, rồi `PrDetail.matCode`, rồi thiếu hẳn bảng `MatCode`.
> Đo ra 58 dòng SQL chênh: 2 bảng + 9 cột + 7 chỉ mục, tích từ tháng 8/2026. Suốt thời gian
> đó `migrate status` vẫn báo "Database schema is up to date!".
> Bản vá: `prisma/migrations/20260911000000_sync_drift_matcode_accounting`.

Sau khi schema change → restart backend (kill + nohup) vì hot-reload không pickup Prisma client thay đổi.

---

## 🔥 RULE CỨNG #7 — Mỗi feature mới phải có

- ✅ Backend endpoint + verify qua curl **không có token → 401**
- ✅ Frontend UI + trigger compile curl HTTP 200
- ✅ Hot-reload verified (`tail -3 backend.log` thấy "Restarting" hoặc Turbopack rebuild)
- ✅ Entry vào CHANGES_LOG.md với rollback steps
- ✅ Nếu schema change → cũng update [DEVOPS_NOTES.md](DEVOPS_NOTES.md)
- ✅ `npx tsc --noEmit` → 0 errors trước khi báo done (xem **R-15**)
- ✅ `grep -r "localhost:5005" frontend/src/` → 0 kết quả (xem **R-13**)

---

## 🔥 RULE CỨNG #8 — NO BAND-AID — đối chiếu LONG_TERM_ROADMAP trước khi fix

Khi user yêu cầu fix bug nhỏ:
1. Đọc [LONG_TERM_ROADMAP.md](LONG_TERM_ROADMAP.md) → bug này thuộc nhóm A-H nào?
2. Nếu thuộc nhóm A-H **(pattern lặp)** → CẢNH BÁO user: "Đây là pattern lặp lần thứ N, đề xuất task Phase X" + lựa chọn:
   - Vẫn fix nhỏ ngay (band-aid)
   - HOẶC làm task Phase X (1 lần xử lý hết pattern)
3. Nếu user chọn band-aid → vẫn fix nhưng GHI ROUTE Phase X vào CHANGES_LOG entry để future "this is band-aid #N, see roadmap Phase X"

→ Mục tiêu: 22 fix/2 ngày → < 2 fix/tuần (theo KPI roadmap).

---

## 📚 Reference Files

| File | Mục đích | Update khi |
|---|---|---|
| `CLAUDE.md` (this) | Hard rules per project | Khi có rule mới universal |
| [BACKLOG.md](BACKLOG.md) | **Pending/upcoming tasks** | Add khi có task mới, move sang CHANGES_LOG khi DONE |
| [PLATFORM_COMPLETION_PLAN.md](PLATFORM_COMPLETION_PLAN.md) | **4 sprints lộ trình hoàn thiện** | Update mỗi sprint end + KPI review |
| [CHANGES_LOG.md](CHANGES_LOG.md) | Per-change audit trail | MỖI Edit code |
| [LONG_TERM_ROADMAP.md](LONG_TERM_ROADMAP.md) | 4 phases plan tránh fix nhỏ lặp | Mỗi tháng review KPIs |
| [DEVOPS_NOTES.md](DEVOPS_NOTES.md) | Gotchas + workarounds + setup | Issue mới + fix |
| [SESSION_IDENTITY.md](SESSION_IDENTITY.md) | CPVT identity + boot sequence | Khi đổi tier/parent |
| Cross-session: [../_sessions/](../_sessions/) | MANAGER + PROTOCOL + dashboard | Manager maintains |
| `CHANGES_LOG_INDEX.md` | Auto-generated archive index | Auto qua compact script |
| [scripts/compact_logs.sh](scripts/compact_logs.sh) | Auto-compact logs | Run khi log > threshold |

---

## 🔥 RULE CỨNG #9 — Checklist thêm API call mới (tránh auth bug R-01/R-02/R-14)

Mỗi khi thêm **fetch() / API route mới**, bắt buộc kiểm tra:

### FE side (mỗi fetch mới):
```typescript
// 1. Dùng api.ts helper hoặc tự attach header
const token = typeof window !== 'undefined' ? localStorage.getItem('ibshi_token') : null;
headers: token ? { Authorization: `Bearer ${token}` } : undefined
// 2. KHÔNG hardcode localhost:5005 → dùng API_URL const
// 3. Handle 401 → redirect login
if (res.status === 401) { router.push('/login'); return; }
```

### BE side (mỗi route mới):
```javascript
// 1. verifyToken middleware bắt buộc
router.get('/endpoint', verifyToken, controller);
// 2. Test không có token → expect 401
curl -s -o /dev/null -w "%{http_code}" http://localhost:5005/api/v1/endpoint  # → 401
// 3. CSRF_SKIP_PATHS: dùng short path (sau /api/v1 mount point)
// ví dụ: '/auth/login' KHÔNG phải '/api/v1/auth/login'
```

### Schema change (sau mỗi lần sửa prisma/schema.prisma):
```sh
npx prisma generate   # bắt buộc
# Restart backend thủ công (Ctrl+C + npm run dev)
# hot-reload KHÔNG pickup Prisma client mới
```

**Refs:** R-01 (Bearer token), R-02 (CSRF path), R-03 (Prisma restart), R-14 (verifyToken)

---

## ⚙️ Conversation compact (Claude Code side)

Khi conversation dài (> ~30 turns hoặc tool outputs to), Claude **chủ động** đề nghị user gõ `/compact` để giảm context size mà giữ được history quan trọng (file edits, decisions). Đừng đợi user yêu cầu.

---

## 🔥 RULE CỨNG #10 — LAN start (tự động, không hỏi)

Khi Hưng nói "test LAN", "chạy LAN", "sẵn sàng LAN", "start server" → Claude **tự làm hết**, không hỏi lại, trả link là xong.

### Quy trình (Claude tự chạy):

**Bước 1 — Lấy IP thực:**
```sh
ipconfig getifaddr en0
```

**Bước 2 — Cập nhật `frontend/.env.local`:**
```
NEXT_PUBLIC_API_URL=http://<IP>:5005
```

**Bước 3 — Cập nhật `backend/.env` (thêm IP mới vào ALLOWED_ORIGINS):**
```
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:3001,http://<IP>:3000,http://<IP>:3001,...
```

**Bước 4 — Start/restart services:**
```sh
# PG (nếu chưa chạy)
/opt/homebrew/opt/postgresql@18/bin/pg_ctl -D backend/pg_data status || \
  /opt/homebrew/opt/postgresql@18/bin/pg_ctl -D backend/pg_data start -o "-p 54321"

# Backend
pkill -f "node --watch src/app.js"; sleep 1
cd backend && nohup npm run dev > /tmp/backend.log 2>&1 &

# Frontend
pkill -f "next dev"; sleep 1
cd frontend && nohup env PORT=3001 npm run dev > /tmp/frontend.log 2>&1 &
```

**Bước 5 — Verify:**
```sh
sleep 5 && curl -s -o /dev/null -w "%{http_code}" http://localhost:5005/api/v1/auth/login \
  -X POST -H "Content-Type: application/json" -d '{"username":"hungth","password":"123456"}'
# Expect: 200 (bad credentials = 400/401, NOT 000)
curl -s -o /dev/null -w "%{http_code}" http://localhost:3001  # Expect: 307 (redirect to /login)
```

**Bước 6 — Trả kết quả:**
```
✅ LAN ready:
- Frontend: http://<IP>:3001
- Backend:  http://<IP>:5005
- Login: hungth / 123456
```

### Lưu ý:
- IP máy Mac có thể thay đổi mỗi khi reconnect WiFi → kiểm tra lại mỗi lần
- `NEXT_PUBLIC_*` là build-time env → frontend **phải restart** sau khi đổi `.env.local`
- CORS `ALLOWED_ORIGINS` → backend **phải restart** sau khi đổi `.env`
- Nếu `pg_ctl status` = running → KHÔNG start lại PG (gây conflict port)
