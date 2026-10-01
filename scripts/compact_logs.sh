#!/bin/bash
# compact_logs.sh — Nén CHANGES_LOG.md + DEVOPS_NOTES.md khi vượt ngưỡng
#
# Quy tắc:
#   - CHANGES_LOG.md > 500 lines → cắt các mục "## <ngày>" cũ hơn 30 ngày sang archive/
#   - DEVOPS_NOTES.md > 800 lines → cảnh báo manual review (không tự cắt — quá quan trọng)
#   - Tạo CHANGES_LOG_INDEX.md liệt kê archives
#
# Chạy:  ./scripts/compact_logs.sh            (nén thật)
#        ./scripts/compact_logs.sh --dry-run  (chỉ in sẽ giữ/cắt bao nhiêu mục, không ghi gì)
# Cron:  0 0 * * 0 cd "VẬT TƯ" && ./scripts/compact_logs.sh  (mỗi Chủ nhật)
#
# 01/10/2026 — viết lại phần tách mục (bản cũ có 3 lỗi):
#   • ghép nhầm: mỗi phần tử sau re.split đã là trọn một mục, nhưng vòng lặp lấy thêm phần tử
#     kế tiếp làm "thân" rồi nhảy 2 → mục thứ 2, 4, 6… bị gộp vào mục trước và xếp theo ngày sai
#   • mất dữ liệu: mục có tiêu đề ngày kiểu "## 18/08/2026 — …" không khớp regex → bị bỏ khỏi
#     CHANGES_LOG mà không vào archive
#   • chạy trên Windows: gọi cứng python3 (Windows chỉ có python), đọc/ghi không ép UTF-8 →
#     vỡ tiếng Việt; chạy lại cùng ngày thì ghi ĐÈ file archive cũ
# Bản mới tách theo dòng "## ", nhận cả YYYY-MM-DD lẫn DD/MM/YYYY, mục không có ngày thì giữ
# nguyên, giữ đúng thứ tự, archive ghi NỐI THÊM, và tự kiểm không mất dòng nào trước khi ghi.

set -euo pipefail
cd "$(dirname "$0")/.."

LOG="CHANGES_LOG.md"
ARCHIVE_DIR="archive"
INDEX="CHANGES_LOG_INDEX.md"
THRESHOLD_LINES=500
ARCHIVE_OLDER_DAYS=30
DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1

# python3 trên macOS/Linux; Windows (Git Bash) thường chỉ có python — "python3" ở đó là lối tắt
# Microsoft Store, chạy được nhưng không phải Python thật, nên phải thử bằng lệnh thật.
PY=""
for cand in python3 python; do
  if command -v "$cand" >/dev/null 2>&1 && "$cand" -c "import sys; sys.exit(0 if sys.version_info >= (3, 6) else 1)" >/dev/null 2>&1; then
    PY="$cand"; break
  fi
done
if [ -z "$PY" ]; then
  echo "❌ Không tìm thấy Python 3 (python3 / python)"
  exit 1
fi

if [ ! -f "$LOG" ]; then
  echo "❌ $LOG không tồn tại"
  exit 1
fi

LINES=$(wc -l < "$LOG" | tr -d ' ')
echo "📊 $LOG: $LINES lines"

if [ "$LINES" -le "$THRESHOLD_LINES" ] && [ "$DRY_RUN" -eq 0 ]; then
  echo "✅ Dưới ngưỡng $THRESHOLD_LINES dòng — không cần nén"
  exit 0
fi

[ "$DRY_RUN" -eq 0 ] && mkdir -p "$ARCHIVE_DIR"

# Tính ngày cắt + tách mục trong Python (không phụ thuộc date BSD/GNU).
LOG="$LOG" ARCHIVE_DIR="$ARCHIVE_DIR" DAYS="$ARCHIVE_OLDER_DAYS" DRY_RUN="$DRY_RUN" PYTHONIOENCODING=utf-8 "$PY" - <<'PYEOF'
import os, re, sys
from datetime import date, datetime, timedelta
from pathlib import Path

log_path = Path(os.environ["LOG"])
archive_dir = Path(os.environ["ARCHIVE_DIR"])
dry = os.environ["DRY_RUN"] == "1"
cutoff = date.today() - timedelta(days=int(os.environ["DAYS"]))
archive_path = archive_dir / f"CHANGES_LOG_until_{cutoff.isoformat()}.md"

raw = log_path.read_bytes().decode("utf-8")
nl = "\r\n" if "\r\n" in raw else "\n"
lines = raw.replace("\r\n", "\n").split("\n")

ISO = re.compile(r"^## (\d{4})-(\d{2})-(\d{2})")
DMY = re.compile(r"^## (\d{1,2})/(\d{1,2})/(\d{4})")
LINK_PREFIX = "> 📁 Older entries archived:"

def section_date(heading):
    m = ISO.match(heading)
    if m:
        y, mo, d = map(int, m.groups())
    else:
        m = DMY.match(heading)
        if not m:
            return None
        d, mo, y = map(int, m.groups())
    try:
        return date(y, mo, d)
    except ValueError:
        return None

# Tách: phần đầu (trước "## " đầu tiên) + các mục, mỗi mục = dòng "## …" tới trước dòng "## " kế tiếp.
# Chỉ tính "## " NGOÀI khối ``` — trong khối code có thể có dòng bắt đầu bằng "## ".
header, sections, cur, in_code = [], [], None, False
for ln in lines:
    if ln.lstrip().startswith("```"):
        in_code = not in_code
    if not in_code and ln.startswith("## "):
        cur = [ln]
        sections.append(cur)
    elif cur is None:
        header.append(ln)
    else:
        cur.append(ln)

keep, archive, undated = [], [], 0
for sec in sections:
    d = section_date(sec[0])
    if d is None:
        undated += 1
        keep.append(sec)          # không có ngày → không dám cắt, giữ nguyên
    elif d < cutoff:
        archive.append(sec)
    else:
        keep.append(sec)

total_in = sum(len(s) for s in sections) + len(header)
print(f"  Ngày cắt: {cutoff.isoformat()} (cũ hơn {os.environ['DAYS']} ngày)")
print(f"  Mục giữ lại: {len(keep)} (trong đó {undated} mục không có ngày)")
print(f"  Mục chuyển archive: {len(archive)}")

if not archive:
    print("  ℹ️  Không có mục nào cũ hơn ngày cắt")
    sys.exit(0)

# Bỏ dòng link archive cũ trong phần đầu (nếu có) rồi thêm một dòng mới — không tích trùng.
header = [ln for ln in header if not ln.startswith(LINK_PREFIX)]
while header and header[-1].strip() == "":
    header.pop()
link = f"{LINK_PREFIX} see [{archive_path.name}]({archive_path.as_posix()})"
new_lines = header + ["", link, ""] + [ln for s in keep for ln in s]
arch_body = [ln for s in archive for ln in s]

# Tự kiểm: mọi dòng của mục phải còn ở một trong hai nơi.
if sum(len(s) for s in keep) + len(arch_body) != sum(len(s) for s in sections):
    print("❌ Lệch số dòng khi tách — dừng, không ghi gì")
    sys.exit(1)

if dry:
    print(f"  (dry-run) Sẽ ghi {len(arch_body)} dòng vào {archive_path} và còn ~{len(new_lines)} dòng trong {log_path}")
    sys.exit(0)

if archive_path.exists():
    # Chạy lại cùng ngày cắt → NỐI THÊM, không ghi đè phần đã cắt lần trước.
    old = archive_path.read_bytes().decode("utf-8").replace("\r\n", "\n").rstrip("\n")
    arch_text = old + "\n\n" + "\n".join(arch_body)
else:
    arch_head = [
        f"# CHANGES_LOG archive (mục cũ hơn {cutoff.isoformat()})", "",
        f"Nguồn: tự động cắt từ CHANGES_LOG.md ngày {datetime.now().strftime('%Y-%m-%d')}", "", "---", "",
    ]
    arch_text = "\n".join(arch_head + arch_body)
archive_path.write_bytes((arch_text.rstrip("\n") + "\n").replace("\n", nl).encode("utf-8"))
log_path.write_bytes(("\n".join(new_lines).rstrip("\n") + "\n").replace("\n", nl).encode("utf-8"))
print(f"  ✅ Archived → {archive_path}")
print(f"  ✅ {log_path} còn {len(new_lines)} dòng")
PYEOF

[ "$DRY_RUN" -eq 1 ] && exit 0

# Update INDEX
{
  echo "# CHANGES_LOG_INDEX.md"
  echo ""
  echo "> Auto-generated: $(date)"
  echo ""
  echo "## Current"
  echo "- [CHANGES_LOG.md](CHANGES_LOG.md) — entries gần nhất"
  echo ""
  echo "## Archives"
  for f in "$ARCHIVE_DIR"/CHANGES_LOG_until_*.md "$ARCHIVE_DIR"/CHANGES_LOG_*pre-sprint*.md; do
    [ -f "$f" ] && echo "- [$f]($f)"
  done
} > "$INDEX"

echo "✅ Done — index updated"

# DEVOPS_NOTES warning
DEVOPS="DEVOPS_NOTES.md"
if [ -f "$DEVOPS" ]; then
  DLINES=$(wc -l < "$DEVOPS" | tr -d ' ')
  if [ "$DLINES" -gt 800 ]; then
    echo "⚠️  $DEVOPS có $DLINES dòng — cân nhắc review thủ công (đừng auto-archive vì content quan trọng)"
  fi
fi
