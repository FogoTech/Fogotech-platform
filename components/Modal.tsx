"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Pop-up window. Rendered at the end of the page so its own form never sits inside another form. */
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, mounted]);
  if (!mounted) return null;
  return createPortal(
    <dialog ref={ref} onClose={onClose} className="m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] overflow-auto rounded-xl border border-brand-line p-0 shadow-xl backdrop:bg-black/40">
      <div className="flex items-center justify-between px-5 pt-4">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button type="button" className="text-2xl leading-none text-brand-mute" aria-label="Close" onClick={onClose}>×</button>
      </div>
      {open && children}
    </dialog>,
    document.body,
  );
}
