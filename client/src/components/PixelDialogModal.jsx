import { useEffect } from "react";
import { useDialogStore } from "../store/dialogStore.js";

export default function PixelDialogModal() {
  const dialog = useDialogStore((s) => s.dialog);
  const closeDialog = useDialogStore((s) => s.closeDialog);

  useEffect(() => {
    if (!dialog) return undefined;
    const handleKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeDialog(false);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [dialog, closeDialog]);

  if (!dialog) return null;

  const isAlert = dialog.mode === "alert";
  const confirmBtnClass = dialog.danger ? "pixel-btn-rpg-crimson" : "pixel-btn-rpg-gold";

  return (
    <dialog
      open
      aria-modal="true"
      aria-labelledby="pixel-dialog-title"
      className="fixed inset-0 z-[100] m-0 h-full w-full max-h-none max-w-none flex items-center justify-center bg-black/75 p-4 border-0 text-inherit"
    >
      <div className="pixel-rpg-panel p-6 max-w-md w-full space-y-4 animate-fade-in">
        <div className="border-b border-[#b58c3c]/45 pb-2.5">
          <h2 id="pixel-dialog-title" className="font-alagard text-2xl sm:text-3xl text-amber-200">
            {dialog.title}
          </h2>
        </div>

        {dialog.message && (
          <p className="text-sm text-slate-200 leading-relaxed">{dialog.message}</p>
        )}

        {dialog.consequences.length > 0 && (
          <div className="bg-[#141a2b] border border-[#b58c3c]/70 p-3 space-y-1.5 text-xs text-slate-200">
            <p className="font-vcr text-[11px] text-amber-300 uppercase tracking-wider">
              Conséquences
            </p>
            {dialog.consequences.map((line) => (
              <p key={line} className="leading-snug">
                • {line}
              </p>
            ))}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2.5 pt-2">
          {!isAlert && (
            <button
              type="button"
              onClick={() => closeDialog(false)}
              className="pixel-btn-rpg text-xs sm:text-sm px-4 py-2"
            >
              {dialog.cancelLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => closeDialog(true)}
            autoFocus
            className={`${confirmBtnClass} text-xs sm:text-sm px-5 py-2`}
          >
            {dialog.confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
