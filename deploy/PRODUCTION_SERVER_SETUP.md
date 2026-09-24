# Dựng server production cho IBS Commerce (làm TAY 1 lần)

> Workflow **Deploy IBS Commerce Production** chỉ `cd $APP_DIR && docker compose pull && up -d`.
> Nó KHÔNG clone repo, KHÔNG tạo thư mục, KHÔNG tạo `.env`. Những thứ đó phải có sẵn trên
> server trước lần deploy đầu. Tài liệu này = checklist dựng lần đầu (người vận hành: anh Quân).

## 0. Thống nhất tên thư mục (QUAN TRỌNG)

ERP trên server nằm ở `/opt/apps/ibshi_tm` (khớp DB `ibshi_tm`). Theo convention đó, commerce
nên là **`/opt/apps/ibshi_cm`** (khớp DB `ibshi_cm`).

Nhưng file `.github/workflows/deploy-production.yml` hiện đặt `APP_DIR: /opt/apps/ibshi1_cm`.
→ **Phải khớp nhau.** Chọn 1 trong 2:
- **(khuyến nghị)** Đổi workflow `APP_DIR` thành `/opt/apps/ibshi_cm`, và tạo thư mục cùng tên.
- Hoặc giữ workflow như hiện tại và tạo thư mục `/opt/apps/ibshi1_cm`.

Các bước dưới dùng `/opt/apps/ibshi_cm` — thay lại nếu chọn phương án kia.

## 1. Tạo thư mục app + đăng nhập ghcr

```bash
sudo mkdir -p /opt/apps/ibshi_cm
sudo chown $USER:$USER /opt/apps/ibshi_cm
cd /opt/apps/ibshi_cm

# ghcr login (dùng PAT read:packages hoặc GITHUB_TOKEN như runner)
echo "$GHCR_PAT" | docker login ghcr.io -u <github-username> --password-stdin
```

## 2. Đặt docker-compose.yml

Chép `docker-compose.prod.yml` từ repo → `/opt/apps/ibshi_cm/docker-compose.yml`
(ĐỔI TÊN — lệnh deploy chạy `docker compose` không kèm `-f` nên phải là tên mặc định):

```bash
# ví dụ: lấy 1 file thô từ repo
curl -fsSL -o docker-compose.yml \
  "https://raw.githubusercontent.com/liberico-ai/ibs-commerce/main/docker-compose.prod.yml"
# hoặc scp từ máy dev lên.
```

## 3. Tạo .env

Chép `deploy/production.env.example` từ repo → `/opt/apps/ibshi_cm/.env`, điền secret thật:

- `DATABASE_URL` → DB **ibshi_cm đã tồn tại** (KHÔNG tạo DB rỗng mới).
- `JWT_SECRET`, `CSRF_SECRET` → sinh mới trên server (`crypto.randomBytes(64)`).
- `ERP_API_URL`, `ERP_WEBHOOK_SECRET`, `ERP_SYNC_KEY` → **khớp với cấu hình bên ERP**
  (hỏi phía ERP để 2 chiều webhook + sync ký/verify đúng nhau).
- `ALLOWED_ORIGINS`, `PUBLIC_BASE_URL` → domain thật của commerce.

```bash
chmod 600 .env   # chứa secret
```

## 4. Cổng + proxy ngoài (anh Quân quyết)

- Stack commerce mở loopback: **frontend `127.0.0.1:7090`**, **backend `127.0.0.1:7091`**
  (ERP đã chiếm 7070 + 6379 → tránh).
- Frontend build với `NEXT_PUBLIC_API_URL=''` → gọi `/api` tương đối. Vì vậy **proxy ngoài**
  (nginx/Caddy trên host — lớp đang đứng trước ERP) phải route trên **cùng domain commerce**:

  | Đường dẫn | Trỏ tới |
  |---|---|
  | `/`               | `127.0.0.1:7090` (frontend) |
  | `/api/`           | `127.0.0.1:7091` (backend)  |
  | `/uploads/`       | `127.0.0.1:7091` (backend)  |

- TLS: do proxy ngoài terminate (giống ERP). `TRUST_PROXY=1` đã bật để rate-limit đọc đúng IP.

## 5. Deploy lần đầu (thử tay trước khi dùng workflow)

```bash
cd /opt/apps/ibshi_cm
IMAGE_TAG=sha-3c7b67a docker compose pull backend frontend
docker compose run --rm backend npx prisma migrate deploy
docker compose up -d --remove-orphans
docker compose ps
```

Kiểm tra:
```bash
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:7090        # 200/307
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:7091/api/v1/auth/login -X POST \
  -H 'Content-Type: application/json' -d '{"username":"x","password":"y"}'  # 400/401 (KHÔNG 000)
```

## 6. Từ lần sau — chỉ bấm workflow

GitHub → Actions → **Deploy IBS Commerce Production** → Run workflow → `image_tag = sha-xxxxxxx`.
Workflow tự pull tag đó, chạy migrate, up -d.

---

### Tóm tắt việc cần anh Quân
1. Tạo `/opt/apps/ibshi_cm` (hoặc `ibshi1_cm` nếu giữ nguyên workflow) trên server.
2. Đặt `docker-compose.yml` + `.env` (điền secret) như trên.
3. `docker login ghcr.io` để pull ảnh private.
4. Cấu hình proxy ngoài route domain commerce → 7090/7091 như bảng ở mục 4.
5. Xác nhận secret ERP (`ERP_WEBHOOK_SECRET`, `ERP_SYNC_KEY`, `ERP_API_URL`) khớp 2 bên.
