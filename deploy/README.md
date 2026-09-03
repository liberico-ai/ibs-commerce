# IBS Procurement — Deployment Guide

Stack: PostgreSQL 17 · Backend (Express/Prisma) · Frontend (Next.js 16 standalone) · Nginx reverse proxy — đóng gói bằng Docker Compose.


> **Hai chế độ triển khai:**
> | | File | Postgres | Nginx | Image |
> |---|---|---|---|---|
> | **All-in-one** (staging/1 máy) | `docker-compose.yml` | trong compose | trong compose | build tại chỗ |
> | **Production** (hạ tầng có sẵn) | `docker-compose.prod.yml` | service riêng bên ngoài | Nginx trên host | pull từ GHCR |
>
> Hướng dẫn bên dưới là chế độ **all-in-one**. Production xem mục
> [Triển khai PRODUCTION](#triển-khai-production-docker-composeprodyml) ở cuối file.

## Kiến trúc

```
                  ┌───────────────────────────┐
  Internet/LAN →  │  Nginx (443/80)           │
                  │  · SSL termination        │
                  │  · Rate limit (login/api) │
                  │  · Static caching         │
                  └─────┬──────────────┬──────┘
                        │              │
                  /_next/*, /           /api/*, /uploads/*
                        │              │
                  ┌─────▼─────┐   ┌────▼────────┐
                  │ frontend  │   │  backend    │
                  │ Next.js   │   │  Express    │
                  │ :3000     │   │  :5005      │
                  └───────────┘   └──────┬──────┘
                                         │
                                   ┌─────▼──────┐
                                   │ postgres   │
                                   │ :5432      │
                                   │ (internal) │
                                   └────────────┘
```

## Chuẩn bị host machine

- Docker Engine 25+ và Docker Compose v2 (`docker compose version`)
- 4GB RAM, 20GB ổ trống
- Mở port 80 và 443 trên firewall

## Triển khai lần đầu

### 1. Clone mã nguồn vào server

```bash
cd /opt
git clone <repo-url> ibshi-procurement
cd ibshi-procurement
```

### 2. Tạo file `.env`

```bash
cp .env.example .env

# Sinh JWT_SECRET mới (CHẠY TRÊN SERVER, không reuse!)
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Mở `.env`, điền:

| Biến               | Ví dụ                                             |
| ------------------ | ------------------------------------------------- |
| POSTGRES_PASSWORD  | Mật khẩu mạnh ngẫu nhiên (32+ ký tự)              |
| JWT_SECRET         | Hex string từ lệnh trên (128 ký tự)               |
| ALLOWED_ORIGINS    | `https://procurement.ibshi.local`                  |

### 3. SSL certificate

Đặt 2 file vào `deploy/nginx/certs/`:

- `fullchain.pem` — certificate + CA chain
- `privkey.pem` — private key

Option A (self-signed cho staging nội bộ):

```bash
mkdir -p deploy/nginx/certs
openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
  -keyout deploy/nginx/certs/privkey.pem \
  -out deploy/nginx/certs/fullchain.pem \
  -subj "/CN=procurement.ibshi.local"
```

Option B (Let's Encrypt với certbot standalone):

```bash
# Dừng Nginx trước
docker compose stop nginx
sudo certbot certonly --standalone -d procurement.ibshi.local
sudo cp /etc/letsencrypt/live/procurement.ibshi.local/fullchain.pem deploy/nginx/certs/
sudo cp /etc/letsencrypt/live/procurement.ibshi.local/privkey.pem deploy/nginx/certs/
docker compose up -d nginx
```

Option C (STAGING không SSL): xem mục _Staging mode_ ở dưới.

### 4. Build & start stack

```bash
docker compose build
docker compose up -d
docker compose ps        # kiểm tra 4 service đều "healthy"
docker compose logs -f   # xem log realtime
```

### 5. Chạy migration + seed admin

```bash
# Tạo bảng
docker compose exec backend npx prisma migrate deploy

# Tạo tài khoản admin đầu tiên (chỉ chạy 1 lần!)
docker compose exec -e ADMIN_INIT_PASSWORD="MẬT_KHẨU_MẠNH" backend node run_seed.js
```

### 6. Kiểm tra

```bash
curl -k https://your-domain/health
# → {"status":"ok","db":"connected",...}
```

Mở browser → `https://procurement.ibshi.local` → đăng nhập → đổi mật khẩu ở `/settings`.

---

## Staging mode (HTTP, không cần SSL)

Dùng cho test nội bộ trong LAN khi chưa có cert.

```bash
cd deploy/nginx/conf.d
mv ibshi.conf ibshi.conf.disabled
mv ibshi-staging.conf.disabled ibshi-staging.conf
cd ../../..
docker compose restart nginx
```

Truy cập `http://<ip-server>`.

---

## Vận hành

### Logs

```bash
docker compose logs -f backend
docker compose logs -f nginx
docker compose logs -f postgres
```

### Backup database

```bash
docker compose exec postgres pg_dump -U ibshi ibshi_procurement \
  | gzip > backup_$(date +%Y%m%d_%H%M%S).sql.gz
```

### Restore

```bash
gunzip -c backup_xxx.sql.gz \
  | docker compose exec -T postgres psql -U ibshi -d ibshi_procurement
```

### Update code

```bash
git pull
docker compose build
docker compose up -d
docker compose exec backend npx prisma migrate deploy
```

### Rolling back

```bash
git checkout <previous-tag>
docker compose build
docker compose up -d
```

### Rotate JWT secret

1. Sinh secret mới, cập nhật `.env`
2. `docker compose up -d backend` — tất cả session cũ sẽ bị invalidate, user phải đăng nhập lại

### Xóa rate-limit cho 1 IP bị kẹt

Restart Nginx + backend để clear in-memory store:

```bash
docker compose restart nginx backend
```

---

## Kiến trúc ghi nhớ

- **postgres** chỉ listen trong `ibshi_net` — KHÔNG expose ra host. Chỉ backend container truy cập được.
- **backend** không expose ra host. Nginx proxy `/api/*` và `/uploads/*` vào.
- **frontend** không expose ra host. Nginx proxy `/` và `/_next/static/*` vào.
- **uploads volume** persist file Excel upload giữa các lần redeploy.
- **pg_data volume** persist DB — KHÔNG xóa bằng `docker compose down -v` trừ khi muốn reset hoàn toàn.

## Troubleshooting

| Triệu chứng                                 | Kiểm tra                                                     |
| ------------------------------------------- | ------------------------------------------------------------ |
| `502 Bad Gateway`                           | `docker compose ps` — backend/frontend unhealthy?            |
| Login liên tục 429                          | Rate limit quá chặt — restart backend để clear               |
| `Can't reach database`                      | `docker compose logs postgres` · password sai?               |
| File upload 413                             | Nginx `client_max_body_size` hoặc Multer `limits.fileSize`   |
| CORS error trên browser                     | `ALLOWED_ORIGINS` trong `.env` khớp domain thực tế chưa?     |
| Rate limit bắt sai IP                       | `TRUST_PROXY=1` chưa set hoặc Nginx không set X-Forwarded-For |


---

## Triển khai PRODUCTION (`docker-compose.prod.yml`)

Dùng khi PostgreSQL và Nginx **đã có sẵn** trên hạ tầng — compose chỉ chạy 2 container
`backend` + `frontend`, image kéo từ GHCR (không build trên server).

```
                  ┌──────────────────────────────┐
  Internet →      │  Nginx trên HOST (443/80)    │   deploy/nginx/prod/ibs-commerce.conf
                  │  · SSL · rate limit · cache  │
                  └────┬──────────────────┬──────┘
                       │                  │
                 /_next/*, /            /api/*, /uploads/*
                       │                  │
              ┌────────▼───────┐  ┌───────▼────────┐
              │ frontend :7211 │  │ backend :7210  │   docker-compose.prod.yml
              │ (container)    │  │ (container)    │   image: ghcr.io/...
              └────────────────┘  └───────┬────────┘
                                          │ DATABASE_URL
                                  ┌───────▼────────┐
                                  │ PostgreSQL     │   service riêng, ngoài compose
                                  └────────────────┘
```

### 1. Image trên GHCR

GitHub Actions [`build-images.yml`](../.github/workflows/build-images.yml) build & push khi
push nhánh **`prod`** hoặc tag `v*`, hoặc chạy tay ở tab **Actions → Build & Push Images (GHCR)**.
`main` **không** sinh image — muốn phát hành thì merge `main` → `prod`:

```sh
git checkout prod && git merge --ff-only main && git push origin prod
```

| Image | Tag |
|---|---|
| `ghcr.io/<owner>/<repo>/backend` | `prod`, `latest`, `sha-<full-sha>`, `v1.2.3`, `1.2`, … |
| `ghcr.io/<owner>/<repo>/frontend` | như trên |

`latest` chỉ gắn cho commit trên nhánh `prod`, nên `IMAGE_TAG=latest` trong `.env`
luôn trỏ đúng bản phát hành mới nhất.

Frontend build với `NEXT_PUBLIC_API_URL=` (rỗng) → browser gọi **đường dẫn tương đối**
`/api/v1/...`, Nginx proxy sang backend ⇒ FE và BE **cùng origin**, cookie phiên +
CSRF hoạt động, image dùng lại được cho mọi domain.

### 2. Đăng nhập GHCR trên server

Package GHCR mặc định là private → tạo PAT (classic) scope `read:packages`:

```sh
echo "$GHCR_TOKEN" | docker login ghcr.io -u <github-user> --password-stdin
```

### 3. Cấu hình env

Đặt tên đúng `.env` cạnh `docker-compose.prod.yml` — Compose tự nạp, khỏi cần cờ `--env-file`:

```sh
cp .env.prod.example .env
vi .env             # DATABASE_URL, JWT_SECRET, CSRF_SECRET, ALLOWED_ORIGINS, IMAGE_PREFIX
chmod 600 .env
```

File `.env` phục vụ 2 việc: nội suy `${...}` trong compose (tự động) **và** bơm biến vào
container backend + migrate qua `env_file:`. Frontend cố ý không khai `env_file` — nó không
đọc biến nào lúc chạy, khai vào chỉ tổ bê secret sang container không cần tới.

`NODE_ENV` / `PORT` / `HOSTNAME` / `TRUST_PROXY` nằm ở `environment:` trong compose, **không**
đặt trong `.env`: chúng là hằng số từng service và `environment:` luôn thắng `env_file:`.

Kiểm tra trước khi `up` — `env_file` không kiểm tra biến thiếu, phải soát tay:

```sh
grep -cE '^(DATABASE_URL|JWT_SECRET|CSRF_SECRET|ALLOWED_ORIGINS)=.+' .env   # phải = 4
grep -c 'REPLACE_WITH\|CHANGE_ME' .env                                     # phải = 0
```

- `DATABASE_URL` — DB nằm trên chính host thì dùng `host.docker.internal:5432`
  (compose đã map sẵn `host-gateway`). Password có ký tự đặc biệt phải URL-encode (`!` → `%21`).
- `IMAGE_TAG` — khi go-live nên ghim `sha-<full-sha>` hoặc tag release thay vì `latest`.
- `BIND_ADDR` — mặc định `127.0.0.1`: cổng 7210/7211 chỉ Nginx cùng host gọi được.
  Nginx ở máy khác → đổi `0.0.0.0` **và** whitelist IP bằng firewall.

### 4. Pull · migrate · up

```sh
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml --profile migrate run --rm migrate
docker compose -f docker-compose.prod.yml up -d
```

Service `migrate` nằm trong profile riêng nên `up -d` **không** tự chạy migration —
schema chỉ đổi khi chạy tay, đúng nguyên tắc DDL có kiểm soát.

Seed admin (chỉ lần đầu) — **bắt buộc truyền `ADMIN_INIT_PASSWORD`**, nếu bỏ trống
`run_seed.js:21` rơi về mật khẩu mặc định `123456`:

```sh
docker compose -f docker-compose.prod.yml \
  exec -e ADMIN_INIT_PASSWORD='<mật khẩu mạnh>' backend node run_seed.js
```

### 5. Nginx trên host

File vhost **chỉ khai báo `listen 80`** — phần SSL để certbot tự thêm.

```sh
sudo cp deploy/nginx/prod/ibs-commerce.conf /etc/nginx/conf.d/ibs-commerce.conf
sudo sed -i 's/procurement.example.com/<domain thật>/g' /etc/nginx/conf.d/ibs-commerce.conf
sudo nginx -t && sudo systemctl reload nginx      # chạy được ngay trên HTTP

sudo certbot --nginx -d <domain thật>             # certbot chèn listen 443 ssl + cert
```

`certbot --nginx` sửa thẳng vào server block trên: thêm `listen 443 ssl`, hai dòng
`ssl_certificate*`, và sinh thêm block redirect 80 → 443. Gia hạn tự động qua
`certbot.timer` (`systemctl status certbot.timer` để kiểm tra).

Sau khi có cert, mở dòng HSTS đang comment trong file rồi `nginx -t && systemctl reload nginx`.

⚠️ **Đăng nhập chỉ hoạt động khi đã có HTTPS.** Backend chạy `NODE_ENV=production` đặt cookie
phiên `secure: true` + `sameSite: strict` — trình duyệt sẽ vứt cookie nếu trang còn ở HTTP.
Chạy certbot xong mới UAT.

Nếu server đã có `limit_req_zone` / `map` trùng tên → xoá 3 block đầu file để tránh
lỗi *duplicate zone*.

### 6. Kiểm tra

```sh
curl -s http://127.0.0.1:7210/health                    # {"status":"ok",...}
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:7211    # 307 → /login
curl -s http://<domain>/health                           # qua Nginx (trước certbot)
curl -s https://<domain>/health                          # sau certbot
curl -s -o /dev/null -w "%{http_code}\n" https://<domain>/api/v1/prs   # 401 (chưa auth)
```

### 7. Cập nhật phiên bản

```sh
vi .env                                                  # đổi IMAGE_TAG
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml --profile migrate run --rm migrate   # nếu có migration mới
docker compose -f docker-compose.prod.yml up -d
```

Rollback = đổi `IMAGE_TAG` trong `.env` về SHA cũ rồi `pull` + `up -d`. Migration **không** tự lùi —
phải có script hoàn tác riêng.
