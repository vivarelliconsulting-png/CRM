import { useRef } from 'react';
import { Paperclip, FileText, Image, Trash2 } from 'lucide-react';
import { formatBytes, type Doc } from './logic.ts';

interface Props {
  docs: Doc[];
  onUpload: (files: File[]) => void;
  onOpen: (doc: Doc) => void;
  onDelete: (doc: Doc) => void;
}

/** Files attached to one client, deal or project. */
export function Attachments({ docs, onUpload, onOpen, onDelete }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <section aria-labelledby="docs-title" className="border-t border-line pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 id="docs-title" className="font-semibold text-lg">Documenti ({docs.length})</h3>
        <button type="button" onClick={() => input.current?.click()} className="h-9 px-3 rounded border border-line font-semibold text-ink-2 hover:bg-paper flex items-center gap-1.5">
          <Paperclip className="w-4 h-4" aria-hidden /> Allega file
        </button>
        <input
          ref={input}
          type="file"
          multiple
          className="hidden"
          onChange={e => {
            if (e.target.files?.length) onUpload([...e.target.files]);
            e.target.value = '';
          }}
        />
      </div>
      {docs.length === 0 ? (
        <p className="text-muted mt-1">Nessun file allegato.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {docs.map(d => {
            const Icon = d.type.startsWith('image/') ? Image : FileText;
            return (
              <li key={d.id} className="py-1.5 flex items-center gap-2">
                <Icon className="w-4 h-4 text-muted shrink-0" aria-hidden />
                <button type="button" onClick={() => onOpen(d)} className="flex-1 min-w-0 truncate text-left text-link hover:underline">{d.name}</button>
                <span className="text-sm text-muted tabular-nums">{formatBytes(d.size)}</span>
                <button type="button" onClick={() => confirm(`Eliminare "${d.name}"?`) && onDelete(d)} className="p-1.5 rounded text-muted hover:text-late" aria-label={`Elimina ${d.name}`}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
