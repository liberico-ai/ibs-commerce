'use client';
// Form popup cho màn Hàng về & QC — thay window.prompt() (không có ngữ cảnh dòng nào, không đóng
// được bằng Esc/click ngoài đúng cách, và handleSetArrived cũ bắt điền 2 prompt nối tiếp).
// Gộp: Ghi nhận hàng về (ngày + SL) · Bàn giao SX (ngày) · Mời QC (ghi chú). Đóng bằng Esc / bấm
// ra ngoài / nút Huỷ; tự focus ô đầu.

import { useEffect, useRef, useState } from 'react';
import type { ArrivalRow } from '@/lib/api';

export type ArrivalActionMode = 'receive' | 'handover' | 'requestQc';

const today = () => new Date().toISOString().slice(0, 10);

export function ArrivalActionDialog({
  mode,
  arrival,
  onClose,
  onSubmit,
}: {
  mode: ArrivalActionMode;
  arrival: ArrivalRow;
  onClose: () => void;
  onSubmit: (v: { date?: string; qty?: number; note?: string }) => Promise<void> | void;
}) {
  const [date, setDate] = useState(
    mode === 'receive' ? arrival.arrivedDate?.slice(0, 10) || today() : today()
  );
  const [qty, setQty] = useState(String(arrival.deliveredQty || arrival.contractQty || ''));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const dateRef = useRef<HTMLInputElement | null>(null);
  const noteRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    (dateRef.current || noteRef.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const title =
    mode === 'receive' ? 'Ghi nhận hàng về' : mode === 'handover' ? 'Bàn giao sản xuất' : 'Mời QC nghiệm thu';
  const qtyNum = Number(qty);
  const qtyInvalid = qty.trim() !== '' && (!Number.isFinite(qtyNum) || qtyNum < 0);
  const lech =
    mode === 'receive' && !qtyInvalid && qty.trim() !== '' && qtyNum !== (arrival.contractQty || 0);

  const submit = async () => {
    if (busy) return;
    if ((mode === 'receive' || mode === 'handover') && !date) return;
    if (mode === 'receive' && qtyInvalid) return;
    setBusy(true);
    try {
      if (mode === 'receive') await onSubmit({ date, qty: qty.trim() === '' ? undefined : qtyNum });
      else if (mode === 'handover') await onSubmit({ date });
      else await onSubmit({ note: note.trim() || undefined });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-5"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <h3 className="text-base font-black text-[#0a2540] mb-2">{title}</h3>

        {/* Ngữ cảnh dòng đang thao tác */}
        <div className="text-xs text-slate-500 mb-4 border-b border-slate-100 pb-3">
          <div className="font-semibold text-slate-700">
            {arrival.item?.itemName || arrival.item?.itemCode || '(chưa có tên vật tư)'}
          </div>
          <div className="mt-0.5 flex flex-wrap gap-x-3">
            {arrival.item?.profile && <span>Quy cách: {arrival.item.profile}</span>}
            {arrival.contractNo && (
              <span>
                Số HĐ: <span className="font-mono">{arrival.contractNo}</span>
              </span>
            )}
            {arrival.vendorName && <span>NCC: {arrival.vendorName}</span>}
          </div>
        </div>

        {mode === 'requestQc' && !arrival.arrivedDate && (
          <div className="text-[11px] bg-amber-50 text-amber-800 border border-amber-200 rounded p-2 mb-3">
            ⚠️ Dòng này chưa ghi ngày hàng về. Vẫn mời QC được, nhưng nên ghi hàng về trước.
          </div>
        )}

        {(mode === 'receive' || mode === 'handover') && (
          <label className="block mb-3">
            <span className="text-xs font-bold text-slate-600">
              {mode === 'receive' ? 'Ngày hàng về kho' : 'Ngày bàn giao sản xuất'}
            </span>
            <input
              ref={dateRef}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded text-sm"
            />
          </label>
        )}

        {mode === 'receive' && (
          <label className="block mb-1">
            <span className="text-xs font-bold text-slate-600">Số lượng thực giao</span>
            <input
              type="number"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded text-sm"
            />
            <span className="text-[11px] text-slate-400">
              Đặt hàng: {arrival.contractQty ?? 0} {arrival.item?.uom || ''}
            </span>
            {qtyInvalid && <div className="text-[11px] text-rose-600 mt-1">Số lượng không hợp lệ.</div>}
            {lech && (
              <div className="text-[11px] text-amber-700 mt-1">
                Số thực giao lệch số đặt — vẫn lưu được (ERP sẽ đối chiếu khi Kho nhập).
              </div>
            )}
          </label>
        )}

        {mode === 'requestQc' && (
          <label className="block mb-1">
            <span className="text-xs font-bold text-slate-600">Ghi chú mời QC (tuỳ chọn)</span>
            <textarea
              ref={noteRef}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded text-sm"
            />
          </label>
        )}

        <div className="flex justify-end gap-2 mt-5">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-sm rounded border border-slate-300 text-slate-600 hover:bg-slate-50"
          >
            Huỷ
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy || (mode === 'receive' && qtyInvalid)}
            className="px-3 py-1.5 text-sm rounded font-bold text-white bg-[#0a2540] hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Đang lưu…' : mode === 'requestQc' ? 'Mời QC' : 'Lưu'}
          </button>
        </div>
      </div>
    </div>
  );
}
