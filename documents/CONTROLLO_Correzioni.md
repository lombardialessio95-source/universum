# UNIVERSUM · Registro delle correzioni

## C04 · 26 dicembre 2026

Fonte delle sette voci iniziali · Diario del 25 dicembre, revisione 1c83b6d0bd6359e41d5c6a0bb70871b62bada6b3. Gli ID di questa tabella sono permanenti.

Commit di implementazione comune a tutte le righe · [55d8057f31b4d764d87441c3d12bc3e9af40fd15](https://github.com/lombardialessio95-source/universum/commit/55d8057f31b4d764d87441c3d12bc3e9af40fd15). Release `rb19944dd2b0c03a43ca0` pubblicata e verificata su GitHub Pages. Confrontati byte per byte manifest, service worker e tutti gli otto script modificati. Verifica GitHub Actions e distribuzione riuscite. 70 suite JavaScript e cinque prove Chromium superate. Dati di prova isolati e risposte online simulate. Nessuna partita reale usata.

Rapporto in Libreria · `UNIVERSUM_C04_Rapporto.txt`. Prove mirate in [smoke_controllo.py](../tests/smoke_controllo.py). Comunicazioni delle sette correzioni in sospeso per fascia notturna, da verificare nella posta inviata per ID.

| ID | Problema | Soluzione | Prova mirata | Commit | Stato |
| --- | --- | --- | --- | --- | --- |
| D01 | Il Diario restava indietro rispetto ai Rapporti. | Aggiornamento automatico degli ultimi sei eventi del destinatario, senza riaprire la partita. | Sequenze di 2 e 8 eventi, ordine, ripetizioni, eliminazioni, cambio pianeta e fine sessione. | 55d8057 | Completata, verificata e pubblicata |
| D02 | Nel Diario mancava la data dei rapporti online. | Stessa data e ora dei Rapporti, preservato il formato offline. | Messaggi con solo timestamp, solo time e senza data. | 55d8057 | Completata, verificata e pubblicata |
| F01 | Attacco proposto verso un'altra colonia propria libera. | Scelta esplicita con lancio disabilitato finché manca. Mantenute le opzioni militari. | Menu, trasporto, coordinate, carico e colonia occupata. | 55d8057 | Completata, verificata e pubblicata |
| F02 | Il primo clic su Tutti poteva perdersi dopo la modifica delle coordinate. | Il pulsante rimane attivo fino al clic e legge le coordinate aggiornate. | Primo tocco simulato e primo clic, cargo selezionato e stiva positiva. | 55d8057 | Completata, verificata e pubblicata |
| P01 | Produzione e campi obsoleti al termine dei lavori. | Aggiornamento dei valori al cambio di coda senza ridisegnare il pianeta. | Miniera da 1 a 2, cristallo da +37 a +63, campi da 13 a 14. | 55d8057 | Completata, verificata e pubblicata |
| S01 | Scorte oltre la capienza del silo senza spiegazione. | Avviso sulle scorte conservate e sui posti disponibili. | 9 intercettori con capienza zero, scorte invariate. | 55d8057 | Completata, verificata e pubblicata per la dicitura |
| A01 | Una ricerca scaduta poteva apparire attiva al rientro. | La coda indica In aggiornamento durante l'elaborazione. | Ricerca scaduta e rapporto senza dati sufficienti, nessuna stima aggiunta. | 55d8057 | Completata, verificata e pubblicata per la dicitura |

### Limiti dei riscontri

- F01 · Nessun ritorno forzato ad attacco riprodotto dopo una scelta esplicita.
- S01 · Le scorte pregresse possono superare la capienza per compatibilità con C03. Il conteggio è corretto.
- A01 · La produzione non ricostruibile in presenza di una ricerca scaduta è una salvaguardia intenzionale, verificata anche in `tests/test_mbatch_economy.js`. Nessun riscontro di blocco persistente o di perdita. Restano invariati produzione, accrediti e avanzamento.

## C05 · 26 dicembre 2026 — Migliorie grafiche richieste dal PROPRIETARIO

Interventi di usabilità richiesti direttamente. Non sono nuovi bug del diario e rimangono separati dalle segnalazioni soggette a email di correzione.

Commit comune [8d27f9dcbae80450e6f78265c970db2e88160027](https://github.com/lombardialessio95-source/universum/commit/8d27f9dcbae80450e6f78265c970db2e88160027). Release `r97fe2b5010d11ab70380` pubblicata su GitHub Pages. Verifica Actions superata, manifest, worker e sette asset modificati confrontati byte per byte con la versione testata. Rapporto in Libreria `UNIVERSUM_C05_Rapporto.txt`.

| ID | Richiesta | Intervento | Verifiche | Stato |
| --- | --- | --- | --- | --- |
| UI01 | Regolatori delle miniere poco integrati nelle schede degli edifici. | Tre cursori nei rispettivi pannelli delle risorse disponibili, colori e percentuali per risorsa, mantenute le meccaniche e la persistenza. | Chromium 320/360/1280, tastiera, tocco/mouse, cambio di pianeta, rollback, Creative, reload e salvataggio online simulato. | Miglioria verificata e pubblicata |
| UI02 | Avvisi di depotenziamento e annullamento delle code privi di grafica dedicata. | Finestra di conferma coerente con il gioco; nome, conseguenze, Indietro e azione esplicita, chiusura senza conferma, verifica dei dati al momento dell'azione. | Rifiuto e accettazione, Escape e chiusura, livello cambiato, cambio account, cancellazione lotto senza perdere unità già prodotte. | Miglioria verificata e pubblicata |

Nessuna variazione al diario, alle formule, al protocollo online o ai salvataggi reali. 70 suite JavaScript e sei scenari Chromium superati. Comunicazione diretta al PROPRIETARIO.


## Segnalazioni dirette del PROPRIETARIO · 26 dicembre 2026 — Aperte per il prossimo controllo notturno (27 dicembre, ore 00:00)

Analisi sulla C05 ufficiale `r97fe2b5010d11ab70380`, main [69ec6f80af83cac023bf5a6ea7959c9dd0e1d128](https://github.com/lombardialessio95-source/universum/commit/69ec6f80af83cac023bf5a6ea7959c9dd0e1d128). Manifest del sito identico. Il PROPRIETARIO ha chiesto soltanto la verifica immediata e ha rinviato qualunque correzione al prossimo aggiornamento notturno. Nessuna modifica applicata al gioco.

| ID | Problema | Intervento previsto | Prove di diagnosi | Commit correzione | Stato |
| --- | --- | --- | --- | --- | --- |
| R01 | Riscatto dell'Occupazione azzerato durante la preparazione della flotta. | Conservare i tre importi durante ogni ridisegno della schermata e trasmettere esattamente il valore confermato, compreso lo zero volontario. | Chromium isolato 360/1280 px: invio diretto simulato corretto, dopo +10 tutti gli importi diventano zero. Firestore in memoria: importi non nulli preservati alla partenza e all'arrivo Legacy/V2. | — | APERTA — bug confermato, rinviato |
| F03 | Attacco a una propria colonia libera senza conferma del rischio, anche dopo la scelta esplicita della missione. | Preferenza del PROPRIETARIO per allerta grafica dedicata prima della partenza, mantenendo la possibilità di attacco. Distinguere le azioni di liberazione e preservare il Mercante di Lune. Valutare eventuale divieto separatamente, senza introdurlo automaticamente. | Chromium isolato 360/1280 px: selezione Attacca e lancio simulato senza dialogo. Firestore in memoria: attaccante e difensore coincidono, combattimento risolto con perdite/bottino sulla colonia di prova. | — | APERTA — comportamento confermato, intervento rinviato |

### R01 · Diagnosi riproducibile

- In Flotta e missioni, modalità online simulata, scegliere Occupazione. Partire da valori iniziali 0/0/0, selezionare una flotta con capienza e destinazione valida. Impostare 12.500 M, 6.400 C, 1.800 D.
- Premendo subito Invia flotta, il gestore trasmette i tre valori corretti. Ripetendo la preparazione e premendo invece il pulsante +10 dei Caccia Leggeri, i campi vengono ricreati a 0/0/0. Inviando dopo questo gesto, il gestore trasmette davvero zero.
- `modules/ui/fleet.js` (C05, righe 84, 312–321, 477–519, 575–590): i campi del riscatto vengono copiati nello stato soltanto mediante syncTarget; alcuni gestori della composizione (per esempio +10) ridisegnano il form senza prima copiare i campi. Il valore può tornare anche a un importo precedente, non solo a zero. La causa non è una regola che impone sempre riscatto nullo.
- `modules/online/fleet-control.js` (641–675) conserva il riscatto passato nelle opzioni; `modules/online/combat-resolver.js` (965, 988) lo copia nei dati di assedio. Prove con il motore online e Firestore simulato: il riscatto non nullo è presente nel documento flotta e nel marcatore di Occupazione alla risoluzione, sia nella versione Legacy sia V2.
- Criteri futuri: verificare cambi di navi (+10, modifica quantità, Tutti, Azzera, hangar), coordinate, missione, carburante, carico, ridisegni online/offline, zero esplicito, movimenti, marcatore e pagamento. Non alterare importi delle missioni già partite.

### F03 · Diagnosi riproducibile

- La correzione F01 in C04 richiede una missione esplicita su colonia propria libera. In C05, inserire le coordinate di una diversa colonia propria, scegliere Attacca Bersaglio, selezionare navi e premere Invia flotta. Il gestore passa la missione al motore online senza ulteriore conferma. Riprodotto a 360 e 1280 pixel.
- In Firestore simulato, partenza online di Caccia Leggeri e Cargo verso una colonia libera del medesimo proprietario: documento missione con attackerUid uguale a defenderUid. Il risolutore ha prodotto ritorno con bottino, addebito nell'inbox delle tre risorse e di un Caccia Leggero del difensore e detriti. Nessuna conferma grafica era prevista. La prova non è stata effettuata sulla partita reale.
- `modules/online/fleet-control.js` (609–624) e `firestore.rules` (validHumanFleetTarget e validHumanFleetCreate) non escludono in generale l'attacco normale a una diversa colonia propria. `modules/online/combat-resolver.js` (776–855) combatte e applica il bottino; verifica il proprietario diverso soltanto per la conquista. Nel ramo di attacco normale online non è prevista la formazione automatica di una Luna; il Mercante di Lune resta una meccanica specifica. Offline il normale attacco verso un pianeta non BOT senza assedio può rientrare senza combattimento; verificare separatamente i percorsi.
- Criteri futuri: usare una conferma coerente con C05, nominando pianeta, coordinate e possibili perdite. Annullamento senza partenza, debiti o consumo di slot. Conferma esplicita riferita all'ordine effettivo, ricontrollo di stato/pianeta/account e proprietà prima del lancio, nessuna doppia partenza. Esaminare anche le partenze dalla Galattica, gli altri ordini ostili e la funzione Scaccia Flotta; non ostacolare trasporto, schieramento o liberazione. Mantenere inalterate le missioni già in viaggio e le meccaniche di creazione delle Lune. Nessun divieto generale richiesto.

Limiti: prove client e motore online con browser isolato e Firestore simulato, regole Git esaminate staticamente; nessuna missione o pagamento reale, nessuna modifica a Firebase, diario o salvataggi.
