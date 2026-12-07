# M-BATCH-01-C01 — Procedura per CONTROLLO (non eseguire senza autorizzazione)

Il protocollo online è separato dall'hash della release PWA. La prima candidata usa **protocollo 1**. Le vecchie versioni sono prive della prova di compatibilità: il loro accesso in lettura non le autorizza a scrivere. I client possono leggere il solo documento pubblico `online_control/release` (non aggiungere altri campi o segreti). Solo il proprietario o il servizio amministrativo già autorizzato può aggiornarlo.

| Campo Firestore | Tipo | Significato |
|---|---|---|
| `protocol` | intero positivo | Protocollo esatto accettato, non una soglia. |
| `open` | booleano | Consente la partita online solo se true e il protocollo coincide. |

Assenza o errore di configurazione non apre le mutazioni. Le Rules richiedono, per ogni commit di gioco, una scrittura su `online_write_protocol/{uid}` inserita dallo stesso SDK **nello stesso** batch o transazione, con tipo/valore ammesso dalla policy e timestamp server della richiesta. La prova già presente non vale per il commit successivo; non certifica semplicemente l'account. Non modificare la policy o la prova usando le API di gioco. Le normali Rules restano obbligatorie. È un controllo contro **build ufficiali obsolete**, non un'attestazione crittografica del JavaScript o un'estensione anti-cheat.

## Primo cutover — solo quando autorizzato

1. Conservare commit/tree, ZIP, Rules effettivamente attive e configurazione del progetto, hash e versione pubblica; predisporre il checkpoint compatibile di ripiego. Verificare quota Spark. Nessuna cancellazione di cache applicative locali o dati server.
2. Concordare manutenzione con i giocatori. Proteggere **prima** il servizio tramite le Rules di manutenzione autorizzate oppure installare le Rules C01 con policy `protocol: 1, open: false`, verificando un diniego reale dal client. Le Rules precedenti ignorano la policy: la sola creazione del documento non è un blocco. Non pubblicare la UI economica con le Rules precedenti ancora scrivibili.
3. Verificare la variante Rules giusta (Git o localizzata, non un ibrido). Servire la PWA autorizzata; verificare manifest, worker e asset con la stessa release. Se restano aperte finestre **precedenti a C01**, il server rifiuta i loro commit ma quella pagina non può mostrare la nuova procedura: far chiudere tutte le schede/PWA e riaprire, senza disinstallare né svuotare i dati. Un'altra scheda con partita offline attiva può ritardare il cambio di cache: lasciarla salvare e chiuderla, non forzarla.
4. Concludere la manutenzione e adottare il protocollo 1 solo dopo che la versione candidata è disponibile con cache integra. In riapertura controllata, impostare `open: true`, verificare con due build e account sintetici autorizzati (anche stesso UID), un caso di risorse/miniere a 0%, un rientro di missione e un salvataggio offline. Se il canary fallisce, riportare subito `open: false`. Non presumere che le scritture precedenti al blocco siano annullate.
5. Le sessioni C01 con protocollo incompatibile terminano i loop senza salvare una nuova proiezione; usano il normale aggiornamento atomico della cache. Dopo l'aggiornamento rientrare dal server. Non reinviare alla cieca un'azione in esito incerto: usare la verifica della ricevuta AT05. Eventuali modifiche in RAM mai confermate non sono un salvataggio.

## Release successive e rollback

Per un cambio incompatibile, assegnare alla build un **nuovo numero mai autorizzato prima** in `modules/online/release-gate.js`, rigenerare con `python3 tools/build_release.py` e collaudare compatibilità prima del cambio. Se il cambiamento è solo statico e il protocollo resta compatibile, il normale updater può usare lo stesso protocollo. Chiudere prima `open`, predisporre la versione integra, poi cambiare la policy e riaprire dopo le verifiche di cutover autorizzate. Non alternare protocolli già abbandonati: vecchie schede potrebbero avere scritture accodate.

Rollback sicuro dopo l'uso di M01: mantenere C01 e scegliere un **roll-forward** di ripiego che legga e conservi `mineProduction`, saldi, missioni e ricevute. Assegnargli un protocollo nuovo e rigenerare la PWA, mantenendo chiuso l'online finché non è verificato. Il vecchio main e le Rules permissive non sono un ripristino sicuro: ignorano le percentuali oppure riabilitano schede incompatibili. Non azzerare percentuali, non riscrivere saldi e non ripristinare dati vecchi per fare tornare una release. Se non c'è una build compatibile, lasciare l'online in manutenzione e l'offline disponibile.

## Quota e riproduzione

Una prova sovrascritta per UID, **una scrittura aggiuntiva per commit non vuoto**, non una per documento del batch. Le Rules leggono la prova e la policy; Firebase può conteggiare le letture anche su richieste negate. Verificare la quota Spark e i budget Rules (10 accessi per operazione, 20 per atomica, 1.000 espressioni; il riuso dipende dal motore Rules). Nessun servizio, polling, credenziale applicativa o piano a pagamento aggiunto.

Banchi: `tests/smoke_c01_emulator.js`, `tests/smoke_c01_pwa.js`. Usare un progetto demo su emulatori Auth/Firestore loopback con SDK 10.12.2, Node e Chromium; per il test browser fornire con `C01_NEXT_TREE` una copia della candidata con protocollo 2 e manifest rigenerato. Per entrambi, `C01_LEGACY_TREE` è il checkout del main 836a7e9 e `C01_RULES` è il file Rules candidato. Richiesti `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`, per il browser `FIREBASE_SDK_DIR` e `CHROME_BIN` con i binari locali compat. I test modificano solo dati sintetici e policy dell'emulatore.
