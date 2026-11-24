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

## 6. Aggiornare il CRM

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
