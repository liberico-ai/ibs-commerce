'use client';

/**
 * /viec-erp — Việc ERP giao sang (01/10/2026)
 *
 * Bước P3.5 "Thương mại tìm nhà cung cấp" của quy trình ERP. Làm RFQ / so giá / chọn NCC ở các
 * mục 2 và 3 như thường, trình BGĐ duyệt, rồi bấm "Hoàn thành" ở đây → ERP đóng bước và chuyển
 * sang BGĐ duyệt (P3.6). BGĐ trả lại báo giá thì việc tự mở lại kèm lý do.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Sidebar } from '@/components/layout/Sidebar';
import { toast, Toaster } from 'react-hot-toast';
import { STATUS_CFG, type BidStatus } from '@/lib/bid-status';
import { fetchErpTasks, completeErpTask, resendErpTask, type ErpTaskRow } from '@/lib/api';

type Filter = 'OPEN' | 'DONE' | 'CANCELLED' | 'ALL';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'OPEN', label: 'Đang mở' },
  { key: 'DONE', label: 'Đã hoàn thành' },
  { key: 'CANCELLED', label: 'ERP đã đóng' },
  { key: 'ALL', label: 'Tất cả' },
];

const fmt = (s: string | null) => (s ? new Date(s).toLocaleDateString('vi-VN') : '—');

export default function ViecErpPage() {
  const [filter, setFilter] = useState<Filter>('OPEN');
  const [rows, setRows] = useState<ErpTaskRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await fetchErpTasks(filter));
    } catch (e) {
      toast.error(`Không tải được danh sách việc: ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  const complete = async (r: ErpTaskRow) => {
    setBusy(r.id);
    try {
      const kq = await completeErpTask(r.id, note);
      if (kq.erpOk) toast.success(kq.message);
      else toast(kq.message, { icon: '⚠️', duration: 8000 });
      (kq.warnings || []).forEach((w) => toast(w, { icon: 'ℹ️', duration: 8000 }));
      setNoteFor(null);
      setNote('');
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const resend = async (r: ErpTaskRow) => {
    setBusy(r.id);
    try {
      const kq = await resendErpTask(r.id);
      toast.success(kq.message);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex min-h-screen bg-[#f0f4f8]">
      <Toaster position="top-right" />
      <Sidebar />
      <div className="flex-1 ml-64 overflow-auto">
        <div className="max-w-6xl mx-auto p-4 md:p-6 space-y-4">
          <header>
            <h1 className="text-h2">Việc từ ERP</h1>
            <p className="text-caption text-slate-500 mt-1">
              Bước &ldquo;Thương mại tìm nhà cung cấp&rdquo; của quy trình ERP. Làm RFQ, so giá, chọn NCC và trình BGĐ
              duyệt ở mục 2–3, rồi bấm <b>Hoàn thành</b> để ERP chuyển sang bước BGĐ duyệt.
            </p>
          </header>

          <div className="flex gap-2 flex-wrap">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`px-3 py-1.5 rounded-full text-caption font-semibold border ${
                  filter === f.key
                    ? 'bg-[var(--color-brand)] text-white border-transparent'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-[var(--color-brand)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {loading ? (
            <p className="text-caption text-slate-500">Đang tải…</p>
          ) : rows.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500">
              Không có việc nào.
            </div>
          ) : (
            <div className="space-y-3">
              {rows.map((r) => {
                const canComplete = r.status === 'OPEN' && r.bidDaTrinh > 0;
                return (
                  <div key={r.id} className="bg-white rounded-xl border border-slate-200 p-4">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="min-w-0">
                        <div className="text-caption font-mono text-slate-500">
                          {r.project.code} · {r.stepCode}
                        </div>
                        <div className="font-semibold text-slate-800">{r.title}</div>
                        <div className="text-caption text-slate-500">
                          {r.project.name} · giao {fmt(r.assignedAt)} · hạn {fmt(r.deadline)}
                        </div>
                      </div>
                      <span
                        className={`text-caption font-semibold px-2 py-0.5 rounded-full border ${
                          r.status === 'OPEN'
                            ? 'bg-amber-50 text-amber-800 border-amber-300'
                            : r.status === 'DONE'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                              : 'bg-slate-100 text-slate-600 border-slate-300'
                        }`}
                      >
                        {r.status === 'OPEN' ? 'Đang mở' : r.status === 'DONE' ? 'Đã hoàn thành' : 'ERP đã đóng'}
                      </span>
                    </div>

                    {r.status === 'OPEN' && r.reopenReason && (
                      <p className="mt-2 text-caption text-amber-800 bg-amber-50 rounded px-2 py-1">
                        BGĐ trả lại: {r.reopenReason}
                      </p>
                    )}
                    {r.status === 'CANCELLED' && r.cancelReason && (
                      <p className="mt-2 text-caption text-slate-600">Lý do đóng: {r.cancelReason}</p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-1.5 items-center">
                      <span className="text-caption text-slate-500 mr-1">Đợt báo giá:</span>
                      {r.bids.length === 0 && <span className="text-caption text-slate-400">chưa có</span>}
                      {r.bids.map((b) => {
                        const cfg = STATUS_CFG[b.status as BidStatus];
                        return (
                          <Link
                            key={b.id}
                            href={`/duyet?bid=${b.id}`}
                            title={cfg?.description}
                            className={`text-caption px-2 py-0.5 rounded border ${cfg?.color || 'bg-slate-100 text-slate-600 border-slate-300'}`}
                          >
                            {b.bidCode || b.subject || b.id.slice(0, 8)} · {cfg?.label || b.status}
                          </Link>
                        );
                      })}
                    </div>

                    {r.status === 'DONE' && (
                      <p className="mt-2 text-caption text-slate-600">
                        Hoàn thành {fmt(r.completedAt)} bởi {r.completedBy || '—'}
                        {r.erpNotifiedAt
                          ? ' · ERP đã nhận'
                          : ` · CHƯA báo được ERP${r.erpNotifyError ? ` (${r.erpNotifyError})` : ''}`}
                      </p>
                    )}

                    <div className="mt-3 flex gap-2 flex-wrap items-center">
                      {r.status === 'OPEN' && noteFor !== r.id && (
                        <button
                          disabled={!canComplete || busy === r.id}
                          onClick={() => {
                            setNoteFor(r.id);
                            setNote('');
                          }}
                          title={canComplete ? '' : 'Phải có ít nhất một đợt báo giá đã trình BGĐ duyệt'}
                          className="px-3 py-1.5 rounded-lg text-caption font-semibold bg-[var(--color-brand)] text-white disabled:opacity-40"
                        >
                          Hoàn thành
                        </button>
                      )}
                      {r.status === 'OPEN' && !canComplete && (
                        <span className="text-caption text-slate-500">
                          Trình ít nhất một đợt báo giá ở <Link href="/duyet" className="underline">So sánh &amp; Duyệt</Link> trước.
                        </span>
                      )}
                      {r.canResend && (
                        <button
                          disabled={busy === r.id}
                          onClick={() => resend(r)}
                          className="px-3 py-1.5 rounded-lg text-caption font-semibold border border-amber-400 text-amber-800 bg-amber-50 disabled:opacity-40"
                        >
                          {busy === r.id ? 'Đang gửi…' : 'Gửi lại cho ERP'}
                        </button>
                      )}
                      {r.erpUrl && (
                        <a href={r.erpUrl} target="_blank" rel="noreferrer" className="text-caption underline text-slate-600">
                          Mở việc bên ERP ↗
                        </a>
                      )}
                    </div>

                    {noteFor === r.id && (
                      <div className="mt-3 border-t border-slate-100 pt-3 space-y-2">
                        <textarea
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          rows={2}
                          placeholder="Ghi chú cho BGĐ / PM (không bắt buộc)"
                          className="w-full border border-slate-200 rounded-lg p-2 text-body"
                        />
                        <div className="flex gap-2">
                          <button
                            disabled={busy === r.id}
                            onClick={() => complete(r)}
                            className="px-3 py-1.5 rounded-lg text-caption font-semibold bg-[var(--color-brand)] text-white disabled:opacity-40"
                          >
                            {busy === r.id ? 'Đang báo ERP…' : 'Xác nhận hoàn thành'}
                          </button>
                          <button
                            disabled={busy === r.id}
                            onClick={() => setNoteFor(null)}
                            className="px-3 py-1.5 rounded-lg text-caption font-semibold border border-slate-200 text-slate-600"
                          >
                            Huỷ
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
