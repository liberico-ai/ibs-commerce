'use client';
// Popup xác nhận trong app — thay cho window.confirm() (hộp thoại trình duyệt xấu, không theo theme).
// Dùng promise nên gọi y như confirm cũ: if (!(await confirm({...}))) return;
//
//   const { confirm, dialog } = useConfirm();
//   ...JSX: {dialog}
//   const ok = await confirm({ title: 'Tạo PO', message: '...', confirmText: 'Tạo PO' });

import { useCallback, useRef, useState } from 'react';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  tone?: 'default' | 'danger';
}

export function useConfirm() {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const confirm = useCallback(
    (o: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        setOpts(o);
      }),
    []
  );

  const done = useCallback((v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpts(null);
  }, []);

  const dialog = opts ? (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={() => done(false)}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-5"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        {opts.title && (
          <h3 className="text-base font-black text-[#1B365D] mb-2">{opts.title}</h3>
        )}
        <p className="text-sm text-slate-600 whitespace-pre-line">{opts.message}</p>
        <div className="flex justify-end gap-2 mt-5">
          <button
            type="button"
            onClick={() => done(false)}
            className="px-3 py-1.5 text-sm rounded border border-slate-300 text-slate-600 hover:bg-slate-50"
          >
            {opts.cancelText || 'Huỷ'}
          </button>
          <button
            type="button"
            onClick={() => done(true)}
            autoFocus
            className={`px-3 py-1.5 text-sm rounded font-bold text-white hover:opacity-90 ${
              opts.tone === 'danger' ? 'bg-rose-600' : 'bg-[#1B365D]'
            }`}
          >
            {opts.confirmText || 'Đồng ý'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return { confirm, dialog };
}
