import { useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { parseBlocks, splitBold, newId, type KbPage } from '../logic.ts';
import { primaryBtn, ghostBtn, panel, pageHeader, pageTitle, GlassSearch } from '../ui.tsx';

interface Props {
  pages: KbPage[];
  onSave: (page: KbPage) => void;
  onDelete: (id: string) => void;
}

const Inline = ({ text }: { text: string }) => (
  <>{splitBold(text).map((part, i) => (part.bold ? <strong key={i} className="font-semibold">{part.text}</strong> : <span key={i}>{part.text}</span>))}</>
);

export function Knowledge({ pages, onSave, onDelete }: Props) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(pages[0]?.id ?? null);
  const [editing, setEditing] = useState<KbPage | null>(null);
  const q = query.trim().toLowerCase();
  const list = pages
    .filter(p => !q || p.title.toLowerCase().includes(q) || p.body.toLowerCase().includes(q))
    .sort((a, b) => a.title.localeCompare(b.title));
  const page = pages.find(p => p.id === selectedId);

  const startNew = () => setEditing({ id: newId(), title: '', body: '', updatedAt: Date.now() });

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Knowledge base</h1>
        <button onClick={startNew} className={primaryBtn}><Plus className="w-4 h-4" aria-hidden /> Nuova pagina</button>
        <GlassSearch value={query} onChange={setQuery} placeholder="Cerca nel titolo e nel testo" label="Cerca nella knowledge base" />
      </header>
      <main className="flex-1 px-4 sm:px-6 pb-6 grid md:grid-cols-[18rem_1fr] gap-4 items-start">
        <nav aria-label="Pagine" className={`${panel} py-2`}>
          {list.length === 0 ? (
            <p className="px-4 py-3 text-muted">{pages.length ? 'Nessuna pagina corrisponde.' : 'Ancora nessuna pagina.'}</p>
          ) : (
            <ul>
              {list.map(p => (
                <li key={p.id}>
                  <button
                    onClick={() => {
                      setSelectedId(p.id);
                      setEditing(null);
                    }}
                    aria-current={p.id === selectedId && !editing ? 'page' : undefined}
                    className={`w-full text-left px-4 py-2 hover:bg-paper ${p.id === selectedId && !editing ? 'bg-[#eaf3fd] text-link font-semibold' : ''}`}
                  >
                    {p.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </nav>

        <article className={`${panel} p-6 min-h-64`}>
          {editing ? (
            <form
              onSubmit={e => {
                e.preventDefault();
                const saved = { ...editing, title: editing.title.trim(), updatedAt: Date.now() };
                onSave(saved);
                setSelectedId(saved.id);
                setEditing(null);
              }}
              className="space-y-3"
            >
              <label className="block">
                <span className="text-sm text-ink-2">Titolo</span>
                <input required autoFocus value={editing.title} onChange={e => setEditing({ ...editing, title: e.target.value })} className="w-full h-10 px-3 rounded border border-line text-lg" />
              </label>
              <label className="block">
                <span className="text-sm text-ink-2">Testo</span>
                <textarea rows={16} value={editing.body} onChange={e => setEditing({ ...editing, body: e.target.value })} className="w-full px-3 py-2 rounded border border-line font-mono text-sm leading-relaxed" />
              </label>
              <p className="text-sm text-muted">Righe che iniziano con «# » o «## » diventano titoli, con «- » un elenco; **testo** va in grassetto.</p>
              <div className="flex gap-2">
                <button className={primaryBtn}>Salva pagina</button>
                <button type="button" onClick={() => setEditing(null)} className={ghostBtn}>Annulla</button>
              </div>
            </form>
          ) : page ? (
            <>
              <div className="flex flex-wrap items-start gap-2">
                <h2 className="text-2xl font-semibold mr-auto">{page.title}</h2>
                <button onClick={() => setEditing(page)} className="h-9 px-3 rounded border border-line font-semibold text-ink-2 hover:bg-paper flex items-center gap-1.5">
                  <Pencil className="w-4 h-4" aria-hidden /> Modifica
                </button>
                <button
                  onClick={() => {
                    if (!confirm(`Eliminare la pagina "${page.title}"?`)) return;
                    onDelete(page.id);
                    setSelectedId(null);
                  }}
                  className="h-9 px-3 rounded text-late font-semibold hover:bg-[#fbe5e1] flex items-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" aria-hidden /> Elimina
                </button>
              </div>
              <p className="text-sm text-muted mt-1">Aggiornata il {new Date(page.updatedAt).toLocaleDateString('it-IT')}</p>
              <div className="mt-5 space-y-3 max-w-[70ch] leading-relaxed">
                {parseBlocks(page.body).map((b, i) =>
                  b.kind === 'ul' ? (
                    <ul key={i} className="list-disc pl-6 space-y-1">{b.items.map((it, j) => <li key={j}><Inline text={it} /></li>)}</ul>
                  ) : b.kind === 'h1' ? (
                    <h3 key={i} className="text-xl font-semibold pt-2"><Inline text={b.text} /></h3>
                  ) : b.kind === 'h2' ? (
                    <h4 key={i} className="text-lg font-semibold pt-1"><Inline text={b.text} /></h4>
                  ) : (
                    <p key={i}><Inline text={b.text} /></p>
                  )
                )}
                {!page.body.trim() && <p className="text-muted">Pagina vuota. Premi «Modifica» per scriverla.</p>}
              </div>
            </>
          ) : (
            <div className="text-center text-ink-2 py-10">
              <p className="text-lg font-semibold text-ink">Le procedure del team, in un posto solo</p>
              <p className="mt-1">Come si fa un preventivo, i testi standard, gli accessi da chiedere al cliente…</p>
              <button onClick={startNew} className={`${primaryBtn} mx-auto mt-4`}><Plus className="w-4 h-4" aria-hidden /> Nuova pagina</button>
            </div>
          )}
        </article>
      </main>
    </>
  );
}
