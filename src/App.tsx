import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Bell, X, Briefcase, ListChecks, CalendarDays, FolderOpen, Users, MessagesSquare, UserCog, LogOut, Mail, Settings as SettingsIcon } from 'lucide-react';
import {
  DEFAULT_STAGES, DEFAULT_SETTINGS, TASK_COLUMNS, newId, blankClient, blankEmployee,
  load, save, addFeed, feedEvent, applyRules, WON_TRIGGER, formatEuro, dateKey, numberRecords, QUOTE_STATUS_LABELS,
  type Deal, type Activity, type Client, type Project, type Task, type TaskStatus,
  type Employee, type Product, type Doc, type DocOwner, type Settings, type FeedEvent, type FeedLink, type Rule, type KbPage,
} from './logic.ts';
import { putFile, deleteFile, openFile, MAX_FILE_BYTES } from './docStore.ts';
import { Avatar, panel } from './ui.tsx';
import {
  pipelinesFromStages, allStages, pipelineOf, splitCompanies, nextRecurrence, copyQuote, convertLead, timelineEntry, describeDealChanges, describeTaskChanges, assignTask, followTask, taskUpdates, unblockedBy, copyDependencies,
  blankCompany, blankLead, companyIdFor, companyFromImport, parseAmount, importDate, projectFromImport, taskFromImport, quoteFromImport, squash, DEFAULT_PIPELINE_ID,
  type Company, type Lead, type Pipeline, type TimelineEntry, type TimelineOwner, type TimelineKind,
} from './crm.ts';
import { fullName } from './csvFields.ts';
import { teamleaderPipelineId, type teamleaderQuoteRows } from './teamleader.ts';
import { CompanyDialog } from './CompanyDialog.tsx';
import { LeadDialog } from './LeadDialog.tsx';
import { InvoiceDialog } from './InvoiceDialog.tsx';
import { Invoices } from './views/Invoices.tsx';
import { ConfigContext, FieldsDialog } from './config.tsx';
import { invoiceFromDeal, blankInvoice, invoiceState, mergeLists, isReadOnly, type Invoice, type CustomField, type Lists } from './billing.ts';
import { ContactsView, CompaniesView } from './views/Parties.tsx';
import { Leads } from './views/Leads.tsx';
import { useSyncedRows, useSyncedValue, useSyncStatus } from './sync.ts';
import { api, type Me } from './api.ts';
import { UsersDialog } from './UsersDialog.tsx';
import { DealDialog } from './DealDialog.tsx';
import { ClientDialog } from './ClientDialog.tsx';
import { StagesDialog } from './StagesDialog.tsx';
import { ProjectDialog } from './ProjectDialog.tsx';
import { TaskDialog } from './TaskDialog.tsx';
import { SettingsDialog, EmployeeDialog, ProductDialog } from './SimpleDialogs.tsx';
import { QuoteView } from './QuoteView.tsx';
import { RulesDialog } from './RulesDialog.tsx';
import { Feed } from './views/Feed.tsx';
import { Knowledge } from './views/Knowledge.tsx';
import { Deals } from './views/Deals.tsx';
import { CalendarView } from './views/CalendarView.tsx';
import type { DocFolder, DocCategory } from './folders.ts';
import { calendarEntries, dueAlerts, offsetLabel, type Alert } from './calendar.ts';
import { Quotes } from './views/Quotes.tsx';
import { Analytics } from './views/Analytics.tsx';
import { Projects } from './views/Projects.tsx';
import { Tasks } from './views/Tasks.tsx';
import { Documents } from './views/Documents.tsx';
import { Products, Employees } from './views/Catalogs.tsx';
import { Messenger } from './views/Messenger.tsx';
import { Marketing } from './views/Marketing.tsx';
import { Flows, NEW_PROJECT } from './views/Flows.tsx';
import { Efficiency, Templates, Trash } from './views/TaskExtras.tsx';
import { stampCompletion, taskFromTemplate, expiredTrash, unreadByConversation, type Flow, type TaskTemplate, type TrashItem, type Message, type Campaign, type Resource, type Booking } from './crm.ts';
import { Bookings } from './views/Bookings.tsx';
import { Mailbox, BandiAlerts, type BandoAlert } from './views/Comms.tsx';

type View = 'preventivi' | 'flussi' | 'efficienza' | 'modelli' | 'cestino' | 'messenger' | 'marketing' | 'prenotazioni' | 'feed' | 'kb' | 'lead' | 'affari' | 'clienti' | 'aziende' | 'fatture' | 'prodotti' | 'analisi' | 'incarichi' | 'progetti' | 'calendario' | 'documenti' | 'dipendenti' | 'posta' | 'avvisi';

// Left rail = areas; top bar = the pages of the current area.
const AREAS = [
  { label: 'CRM', color: '#2f8fe8', icon: Briefcase, pages: [['lead', 'Lead'], ['affari', 'Affari'], ['preventivi', 'Preventivi'], ['clienti', 'Contatti'], ['aziende', 'Aziende'], ['fatture', 'Fatture'], ['prodotti', 'Prodotti'], ['analisi', 'Analisi'], ['marketing', 'Marketing']] },
  { label: 'Collaborazione', color: '#16a571', icon: MessagesSquare, pages: [['messenger', 'Messenger'], ['feed', 'Feed'], ['kb', 'Knowledge base']] },
  { label: 'Incarichi e progetti', color: '#f08c1a', icon: ListChecks, pages: [['incarichi', 'Task'], ['flussi', 'Flussi'], ['progetti', 'Progetti'], ['efficienza', 'Efficienza'], ['modelli', 'Modelli'], ['cestino', 'Cestino']] },
  { label: 'Calendario', color: '#e5484d', icon: CalendarDays, pages: [['calendario', 'Calendario'], ['prenotazioni', 'Prenotazioni']] },
  { label: 'Comunicazioni', color: '#d6457a', icon: Mail, pages: [['posta', 'Posta'], ['avvisi', 'Avvisi bandi']] },
  { label: 'Documenti', color: '#8b5cf6', icon: FolderOpen, pages: [['documenti', 'Documenti']] },
  { label: 'Dipendenti', color: '#0ea5b7', icon: Users, pages: [['dipendenti', 'Dipendenti']] },
] as const satisfies { label: string; color: string; icon: unknown; pages: readonly (readonly [View, string])[] }[];
type Area = { label: string; color: string; icon: typeof Briefcase; pages: readonly (readonly [View, string])[] };

type Edit<T> = { item: T; isNew: boolean } | null;

/** What GET /api/data returns: every collection's records, and where the change feed stands. */
export interface ServerData {
  seq: number;
  epoch: string;
  collections: Record<string, unknown[]>;
}

const newestDeal = (a: Deal, b: Deal) => b.createdAt - a.createdAt;
const newestEvent = (a: FeedEvent, b: FeedEvent) => b.at - a.at;

export default function App({ user, data, onLogout }: { user: Me; data: ServerData; onLogout: () => void }) {
  const rows = <T,>(c: string) => (data.collections[c] ?? []) as T[];
  const whole = <T,>(c: string, fallback: T): T => (data.collections[c]?.[0] as { value?: T } | undefined)?.value ?? fallback;
  const [deals, setDeals] = useSyncedRows<Deal>('deals', rows('deals'), newestDeal);
  const [clients, setClients] = useSyncedRows<Client>('clients', rows('clients'));
  const [tasks, setTasks] = useSyncedRows<Task>('tasks', rows('tasks'));
  const [employees, setEmployees] = useSyncedRows<Employee>('employees', rows('employees'));
  const [activities, setActivities] = useSyncedRows<Activity>('activities', rows('activities'));
  const [projects, setProjects] = useSyncedRows<Project>('projects', rows('projects'));
  // Models (Teamleader's project templates) are not real work: their tasks stay out of task lists, calendar and stats.
  const workProjects = projects.filter(p => !p.template);
  const workTasks = tasks.filter(t => !projects.some(p => p.template && p.id === t.projectId));
  const [products, setProducts] = useSyncedRows<Product>('products', rows('products'));
  const [docs, setDocs] = useSyncedRows<Doc>('docs', rows('docs'));
  const [feed, setFeed] = useSyncedRows<FeedEvent>('feed', rows('feed'), newestEvent);
  const [kb, setKb] = useSyncedRows<KbPage>('kb', rows('kb'));
  const [companies, setCompanies] = useSyncedRows<Company>('companies', rows('companies'));
  const [leads, setLeads] = useSyncedRows<Lead>('leads', rows('leads'));
  const [timeline, setTimeline] = useSyncedRows<TimelineEntry>('timeline', rows('timeline'));
  const [messages, setMessages] = useSyncedRows<Message>('messages', rows('messages'));
  const [campaigns] = useSyncedRows<Campaign>('campaigns', rows('campaigns'));
  const [flows, setFlows] = useSyncedRows<Flow>('flows', rows('flows'));
  const [templates, setTemplates] = useSyncedRows<TaskTemplate>('templates', rows('templates'));
  const [trash, setTrash] = useSyncedRows<TrashItem>('trash', rows('trash'));
  const [resources, setResources] = useSyncedRows<Resource>('resources', rows('resources'));
  const [bookings, setBookings] = useSyncedRows<Booking>('bookings', rows('bookings'));
  const [alerts, setAlerts] = useSyncedRows<Alert>('alerts', rows('alerts'));
  const [folders, setFolders] = useSyncedRows<DocFolder>('folders', rows('folders'));
  const [docCats, setDocCats] = useSyncedRows<DocCategory>('doccats', rows('doccats'));
  const [bandoAlerts, setBandoAlerts] = useSyncedRows<BandoAlert>('bandoAlerts', rows('bandoAlerts'));
  // When each chat was last read on this computer.
  const [lastRead, setLastRead] = useState<Record<string, number>>(() => load('affari.chatLetti', {}));
  useEffect(() => save('affari.chatLetti', lastRead), [lastRead]);
  // When each followed task was last opened on this computer: its later updates by others are new (Task › Che seguo).
  const [taskSeen, setTaskSeen] = useState<{ since: number; seen: Record<string, number> }>(() => load('affari.taskVisti', { since: Date.now(), seen: {} }));
  useEffect(() => save('affari.taskVisti', taskSeen), [taskSeen]);
  // Pipelines replace the single list of stages; until someone edits them, they are built from it.
  const [pipelines, setPipelines] = useSyncedValue<Pipeline[]>('pipelines', whole('pipelines', pipelinesFromStages(whole('stages', DEFAULT_STAGES))));
  const stages = allStages(pipelines); // every stage of every pipeline, for names and colours
  const [invoices, setInvoices] = useSyncedRows<Invoice>('invoices', rows('invoices'));
  const [fields, setFields] = useSyncedValue<CustomField[]>('fields', whole('fields', []));
  const [savedLists, setLists] = useSyncedValue<Partial<Lists>>('lists', whole('lists', {}));
  const lists = mergeLists(savedLists);
  const [invoiceEdit, setInvoiceEdit] = useState<Edit<Invoice>>(null);
  const [printInvoiceId, setPrintInvoiceId] = useState<string | null>(null);
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const isAdmin = user.role === 'admin';
  const readOnly = isReadOnly(user.role);
  /** For "propri" users the server refuses some changes: stop here, before the related records are touched. */
  const refused = (allowed: boolean, message: string) => {
    if (user.role !== 'propri' || allowed) return false;
    alert(message);
    return true;
  };
  const NOT_ALLOWED = 'Il tuo accesso non permette di modificare questa sezione.';
  const NEEDS_DEAL = 'Collega la fattura a un affare di cui sei responsabile.';
  const [rules, setRules] = useSyncedValue<Rule[]>('rules', whole('rules', []));
  const [settings, setSettings] = useSyncedValue<Settings>('settings', { ...DEFAULT_SETTINGS, ...whole<Partial<Settings>>('settings', {}) });
  const syncStatus = useSyncStatus();
  const [usersOpen, setUsersOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  // A remembered page that no longer exists (e.g. the removed 'inventario') falls back to Affari.
  const [chosenView, setView] = useState<View>(() => {
    const saved = load<string>('affari.view', 'affari');
    return AREAS.some(a => a.pages.some(([key]) => key === saved)) ? saved as View : 'affari';
  });
  // An external user sees only the pages where the server sent them something; the rest of the CRM stays hidden.
  const externalPages: Partial<Record<View, boolean>> = {
    affari: deals.length > 0, clienti: clients.length > 0, aziende: companies.length > 0, progetti: workProjects.length > 0, incarichi: workTasks.length > 0,
    calendario: deals.length + workTasks.length + workProjects.length > 0, documenti: docs.length + folders.length > 0,
  };
  const areas: readonly Area[] = user.role === 'esterno' ? AREAS.map(a => ({ ...a, pages: a.pages.filter(([key]) => externalPages[key]) })).filter(a => a.pages.length) : AREAS;
  const view: View = areas.some(a => a.pages.some(([key]) => key === chosenView)) ? chosenView : areas[0]?.pages[0][0] ?? 'documenti'; // nothing granted yet: an empty, read-only page
  const [openProjectId, setOpenProjectId] = useState<string | null>(null);

  const [dealEdit, setDealEdit] = useState<{ deal: Deal; isNew: boolean; focusActivity: boolean } | null>(null);
  const [clientEdit, setClientEdit] = useState<Edit<Client>>(null);
  const [projectEdit, setProjectEdit] = useState<{ item: Project; isNew: boolean; templateId?: string } | null>(null);
  const [taskEdit, setTaskEdit] = useState<Edit<Task>>(null);
  const [employeeEdit, setEmployeeEdit] = useState<Edit<Employee>>(null);
  const [productEdit, setProductEdit] = useState<Edit<Product>>(null);
  const [stagesPipelineId, setStagesPipelineId] = useState<string | null>(null);
  const [companyEdit, setCompanyEdit] = useState<Edit<Company>>(null);
  const visuraFor = useRef<{ id: string; file: File } | null>(null); // the visura a new company was made from, attached when saved
  const [leadEdit, setLeadEdit] = useState<Edit<Lead>>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quoteDealId, setQuoteDealId] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => save('affari.view', chosenView), [chosenView]);
  useEffect(() => {
    if (readOnly) return; // cannot write; an admin or colleague will convert the data
    const r = splitCompanies(clients, companies, deals);
    if (r.newCompanies.length) setCompanies(prev => [...prev, ...r.newCompanies.filter(n => !prev.some(c => c.id === n.id))]);
    if (r.changedClients.length) setClients(prev => prev.map(c => r.changedClients.find(x => x.id === c.id) ?? c));
    if (r.changedDeals.length) setDeals(prev => prev.map(d => r.changedDeals.find(x => x.id === d.id) ?? d));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (readOnly) return;
    const old = new Set(expiredTrash(trash, Date.now()).map(t => t.id));
    if (old.size) {
      setTrash(prev => prev.filter(t => !old.has(t.id)));
      deleteDocs(d => d.ownerType === 'task' && old.has(d.ownerId));
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Every project and deal gets its "Nr.", whichever way it was created (dialog, flow, import, lead conversion, renewal).
  useEffect(() => {
    if (readOnly) return;
    const numbered = numberRecords(projects);
    if (numbered) setProjects(numbered);
  }, [projects]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (readOnly) return;
    const numbered = numberRecords(deals);
    if (numbered) setDeals(numbered);
  }, [deals]); // eslint-disable-line react-hooks/exhaustive-deps
  // Refresh "x min fa" and overdue badges once a minute.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  const area: Area | undefined = areas.find(a => a.pages.some(([key]) => key === view)) ?? areas[0];
  const meId = user.employeeId; // who you are comes from the login
  const unread = unreadByConversation(messages, meId, lastRead);
  const unreadTotal = Object.values(unread).reduce((s, n) => s + n, 0);
  const me = employees.find(e => e.id === meId);
  const stageName = (id: string) => stages.find(st => st.id === id)?.name ?? '?';
  const log = (text: string, link?: FeedLink) => setFeed(f => addFeed(f, feedEvent(meId, text, link)));
  /** Runs the automation rules for a deal that just entered a stage or was won, and stores what they create. */
  const runRules = (trigger: string, deal: Deal) => {
    const r = applyRules(rules, trigger, deal, new Date());
    if (r.activities.length) {
      setActivities(prev => [...prev, ...r.activities]);
      log(`ha programmato in automatico ${r.activities.length === 1 ? "un'attività" : `${r.activities.length} attività`} su`, { type: 'deal', id: deal.id });
    }
    if (r.projects.length) {
      setProjects(prev => [...r.projects, ...prev]);
      r.projects.forEach(p => log('ha creato in automatico il progetto', { type: 'project', id: p.id }));
    }
  };

  const closeDialogs = () => {
    setInvoiceEdit(null);
    setDealEdit(null);
    setClientEdit(null);
    setCompanyEdit(null);
    setLeadEdit(null);
    setProjectEdit(null);
    setTaskEdit(null);
  };

  // ---- Documents ----
  const uploadDocs = async (files: File[], ownerType: DocOwner, ownerId: string, place?: { folderId: string; categoryId: string }) => {
    for (const f of files) {
      const max = user.maxFile ?? MAX_FILE_BYTES;
      if (f.size > max) {
        alert(`"${f.name}" supera ${Math.round(max / 1024 / 1024)} MB e non è stato caricato.`);
        continue;
      }
      const doc: Doc = { id: newId(), name: f.name, type: f.type, size: f.size, ownerType, ownerId, createdAt: Date.now(), ...(place?.folderId ? { folderId: place.folderId } : {}), ...(place?.categoryId ? { categoryId: place.categoryId } : {}) };
      try {
        await putFile(doc.id, f);
        setDocs(prev => [...prev, doc]);
        log(`ha caricato «${f.name}» su`, ownerType === 'company' ? undefined : { type: ownerType, id: ownerId }); // the feed cannot link companies
      } catch {
        alert(`"${f.name}" non è stato salvato: il browser ha rifiutato il file, probabilmente per mancanza di spazio.`);
      }
    }
  };
  const openDoc = (d: Doc) => openFile(d.id, d.name, d.type);
  const deleteDocs = (match: (d: Doc) => boolean) => {
    docs.filter(match).forEach(d => deleteFile(d.id).catch(() => {}));
    setDocs(prev => prev.filter(d => !match(d)));
  };
  const docProps = (ownerType: DocOwner, ownerId: string) => ({
    docs: docs.filter(d => d.ownerType === ownerType && d.ownerId === ownerId),
    onUpload: (files: File[]) => uploadDocs(files, ownerType, ownerId),
    onOpenDoc: openDoc,
    onDeleteDoc: (doc: Doc) => deleteDocs(d => d.id === doc.id),
  });

  // ---- History ("Cronologia") ----
  const track = (ownerType: TimelineOwner, ownerId: string, kind: TimelineKind, text: string, stageId?: string) =>
    setTimeline(t => [...t, timelineEntry(ownerType, ownerId, meId, kind, text, stageId)]);
  const entriesFor = (ownerType: TimelineOwner, ownerId: string) => timeline.filter(e => e.ownerType === ownerType && e.ownerId === ownerId);
  const comment = (ownerType: TimelineOwner, ownerId: string) => (text: string) => track(ownerType, ownerId, 'comment', text);

  // ---- Following tasks: the ones you are given or observe; their updates by others ----
  const taskNews = taskUpdates(workTasks, timeline, meId, taskSeen.seen, taskSeen.since);
  const taskNewsTotal = [...taskNews.values()].reduce((n, u) => n + u.unread, 0);
  const markTaskSeen = (id: string) => setTaskSeen(s => ({ ...s, seen: { ...s.seen, [id]: Date.now() } }));
  const assignTaskTo = (id: string, assigneeId: string) => {
    const t = tasks.find(x => x.id === id);
    if (!t || t.assigneeId === assigneeId) return;
    const name = employees.find(e => e.id === assigneeId)?.name ?? '';
    setTasks(prev => prev.map(x => (x.id === id ? assignTask(x, assigneeId, meId) : x)));
    track('task', id, 'change', `responsabile: ${name || 'nessuno'}`);
    if (assigneeId && assigneeId !== meId) log(`ha affidato l'incarico a ${name}`, { type: 'task', id });
  };
  /** Tasks just finished free the ones that were waiting only on them: their history says so, and whoever follows them sees it. */
  const noteUnblocked = (doneIds: string[]) => {
    const after = tasks.map(t => (doneIds.includes(t.id) ? { ...t, status: 'fatto' as const } : t));
    const freed = new Set<string>();
    for (const id of doneIds) {
      const title = tasks.find(t => t.id === id)?.title ?? '';
      for (const dep of unblockedBy(id, after)) {
        if (freed.has(dep.id)) continue;
        freed.add(dep.id);
        track('task', dep.id, 'change', `sbloccato: «${title}» è fatto, si può procedere`);
      }
    }
  };
  const followTaskToggle = (id: string, on: boolean) => {
    setTasks(prev => prev.map(x => (x.id === id ? followTask(x, meId, on) : x)));
    if (on) markTaskSeen(id); // what happened before you followed it is not news
  };
  // Opening a task reads its news.
  useEffect(() => { if (taskEdit && !taskEdit.isNew) markTaskSeen(taskEdit.item.id); }, [taskEdit?.item.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // An update by someone else on a task you follow also pops up as a browser notification, once.
  const notifiedUpTo = useRef(Date.now());
  useEffect(() => {
    const fresh = timeline.filter(e => e.ownerType === 'task' && e.by !== meId && e.at > notifiedUpTo.current && taskNews.has(e.ownerId));
    if (!fresh.length) return;
    notifiedUpTo.current = Math.max(...fresh.map(e => e.at));
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    for (const e of fresh) {
      const t = tasks.find(x => x.id === e.ownerId);
      new Notification(`Incarico «${t?.title ?? ''}»`, { body: `${employees.find(x => x.id === e.by)?.name ?? 'Qualcuno'}: ${e.text}`, tag: e.id });
    }
  }, [timeline.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const firstStageOf = (pipelineId: string) => (pipelines.find(p => p.id === pipelineId) ?? pipelines[0]).stages[0]?.id ?? '';
  const nameOf = {
    client: (id: string) => clients.find(c => c.id === id)?.name ?? '',
    company: (id: string) => companies.find(c => c.id === id)?.name ?? '',
    owner: (id: string) => employees.find(e => e.id === id)?.name ?? '',
  };

  // ---- Deals, contacts, companies, leads ----
  const blankDeal = (pipelineId: string, stageId: string, clientId = '', companyId = ''): Deal => ({
    id: newId(), title: '', amount: 0, clientId, companyId, ownerId: meId, pipelineId, stageId: stageId || firstStageOf(pipelineId),
    createdAt: Date.now(), outcome: 'aperto', items: [], startDate: dateKey(new Date()), closeDate: '', recurrence: 'none',
  });
  const openDeal = (deal: Deal, focusActivity = false) => {
    closeDialogs();
    setDealEdit({ deal, isNew: false, focusActivity });
  };
  const newDeal = (pipelineId: string, stageId: string, clientId = '', companyId = '') => {
    closeDialogs();
    setDealEdit({ deal: blankDeal(pipelineId, stageId, clientId, companyId), isNew: true, focusActivity: false });
  };
  const openClient = (client: Client) => {
    closeDialogs();
    setClientEdit({ item: client, isNew: false });
  };
  const openCompany = (company: Company) => {
    closeDialogs();
    setCompanyEdit({ item: company, isNew: false });
  };
  const openProject = (id: string) => {
    closeDialogs();
    setView('progetti');
    setOpenProjectId(id);
  };

  /** Everything that follows a change of stage or outcome: history, feed, automation rules, the renewal of recurring deals. */
  const afterDealChange = (before: Deal | undefined, saved: Deal) => {
    const link: FeedLink = { type: 'deal', id: saved.id };
    if (!before) {
      track('deal', saved.id, 'created', `Affare creato in «${stageName(saved.stageId)}»`, saved.stageId);
      log(`ha creato l'affare (${formatEuro(saved.amount)}) in «${stageName(saved.stageId)}»:`, link);
      runRules(saved.stageId, saved);
      return;
    }
    if (before.stageId !== saved.stageId) {
      track('deal', saved.id, 'stage', `Fase: «${stageName(before.stageId)}» → «${stageName(saved.stageId)}»`, saved.stageId);
      log(`ha spostato in «${stageName(saved.stageId)}» l'affare`, link);
      runRules(saved.stageId, saved);
    }
    const changes = describeDealChanges(before, saved, nameOf);
    if (changes.length) track('deal', saved.id, 'change', `Modificato: ${changes.join('; ')}`);
    if (before.outcome !== saved.outcome) {
      if (saved.outcome === 'vinto') {
        track('deal', saved.id, 'won', `Affare vinto (${formatEuro(saved.amount)})`);
        log(`ha vinto l'affare (${formatEuro(saved.amount)})`, link);
        runRules(WON_TRIGGER, saved);
        const next = nextRecurrence(saved, firstStageOf(pipelineOf(saved)), new Date());
        if (next) {
          setDeals(prev => [next, ...prev]);
          track('deal', next.id, 'created', `Rinnovo automatico dell'affare ricorrente, periodo dal ${next.startDate}`, next.stageId);
          track('deal', saved.id, 'change', `Creato il rinnovo per il periodo successivo (dal ${next.startDate})`);
          log("ha rinnovato in automatico l'affare ricorrente", { type: 'deal', id: next.id });
        }
      } else if (saved.outcome === 'perso') {
        track('deal', saved.id, 'lost', `Affare perso${saved.lostReason ? `: ${saved.lostReason}` : ''}`);
        log("ha perso l'affare", link);
      } else {
        track('deal', saved.id, 'reopened', 'Affare riaperto');
        log("ha riaperto l'affare", link);
      }
    }
  };

  const saveDeal = async (deal: Deal, dealActivities: Activity[], created: { client?: Client; company?: Company }, openQuote: boolean) => {
    let saved = deal;
    if (openQuote && !deal.quoteNumber) {
      // The server hands out quote numbers, so two colleagues never get the same one.
      try {
        const today = new Date();
        saved = {
          ...deal,
          quoteNumber: (await api<{ number: string }>('/api/quote-number', { method: 'POST' })).number,
          quoteStatus: 'emesso',
          quoteDate: dateKey(today),
          quoteValidUntil: dateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30)), // 30 days, as Teamleader's default
        };
      } catch (e) {
        alert(`Numero di preventivo non disponibile: ${(e as Error).message}`);
        openQuote = false;
      }
    }
    if (created.company) {
      const co = created.company;
      setCompanies(prev => (prev.some(c => c.id === co.id) ? prev : [...prev, co]));
      log("ha aggiunto l'azienda", undefined);
    }
    if (created.client) {
      setClients(prev => [...prev, created.client!]);
      log('ha aggiunto il contatto', { type: 'client', id: created.client.id });
    }
    const before = deals.find(d => d.id === saved.id);
    setDeals(prev => (prev.some(d => d.id === saved.id) ? prev.map(d => (d.id === saved.id ? saved : d)) : [saved, ...prev]));
    setActivities(prev => [...prev.filter(a => a.dealId !== saved.id), ...dealActivities]);
    setDealEdit(null);
    afterDealChange(before, saved);
    if (openQuote && saved.quoteNumber !== deal.quoteNumber) {
      track('deal', saved.id, 'change', `Emesso il preventivo n. ${saved.quoteNumber}`);
      log(`ha emesso il preventivo n. ${saved.quoteNumber} per`, { type: 'deal', id: saved.id });
    }
    if (openQuote) setQuoteDealId(saved.id);
  };
  const deleteDeals = (ids: string[]) => {
    const gone = new Set(ids);
    setDeals(prev => prev.filter(d => !gone.has(d.id)));
    setActivities(prev => prev.filter(a => !gone.has(a.dealId)));
    setTimeline(prev => prev.filter(t => !(t.ownerType === 'deal' && gone.has(t.ownerId))));
    setProjects(prev => prev.map(p => (gone.has(p.dealId) ? { ...p, dealId: '' } : p)));
    // Invoices are accounting records: they stay, without the link.
    setInvoices(prev => prev.map(i => (gone.has(i.dealId) ? { ...i, dealId: '' } : i)));
    deleteDocs(d => d.ownerType === 'deal' && gone.has(d.ownerId));
    setDealEdit(null);
  };
  const deleteDeal = (id: string) => deleteDeals([id]);
  const bulkUpdateDeals = (ids: string[], patch: Partial<Deal>) => {
    const changed = deals.filter(d => ids.includes(d.id)).map(d => ({ before: d, after: { ...d, ...patch } }));
    setDeals(prev => prev.map(d => changed.find(c => c.before.id === d.id)?.after ?? d));
    changed.forEach(c => afterDealChange(c.before, c.after));
  };

  const saveClient = (c: Client, newCompany?: Company) => {
    if (newCompany) setCompanies(prev => (prev.some(x => x.id === newCompany.id) ? prev : [...prev, newCompany]));
    if (!clients.some(x => x.id === c.id)) log('ha aggiunto il contatto', { type: 'client', id: c.id });
    setClients(prev => upsert(prev, c));
    setClientEdit(null);
  };
  const deleteClients = (ids: string[]) => {
    if (refused(clients.every(c => !ids.includes(c.id) || c.ownerId === user.employeeId), 'Puoi eliminare solo i contatti di cui sei responsabile.')) return;
    const gone = new Set(ids);
    setClients(prev => prev.filter(c => !gone.has(c.id)));
    setProjects(prev => prev.map(p => (gone.has(p.clientId) ? { ...p, clientId: '' } : p)));
    setTimeline(prev => prev.filter(t => !(t.ownerType === 'client' && gone.has(t.ownerId))));
    deleteDocs(d => d.ownerType === 'client' && gone.has(d.ownerId));
    setClientEdit(null);
  };
  const deleteCompanies = (ids: string[]) => {
    if (refused(companies.every(c => !ids.includes(c.id) || c.ownerId === user.employeeId), 'Puoi eliminare solo le aziende di cui sei responsabile.')) return;
    const gone = new Set(ids);
    setCompanies(prev => prev.filter(c => !gone.has(c.id)));
    setTimeline(prev => prev.filter(t => !(t.ownerType === 'company' && gone.has(t.ownerId))));
    deleteDocs(d => d.ownerType === 'company' && gone.has(d.ownerId));
    setCompanyEdit(null);
  };

  const convert = (lead: Lead, pipelineId: string, acts: Activity[]) => {
    const r = convertLead(lead, companies, pipelineId, firstStageOf(pipelineId), lead.ownerId || meId, new Date());
    // The lead's to-dos follow it into the deal.
    setActivities(prev => [...prev.filter(a => a.leadId !== lead.id), ...acts.map(({ leadId: _, ...a }) => ({ ...a, dealId: r.deal.id }))]);
    if (r.company) setCompanies(prev => [...prev, r.company!]);
    if (r.contact) setClients(prev => [...prev, r.contact!]);
    setLeads(prev => upsert(prev, r.lead));
    setDeals(prev => [r.deal, ...prev]);
    track('lead', lead.id, 'converted', `Convertito nell'affare «${r.deal.title}»`);
    track('deal', r.deal.id, 'created', `Affare creato dal lead «${lead.title || lead.name || lead.companyName}»`, r.deal.stageId);
    log("ha convertito un lead nell'affare", { type: 'deal', id: r.deal.id });
    runRules(r.deal.stageId, r.deal);
    closeDialogs();
    setDealEdit({ deal: r.deal, isNew: false, focusActivity: false });
  };

  // ---- Invoices ----
  const openInvoice = (inv: Invoice) => {
    closeDialogs();
    setInvoiceEdit({ item: inv, isNew: false });
  };
  // ---- Calendar reminders ----
  const calEntries = calendarEntries({ activities, deals, tasks: workTasks, projects: workProjects, invoices }, now);
  const ringing = dueAlerts(alerts, calEntries, meId, now);
  // A reminder that just went off also pops up as a browser notification, once.
  useEffect(() => {
    const fresh = ringing.filter(r => !r.alert.firedAt);
    if (!fresh.length || readOnly) return;
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      for (const { alert, entry } of fresh) new Notification(entry.label, { body: `${entry.sub ? `${entry.sub} · ` : ''}${offsetLabel(alert.offset)}`, tag: alert.id });
    }
    const ids = new Set(fresh.map(r => r.alert.id));
    const at = Date.now();
    setAlerts(prev => prev.map(a => (ids.has(a.id) ? { ...a, firedAt: at } : a)));
  }, [ringing.map(r => r.alert.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const openEntry = (kind: string, id: string) => {
    if (kind === 'activity') {
      const a = activities.find(x => x.id === id);
      const d = a && deals.find(x => x.id === a.dealId);
      if (d) openDeal(d, true);
    } else if (kind === 'task') {
      const t = tasks.find(x => x.id === id);
      if (t) {
        closeDialogs();
        setTaskEdit({ item: t, isNew: false });
      }
    } else if (kind === 'project') openProject(id);
    else {
      const inv = invoices.find(x => x.id === id);
      if (inv) openInvoice(inv);
    }
  };
  const dismissAlert = (id: string) => setAlerts(prev => prev.map(a => (a.id === id ? { ...a, dismissed: true } : a)));

  const newInvoice = (deal?: Deal) => {
    closeDialogs();
    setInvoiceEdit({ item: deal ? invoiceFromDeal(deal, new Date()) : blankInvoice(new Date()), isNew: true });
  };
  const saveInvoice = (inv: Invoice, close = true) => {
    if (refused(Boolean(inv.dealId), NEEDS_DEAL)) return;
    const before = invoices.find(i => i.id === inv.id);
    const collected = inv.payments.filter(p => !before?.payments.some(b => b.id === p.id)).reduce((t, p) => t + p.amount, 0);
    setInvoices(prev => upsert(prev, inv, true));
    if (collected > 0) {
      const text = `Incassati ${formatEuro(collected)} sulla fattura n. ${inv.number}${invoiceState(inv, new Date()).state === 'pagata' ? ' (pagata per intero)' : ''}`;
      if (inv.dealId) track('deal', inv.dealId, 'change', text);
      log(`ha registrato un incasso: ${text.toLowerCase()}`, inv.dealId ? { type: 'deal', id: inv.dealId } : undefined);
    }
    if (before && before.status !== 'annullata' && inv.status === 'annullata') {
      if (inv.dealId) track('deal', inv.dealId, 'change', `Annullata la fattura n. ${inv.number}`);
      log(`ha annullato la fattura n. ${inv.number}`);
    }
    if (close) setInvoiceEdit(null);
  };
  const issueInvoice = async (inv: Invoice) => {
    if (refused(Boolean(inv.dealId), NEEDS_DEAL)) return; // before a number is used up
    try {
      const { number } = await api<{ number: string }>('/api/invoice-number', { method: 'POST' });
      const issued: Invoice = { ...inv, number, status: 'emessa' };
      saveInvoice(issued);
      if (issued.dealId) track('deal', issued.dealId, 'change', `Emessa la fattura n. ${number} (${formatEuro(invoiceState(issued, new Date()).gross)})`);
      log(`ha emesso la fattura n. ${number}`, issued.dealId ? { type: 'deal', id: issued.dealId } : undefined);
      setPrintInvoiceId(issued.id);
    } catch (e) {
      alert(`La fattura non è stata emessa: ${(e as Error).message}`);
    }
  };
  /** Who a printed document is addressed to: the company when there is one, otherwise the person. */
  const addressee = (companyId?: string, clientId?: string) => {
    const person = clients.find(c => c.id === clientId);
    const co = companies.find(c => c.id === companyId);
    if (!co) return person;
    return { ...(person ?? blankClient(co.name)), name: person?.name ?? co.name, company: co.name, vat: co.vat || person?.vat || '', email: person?.email || co.email };
  };

  // ---- CSV imports: rows without a name are skipped, existing records are not duplicated ----
  const importContacts = (records: Record<string, string>[]) => {
    const newCompanies: Company[] = [];
    const known = new Set(clients.map(c => `${c.name.toLowerCase()}|${c.email.toLowerCase()}`));
    const added: Client[] = [];
    for (const r of records) {
      const name = fullName(r);
      if (!name || known.has(`${name.toLowerCase()}|${(r.email ?? '').toLowerCase()}`)) continue;
      known.add(`${name.toLowerCase()}|${(r.email ?? '').toLowerCase()}`);
      let companyId = '';
      if (r.company) {
        companyId = companyIdFor(r.company);
        if (!companies.some(c => c.id === companyId) && !newCompanies.some(c => c.id === companyId)) newCompanies.push(blankCompany(r.company));
      }
      added.push({
        ...blankClient(name), companyId, title: r.title ?? '', position: r.position ?? '', phone: r.phone ?? '', email: r.email ?? '',
        type: r.type ?? '', source: r.source ?? '', vat: r.vat ?? '', notes: r.notes ?? '', ownerId: meId,
      });
    }
    setCompanies(prev => [...prev, ...newCompanies]);
    setClients(prev => [...prev, ...added]);
    if (added.length) log(`ha importato ${added.length} contatti`);
    return added.length;
  };
  const importCompanies = (records: Record<string, string>[]) => {
    const added: Company[] = [];
    // Account managers are matched to employees by name; missing ones are created, as deal imports create missing contacts.
    const staff = [...employees];
    const newStaff: Employee[] = [];
    const ownerFor = (name = '') => {
      const n = name.trim();
      if (!n) return meId;
      let e = staff.find(x => x.name.trim().toLowerCase() === n.toLowerCase());
      if (!e) {
        if (user.role === 'propri') return meId; // may not add employees
        e = blankEmployee(n);
        staff.push(e);
        newStaff.push(e);
      }
      return e.id;
    };
    const linkNames = new Map<string, string>(); // new company id → its "Società collegate" text
    for (const r of records) {
      if (!r.name?.trim()) continue;
      const id = companyIdFor(r.name);
      if (companies.some(c => c.id === id) || added.some(c => c.id === id)) continue; // already there: not overwritten
      added.push({ ...blankCompany(r.name), ...companyFromImport(r, lists), id, ownerId: ownerFor(r.owner) });
      if (r.related) linkNames.set(id, r.related);
    }
    // Linked companies, by name, among existing and just imported ones.
    const all = [...companies, ...added];
    for (const c of added) {
      const names = (linkNames.get(c.id) ?? '').split(/[,;]/).map(s => s.trim()).filter(Boolean);
      const ids = names.map(n => companyIdFor(n)).filter(id => id !== c.id && all.some(x => x.id === id));
      if (ids.length) c.relatedIds = ids;
    }
    if (newStaff.length) setEmployees(prev => [...prev, ...newStaff]);
    setCompanies(prev => [...prev, ...added]);
    if (added.length) log(`ha importato ${added.length} aziende`);
    return added.length;
  };
  const importLeads = (records: Record<string, string>[]) => {
    const added = records
      .map(r => ({ ...blankLead(meId), title: r.title ?? '', name: fullName(r), companyName: r.companyName ?? '', phone: r.phone ?? '', email: r.email ?? '', source: r.source ?? '', amount: parseAmount(r.amount ?? ''), notes: r.notes ?? '' }))
      .filter(l => l.title || l.name || l.companyName);
    setLeads(prev => [...added, ...prev]);
    if (added.length) log(`ha importato ${added.length} lead`);
    return added.length;
  };
  const importDeals = (records: Record<string, string>[], pipelineId: string) => {
    const pipeStages = (pipelines.find(p => p.id === pipelineId) ?? pipelines[0]).stages;
    const newCompanies: Company[] = [];
    const newClients: Client[] = [];
    const added: Deal[] = [];
    for (const r of records) {
      if (!r.title) continue;
      let companyId = '';
      if (r.company) {
        companyId = companyIdFor(r.company);
        if (!companies.some(c => c.id === companyId) && !newCompanies.some(c => c.id === companyId)) newCompanies.push(blankCompany(r.company));
      }
      let clientId = '';
      if (r.contact) {
        const name = r.contact.toLowerCase();
        const known = [...clients, ...newClients].find(c => c.name.toLowerCase() === name);
        if (known) clientId = known.id;
        else {
          const c = { ...blankClient(r.contact), companyId, ownerId: meId };
          newClients.push(c);
          clientId = c.id;
        }
      }
      const stage = pipeStages.find(st => st.name.toLowerCase() === (r.stage ?? '').trim().toLowerCase());
      const closeDate = importDate(r.closeDate);
      added.push({ ...blankDeal(pipelineId, stage?.id ?? ''), title: r.title, amount: parseAmount(r.amount ?? ''), companyId, clientId, dealType: r.dealType ?? '', source: r.source ?? '', closeDate });
    }
    if (newCompanies.length) setCompanies(prev => [...prev, ...newCompanies]);
    if (newClients.length) setClients(prev => [...prev, ...newClients]);
    setDeals(prev => [...added, ...prev]);
    for (const d of added) track('deal', d.id, 'created', `Affare importato in «${stageName(d.stageId)}»`, d.stageId);
    if (added.length) log(`ha importato ${added.length} affari`);
    return added.length;
  };
  /** Quotes from Excel/CSV (e.g. Teamleader's quotations), one row per line: each "Nr. preventivo" becomes a deal with its quote,
   *  in the first pipeline. A quote number already in the CRM is skipped, so importing the same file twice adds nothing. */
  const importQuotes = (records: Record<string, string>[]) => addQuotes(records, pipelines).count;
  /** importQuotes, with the pipelines to use (a row's `pipeline` picks one, else the first) and, for Teamleader (syncStatus),
   *  a deal already in the CRM taking the file's quote status, outcome and stage; its lines only if it has none. */
  const addQuotes = (records: Record<string, string>[], pipelineList: Pipeline[], syncStatus = false) => {
    const newCompanies: Company[] = [];
    const newClients: Client[] = [];
    const added: Deal[] = [];
    const synced = new Map<string, Partial<Deal>>();
    let statusChanged = 0;
    const byNumber = new Map<string, Record<string, string>[]>();
    for (const r of records) {
      const n = squash(r.quoteNumber);
      if (n) byNumber.set(n, [...(byNumber.get(n) ?? []), r]);
    }
    for (const [number, rows] of byNumber) {
      const q = quoteFromImport(rows, employees);
      const r = rows[0];
      const pipeline = pipelineList.find(p => p.id === r.pipeline) ?? pipelineList[0];
      const stage = pipeline.stages.find(st => st.name.toLowerCase() === squash(r.stage).toLowerCase());
      const closedAt = q.outcome === 'aperto' ? undefined : Date.parse(r.closedAt ?? '') || Date.parse(q.quoteAcceptedAt ?? '') || undefined;
      const existing = deals.find(d => d.quoteNumber === number);
      if (existing) {
        if (!syncStatus) continue;
        const change: Partial<Deal> = {};
        if (q.quoteStatus !== (existing.quoteStatus ?? 'emesso')) change.quoteStatus = q.quoteStatus;
        if ((q.quoteAcceptedAt ?? '') !== (existing.quoteAcceptedAt ?? '')) change.quoteAcceptedAt = q.quoteAcceptedAt;
        if (q.outcome !== existing.outcome) Object.assign(change, { outcome: q.outcome, closedAt: closedAt ?? (q.outcome === 'aperto' ? undefined : Date.now()) });
        if (stage && pipelineOf(existing) === pipeline.id && existing.stageId !== stage.id) change.stageId = stage.id;
        const status = Object.keys(change).length > 0;
        if (!existing.items.length && q.items.length) Object.assign(change, { items: q.items, amount: q.amount });
        if (Object.keys(change).length) synced.set(existing.id, change);
        if (status) statusChanged++;
        continue;
      }
      if (!q.title) continue;
      const companyName = squash(r.company);
      const companyId = companyName ? companyIdFor(companyName) : '';
      if (companyId && !companies.some(c => c.id === companyId) && !newCompanies.some(c => c.id === companyId)) newCompanies.push(blankCompany(companyName));
      let clientId = '';
      const contact = squash(r.contact);
      if (contact) {
        const known = [...clients, ...newClients].find(c => squash(c.name).toLowerCase() === contact.toLowerCase());
        if (known) clientId = known.id;
        else {
          const c = { ...blankClient(contact), companyId, ownerId: q.ownerId || meId };
          newClients.push(c);
          clientId = c.id;
        }
      }
      added.push({
        ...blankDeal(pipeline.id, stage?.id ?? pipeline.stages[0]?.id ?? ''), ...q, ownerId: q.ownerId || meId, companyId, clientId, startDate: q.quoteDate ?? dateKey(new Date()),
        ...(squash(r.source) && { source: squash(r.source) }),
        ...(importDate(r.closeDate) && { closeDate: importDate(r.closeDate) }),
        ...(closedAt && { closedAt }),
        ...(q.outcome === 'perso' && squash(r.lostReason) && { lostReason: (r.lostReason ?? '').trim() }),
      });
    }
    if (newCompanies.length) setCompanies(prev => [...prev, ...newCompanies]);
    if (newClients.length) setClients(prev => [...prev, ...newClients]);
    setDeals(prev => [...added, ...prev.map(d => (synced.has(d.id) ? { ...d, ...synced.get(d.id) } : d))]);
    for (const d of added) track('deal', d.id, 'created', `Preventivo n. ${d.quoteNumber} importato`, d.stageId);
    for (const [id, c] of synced) {
      const parts = [
        c.quoteStatus && `preventivo: ${QUOTE_STATUS_LABELS[c.quoteStatus]}`,
        c.outcome && `esito: ${c.outcome}`,
        c.stageId && `fase: ${stageName(c.stageId)}`,
      ].filter(Boolean);
      if (parts.length) track('deal', id, 'change', `da Teamleader: ${parts.join(', ')}`, c.stageId);
    }
    if (added.length) log(`ha importato ${added.length} preventivi`);
    if (statusChanged) log(`ha aggiornato da Teamleader lo stato di ${statusChanged} preventivi`);
    return { count: added.length + synced.size, added: added.length, statusChanged };
  };
  /** Teamleader Focus quotes: each Teamleader pipeline they use becomes (once) a CRM pipeline with the same phases, then the quotes go in. */
  const importTeamleaderQuotes = ({ rows, pipelines: tlPipelines }: ReturnType<typeof teamleaderQuoteRows>) => {
    const list = [...pipelines];
    const fresh: Pipeline[] = [];
    const grown = new Map<string, Pipeline>();
    for (const tp of tlPipelines) {
      const id = teamleaderPipelineId(tp.id);
      const cur = list.find(p => p.id === id);
      const palette = (i: number) => DEFAULT_STAGES[i % DEFAULT_STAGES.length].color;
      if (!cur) {
        const p: Pipeline = { id, name: tp.name, stages: tp.stages.map((st, i) => ({ id: newId(), name: st.name, color: palette(i) })) };
        fresh.push(p);
        list.push(p);
        continue;
      }
      const missing = tp.stages.filter(st => !cur.stages.some(x => x.name.toLowerCase() === st.name.toLowerCase())); // phases added in Teamleader later
      if (missing.length) {
        const p = { ...cur, stages: [...cur.stages, ...missing.map((st, i) => ({ id: newId(), name: st.name, color: palette(cur.stages.length + i) }))] };
        grown.set(id, p);
        list.splice(list.indexOf(cur), 1, p);
      }
    }
    if (fresh.length || grown.size) setPipelines(prev => [...prev.map(p => grown.get(p.id) ?? p), ...fresh]);
    const r = addQuotes(rows.map(x => ({ ...x, pipeline: x.pipeline ? teamleaderPipelineId(x.pipeline) : '' })), list, true);
    const status = r.statusChanged ? ` Stato aggiornato in ${r.statusChanged} ${r.statusChanged === 1 ? 'preventivo' : 'preventivi'}.` : '';
    const where = fresh.length ? ` Sono nella pipeline «${fresh.map(p => p.name).join('», «')}», creata con le fasi di Teamleader.` : '';
    return r.count ? `Fatto: ${r.added} preventivi nuovi, ${r.count - r.added} già presenti aggiornati.${status}${where}` : 'Nessuna novità: i preventivi erano già tutti nel CRM e aggiornati.';
  };
  /** Projects from Excel/CSV (e.g. Teamleader's export). A number already in use only fills that project's empty fields,
   *  so importing the same file twice adds nothing and a richer file completes an earlier, thinner import. */
  const importProjects = (records: Record<string, string>[]) => addProjects(records).count;
  /** importProjects, also giving the project list as it will be, so tasks imported right after can find the new projects.
   *  syncStatus (Teamleader): a project already in the CRM takes the status of the file, not only its empty fields. */
  const addProjects = (records: Record<string, string>[], syncStatus = false) => {
    const newClients: Client[] = [];
    const added: Project[] = [];
    const filled = new Map<string, Partial<Project>>();
    let statusChanged = 0;
    const now = Date.now();
    for (const r of records) {
      const p = projectFromImport(r, employees);
      if (!p.name) continue;
      const existing = p.number ? [...projects, ...added].find(x => x.number === p.number) : undefined;
      if (existing) {
        const blanks = Object.fromEntries(Object.entries(p).filter(([k, v]) => {
          const cur = existing[k as keyof Project];
          return v !== undefined && v !== '' && !(Array.isArray(v) && !v.length) && (cur === undefined || cur === '' || (Array.isArray(cur) && !cur.length));
        }));
        if (syncStatus && squash(r.status) && p.status !== (existing.status ?? 'aperto')) {
          blanks.status = p.status;
          statusChanged++;
        }
        if (Object.keys(blanks).length) filled.set(existing.id, blanks);
        continue;
      }
      // The project's client is a contact: matched by name, or created and tied to the company of the same name if there is one.
      let clientId = '';
      const name = squash(r.client);
      if (name) {
        const known = [...clients, ...newClients].find(c => squash(c.name).toLowerCase() === name.toLowerCase());
        if (known) clientId = known.id;
        else {
          const companyId = companies.some(c => c.id === companyIdFor(name)) ? companyIdFor(name) : '';
          const c = { ...blankClient(name), companyId, ownerId: p.ownerId || meId };
          newClients.push(c);
          clientId = c.id;
        }
      }
      added.push({ ...p, id: newId(), clientId, dealId: '', createdAt: now - added.length }); // keeps the file's order in the newest-first list
    }
    if (newClients.length) setClients(prev => [...prev, ...newClients]);
    setProjects(prev => [...added, ...prev.map(x => (filled.has(x.id) ? { ...x, ...filled.get(x.id) } : x))]);
    if (added.length) log(`ha importato ${added.length} progetti`);
    if (filled.size) log(`ha completato i dati di ${filled.size} progetti importati`);
    if (statusChanged) log(`ha aggiornato da Teamleader lo stato di ${statusChanged} progetti`);
    return { count: added.length + filled.size, statusChanged, all: [...added, ...projects.map(x => (filled.has(x.id) ? { ...x, ...filled.get(x.id) } : x))] };
  };
  /** Tasks from Excel/CSV, each tied to its project by "Nr. progetto". A task already in that project with the same title and group only gets its empty fields filled (e.g. start dates);
   *  a title repeated in the file (a recurring task) is matched copy by copy, so every repeat is kept and importing again adds nothing. */
  const importTasks = (records: Record<string, string>[], inProjects: Project[] = projects) => addTasks(records, inProjects).count;
  /** importTasks; syncStatus (Teamleader): a task already in the CRM takes the status of the file, not only its empty fields. */
  const addTasks = (records: Record<string, string>[], inProjects: Project[] = projects, syncStatus = false) => {
    const added: Task[] = [];
    const statusChanged: { id: string; status: TaskStatus }[] = [];
    const groups = new Map<string, string[]>(); // projectId → group names to add, in file order
    const filled = new Map<string, Partial<Task>>(); // tasks already in the CRM: only their empty fields
    const now = Date.now();
    const seen = new Map<string, number>(); // project|group|title → rows met so far: a repeated task (e.g. a monthly one) is the k-th of its kind
    const ids: string[] = []; // the CRM task each record became or matched, '' if skipped (for Teamleader's dependencies)
    for (const r of records) {
      const t = taskFromImport(r, employees);
      const project = inProjects.find(p => p.number === Number(squash(r.projectNumber)));
      ids.push('');
      if (!t.title || !project) continue;
      const same = (x: Task) => x.projectId === project.id && x.title === t.title && (x.group ?? '') === (t.group ?? '');
      const key = `${project.id}|${t.group ?? ''}|${t.title}`;
      const nth = seen.get(key) ?? 0;
      seen.set(key, nth + 1);
      const existing = tasks.filter(same)[nth]; // the same file imported again matches each repeat to its own copy
      if (existing) ids[ids.length - 1] = existing.id;
      if (existing) {
        const blanks: Partial<Task> = Object.fromEntries(Object.entries(t).filter(([k, v]) => v !== undefined && v !== '' && [undefined, ''].includes(existing[k as keyof Task] as string)));
        if (syncStatus && squash(r.status) && t.status !== existing.status) {
          // completedAt follows, as when the status is changed by hand (set when done, cleared when reopened)
          blanks.status = t.status;
          blanks.completedAt = stampCompletion({ ...existing, status: t.status }, existing, now).completedAt;
          statusChanged.push({ id: existing.id, status: t.status });
        }
        if (Object.keys(blanks).length) filled.set(existing.id, blanks);
        continue;
      }
      const id = newId();
      ids[ids.length - 1] = id;
      added.push({ ...t, id, projectId: project.id, createdAt: now - added.length, creatorId: meId, order: added.filter(x => x.projectId === project.id && x.group === t.group).length });
      const known = [...(project.groups ?? []), ...(groups.get(project.id) ?? [])];
      if (t.group && !known.includes(t.group)) groups.set(project.id, [...(groups.get(project.id) ?? []), t.group]);
    }
    if (groups.size) setProjects(prev => prev.map(p => (groups.has(p.id) ? { ...p, groups: [...(p.groups ?? []), ...groups.get(p.id)!] } : p)));
    setTasks(prev => [...prev.map(x => (filled.has(x.id) ? { ...x, ...filled.get(x.id) } : x)), ...added]);
    if (added.length) log(`ha importato ${added.length} incarichi`);
    if (filled.size) log(`ha completato i dati di ${filled.size} incarichi importati`);
    for (const c of statusChanged) track('task', c.id, 'change', `stato da Teamleader: ${TASK_COLUMNS.find(col => col.id === c.status)?.name ?? c.status}`);
    if (statusChanged.length) log(`ha aggiornato da Teamleader lo stato di ${statusChanged.length} incarichi`);
    return { count: added.length + filled.size, statusChanged: statusChanged.length, ids, all: [...tasks.map(x => (filled.has(x.id) ? { ...x, ...filled.get(x.id) } : x)), ...added] };
  };
  /** Teamleader's dependencies (rows' `ref` and `dependsOn`, Teamleader ids) added to the CRM tasks the rows became.
   *  Dependencies set by hand in the CRM stay: importing only adds. Returns how many tasks got new ones. */
  const addTeamleaderDependencies = (rows: Record<string, string>[], ids: string[], all: Task[]) => {
    const crmId = new Map(rows.flatMap((r, i) => (r.ref && ids[i] ? [[r.ref, ids[i]] as [string, string]] : [])));
    const byId = new Map(all.map(t => [t.id, t]));
    const more = new Map<string, string[]>();
    rows.forEach((r, i) => {
      const t = byId.get(ids[i]);
      if (!t || !r.dependsOn) return;
      const wanted = r.dependsOn.split(',').map(ref => crmId.get(ref)).filter((x): x is string => !!x && byId.get(x)?.projectId === t.projectId);
      const missing = wanted.filter(id => !(t.dependsOn ?? []).includes(id));
      if (missing.length) more.set(t.id, missing);
    });
    if (!more.size) return 0;
    setTasks(prev => prev.map(x => (more.has(x.id) ? { ...x, dependsOn: [...(x.dependsOn ?? []), ...more.get(x.id)!] } : x)));
    for (const [id, deps] of more) track('task', id, 'change', `dipende da (Teamleader): ${deps.map(d => `«${byId.get(d)?.title ?? ''}»`).join(', ')}`);
    log(`ha importato da Teamleader le dipendenze di ${more.size} incarichi`);
    return more.size;
  };
  /** Teamleader Focus: projects first, then their tasks, which find the projects just added by number. Both take Teamleader's status. */
  const importTeamleader = (projectRows: Record<string, string>[], taskRows: Record<string, string>[]) => {
    const p = addProjects(projectRows, true);
    const t = addTasks(taskRows, p.all, true);
    const linked = addTeamleaderDependencies(taskRows, t.ids, t.all);
    const changed = [
      p.statusChanged && `${p.statusChanged} ${p.statusChanged === 1 ? 'progetto' : 'progetti'}`,
      t.statusChanged && `${t.statusChanged} task`,
    ].filter(Boolean);
    const status = changed.length ? ` Stato aggiornato in ${changed.join(' e ')}.` : '';
    const deps = linked ? ` Dipendenze aggiunte a ${linked} task.` : '';
    return p.count || t.count || linked ? `Fatto: ${p.count} progetti e ${t.count} task nuovi o completati.${status}${deps}` : 'Nessuna novità: progetti e task erano già tutti nel CRM.';
  };
  const importProducts = (records: Record<string, string>[]) => {
    const added: Product[] = records
      .filter(r => r.name && !products.some(p => p.name.toLowerCase() === r.name.toLowerCase()))
      .map(r => ({ id: newId(), name: r.name, description: r.description ?? '', unit: r.unit ?? '', price: parseAmount(r.price ?? ''), vat: Number((r.vat ?? '22').replace('%', '')) || 0, active: true }));
    setProducts(prev => [...prev, ...added]);
    return added.length;
  };

  // ---- Projects and tasks ----
  const blankTask = (projectId: string, status: TaskStatus, title = ''): Task => ({
    id: newId(), projectId, title, status, due: '', assigneeId: meId, creatorId: meId, createdAt: Date.now(),
  });
  const upsert = <T extends { id: string }>(list: T[], item: T, prepend = false) =>
    list.some(x => x.id === item.id) ? list.map(x => (x.id === item.id ? item : x)) : prepend ? [item, ...list] : [...list, item];

  const quoteDeal = deals.find(d => d.id === quoteDealId);
  // The quote is addressed to the company when there is one, to the person otherwise.
  const printInvoice = invoices.find(i => i.id === printInvoiceId);
  const ruleStages = pipelines.length > 1 ? pipelines.flatMap(p => p.stages.map(st => ({ ...st, name: `${p.name} › ${st.name}` }))) : stages;
  const stagesPipeline = pipelines.find(p => p.id === stagesPipelineId);

  return (
    <ConfigContext.Provider value={{ lists, fields }}>
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-20 h-16 shrink-0 px-4 sm:px-6 flex items-center gap-4 bg-[#1b1550]/60 backdrop-blur-sm text-white border-b border-white/15">
        <p className="font-display text-[40px] font-semibold tracking-wide leading-none">iOGestisco</p>
        <p className="hidden sm:block ml-auto text-xs text-white/70 whitespace-nowrap">Luca Cardelli · Versione 0.9</p>
      </header>
      <div className="flex-1 flex">
      <nav aria-label="Aree" className="shrink-0 w-20 bg-[#1b1550]/45 flex flex-col items-center gap-1 py-3 overflow-y-auto sticky top-16 h-[calc(100vh-4rem)]">
        {areas.map(a => {
          const Icon = a.icon;
          const active = a === area;
          return (
            <button
              key={a.label}
              onClick={() => {
                setView(a.pages[0][0]);
                setOpenProjectId(null);
              }}
              aria-current={active ? 'page' : undefined}
              className={`relative w-[72px] min-h-14 py-1.5 px-1 rounded-lg flex flex-col items-center justify-center gap-1 text-white text-[11px] leading-tight text-center ${active ? 'bg-white/25' : 'opacity-90 hover:opacity-100 hover:bg-white/10'}`}
            >
              <span className="icon-3d" style={{ '--tile': a.color } as CSSProperties}><Icon className="w-6 h-6" strokeWidth={2.25} aria-hidden /></span>
              <span>{a.label}</span>
              {a.label === 'Incarichi e progetti' && taskNewsTotal > 0 && (
                <span className="absolute top-0.5 right-3 min-w-5 h-5 px-1 rounded-full bg-[#ff5752] text-xs font-semibold flex items-center justify-center" aria-label={`${taskNewsTotal} aggiornamenti sugli incarichi che segui`}>
                  {taskNewsTotal}
                </span>
              )}
              {a.label === 'Collaborazione' && unreadTotal > 0 && (
                <span className="absolute top-0.5 right-3 min-w-5 h-5 px-1 rounded-full bg-[#ff5752] text-xs font-semibold flex items-center justify-center" aria-label={`${unreadTotal} messaggi non letti`}>
                  {unreadTotal}
                </span>
              )}
            </button>
          );
        })}
        {user.admin && (
          <button
            onClick={() => setUsersOpen(true)}
            className="mt-auto w-[72px] min-h-14 py-1.5 px-1 rounded-lg flex flex-col items-center justify-center gap-1 text-white text-[11px] leading-tight text-center opacity-90 hover:opacity-100 hover:bg-white/10"
          >
            <span className="icon-3d"><UserCog className="w-6 h-6" strokeWidth={2.25} aria-hidden /></span>
            <span>Utenti</span>
          </button>
        )}
        <button
          onClick={() => setSettingsOpen(true)}
          className={`${user.admin ? '' : 'mt-auto '}w-[72px] min-h-14 py-1.5 px-1 rounded-lg flex flex-col items-center justify-center gap-1 text-white text-[11px] leading-tight text-center opacity-90 hover:opacity-100 hover:bg-white/10`}
        >
          <span className="icon-3d"><SettingsIcon className="w-6 h-6" strokeWidth={2.25} aria-hidden /></span>
          <span>Impostazioni</span>
        </button>
        <button
          onClick={onLogout}
          className="w-[72px] min-h-14 py-1.5 px-1 rounded-lg flex flex-col items-center justify-center gap-1 text-white text-[11px] leading-tight text-center opacity-90 hover:opacity-100 hover:bg-white/10"
        >
          <span className="icon-3d"><LogOut className="w-6 h-6" strokeWidth={2.25} aria-hidden /></span>
          <span>Esci</span>
        </button>
      </nav>

      <div className="flex-1 min-w-0 flex flex-col">
        <div className="bg-[#1b1550]/30 backdrop-blur-sm text-white">
          <nav aria-label={area?.label ?? 'Pagine'} className="px-4 sm:px-6 h-14 flex items-center gap-1 overflow-x-auto">
            {area?.pages.map(([key, label]) => (
              <button
                key={key}
                onClick={() => {
                  setView(key);
                  setOpenProjectId(null);
                }}
                aria-current={view === key ? 'page' : undefined}
                className={`h-9 px-3 rounded text-[17px] whitespace-nowrap ${view === key ? 'bg-white/20' : 'text-white/85 hover:text-white hover:bg-white/10'}`}
              >
                {label}
                {key === 'messenger' && unreadTotal > 0 && <span className="ml-1.5 px-1.5 rounded-full bg-[#ff5752] text-xs font-semibold">{unreadTotal}</span>}
                {key === 'incarichi' && taskNewsTotal > 0 && <span className="ml-1.5 px-1.5 rounded-full bg-[#ff5752] text-xs font-semibold" aria-label={`${taskNewsTotal} aggiornamenti`}>{taskNewsTotal}</span>}
              </button>
            ))}
            {readOnly && <span className="ml-auto rounded-full px-3 py-1 bg-white/20 font-semibold whitespace-nowrap">Accesso in sola lettura</span>}
            {syncStatus === 'offline' && (
              <span role="status" className="ml-auto rounded-full px-3 py-1 bg-[#ff5752] font-semibold whitespace-nowrap">
                Server non raggiungibile: le modifiche si salvano appena torna la connessione
              </span>
            )}
            {syncStatus === 'saving' && <span role="status" className="ml-auto text-white/80 whitespace-nowrap">Salvataggio…</span>}
            <button onClick={() => setSettingsOpen(true)} className={`${syncStatus === 'ok' && !readOnly ? 'ml-auto ' : ''}flex items-center gap-2 h-9 pl-1 pr-2 rounded-full hover:bg-white/10`} aria-label={`Utente: ${me?.name ?? user.username}. Impostazioni`}>
              {me ? <Avatar name={me.name} size={30} /> : <span className="w-[30px] h-[30px] rounded-full bg-white/25" />}
              <span className="hidden md:inline whitespace-nowrap">{me?.name ?? user.username}</span>
            </button>
          </nav>
        </div>

        {ringing.length > 0 && (
          <section aria-label="Avvisi" className="px-4 sm:px-6 pt-4 space-y-2">
            {ringing.map(({ alert, entry }) => (
              <div key={alert.id} role="alert" className={`${panel} border-l-4 ${entry.status === 'overdue' ? 'border-late' : 'border-today'} px-3 py-2 flex flex-wrap items-center gap-3 text-ink`}>
                <Bell className={`w-5 h-5 shrink-0 ${entry.status === 'overdue' ? 'text-late' : 'text-today'}`} aria-hidden />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold truncate">{entry.label}{entry.sub ? ` · ${entry.sub}` : ''}</p>
                  <p className="text-sm text-ink-2">
                    {new Date(`${entry.day}T00:00`).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}
                    {entry.time ? ` alle ${entry.time}` : ''} · avviso {offsetLabel(alert.offset).toLowerCase()}
                    {entry.status === 'overdue' ? ' · in ritardo' : ''}
                  </p>
                </div>
                <button onClick={() => openEntry(entry.kind, entry.id)} className="h-9 px-3 rounded bg-go text-white font-semibold hover:bg-[#156d36]">Apri</button>
                <button onClick={() => dismissAlert(alert.id)} aria-label={`Chiudi l'avviso: ${entry.aria}`} className="p-2 rounded hover:bg-paper">
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </section>
        )}

        {view === 'feed' && (
          <Feed
            feed={feed}
            employees={employees}
            me={me}
            now={now}
            linkLabel={l =>
              l.type === 'deal' ? deals.find(x => x.id === l.id)?.title
              : l.type === 'client' ? clients.find(x => x.id === l.id)?.name
              : l.type === 'project' ? projects.find(x => x.id === l.id)?.name
              : tasks.find(x => x.id === l.id)?.title
            }
            onOpenLink={l => {
              const d = l.type === 'deal' && deals.find(x => x.id === l.id);
              const c = l.type === 'client' && clients.find(x => x.id === l.id);
              const t = l.type === 'task' && tasks.find(x => x.id === l.id);
              if (d) openDeal(d);
              else if (c) openClient(c);
              else if (t) setTaskEdit({ item: t, isNew: false });
              else if (l.type === 'project') openProject(l.id);
            }}
            onPost={text => setFeed(f => addFeed(f, { ...feedEvent(meId, text), post: true }))}
            onSetMe={() => setSettingsOpen(true)}
          />
        )}
        {view === 'messenger' && (
          <Messenger
            messages={messages}
            employees={employees}
            meId={meId}
            now={now}
            unread={unread}
            onRead={c => setLastRead(r => ({ ...r, [c]: Date.now() }))}
            onSend={m => setMessages(prev => [...prev, m])}
          />
        )}
        {view === 'marketing' && <Marketing clients={clients} companies={companies} employees={employees} campaigns={campaigns} isAdmin={user.admin} />}
        {view === 'efficienza' && <Efficiency tasks={workTasks} employees={employees} meId={meId} now={now} />}
        {view === 'modelli' && (
          <Templates
            templates={templates}
            projects={workProjects}
            projectTemplates={projects.filter(p => p.template)}
            tasks={tasks}
            onOpenProject={openProject}
            onUseProjectTemplate={t => setProjectEdit({
              item: { id: newId(), name: t.name, description: t.description, clientId: '', dealId: '', deadline: '', createdAt: Date.now(), ownerId: meId, status: 'aperto', billing: t.billing, price: t.price, participantIds: t.participantIds },
              isNew: true, templateId: t.id,
            })}
            employees={employees}
            onSave={t => setTemplates(prev => upsert(prev, t))}
            onDelete={id => setTemplates(prev => prev.filter(t => t.id !== id))}
            onUse={tpl => setTasks(prev => [...prev, taskFromTemplate(tpl, meId, new Date())])}
          />
        )}
        {view === 'cestino' && (
          <Trash
            trash={trash}
            projects={projects}
            employees={employees}
            now={now}
            onRestore={item => {
              setTasks(prev => [...prev.filter(t => t.id !== item.id), item.task]);
              setTrash(prev => prev.filter(t => t.id !== item.id));
            }}
            onPurge={id => {
              setTrash(prev => prev.filter(t => t.id !== id));
              deleteDocs(d => d.ownerType === 'task' && d.ownerId === id);
            }}
          />
        )}
        {view === 'flussi' && (
          <Flows
            flows={flows}
            tasks={workTasks}
            projects={workProjects}
            employees={employees}
            meId={meId}
            now={now}
            onSaveFlow={f => {
              if (refused(false, NOT_ALLOWED)) return;
              let saved = f;
              if (f.projectId === NEW_PROJECT) {
                const p: Project = { id: newId(), name: f.name, description: `Incarichi del flusso «${f.name}»`, clientId: '', dealId: '', deadline: '', createdAt: Date.now() };
                setProjects(prev => [...prev, p]);
                saved = { ...f, projectId: p.id };
              }
              setFlows(prev => upsert(prev, saved));
            }}
            onDeleteFlow={id => setFlows(prev => prev.filter(f => f.id !== id))}
            onSaveTask={t => {
              setTasks(prev => upsert(prev, stampCompletion(t, prev.find(x => x.id === t.id), Date.now())));
              if (!tasks.some(x => x.id === t.id)) log(`ha creato l'incarico «${t.title}» nel flusso «${flows.find(f => f.id === t.flowId)?.name ?? ''}»`);
            }}
            onOpenTask={t => setTaskEdit({ item: t, isNew: false })}
          />
        )}
        {view === 'prenotazioni' && (
          <Bookings
            resources={resources}
            bookings={bookings}
            clients={clients}
            employees={employees}
            meId={meId}
            now={now}
            onSaveBooking={b => setBookings(prev => upsert(prev, b))}
            onDeleteBooking={id => setBookings(prev => prev.filter(b => b.id !== id))}
            onSaveResources={(list, removed) => {
              if (refused(false, NOT_ALLOWED)) return;
              setResources(list);
              if (removed.length) setBookings(prev => prev.filter(b => !removed.includes(b.resourceId)));
            }}
          />
        )}
        {view === 'kb' && (
          <Knowledge pages={kb} onSave={p => setKb(prev => upsert(prev, p))} onDelete={id => setKb(prev => prev.filter(p => p.id !== id))} />
        )}
        {view === 'lead' && (
          <Leads
            leads={leads}
            employees={employees}
            activities={activities}
            now={now}
            meId={meId}
            onOpen={l => setLeadEdit({ item: l, isNew: false })}
            onNew={() => setLeadEdit({ item: blankLead(meId), isNew: true })}
            onBulkUpdate={(ids, patch) => setLeads(prev => prev.map(l => (ids.includes(l.id) ? { ...l, ...patch } : l)))}
            onBulkDelete={ids => {
              setLeads(prev => prev.filter(l => !ids.includes(l.id)));
              setActivities(prev => prev.filter(a => !a.leadId || !ids.includes(a.leadId)));
            }}
            onImport={importLeads}
          />
        )}
        {view === 'affari' && (
          <Deals
            deals={deals}
            clients={clients}
            companies={companies}
            employees={employees}
            meId={meId}
            onSetMe={() => setSettingsOpen(true)}
            activities={activities}
            pipelines={pipelines}
            now={now}
            onOpenDeal={openDeal}
            onOpenClient={openClient}
            onOpenCompany={openCompany}
            onNewDeal={(pipelineId, stageId) => newDeal(pipelineId, stageId)}
            onQuickAdd={(pipelineId, stageId, title, amount) => {
              const d = { ...blankDeal(pipelineId, stageId), title, amount };
              setDeals(prev => [d, ...prev]);
              afterDealChange(undefined, d);
            }}
            onMove={(id, stageId) => {
              const d = deals.find(x => x.id === id);
              if (!d || d.stageId === stageId) return;
              const moved = { ...d, stageId };
              setDeals(prev => prev.map(x => (x.id === id ? moved : x)));
              afterDealChange(d, moved);
            }}
            onClose={(id, outcome, lostReason = '') => {
              const d = deals.find(x => x.id === id);
              if (!d) return;
              const closed = { ...d, outcome, closedAt: Date.now(), lostReason: outcome === 'perso' ? lostReason : '' };
              setDeals(prev => prev.map(x => (x.id === id ? closed : x)));
              afterDealChange(d, closed);
            }}
            onEditStages={pipelineId => setStagesPipelineId(pipelineId)}
            onUpdateStages={(pipelineId, st) => setPipelines(prev => prev.map(p => (p.id === pipelineId ? { ...p, stages: st } : p)))}
            onImport={importDeals}
            onEditRules={() => setRulesOpen(true)}
            canConfigure={isAdmin}
            onBulkUpdate={bulkUpdateDeals}
            onBulkDelete={deleteDeals}
            onCompleteActivity={id => setActivities(prev => prev.map(a => (a.id === id ? { ...a, done: true } : a)))}
          />
        )}
        {view === 'clienti' && (
          <ContactsView
            clients={clients}
            companies={companies}
            deals={deals}
            employees={employees}
            onOpen={openClient}
            onNew={() => setClientEdit({ item: { ...blankClient(), ownerId: meId }, isNew: true })}
            onOpenCompany={openCompany}
            onBulkUpdate={(ids, patch) => setClients(prev => prev.map(c => (ids.includes(c.id) ? { ...c, ...patch } : c)))}
            onBulkDelete={deleteClients}
            onImport={importContacts}
          />
        )}
        {view === 'aziende' && (
          <CompaniesView
            companies={companies}
            clients={clients}
            deals={deals}
            employees={employees}
            onOpen={openCompany}
            onNew={() => setCompanyEdit({ item: { ...blankCompany(), ownerId: meId }, isNew: true })}
            onVisura={(data, file) => {
              const same = data.vat && companies.find(c => c.vat.replace(/\D/g, '') === data.vat);
              if (same) {
                alert(`«${same.name}» ha già la partita IVA ${data.vat}: apro la sua scheda.`);
                openCompany(same);
                return;
              }
              const item = { ...blankCompany(), ownerId: meId, ...data };
              visuraFor.current = { id: item.id, file };
              setCompanyEdit({ item, isNew: true });
            }}
            onBulkUpdate={(ids, patch) => setCompanies(prev => prev.map(c => (ids.includes(c.id) ? { ...c, ...patch } : c)))}
            onBulkDelete={deleteCompanies}
            onImport={importCompanies}
          />
        )}
        {view === 'preventivi' && (
          <Quotes
            deals={deals}
            clients={clients}
            companies={companies}
            employees={employees}
            invoices={invoices}
            now={now}
            onOpenDeal={d => openDeal(d)}
            onPreview={setQuoteDealId}
            onToInvoice={d => newInvoice(d)}
            onDuplicate={readOnly ? undefined : d => {
              closeDialogs();
              setDealEdit({ deal: copyQuote(d, firstStageOf(pipelineOf(d)), new Date()), isNew: true, focusActivity: false });
            }}
            onImport={importQuotes}
            onImportTeamleader={importTeamleaderQuotes}
            canFetchTeamleader={isAdmin}
            onSetStatus={(id, status) => {
              const d = deals.find(x => x.id === id);
              if (!d || (d.quoteStatus ?? 'emesso') === status) return;
              const quoteAcceptedAt = status === 'accettato' ? dateKey(new Date()) : undefined;
              setDeals(prev => prev.map(x => (x.id === id ? { ...x, quoteStatus: status, quoteAcceptedAt } : x)));
              track('deal', id, 'change', `Preventivo n. ${d.quoteNumber}: ${QUOTE_STATUS_LABELS[status].toLowerCase()}`);
              log(`ha segnato il preventivo n. ${d.quoteNumber} come ${QUOTE_STATUS_LABELS[status].toLowerCase()} per`, { type: 'deal', id });
            }}
          />
        )}
        {view === 'fatture' && (
          <Invoices invoices={invoices} companies={companies} clients={clients} now={now} onOpen={openInvoice} onNew={() => newInvoice()} />
        )}
        {view === 'prodotti' && (
          <Products
            products={products}
            deals={deals}
            onOpen={p => setProductEdit({ item: p, isNew: false })}
            onNew={() => setProductEdit({ item: { id: newId(), name: '', description: '', unit: '', price: 0, vat: 22, active: true }, isNew: true })}
            onImport={importProducts}
          />
        )}
        {view === 'analisi' && (
          <Analytics
            deals={deals}
            pipelines={pipelines}
            timeline={timeline}
            employees={employees}
            companies={companies}
            clients={clients}
            monthlyTarget={settings.monthlyTarget ?? 0}
            onSetTarget={n => setSettings(st => ({ ...st, monthlyTarget: n }))}
            canSetTarget={isAdmin}
            now={now}
          />
        )}
        {view === 'incarichi' && (
          <Tasks
            tasks={workTasks}
            projects={workProjects}
            employees={employees}
            meId={meId}
            now={now}
            onOpenTask={t => setTaskEdit({ item: t, isNew: false })}
            onNewTask={() => setTaskEdit({ item: blankTask('', 'da-fare'), isNew: true })}
            onImport={importTasks}
            news={taskNews}
            timelineNames={id => employees.find(e => e.id === id)?.name ?? ''}
            onFollowTask={followTaskToggle}
            onToggleDone={t => {
              setTasks(prev => prev.map(x => (x.id === t.id ? stampCompletion({ ...x, status: x.status === 'fatto' ? 'da-fare' : 'fatto' }, x, Date.now()) : x)));
              if (t.status !== 'fatto') log("ha completato l'incarico", { type: 'task', id: t.id });
              track('task', t.id, 'change', t.status === 'fatto' ? 'stato: Da fare' : 'stato: Fatto');
              if (t.status !== 'fatto') noteUnblocked([t.id]);
            }}
            onBulkDone={ids => {
              const open = tasks.filter(t => ids.includes(t.id) && t.status !== 'fatto');
              setTasks(prev => prev.map(x => (open.some(t => t.id === x.id) ? stampCompletion({ ...x, status: 'fatto' }, x, Date.now()) : x)));
              open.forEach(t => { log("ha completato l'incarico", { type: 'task', id: t.id }); track('task', t.id, 'change', 'stato: Fatto'); });
              noteUnblocked(open.map(t => t.id));
            }}
            onOpenProject={openProject}
          />
        )}
        {view === 'progetti' && (
          <Projects
            projects={projects}
            tasks={tasks}
            clients={clients}
            deals={deals}
            employees={employees}
            now={now}
            openId={openProjectId}
            onOpenProject={setOpenProjectId}
            onNewProject={() =>
              setProjectEdit({ item: { id: newId(), name: '', description: '', clientId: '', dealId: '', deadline: '', createdAt: Date.now(), ownerId: meId, status: 'aperto' }, isNew: true })
            }
            onEditProject={project => setProjectEdit({ item: project, isNew: false })}
            onOpenClient={openClient}
            onOpenDeal={deal => openDeal(deal)}
            onNewTask={(projectId, status) => setTaskEdit({ item: blankTask(projectId, status), isNew: true })}
            onOpenTask={task => setTaskEdit({ item: task, isNew: false })}
            onQuickAddTask={(projectId, status, title, group) => setTasks(prev => [...prev, { ...blankTask(projectId, status, title), group }])}
            onUpdateProject={p => setProjects(prev => prev.map(x => (x.id === p.id ? p : x)))}
            invoices={invoices}
            onOpenInvoice={openInvoice}
            onImport={importProjects}
            onImportTeamleader={importTeamleader}
            canFetchTeamleader={isAdmin}
            docs={docs}
            onUploadTaskFiles={(taskId, files) => uploadDocs(files, 'task', taskId)}
            meId={meId}
            onAssignTask={assignTaskTo}
            onFollowTask={followTaskToggle}
            onArrangeTasks={(ids, group) => setTasks(prev => prev.map(x => { const i = ids.indexOf(x.id); return i < 0 ? x : { ...x, group, order: i }; }))}
            onMoveTask={(id, status) => {
              const t = tasks.find(x => x.id === id);
              setTasks(prev => prev.map(x => (x.id === id ? stampCompletion({ ...x, status }, x, Date.now()) : x)));
              if (t && status === 'fatto' && t.status !== 'fatto') log("ha completato l'incarico", { type: 'task', id });
              if (t && t.status !== status) track('task', id, 'change', `stato: ${TASK_COLUMNS.find(c => c.id === status)?.name ?? status}`);
              if (t && status === 'fatto' && t.status !== 'fatto') noteUnblocked([id]);
            }}
          />
        )}
        {view === 'posta' && <Mailbox docs={docs} signature={employees.find(e => e.id === meId)?.signature ?? ''} />}
        {view === 'avvisi' && (
          <BandiAlerts
            companies={companies}
            docs={docs}
            alerts={bandoAlerts}
            me={{ userId: user.id, employeeId: meId }}
            signature={employees.find(e => e.id === meId)?.signature ?? ''}
            readOnly={readOnly}
            onSave={a => setBandoAlerts(prev => upsert(prev, a))}
            onDelete={id => setBandoAlerts(prev => prev.filter(a => a.id !== id))}
          />
        )}
        {view === 'calendario' && (
          <CalendarView
            activities={activities}
            deals={deals}
            tasks={workTasks}
            projects={workProjects}
            now={now}
            onOpenDeal={openDeal}
            onOpenTask={t => setTaskEdit({ item: t, isNew: false })}
            onOpenProject={openProject}
            invoices={invoices}
            onOpenInvoice={openInvoice}
            alerts={readOnly ? undefined : { list: alerts, meId, onChange: setAlerts }}
          />
        )}
        {view === 'documenti' && (
          <Documents
            docs={docs}
            tasks={tasks}
            clients={clients}
            deals={deals}
            projects={projects}
            companies={companies}
            folders={folders}
            categories={docCats}
            readOnly={readOnly}
            onUpload={uploadDocs}
            onOpenDoc={openDoc}
            onDeleteDoc={doc => deleteDocs(d => d.id === doc.id)}
            onUpdateDocs={changed => {
              const byId = new Map(changed.map(d => [d.id, d]));
              setDocs(prev => prev.map(d => byId.get(d.id) ?? d));
            }}
            onSetFolders={setFolders}
            onSetCategories={setDocCats}
            onOpenOwner={(type, id) => {
              const c = type === 'client' && clients.find(x => x.id === id);
              const d = type === 'deal' && deals.find(x => x.id === id);
              const co = type === 'company' && companies.find(x => x.id === id);
              if (c) openClient(c);
              else if (d) openDeal(d);
              else if (co) openCompany(co);
              else if (type === 'project') openProject(id);
              else if (type === 'task') {
                const t = tasks.find(x => x.id === id);
                if (t) setTaskEdit({ item: t, isNew: false });
              }
            }}
          />
        )}
        {view === 'dipendenti' && (
          <Employees
            employees={employees}
            deals={deals}
            tasks={workTasks}
            meId={meId}
            onOpen={e => setEmployeeEdit({ item: e, isNew: false })}
            onNew={() => setEmployeeEdit({ item: blankEmployee(), isNew: true })}
          />
        )}
      </div>
      </div>

      {dealEdit && (
        <DealDialog
          key={dealEdit.deal.id}
          {...dealEdit}
          activities={activities.filter(a => a.dealId === dealEdit.deal.id)}
          clients={clients}
          companies={companies}
          employees={employees}
          products={products}
          pipelines={pipelines}
          timeline={entriesFor('deal', dealEdit.deal.id)}
          onComment={comment('deal', dealEdit.deal.id)}
          invoices={invoices.filter(i => i.dealId === dealEdit.deal.id)}
          onNewInvoice={newInvoice}
          onOpenInvoice={openInvoice}
          onOpenClient={openClient}
          onOpenCompany={openCompany}
          now={now}
          {...docProps('deal', dealEdit.deal.id)}
          onSave={saveDeal}
          onDelete={deleteDeal}
          onClose={() => setDealEdit(null)}
        />
      )}
      {clientEdit && (
        <ClientDialog
          key={clientEdit.item.id}
          client={clientEdit.item}
          isNew={clientEdit.isNew}
          deals={deals.filter(d => d.clientId === clientEdit.item.id)}
          stages={stages}
          companies={companies}
          employees={employees}
          timeline={entriesFor('client', clientEdit.item.id)}
          onComment={comment('client', clientEdit.item.id)}
          {...docProps('client', clientEdit.item.id)}
          onSave={saveClient}
          onDelete={id => deleteClients([id])}
          onOpenDeal={openDeal}
          onNewDeal={(clientId, companyId) => newDeal(pipelines[0].id, '', clientId, companyId)}
          onOpenCompany={openCompany}
          onClose={() => setClientEdit(null)}
        />
      )}
      {companyEdit && (
        <CompanyDialog
          key={companyEdit.item.id}
          company={companyEdit.item}
          isNew={companyEdit.isNew}
          contacts={clients.filter(c => c.companyId === companyEdit.item.id)}
          deals={deals.filter(d => d.companyId === companyEdit.item.id)}
          stages={stages}
          employees={employees}
          timeline={entriesFor('company', companyEdit.item.id)}
          onComment={comment('company', companyEdit.item.id)}
          {...docProps('company', companyEdit.item.id)}
          {...(() => {
            // Everything reachable from the company: its deals and contacts, and through them projects, tasks and invoices.
            const id = companyEdit.item.id;
            const dealIds = new Set(deals.filter(d => d.companyId === id).map(d => d.id));
            const contactIds = new Set(clients.filter(c => c.companyId === id).map(c => c.id));
            const projs = projects.filter(p => dealIds.has(p.dealId) || contactIds.has(p.clientId));
            const projIds = new Set(projs.map(p => p.id));
            return {
              activities: activities.filter(a => !a.done && dealIds.has(a.dealId) && (a.type === 'chiamata' || a.type === 'incontro')).sort((x, y) => x.due.localeCompare(y.due)),
              projects: projs,
              tasks: tasks.filter(t => projIds.has(t.projectId) && t.status !== 'fatto'),
              invoices: invoices.filter(inv => inv.companyId === id || dealIds.has(inv.dealId)),
            };
          })()}
          companies={companies}
          now={now}
          onOpenCompany={openCompany}
          onOpenProject={id => { setCompanyEdit(null); openProject(id); }}
          onOpenTask={t => { setCompanyEdit(null); setTaskEdit({ item: t, isNew: false }); }}
          onOpenInvoice={openInvoice}
          onSave={c => {
            if (companyEdit.isNew) log("ha aggiunto l'azienda", undefined);
            setCompanies(prev => upsert(prev, c));
            if (companyEdit.isNew && visuraFor.current?.id === c.id) void uploadDocs([visuraFor.current.file], 'company', c.id);
            visuraFor.current = null;
            setCompanyEdit(null);
          }}
          onDelete={id => deleteCompanies([id])}
          onOpenContact={openClient}
          onNewContact={companyId => {
            closeDialogs();
            setClientEdit({ item: { ...blankClient(), companyId, ownerId: meId }, isNew: true });
          }}
          onOpenDeal={openDeal}
          onNewDeal={companyId => newDeal(pipelines[0].id, '', '', companyId)}
          onClose={() => setCompanyEdit(null)}
        />
      )}
      {leadEdit && (
        <LeadDialog
          key={leadEdit.item.id}
          lead={leadEdit.item}
          isNew={leadEdit.isNew}
          employees={employees}
          pipelines={pipelines}
          timeline={entriesFor('lead', leadEdit.item.id)}
          activities={activities.filter(a => a.leadId === leadEdit.item.id)}
          now={now}
          onComment={comment('lead', leadEdit.item.id)}
          onSave={(l, acts) => {
            setActivities(prev => [...prev.filter(a => a.leadId !== l.id), ...acts]);
            const before = leads.find(x => x.id === l.id);
            if (!before) log('ha registrato un nuovo lead', undefined);
            else if (before.status !== l.status) track('lead', l.id, 'stage', `Stato: ${before.status} → ${l.status}`);
            setLeads(prev => upsert(prev, l));
            setLeadEdit(null);
          }}
          onConvert={convert}
          onOpenDeal={id => {
            const d = deals.find(x => x.id === id);
            if (d) openDeal(d);
          }}
          onDelete={id => {
            setLeads(prev => prev.filter(l => l.id !== id));
            setActivities(prev => prev.filter(a => a.leadId !== id));
            setLeadEdit(null);
          }}
          onClose={() => setLeadEdit(null)}
        />
      )}
      {stagesPipeline && (
        <StagesDialog
          key={stagesPipeline.id}
          name={stagesPipeline.name}
          stages={stagesPipeline.stages}
          deals={deals.filter(d => pipelineOf(d) === stagesPipeline.id)}
          onSave={(st, changed, name) => {
            setPipelines(prev => prev.map(p => (p.id === stagesPipeline.id ? { ...p, name, stages: st } : p)));
            setDeals(prev => prev.map(d => changed.find(c => c.id === d.id) ?? d));
            setStagesPipelineId(null);
          }}
          onNewPipeline={() => {
            const p: Pipeline = { id: newId(), name: 'Nuova pipeline', stages: DEFAULT_STAGES.map(st => ({ ...st, id: newId() })) };
            setPipelines(prev => [...prev, p]);
            setStagesPipelineId(p.id);
          }}
          onDeletePipeline={
            pipelines.length > 1 && stagesPipeline.id !== DEFAULT_PIPELINE_ID
              ? () => {
                  setPipelines(prev => prev.filter(p => p.id !== stagesPipeline.id));
                  setStagesPipelineId(null);
                }
              : undefined
          }
          onClose={() => setStagesPipelineId(null)}
        />
      )}
      {projectEdit && (
        <ProjectDialog
          key={projectEdit.item.id}
          project={projectEdit.item}
          isNew={projectEdit.isNew}
          taskCount={tasks.filter(t => t.projectId === projectEdit.item.id).length}
          clients={clients}
          deals={deals}
          employees={employees}
          templates={projects.filter(p => p.template)}
          templateId={projectEdit.templateId}
          {...docProps('project', projectEdit.item.id)}
          onSave={(p, templateId) => {
            if (projectEdit.isNew) log('ha creato il progetto', { type: 'project', id: p.id });
            const tpl = projects.find(x => x.id === templateId);
            if (tpl) {
              // A new project from a model gets its groups and a fresh, not-started copy of each task.
              p = { ...p, groups: tpl.groups };
              const now = Date.now();
              const originals = tasks.filter(t => t.projectId === tpl.id);
              const newIdOf = new Map(originals.map(t => [t.id, newId()]));
              const copies = copyDependencies(originals.map((t, i): Task => ({
                ...t, id: newIdOf.get(t.id)!, projectId: p.id, status: 'da-fare', due: '', startDate: undefined, createdAt: now + i, creatorId: meId, completedAt: undefined, flowId: undefined,
              })), newIdOf);
              setTasks(prev => [...prev, ...copies]);
            }
            setProjects(prev => upsert(prev, p, true));
            setProjectEdit(null);
            if (projectEdit.isNew) setOpenProjectId(p.id);
          }}
          onDelete={id => {
            setProjects(prev => prev.filter(p => p.id !== id));
            const taskIds = new Set(tasks.filter(t => t.projectId === id).map(t => t.id));
            setTasks(prev => prev.filter(t => t.projectId !== id));
            deleteDocs(d => (d.ownerType === 'project' && d.ownerId === id) || (d.ownerType === 'task' && taskIds.has(d.ownerId)));
            setOpenProjectId(null);
            setProjectEdit(null);
          }}
          onClose={() => setProjectEdit(null)}
        />
      )}
      {taskEdit && (
        <TaskDialog
          key={taskEdit.item.id}
          task={taskEdit.item}
          isNew={taskEdit.isNew}
          projects={projects}
          tasks={tasks}
          workTypes={[...new Set(tasks.flatMap(t => (t.workType ? [t.workType] : [])))].sort()}
          employees={employees}
          {...docProps('task', taskEdit.item.id)}
          timeline={entriesFor('task', taskEdit.item.id)}
          onComment={comment('task', taskEdit.item.id)}
          onSave={saved => {
            // Dependencies only within the task's own project (moving it to another project drops them).
            const sameProject = (saved.dependsOn ?? []).filter(id => saved.projectId && tasks.some(x => x.id === id && x.projectId === saved.projectId));
            const t: Task = { ...saved, dependsOn: sameProject.length ? sameProject : undefined };
            const was = tasks.find(x => x.id === t.id);
            if (t.status === 'fatto' && was?.status !== 'fatto') log("ha completato l'incarico", { type: 'task', id: t.id });
            if (!was) track('task', t.id, 'created', "Incarico creato");
            else {
              const changes = describeTaskChanges(was, t, { employee: id => employees.find(e => e.id === id)?.name ?? '', project: id => projects.find(p => p.id === id)?.name ?? '', task: id => tasks.find(x => x.id === id)?.title ?? '' });
              if (changes.length) track('task', t.id, 'change', changes.join(' · '));
            }
            // Giving the task to someone else (new or changed assignee) makes you follow it.
            const given = t.assigneeId !== (was?.assigneeId ?? '') ? assignTask(t, t.assigneeId, meId) : t;
            if (given.assigneeId && given.assigneeId !== meId && given.assigneeId !== was?.assigneeId) log(`ha affidato l'incarico a ${employees.find(e => e.id === given.assigneeId)?.name ?? ''}`, { type: 'task', id: t.id });
            setTasks(prev => upsert(prev, stampCompletion(given, prev.find(x => x.id === t.id), Date.now())));
            if (t.status === 'fatto' && was && was.status !== 'fatto') noteUnblocked([t.id]);
            setTaskEdit(null);
          }}
          onDelete={id => {
            // Deleted tasks go to the trash (Incarichi › Cestino) for 30 days.
            const gone = tasks.find(t => t.id === id);
            if (gone) setTrash(prev => [...prev.filter(t => t.id !== id), { id, task: gone, deletedAt: Date.now(), by: meId }]);
            setTasks(prev => prev.filter(t => t.id !== id));
            setTaskEdit(null);
          }}
          onClose={() => setTaskEdit(null)}
        />
      )}
      {employeeEdit && (
        <EmployeeDialog
          key={employeeEdit.item.id}
          employee={employeeEdit.item}
          isNew={employeeEdit.isNew}
          assigned={deals.filter(d => d.ownerId === employeeEdit.item.id).length + tasks.filter(t => t.assigneeId === employeeEdit.item.id).length}
          tasks={workTasks}
          deals={deals}
          now={now}
          onOpenTask={t => { setEmployeeEdit(null); setTaskEdit({ item: t, isNew: false }); }}
          onOpenDeal={d => { setEmployeeEdit(null); openDeal(d); }}
          onSave={e => {
            setEmployees(prev => upsert(prev, e));
            if (employeeEdit.isNew) setEmployeeEdit(null);
          }}
          onDelete={id => {
            if (refused(false, NOT_ALLOWED)) return;
            setEmployees(prev => prev.filter(e => e.id !== id));
            setDeals(prev => prev.map(d => (d.ownerId === id ? { ...d, ownerId: '' } : d)));
            setTasks(prev => prev.map(t => (t.assigneeId === id ? { ...t, assigneeId: '' } : t)));
            setEmployeeEdit(null);
          }}
          onClose={() => setEmployeeEdit(null)}
        />
      )}
      {productEdit && (
        <ProductDialog
          key={productEdit.item.id}
          product={productEdit.item}
          isNew={productEdit.isNew}
          onSave={p => {
            setProducts(prev => upsert(prev, p));
            setProductEdit(null);
          }}
          onDelete={id => {
            setProducts(prev => prev.filter(p => p.id !== id));
            setProductEdit(null);
          }}
          onClose={() => setProductEdit(null)}
        />
      )}
      {settingsOpen && (
        <SettingsDialog
          settings={settings}
          admin={isAdmin}
          onEditFields={() => {
            setSettingsOpen(false);
            setFieldsOpen(true);
          }}
          onSave={s => {
            setSettings(s);
            setSettingsOpen(false);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {usersOpen && (
        <UsersDialog
          me={user}
          employees={employees}
          content={{ deals: deals.map(d => ({ id: d.id, name: d.title })), projects: workProjects, companies, clients, folders }}
          onCreateEmployee={name => {
            const e = blankEmployee(name);
            setEmployees(prev => [...prev, e]);
            return e.id;
          }}
          onClose={() => setUsersOpen(false)}
        />
      )}
      {rulesOpen && (
        <RulesDialog
          rules={rules}
          stages={ruleStages}
          onSave={r => {
            setRules(r);
            setRulesOpen(false);
          }}
          onClose={() => setRulesOpen(false)}
        />
      )}
      {quoteDeal && (
        <QuoteView
          doc={{ kind: 'Preventivo', number: quoteDeal.quoteNumber ?? '', date: quoteDeal.quoteDate ?? dateKey(new Date()), dueDate: quoteDeal.quoteValidUntil, subject: quoteDeal.title, items: quoteDeal.items }}
          client={addressee(quoteDeal.companyId, quoteDeal.clientId)}
          owner={employees.find(e => e.id === quoteDeal.ownerId)}
          settings={settings}
          onEditSettings={() => setSettingsOpen(true)}
          onClose={() => setQuoteDealId(null)}
        />
      )}
      {printInvoice && (
        <QuoteView
          doc={{
            kind: 'Fattura', number: printInvoice.number, date: printInvoice.date, dueDate: printInvoice.dueDate,
            subject: deals.find(d => d.id === printInvoice.dealId)?.title ?? '', items: printInvoice.items, paid: invoiceState(printInvoice, now).paid,
          }}
          client={addressee(printInvoice.companyId, printInvoice.clientId)}
          settings={settings}
          onEditSettings={() => setSettingsOpen(true)}
          onClose={() => setPrintInvoiceId(null)}
        />
      )}
      {invoiceEdit && (
        <InvoiceDialog
          key={invoiceEdit.item.id}
          invoice={invoiceEdit.item}
          isNew={invoiceEdit.isNew}
          deals={deals}
          companies={companies}
          clients={clients}
          products={products}
          now={now}
          settings={settings}
          signature={employees.find(e => e.id === meId)?.signature ?? ''}
          onSave={inv => saveInvoice(inv)}
          onIssue={issueInvoice}
          onPrint={inv => {
            saveInvoice(inv, false);
            setPrintInvoiceId(inv.id);
          }}
          onDelete={id => {
            setInvoices(prev => prev.filter(i => i.id !== id));
            setInvoiceEdit(null);
          }}
          onClose={() => setInvoiceEdit(null)}
        />
      )}
      {fieldsOpen && (
        <FieldsDialog
          fields={fields}
          lists={lists}
          onSave={(f, l) => {
            setFields(f);
            setLists(l);
            setFieldsOpen(false);
          }}
          onClose={() => setFieldsOpen(false)}
        />
      )}
    </div>
    </ConfigContext.Provider>
  );
}
