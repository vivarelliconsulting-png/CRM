import { useEffect, useRef, useState } from 'react';
import { Upload, FileText, Image, Trash2, Folder, FolderPlus, Pencil, Tags, ChevronRight, Plus } from 'lucide-react';
import type { Company } from '../crm.ts';
import { formatBytes, newId, type Client, type Deal, type Doc, type DocOwner, type Project, type Task } from '../logic.ts';
import { primaryBtn, ghostBtn, glassBtn, field, panel, pageHeader, pageTitle, GlassSearch, Modal, Field } from '../ui.tsx';
import { DOC_COLORS, docsInside, folderPath, removeFolder, validParents, type DocCategory, type DocFolder } from '../folders.ts';

interface Props {
  docs: Doc[];
  tasks: Task[];
  clients: Client[];
  deals: Deal[];
  projects: Project[];
  companies: Company[];
  folders: DocFolder[];
  categories: DocCategory[];
  readOnly: boolean;
  onUpload: (files: File[], ownerType: DocOwner, ownerId: string, place: { folderId: string; categoryId: string }) => void;
  onOpenDoc: (doc: Doc) => void;
  onDeleteDoc: (doc: Doc) => void;
  onUpdateDocs: (changed: Doc[]) => void;
  onSetFolders: (next: DocFolder[]) => void;
  onSetCategories: (next: DocCategory[]) => void;
  onOpenOwner: (ownerType: DocOwner, ownerId: string) => void;
}

const OWNER_LABEL: Record<DocOwner, string> = { client: 'Cliente', deal: 'Affare', project: 'Progetto', company: 'Società', task: 'Incarico' };
const th = 'px-3 py-2 font-semibold';
const td = 'px-3 py-2.5';

export function Documents(p: Props) {
  const { docs, tasks, clients, deals, projects, companies, folders, categories, readOnly } = p;
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<DocOwner | ''>('');
  const [catFilter, setCatFilter] = useState('');
  const [here, setHere] = useState(''); // current folder, '' = top level
  const [target, setTarget] = useState('');
  const [uploadCat, setUploadCat] = useState('');
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const [folderEdit, setFolderEdit] = useState<{ f: DocFolder; isNew: boolean } | null>(null);
  const [catsOpen, setCatsOpen] = useState(false);
  const [docEdit, setDocEdit] = useState<Doc | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    navigator.storage?.estimate?.().then(e => e.quota && setUsage({ used: e.usage ?? 0, quota: e.quota }));
  }, [docs]);
  // The folder being shown was deleted (here or by a colleague): back to the top.
  useEffect(() => { if (here && !folders.some(f => f.id === here)) setHere(''); }, [folders, here]);

  const ownerName = (d: Doc) =>
    d.ownerType === 'client' ? clients.find(c => c.id === d.ownerId)?.name
    : d.ownerType === 'deal' ? deals.find(x => x.id === d.ownerId)?.title
    : d.ownerType === 'company' ? companies.find(c => c.id === d.ownerId)?.name
    : d.ownerType === 'task' ? tasks.find(t => t.id === d.ownerId)?.title
    : projects.find(x => x.id === d.ownerId)?.name;
  const catById = new Map(categories.map(c => [c.id, c]));
  const folderById = new Map(folders.map(f => [f.id, f]));
  const folderOf = (d: Doc) => (d.folderId && folderById.has(d.folderId) ? d.folderId : '');

  const q = query.trim().toLowerCase();
  const filtering = !!(q || kind || catFilter); // filters look in every folder
  const rows = docs
    .filter(d => (filtering ? true : folderOf(d) === here))
    .filter(d => (!kind || d.ownerType === kind) && (!catFilter || d.categoryId === catFilter))
    .filter(d => !q || d.name.toLowerCase().includes(q) || ownerName(d)?.toLowerCase().includes(q))
    .sort((a, b) => b.createdAt - a.createdAt);
  const subfolders = folders.filter(f => f.parentId === here).sort((a, b) => a.name.localeCompare(b.name));
  const path = folderPath(folders, here);
  const pathName = (id: string) => folderPath(folders, id).map(f => f.name).join(' › ') || 'Tutti i documenti';
  const sortedCats = [...categories].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <header className={pageHeader}>
        <h1 className={pageTitle}>Documenti</h1>
        <GlassSearch value={query} onChange={setQuery} placeholder="Nome del file o a cosa è collegato" label="Cerca documenti" />
        <select aria-label="Filtra per collegamento" value={kind} onChange={e => setKind(e.target.value as DocOwner | '')} className="glass h-10 px-2 rounded font-semibold [&>option]:text-ink">
          <option value="">Tutti</option>
          <option value="client">Clienti</option>
          <option value="deal">Affari</option>
          <option value="project">Progetti</option>
          <option value="company">Società</option>
          <option value="task">Incarichi</option>
        </select>
        {!readOnly && (
          <>
            <button onClick={() => setFolderEdit({ f: { id: newId(), name: '', parentId: here, color: DOC_COLORS[0].value }, isNew: true })} className={glassBtn}>
              <FolderPlus className="w-4 h-4" aria-hidden /> Nuova cartella
            </button>
            <button onClick={() => setCatsOpen(true)} className={glassBtn}>
              <Tags className="w-4 h-4" aria-hidden /> Categorie
            </button>
          </>
        )}
        {usage && (
          <p className="ml-auto text-sm">
            Spazio nel browser: {formatBytes(usage.used)} usati su {formatBytes(usage.quota)}
          </p>
        )}
      </header>

      <main className="flex-1 px-4 sm:px-6 pb-6 space-y-4">
        {categories.length > 0 && (
          <div role="group" aria-label="Filtra per categoria" className="flex flex-wrap gap-2">
            <button onClick={() => setCatFilter('')} aria-pressed={!catFilter} className={`h-8 px-3 rounded-full text-sm font-semibold ${!catFilter ? 'bg-white text-ink' : 'glass text-white'}`}>
              Tutte le categorie
            </button>
            {sortedCats.map(c => (
              <button
                key={c.id}
                onClick={() => setCatFilter(catFilter === c.id ? '' : c.id)}
                aria-pressed={catFilter === c.id}
                className={`h-8 px-3 rounded-full text-sm font-semibold inline-flex items-center gap-1.5 ${catFilter === c.id ? 'bg-white text-ink ring-2 ring-white' : 'bg-white/85 text-ink hover:bg-white'}`}
              >
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.color }} aria-hidden />
                {c.name}
                <span className="text-ink-2 font-normal tabular-nums">{docs.filter(d => d.categoryId === c.id).length}</span>
              </button>
            ))}
          </div>
        )}

        {filtering ? (
          <p className="text-white/90">Risultati in tutte le cartelle.</p>
        ) : (
          <nav aria-label="Percorso della cartella" className="flex flex-wrap items-center gap-1 text-white">
            <button onClick={() => setHere('')} className={`px-1 rounded hover:underline ${here ? '' : 'font-semibold'}`} aria-current={here ? undefined : 'page'}>Tutti i documenti</button>
            {path.map((f, i) => (
              <span key={f.id} className="flex items-center gap-1">
                <ChevronRight className="w-4 h-4 opacity-70" aria-hidden />
                <button onClick={() => setHere(f.id)} className={`px-1 rounded hover:underline ${i === path.length - 1 ? 'font-semibold' : ''}`} aria-current={i === path.length - 1 ? 'page' : undefined}>
                  {f.name}
                </button>
              </span>
            ))}
            {here && !readOnly && (
              <button onClick={() => setFolderEdit({ f: folderById.get(here)!, isNew: false })} className="ml-1 p-1.5 rounded hover:bg-white/15" aria-label={`Modifica la cartella ${folderById.get(here)?.name}`}>
                <Pencil className="w-4 h-4" />
              </button>
            )}
          </nav>
        )}

        {!filtering && subfolders.length > 0 && (
          <ul className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(190px,1fr))]" aria-label="Cartelle">
            {subfolders.map(f => {
              const n = docsInside(folders, docs, f.id);
              return (
                <li key={f.id} className={`${panel} flex items-center hover:bg-[#f6f7f9]`}>
                  <button onClick={() => setHere(f.id)} className="flex-1 min-w-0 flex items-center gap-3 p-3 text-left">
                    <span className="w-10 h-10 rounded-md flex items-center justify-center shrink-0" style={{ backgroundColor: `${f.color}1f` }}>
                      <Folder className="w-6 h-6" style={{ color: f.color, fill: `${f.color}55` }} aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold truncate">{f.name}</span>
                      <span className="block text-sm text-ink-2">{n === 1 ? '1 file' : `${n} file`}</span>
                    </span>
                  </button>
                  {!readOnly && (
                    <button onClick={() => setFolderEdit({ f, isNew: false })} className="p-2 mr-1 rounded text-muted hover:text-ink hover:bg-paper" aria-label={`Modifica la cartella ${f.name}`}>
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {!readOnly && (
          <form
            className={`${panel} p-4 flex flex-wrap items-end gap-3`}
            onSubmit={e => {
              e.preventDefault();
              input.current?.click();
            }}
          >
            <label className="flex-1 min-w-64">
              <span className="text-sm text-ink-2">Collega i file a</span>
              <select required value={target} onChange={e => setTarget(e.target.value)} className={field}>
                <option value="">Scegli un cliente, un affare o un progetto…</option>
                <optgroup label="Clienti">{clients.map(c => <option key={c.id} value={`client:${c.id}`}>{c.name}</option>)}</optgroup>
                <optgroup label="Affari">{deals.map(d => <option key={d.id} value={`deal:${d.id}`}>{d.title}</option>)}</optgroup>
                <optgroup label="Progetti">{projects.map(x => <option key={x.id} value={`project:${x.id}`}>{x.name}</option>)}</optgroup>
                <optgroup label="Società">{companies.map(c => <option key={c.id} value={`company:${c.id}`}>{c.name}</option>)}</optgroup>
              </select>
            </label>
            {categories.length > 0 && (
              <label className="w-full sm:w-52">
                <span className="text-sm text-ink-2">Categoria</span>
                <select value={uploadCat} onChange={e => setUploadCat(e.target.value)} className={field}>
                  <option value="">Nessuna</option>
                  {sortedCats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            )}
            <button className={primaryBtn}><Upload className="w-4 h-4" aria-hidden /> Carica file</button>
            <input
              ref={input}
              type="file"
              multiple
              className="hidden"
              onChange={e => {
                const [type, id] = target.split(':') as [DocOwner, string];
                if (e.target.files?.length && id) p.onUpload([...e.target.files], type, id, { folderId: filtering ? '' : here, categoryId: uploadCat });
                e.target.value = '';
              }}
            />
            <p className="w-full text-sm text-muted">
              I file vanno nella cartella <strong className="font-semibold text-ink-2">{filtering ? 'Tutti i documenti' : pathName(here)}</strong> e restano sul server del CRM. Fai una copia altrove di quelli importanti.
            </p>
          </form>
        )}

        <div className={`${panel} overflow-x-auto`}>
          <table className="w-full min-w-[720px] text-left">
            <thead className="border-b border-line bg-[#f6f7f9] text-ink-2">
              <tr>
                <th className={th}>File</th>
                {filtering && <th className={th}>Cartella</th>}
                <th className={th}>Collegato a</th>
                <th className={`${th} text-right`}>Dimensione</th>
                <th className={th}>Caricato</th>
                <th className="px-3 py-2"><span className="sr-only">Azioni</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(d => {
                const Icon = d.type.startsWith('image/') ? Image : FileText;
                const owner = ownerName(d);
                const cat = d.categoryId ? catById.get(d.categoryId) : undefined;
                return (
                  <tr key={d.id} className="hover:bg-[#f6f7f9]">
                    <td className={td}>
                      <span className="flex flex-wrap items-center gap-2">
                        <Icon className="w-4 h-4 text-muted shrink-0" aria-hidden />
                        <button onClick={() => p.onOpenDoc(d)} className="text-link text-left hover:underline break-all">{d.name}</button>
                        {cat && <CategoryChip cat={cat} />}
                      </span>
                    </td>
                    {filtering && (
                      <td className={`${td} text-ink-2`}>
                        <button onClick={() => { setHere(folderOf(d)); setQuery(''); setKind(''); setCatFilter(''); }} className="hover:underline text-left">
                          {pathName(folderOf(d))}
                        </button>
                      </td>
                    )}
                    <td className={td}>
                      <span className="text-sm text-muted">{OWNER_LABEL[d.ownerType]}: </span>
                      {owner ? <button onClick={() => p.onOpenOwner(d.ownerType, d.ownerId)} className="hover:underline">{owner}</button> : <span className="text-muted">eliminato</span>}
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{formatBytes(d.size)}</td>
                    <td className={`${td} text-ink-2 whitespace-nowrap`}>{new Date(d.createdAt).toLocaleDateString('it-IT')}</td>
                    <td className={`${td} text-right whitespace-nowrap`}>
                      {!readOnly && (
                        <>
                          <button onClick={() => setDocEdit(d)} className="p-1.5 rounded text-muted hover:text-ink" aria-label={`Cartella e categoria di ${d.name}`}>
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button onClick={() => confirm(`Eliminare "${d.name}"?`) && p.onDeleteDoc(d)} className="p-1.5 rounded text-muted hover:text-late" aria-label={`Elimina ${d.name}`}>
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && (
            <p className="px-4 py-8 text-center text-muted">
              {filtering ? 'Nessun file corrisponde ai filtri.'
                : here ? 'Questa cartella non contiene file.'
                : docs.length ? 'Nessun file fuori dalle cartelle.'
                : 'Nessun documento. Caricane uno qui sopra o dalla scheda di un cliente, affare o progetto.'}
            </p>
          )}
        </div>
      </main>

      {folderEdit && (
        <FolderDialog
          folder={folderEdit.f}
          isNew={folderEdit.isNew}
          folders={folders}
          onClose={() => setFolderEdit(null)}
          onSave={f => {
            p.onSetFolders(folderEdit.isNew ? [...folders, f] : folders.map(x => (x.id === f.id ? f : x)));
            setFolderEdit(null);
          }}
          onDelete={() => {
            const f = folderEdit.f;
            const n = docsInside(folders, docs, f.id);
            const msg = n || folders.some(x => x.parentId === f.id)
              ? `Eliminare la cartella "${f.name}"? I file e le sottocartelle che contiene passano nella cartella superiore.`
              : `Eliminare la cartella "${f.name}"?`;
            if (!confirm(msg)) return;
            const r = removeFolder(folders, docs, f.id);
            p.onSetFolders(r.folders);
            if (r.movedDocs.length) p.onUpdateDocs(r.movedDocs);
            if (here === f.id) setHere(f.parentId);
            setFolderEdit(null);
          }}
        />
      )}
      {catsOpen && (
        <CategoriesDialog
          categories={categories}
          countOf={id => docs.filter(d => d.categoryId === id).length}
          onClose={() => setCatsOpen(false)}
          onSave={(next, removed) => {
            p.onSetCategories(next);
            const cleared = docs.filter(d => d.categoryId && removed.includes(d.categoryId)).map(d => ({ ...d, categoryId: '' }));
            if (cleared.length) p.onUpdateDocs(cleared);
            if (removed.includes(catFilter)) setCatFilter('');
            setCatsOpen(false);
          }}
        />
      )}
      {docEdit && (
        <Modal title={docEdit.name} onClose={() => setDocEdit(null)}>
          <DocPlaceForm
            doc={docEdit}
            folders={folders}
            categories={sortedCats}
            pathName={pathName}
            onCancel={() => setDocEdit(null)}
            onSave={d => {
              p.onUpdateDocs([d]);
              setDocEdit(null);
            }}
          />
        </Modal>
      )}
    </>
  );
}

function CategoryChip({ cat }: { cat: DocCategory }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold" style={{ backgroundColor: `${cat.color}1a`, color: cat.color }}>
      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: cat.color }} aria-hidden />
      {cat.name}
    </span>
  );
}

function ColorPicker({ value, onChange, label }: { value: string; onChange: (c: string) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {DOC_COLORS.map(c => (
        <button
          key={c.value}
          type="button"
          role="radio"
          aria-checked={value === c.value}
          aria-label={c.name}
          title={c.name}
          onClick={() => onChange(c.value)}
          className={`w-8 h-8 rounded-full ring-offset-2 ${value === c.value ? 'ring-2 ring-ink' : 'hover:ring-2 hover:ring-line'}`}
          style={{ backgroundColor: c.value }}
        />
      ))}
    </div>
  );
}

function FolderDialog({ folder, isNew, folders, onClose, onSave, onDelete }: {
  folder: DocFolder; isNew: boolean; folders: DocFolder[]; onClose: () => void; onSave: (f: DocFolder) => void; onDelete: () => void;
}) {
  const [f, setF] = useState(folder);
  const parents = (isNew ? folders : validParents(folders, folder.id)).map(x => ({ id: x.id, label: folderPath(folders, x.id).map(y => y.name).join(' › ') })).sort((a, b) => a.label.localeCompare(b.label));
  return (
    <Modal title={isNew ? 'Nuova cartella' : 'Cartella'} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); const name = f.name.trim(); if (name) onSave({ ...f, name }); }} className="space-y-4">
        <Field label="Nome"><input required autoFocus value={f.name} onChange={e => setF({ ...f, name: e.target.value })} className={field} /></Field>
        <Field label="Dentro a">
          <select value={f.parentId} onChange={e => setF({ ...f, parentId: e.target.value })} className={field}>
            <option value="">Tutti i documenti (primo livello)</option>
            {parents.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </Field>
        <div>
          <span className="block text-sm text-ink-2 mb-1.5">Colore</span>
          <ColorPicker value={f.color} onChange={color => setF({ ...f, color })} label="Colore della cartella" />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={primaryBtn}>{isNew ? 'Crea cartella' : 'Salva'}</button>
          <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
          {!isNew && (
            <button type="button" onClick={onDelete} className="ml-auto h-10 px-4 rounded text-late hover:bg-[#fdecea] flex items-center gap-1.5">
              <Trash2 className="w-4 h-4" aria-hidden /> Elimina cartella
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

function CategoriesDialog({ categories, countOf, onClose, onSave }: {
  categories: DocCategory[]; countOf: (id: string) => number; onClose: () => void; onSave: (next: DocCategory[], removed: string[]) => void;
}) {
  const [list, setList] = useState(categories);
  const set = (id: string, patch: Partial<DocCategory>) => setList(l => l.map(c => (c.id === id ? { ...c, ...patch } : c)));
  const unused = DOC_COLORS.find(c => !list.some(x => x.color === c.value)) ?? DOC_COLORS[list.length % DOC_COLORS.length];
  return (
    <Modal title="Categorie dei documenti" onClose={onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          const next = list.map(c => ({ ...c, name: c.name.trim() })).filter(c => c.name);
          onSave(next, categories.filter(c => !next.some(x => x.id === c.id)).map(c => c.id));
        }}
        className="space-y-4"
      >
        {list.length === 0 && <p className="text-ink-2">Nessuna categoria. Aggiungine una, per esempio «Contratti», «Preventivi» o «Fatture fornitori».</p>}
        <ul className="space-y-3">
          {list.map(c => (
            <li key={c.id} className="rounded border border-line p-3 space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: c.color }} aria-hidden />
                <input
                  value={c.name}
                  onChange={e => set(c.id, { name: e.target.value })}
                  aria-label="Nome della categoria"
                  placeholder="Nome della categoria"
                  className={field}
                />
                <button
                  type="button"
                  onClick={() => {
                    const n = countOf(c.id);
                    if (n && !confirm(`La categoria "${c.name}" è usata da ${n === 1 ? '1 file' : `${n} file`}: quei file resteranno senza categoria. Continuare?`)) return;
                    setList(l => l.filter(x => x.id !== c.id));
                  }}
                  className="p-2 rounded text-muted hover:text-late shrink-0"
                  aria-label={`Elimina la categoria ${c.name || 'senza nome'}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <ColorPicker value={c.color} onChange={color => set(c.id, { color })} label={`Colore di ${c.name || 'questa categoria'}`} />
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setList(l => [...l, { id: newId(), name: '', color: unused.value }])} className={`${ghostBtn} flex items-center gap-1.5 border border-line`}>
          <Plus className="w-4 h-4" aria-hidden /> Aggiungi categoria
        </button>
        <div className="flex flex-wrap gap-2 pt-2 border-t border-line">
          <button className={primaryBtn}>Salva</button>
          <button type="button" onClick={onClose} className={ghostBtn}>Annulla</button>
        </div>
      </form>
    </Modal>
  );
}

function DocPlaceForm({ doc, folders, categories, pathName, onCancel, onSave }: {
  doc: Doc; folders: DocFolder[]; categories: DocCategory[]; pathName: (id: string) => string; onCancel: () => void; onSave: (d: Doc) => void;
}) {
  const [folderId, setFolderId] = useState(doc.folderId && folders.some(f => f.id === doc.folderId) ? doc.folderId : '');
  const [categoryId, setCategoryId] = useState(doc.categoryId && categories.some(c => c.id === doc.categoryId) ? doc.categoryId : '');
  const options = folders.map(f => ({ id: f.id, label: pathName(f.id) })).sort((a, b) => a.label.localeCompare(b.label));
  return (
    <form onSubmit={e => { e.preventDefault(); onSave({ ...doc, folderId, categoryId }); }} className="space-y-4">
      <Field label="Cartella">
        <select value={folderId} onChange={e => setFolderId(e.target.value)} className={field}>
          <option value="">Tutti i documenti (primo livello)</option>
          {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </Field>
      <Field label="Categoria">
        <select value={categoryId} onChange={e => setCategoryId(e.target.value)} className={field}>
          <option value="">Nessuna</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      {categories.length === 0 && <p className="text-sm text-ink-2">Le categorie si creano dal pulsante «Categorie» in alto.</p>}
      <div className="flex flex-wrap gap-2">
        <button className={primaryBtn}>Salva</button>
        <button type="button" onClick={onCancel} className={ghostBtn}>Annulla</button>
      </div>
    </form>
  );
}
