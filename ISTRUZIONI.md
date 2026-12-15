# CRM in ufficio: installazione e uso

Un computer dell'ufficio fa da server; tutti gli altri usano il CRM dal browser, collegati alla stessa rete.

## 1. Preparare il computer server (una volta)

1. Installa **Node.js 24** da https://nodejs.org (versione LTS).
2. Copia la cartella `crm-affari` sul computer, per esempio in `C:\crm-affari`.
3. Apri il Prompt dei comandi in quella cartella ed esegui:
   ```
   npm install
   npm run build
   ```
4. Avvia con **`avvia-crm.bat`** (doppio clic) oppure `npm start`.
   La finestra mostra gli indirizzi, per esempio `http://192.168.1.193:3100`.
5. Al primo avvio Windows chiede se consentire a Node l'accesso alla rete: scegli **Reti private** e consenti.

## 2. Primo accesso

1. **Sul computer server** apri `http://localhost:3100` e crea l'account amministratore (solo da qui è possibile).
2. Se avevi già dati nella versione solo-browser: lì, Impostazioni › **Scarica backup**; qui, Impostazioni › **Ripristina da backup**.
   I dati vecchi vengono convertiti da soli.
3. Icona **Utenti** (barra a sinistra): crea un accesso per ogni collega e comunicagli nome utente e password.

## 3. Uso quotidiano

- I colleghi aprono l'indirizzo mostrato all'avvio (es. `http://192.168.1.193:3100`) e accedono.
  Conviene dare al server un **indirizzo IP fisso** dal router, così l'indirizzo non cambia.
- Le modifiche degli altri compaiono entro pochi secondi. Se il server non risponde, in alto compare un avviso rosso:
  le modifiche restano nel browser e vengono salvate appena torna la connessione (non chiudere quella scheda nel frattempo).
- Il computer server deve restare **acceso**. Per avviare il CRM in automatico: Utilità di pianificazione › Crea attività
  › «All'avvio del computer» › Avvia programma › `C:\crm-affari\avvia-crm.bat`.

## 4. Dati e backup

- Tutto è nella cartella **`data`**: `crm.sqlite` (dati), `files` (documenti), `backups` (copie automatiche).
- Ogni giorno il server copia il database in `data\backups` (ultimi 14 giorni) e i documenti nuovi in `data\backups\files`.
- Queste copie stanno **sullo stesso disco**: almeno una volta a settimana scarica un backup (Impostazioni › Scarica backup)
  e conservalo altrove (chiavetta, NAS, cloud).

## 5. Sicurezza

- Il CRM è pensato per la **rete dell'ufficio**: non aprire la porta 3100 sul router verso internet.
  Per lavorare da fuori usa una VPN verso l'ufficio.
- In rete locale la connessione è in chiaro (http): va bene in un ufficio con Wi-Fi protetto da password, non su reti aperte.
- Password di almeno 12 caratteri (quelle più corte già in uso restano valide); dopo 10 tentativi sbagliati l'accesso da quel computer si blocca per 15 minuti
  (dopo 50 sullo stesso nome utente, da qualunque computer). Cambiare la propria password chiude l'accesso sugli altri dispositivi.
- Una fattura emessa non si modifica e non si elimina, nemmeno da amministratore: si annulla. Si aggiornano solo incassi e note.
- **Password dimenticata**: un amministratore la reimposta da Utenti. Se nessun amministratore riesce a entrare, dal computer server:
  `npm run password -- locale NomeUtente`. Per la versione online `npm run password -- online NomeUtente` stampa l'SQL da eseguire nel database su Netlify.
- Se un collega lascia l'azienda: Utenti › elimina il suo accesso (i dati che ha inserito restano).

## 6. Importare da Teamleader Focus

Progetti › **Da Teamleader** porta nel CRM tutti i progetti di Teamleader (aperti, chiusi e modelli) con i loro task, gruppi, responsabili e clienti.
Si può ripetere quando si vuole: aggiunge solo ciò che manca, completa i campi vuoti e allinea lo stato di progetti e task a quello di Teamleader, senza creare doppioni.

- **Scarica ora** (solo amministratori, CRM in ufficio): sul computer server apri Chrome con
  `chrome.exe --remote-debugging-port=9333 --user-data-dir=C:\crm-teamleader`, fai il login a https://focus.teamleader.eu e lascia la finestra aperta.
  Il CRM legge Teamleader da quella finestra: nessuna password di Teamleader viene salvata.
- **Carica file** (anche online): con la stessa finestra di Chrome aperta, `node tools/teamleader-export.mjs` crea la cartella `teamleader-export`
  con `teamleader-raw.json` e `teamleader-preventivi.json` (da caricare qui) e i CSV per Excel o per Progetti/Task/Preventivi › Importa.
- Arrivano anche le descrizioni dei task e le dipendenze («Dipende da»): se in Teamleader un gruppo blocca un task o un altro gruppo, ogni task del gruppo diventa una dipendenza. Le dipendenze messe a mano nel CRM restano.
- Responsabili e assegnatari si abbinano per nome agli utenti: crea prima i colleghi con lo stesso nome che hanno in Teamleader.
- **Preventivi** › **Da Teamleader** fa lo stesso per i preventivi: ognuno diventa un affare con cliente, responsabile, fase, esito e righe (IVA e sconti compresi).
  Le fasi di Teamleader diventano una pipeline del CRM con lo stesso nome; reimportando, i preventivi già presenti prendono stato, esito e fase di Teamleader.
- **File dei progetti:** i documenti allegati ai progetti di Teamleader si copiano nei documenti del progetto con lo stesso numero, dal computer server, con
  `node tools/teamleader-files.mjs http://localhost:3100 9333` (Chrome di debug aperto con il login sia su Teamleader sia sul CRM; importa prima i progetti).
  Aggiungi `--dry-run` per vedere solo quanti file mancano. Si può rilanciare: copia solo i file che non ci sono ancora.
  Se un affare ha più versioni del preventivo, si importa quella accettata o, se non c'è, la più recente. Il file da caricare è `teamleader-preventivi.json`.

## 7. Aggiornare il CRM

Sostituisci i file del programma **senza toccare la cartella `data`**, poi `npm install`, `npm run build` e riavvia.

## Per chi sviluppa

- `npm run dev:server` (API su :3100) e `npm run dev` (app su :3001, inoltra /api al server).
- `npm test` esegue i controlli della logica e del server.

## Versione online (Netlify)

Il CRM può girare anche su Netlify: le pagine sono il sito, i dati stanno in **Netlify Database** (Postgres) e i documenti in **Netlify Blobs**.
Il codice è lo stesso della versione in ufficio (`server/core.ts`); cambia solo dove stanno i dati (`server/netlify.ts`).

- Indirizzo: https://crm-vivarelli.netlify.app (pannello: https://app.netlify.com/projects/crm-vivarelli). Codice su GitHub: https://github.com/vivarelliconsulting-png/CRM.
- **Primo accesso**: si crea l'amministratore inserendo il *codice di installazione*, che è la variabile `CRM_SETUP_KEY` nelle impostazioni del sito su Netlify. Dopo il primo accesso il codice non serve più.
- **Portare i dati dall'ufficio**: nel CRM in ufficio Impostazioni › Scarica backup; in quello online Impostazioni › Ripristina da backup.
  Gli accessi dei colleghi vanno ricreati in Utenti (le password non sono nel backup).
- **Limiti di Netlify**: documenti fino a 4 MB l'uno; backup da ripristinare fino a 5,5 MB e da scaricare fino a 20 MB.
- **Aggiornare**: `git push` sul ramo `main`; Netlify compila e pubblica da solo.
- **Costi**: ogni scheda aperta interroga il server ogni 15 secondi (mai a scheda nascosta), e il database resta acceso finché qualcuno usa il CRM.
  Il piano Free basta per provare; per l'uso quotidiano di più persone serve un piano a pagamento. Controlla i consumi nel pannello di Netlify.

## Versione su GitHub (Codespaces)

Il CRM può girare in una macchina di GitHub e si apre dal browser, senza installare nulla sul computer.

- **Avviare**: su https://github.com/vivarelliconsulting-png/CRM › pulsante verde **Code** › scheda **Codespaces** › **Create codespace** (scegli il ramo che vuoi usare).
  Alla prima apertura prepara tutto da solo (qualche minuto: `npm ci`, compilazione, avvio); poi apre il CRM in una nuova scheda.
  Se la scheda non si apre: in basso **Porte** › riga «iOGestisco» (3100) › icona del globo.
- **Riaprirlo**: github.com › Code › Codespaces › il codespace già creato. Il CRM riparte da solo a ogni avvio.
  A mano: nel terminale del codespace `bash .devcontainer/start-crm.sh` (registro in `/tmp/crm.log`).
- **Primo accesso**: alla prima apertura si crea l'amministratore, come sul computer server.
- **Chi può aprirlo**: l'indirizzo della porta è **privato** (serve il tuo accesso a GitHub). Non renderlo pubblico:
  prima del primo accesso chiunque avesse l'indirizzo potrebbe crearsi l'amministratore.
  Per i colleghi: Porte › tasto destro › Visibilità porta › «Organizzazione» (solo se fate parte della stessa organizzazione GitHub).
- **I dati**: stanno nella cartella `data` di *quel* codespace, separati dal CRM dell'ufficio e da quello su Netlify.
  Per portarli dall'ufficio: Impostazioni › Scarica backup in ufficio, Impostazioni › Ripristina da backup nel codespace.
  **Se elimini il codespace, i suoi dati spariscono**: scarica prima un backup. GitHub elimina da solo i codespace non usati da 30 giorni.
- **Costi**: GitHub dà ogni mese un numero di ore gratuite; il codespace si ferma da solo dopo 30 minuti senza uso
  (quindi il CRM non resta sempre raggiungibile come in ufficio). Consumi in github.com › Settings › Billing.
- Da Teamleader qui si importa solo con «Carica file» («Scarica ora» usa il Chrome del computer server).
- Si può installare come app (l'indirizzo è https): icona di installazione nella barra degli indirizzi.
