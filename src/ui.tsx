import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { initials, type DueStatus, type Outcome } from './logic.ts';

export const field = 'w-full h-10 px-3 rounded border border-line bg-surface text-ink disabled:bg-paper disabled:text-ink-2';
export const primaryBtn = 'h-10 px-4 rounded bg-go text-white font-semibold hover:bg-[#156d36] flex items-center gap-1.5';
export const ghostBtn = 'h-10 px-4 rounded text-ink-2 hover:bg-paper';
/** Button on the wallpaper. */
export const glassBtn = 'glass glass-hover h-10 px-3 rounded font-semibold flex items-center gap-1.5';
/** White panel sitting on the wallpaper. */
export const panel = 'rounded-md bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)]';
/** Page header on the wallpaper. */
export const pageHeader = 'px-4 sm:px-6 pt-5 pb-4 flex flex-wrap items-center gap-3 text-white';
export const pageTitle = 'text-[28px] font-normal mr-2';

export const DUE_STYLE: Record<DueStatus, string> = {
  overdue: 'bg-late text-white',
  today: 'bg-[#fff1c7] text-today',
  future: 'bg-paper text-ink-2',
  done: 'bg-paper text-muted line-through',
};

export const OUTCOME_STYLE: Record<Outcome, string> = {
  aperto: 'bg-paper text-ink-2',
  vinto: 'bg-[#e1f5e7] text-go',
  perso: 'bg-[#fbe5e1] text-late',
};

/** Native modal dialog: focus trap and Escape come from the browser. */
export function Modal({ title, onClose, children, wide = false }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={e => e.target === ref.current && ref.current.close()}
      className={`m-auto ${wide ? 'w-[min(100vw-2rem,1180px)]' : 'w-[min(100vw-2rem,680px)]'} max-h-[92vh] rounded-md p-0 text-ink backdrop:bg-[#1b1550]/55`}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3 mb-4">
          <h2 className="text-2xl font-semibold">{title}</h2>
          <button type="button" onClick={() => ref.current?.close()} className="p-1.5 rounded text-ink-2 hover:bg-paper" aria-label="Chiudi">
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Native modal dialog sliding in from the right, full height, on the app's wallpaper: title and tabs in white on top. */
export function SidePanel({ title, actions, tabs, onClose, children }: { title: ReactNode; actions?: ReactNode; tabs?: ReactNode; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={e => e.target === ref.current && ref.current.close()}
      className="side-panel fixed inset-y-0 right-0 left-auto m-0 h-full max-h-none max-w-none w-[min(100vw,1280px)] overflow-y-auto p-0 text-white backdrop:bg-[#1b1550]/55"
    >
      <div className="flex items-start gap-3 px-5 sm:px-6 pt-5">
        <button type="button" onClick={() => ref.current?.close()} className="glass glass-hover w-9 h-9 rounded-full flex items-center justify-center shrink-0" aria-label="Chiudi">
          <X className="w-5 h-5" />
        </button>
        <h2 className="text-3xl font-semibold flex-1 min-w-0 truncate">{title}</h2>
        {actions}
      </div>
      {tabs && <div className="px-5 sm:px-6 mt-4 pb-3 border-b border-white/15">{tabs}</div>}
      <div className="p-5 sm:p-6">{children}</div>
    </dialog>
  );
}

export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="text-sm text-ink-2">{label}</span>
      {children}
    </label>
  );
}

/** Round initials badge for a person; hue derived from the name so each person keeps theirs. */
export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0);
  return (
    <span
      title={name}
      aria-label={name}
      role="img"
      className="inline-flex items-center justify-center rounded-full text-white font-semibold shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.4, background: `hsl(${hue} 45% 42%)` }}
    >
      {initials(name)}
    </span>
  );
}

/** Search box on the wallpaper. */
export function GlassSearch({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <label className="relative flex-1 min-w-52 max-w-md">
      <span className="sr-only">{label}</span>
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="glass w-full h-10 pl-3 pr-9 rounded placeholder:text-white/75"
      />
      {value && (
        <button onClick={() => onChange('')} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-white/80 hover:text-white" aria-label="Svuota ricerca">
          <X className="w-4 h-4" />
        </button>
      )}
    </label>
  );
}
