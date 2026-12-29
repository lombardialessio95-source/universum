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
| R01 | Riscatto dell'Occupazione azzerato durante la preparazione della flotta. | La bozza viene conservata a ogni input e ridisegno; zero volontario preservato. | Chromium 360/1280, quantità, +10, Tutti, Azzera, coordinate, redraw, zero esplicito, invio online/offline simulato. Backend Legacy/V2, pagamento e rientro con regressioni esistenti. | 24a2fc6 | Completata, verificata e pubblicata (C06) |
| F03 | Attacco a una propria colonia libera senza conferma del rischio, anche dopo la scelta esplicita della missione. | Allerta grafica dedicata prima della partenza da pianeta o Galattica, con conferma esplicita, mantenute liberazione e possibilità di attacco. | Chromium 360/1280, rifiuto, Escape, conferma, cambio account e ordine, Galattica, trasporto e liberazione; annullamento senza invio. | 24a2fc6 | Completata, verificata e pubblicata (C06) |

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


## C06 · 27 dicembre 2026

Fonti · Diario HEAD [fa18435318c591ea3aa7b207024111933d558473](https://github.com/lombardialessio95-source/universum/commit/fa18435318c591ea3aa7b207024111933d558473), registro main 5214a0396acb3b99343421faa46639d7ae49e9af. Versione di partenza C05 `r97fe2b5010d11ab70380`, manifest ufficiale identico. Commit funzionale [24a2fc6f3bef2c30f6181dd95866bd0aa65d22fb](https://github.com/lombardialessio95-source/universum/commit/24a2fc6f3bef2c30f6181dd95866bd0aa65d22fb), release `r8276e67ed25f7e9c8198`. GitHub Actions e Pages completate con successo; confronto byte per byte del manifest, service worker e sei asset modificati, identici. 70/70 suite JavaScript, 45/45 casi B-TIME-01, sette script browser superati. Test mirati in [smoke_controllo_c06.py](../tests/smoke_controllo_c06.py), [test_b_time_01.js](../tests/test_b_time_01.js) e [test_mbatch_economy.js](../tests/test_mbatch_economy.js). Rapporto in Libreria `UNIVERSUM_C06_Rapporto.txt`.

Le due voci dirette R01 e F03, sopra, sono state chiuse in questa release. F03 resta l'allerta di attacco proprio. F05 è il nuovo ID canonico assegnato alla diversa osservazione F03 del diario. F04 è preservato.

| ID | Problema | Soluzione / esito | Prova mirata | Commit | Stato |
| --- | --- | --- | --- | --- | --- |
| F05 | F03 del diario: stima di viaggio e carburante con squadrone vuoto. | Trattino per il preventivo finché non si selezionano navi disponibili; invio disabilitato senza navi. | C05 mostra 1 D senza squadrone. C06 non mostra un costo/durata fittizi, su 360/1280. Preventivi reali invariati; regressioni navi speciali e missioni. | 24a2fc6 | Completata, verificata e pubblicata |
| F04 | Countdown della Panoramica inizialmente --:-- pur con ETA disponibile. | Stessa formattazione dal primo rendering e in ogni tick, anche durante l'esplorazione. ETA mancante resta --:--. | ETA fissa 00:21:44 in entrambe le viste, due tick, cambio pianeta, hidden/rientro simulato, assenza ETA, ritorno ed esplorazione. | 24a2fc6 | Completata, verificata e pubblicata per il timer |
| A04 | Intervallo "Assenza" ambiguo rispetto a due consultazioni del browser. | Dicitura "Periodo dall'ultimo salvataggio registrato" e spiegazione del periodo effettivamente coperto. Nessuna modifica all'economia. | Checkpoint sintetici 484 s e 2820 s, cristallo 567/h, corrispondenza integrale di produzione e saldo. Browser 00:08:04. | 24a2fc6 | Completata, verificata e pubblicata per la dicitura |
| A02 | Testo accessibile "✓undefined" segnalato una volta al rientro. | Origine non identificata; nessun intervento speculativo. | Entrata online simulata con rapporto, nessun messaggio corrispondente; esaminate chiamate di notifica. | — | APERTA — non riprodotta, in osservazione |
| A03 | Etichetta e percentuali del pianeta precedente in lettura interrotta. | Nessun difetto riprodotto; mantenuto il selettore. | Scelta effettiva di colonia con risorse diverse su 360/1280; testo del pulsante, titolo, pianeta effettivo e saldo coerenti. | — | APERTA — non riprodotta, in osservazione |

### Limiti e diagnosi F04/A04

- F04 · Rapporto di consegna e rientro registrato con il resolver puntuale o tardivo: deadline conservata, timestamp di completamento all'elaborazione, accredito nave una sola volta e nessuna nuova tratta. Le 34m37s tra i rapporti non misurano il volo. Riutilizzate anche le prove B-TIME-01 su esplorazione/entrambe le alias, con ETA preservata e nessun replay. Nessun riscontro di nave indisponibile dopo completamento fresco. Nessuna modifica al resolver, alla durata delle missioni o ai documenti flotta.
- A04 · Le due letture distanti 47 minuti non determinano il checkpoint. Le finestre sintetiche di 8m04s e 47 minuti a tasso fisso producono accrediti corretti. Conservata la salvaguardia A01 e copertura solo dei pianeti verificabili.
- F03 · Confirm in-game, ricontrollo del pianeta e della sessione locale e dell'ordine. Scaccia Flotta conserva il comportamento di liberazione, Mercante di Lune e combattimenti invariati. Nessun divieto generale né regola Firestore nuova. La proprietà è verificata nello stato del client, con i controlli di lancio server preesistenti.
- A02/A03 · Restano da riprodurre eventuali discrepanze effettive nella partita, senza assumere come bug una lettura esterna interrotta. Non comunicare come correzioni.
- Compatibilità online verificata con simulazione, browser Chromium e Firestore mock. Nessun accesso alla partita reale o scritture su salvataggi reali. Nessun intervento sul diario o sulle meccaniche di produzione, combattimento o viaggio.

Comunicazioni C06 · R01, F03, F04, F05 e A04 pronte per il riepilogo unico, da confrontare con posta inviata. Nessuna email fra 00:00 e 07:00.


## C07 · 28 dicembre 2026

Fonti · Diario HEAD [d3a13be](https://github.com/lombardialessio95-source/universum/commit/d3a13be), registro main [d3f1c39](https://github.com/lombardialessio95-source/universum/commit/d3f1c39). Versione ufficiale C06 `r8276e67ed25f7e9c8198`, manifest identico allo ZIP C06 in Libreria e al sito. Commit funzionale [517214e9cc40c56993220ae4659b255422e6c559](https://github.com/lombardialessio95-source/universum/commit/517214e9cc40c56993220ae4659b255422e6c559), release `rae79479da415759e7bf3`. GitHub Actions (run 52186821013) conclusa con successo; manifest, service worker e 13 asset modificati confrontati byte per byte con GitHub Pages, tutti identici. 71/71 suite JavaScript, 45/45 casi B-TIME-01, nove script browser superati. Backup di C06, ZIP C07 e rapporto `UNIVERSUM_C07_Rapporto.txt` predisposti per Libreria. Prove mirate [test_col01.js](../tests/test_col01.js), [smoke_controllo_c07.py](../tests/smoke_controllo_c07.py), [bench_controllo_cpu.py](../tests/bench_controllo_cpu.py).

| ID | Problema | Soluzione | Prova mirata | Commit | Stato |
| --- | --- | --- | --- | --- | --- |
| COL01 | Diario 27/12 e decisione del PROPRIETARIO: Astrofisica non limitava le nuove colonie. | A livelli dispari si libera un posto oltre al pianeta madre: floor((A+1)/2); lune escluse, nessun tetto a 15, nessuna rimozione o modifica delle colonie preesistenti. Controllo a partenza e arrivo, riserva per missioni in volo; il resolver online serializza la fondazione sul profilo e conta i documenti effettivamente posseduti. Rientro integro se limite raggiunto. | Online simulato e offline: quattro colonie con A1/7/9, 15 con A29/30/31, 16 con A33; due missioni concorrenti, una fondazione, un ritorno, nessun replay; nessun addebito se lancio respinto. Browser 360/1280. | 517214e | Completata, verificata e pubblicata |
| CPU01 | Diario 27/12: CPU elevata in Panoramica. | Evitato il ricalcolo del blur sui pannelli della Panoramica su fondo uniforme. Canvas, colori, geometria, cadenza e fase invariati. | CDP totale mediano 50,73% → 14,68% (-71,1% relativo), renderer 5,40→6,79%; fase ~4 rad/10 s prima/dopo, 21 frame del pianeta identici. Cambio pianeta, vista, background e ripresa senza loop doppi. | 517214e | Completata, verificata e pubblicata |
| E01 | Diario 27/12: bottone di costruzione e avviso energia discordanti dopo variazione dell'energia. | Aggiornati insieme avviso, saldo e bottone con il medesimo delta energetico, inclusa percentuale di produzione delle miniere. | Prima/dopo completamento satelliti simulato a 360/1280, anche miniera al 50%; costruzione realmente accodata dal motore di prova. | 517214e | Completata, verificata e pubblicata |
| NAV01 | Diario 27/12: Classifica poteva riscrivere la Panoramica con una risposta tardiva. | Risposte e errori asincroni applicati soltanto alla richiesta corrente nella sessione e vista corrente. | Risposta e rigetto tardivi, doppia richiesta fuori ordine, errore attuale, 360/1280. | 517214e | Completata, verificata e pubblicata |

Monitoraggio CPU · Chromium 133 headless, --disable-gpu, 1280×820, una pagina, quattro pianeti offline 10x, bot pacifici, seed fisso; 3 s stabilizzazione e 3×10 s, CDP SystemInfo.getProcessInfo, percentuale di un core. Mediane totale/renderer C06 e C07: Panoramica 50,73/5,40 → 14,68/6,79; Galassia 2,20/0,80 → 1,70/0,70; Movimento Flotta 2,20/0,90 → 2,10/1,00. Nessuna crescita raggiunge entrambi i criteri (+5 pp e +20% relativo). Le minime differenze cromatiche dei pannelli (media canale RGB inferiore a 0,12/255) non cambiano la grafica del pianeta. Non sono misure di hardware o partita reale.

Limiti · COL01: Firestore simulato ottimistico e regole esaminate staticamente; nessun emulatore SDK/Rules disponibile, nessuna nuova regola anti-manomissione o modifica su Firebase. Client non aggiornati potrebbero non applicare il nuovo limite. La revisione del profilo si avanza contestualmente alla colonia, come protezione dal doppio arrivo; la riconciliazione di sessioni concorrenti e la salvaguardia A01 restano invariate. Verifica delle altre segnalazioni: A02/A03 ancora APERTE, non riprodotte ripetendo il rapporto di rientro e il selettore reale su 360/1280. Nessuna correzione speculativa, nessun nuovo intervento sugli ID già chiusi. Nessuna attività sulla partita, sul diario o sui salvataggi reali.

Comunicazioni C07 · COL01, CPU01, E01 e NAV01 pronte per il riepilogo unico, previa deduplicazione della posta inviata. C06 (R01, F03, F04, F05, A04) già letta direttamente dal PROPRIETARIO, esclusa per richiesta esplicita dai riepiloghi futuri. Nessuna email fra 00:00 e 07:00.


## Segnalazione diretta del PROPRIETARIO · 28 dicembre 2026 — Revisione notturna del 29 dicembre (ore 00:00)

| ID | Problema / richiesta | Intervento previsto | Prove previste | Commit correzione | Stato |
| --- | --- | --- | --- | --- | --- |
| ESP01 | Richiesta del PROPRIETARIO: adottare il sistema classico di progressione dello spionaggio di OGame. In C07 le soglie di scansione sono diverse e online il rapporto non comprende edifici/ricerche. | Unificare online/offline secondo le soglie classiche di seguito; rendere visibili nell'archivio soltanto le sezioni effettivamente ottenute, con distinzione fra informazione sconosciuta e valore zero. | Matrice delle soglie a parità di tecnologia e con vantaggio/svantaggio, prove online simulate e offline, archivio/rapporti, missioni in volo, intercettazione, regressioni e compatibilità. | 8d485396e164aa731720c3cfbc2138729e212a81 | Completata, verificata e pubblicata (C08) |

### ESP01 · Specifica e riscontri scaturiti dal confronto in sola lettura

- Fonte: richiesta diretta del PROPRIETARIO in chat del 28/12/2026, dopo confronto fra UNIVERSUM e il sistema classico di OGame. Non è un errore del diario. Base analizzata: C07, ramo main; nessuna modifica al gioco eseguita durante questa registrazione.
- A pari tecnologia di spionaggio, soglie cumulative di sonde: 1 risorse, 2 flotta, 3 difese, 5 edifici, 7 ricerche. Se d = livello bersaglio meno livello attaccante, aggiungere d × |d| alle soglie di flotta/difese/edifici/ricerche, con minimo una sonda; risorse sempre accessibili con almeno una sonda e bersaglio valido. Esempi: d=+2 → 6/7/9/11; d=-2 → 1/1/1/3; d=-3 → tutte le sezioni con una sonda. Riferimento pubblico: [guida OGame Italia, tecnologia spionaggio](https://board.it.ogame.gameforge.com/index.php?thread/494520-macro-guida-di-ogame-2-0/), [guida alle soglie con differenza di livello](https://ogame.life/ogame/it/guida-spionaggio-ogame-quante-sonde-e-controspionaggio). Adottare la progressione funzionale con grafica, testi e codice originali di UNIVERSUM.
- Riscontro attuale: `modules/galaxy/fleet-arrivals.js` (140–210, in particolare 156 e 177–181) usa myEsp-defEsp+floor(sqrt(probes)) con soglie 0/1/2/3. `modules/online/combat-resolver.js` (577–632) usa la stessa formula ma scrive soltanto risorse/flotta/difese nel rapporto. `modules/ui/espionage.js` mostra oggi risultati online testuali e schede offline incomplete; verificare anche la resa delle sezioni e l'archivio. Usare dati realmente disponibili e autorizzati, non inventare valori o includere informazioni sotto soglia nel payload del rapporto.
- La richiesta riguarda la progressione classica delle informazioni ottenute da una missione di spionaggio. Conservare per questa revisione il controspionaggio e il motore di combattimento propri di UNIVERSUM, inclusi il rischio crescente con numero di sonde/navi nemiche e la riduzione del rischio con tecnologia superiore; verificare le regressioni. Il nuovo controspionaggio semplificato di OGame 13.2.1 (dicembre 2026) è una modifica distinta, non inclusa in ESP01. Non alterare missioni non pertinenti, rapporti storici o dati reali.
- Verificare in isolamento entrambi i resolver, le soglie esatte e immediatamente inferiori, più bersagli, tecnologia memorizzata alla partenza e al bersaglio, scan senza sonde/bersaglio non valido, scansione con informazioni non rilevate e con valori realmente nulli/zero, intercettazione deterministica, rientro e assenza di replay o duplicazioni in online simulato. Controllare compatibilità dei rapporti preesistenti, simulatore (non trattare intelligence ignota come certezza), resa desktop/mobile, prestazioni. Pubblicare soltanto se verificato, con backup, ZIP e rapporto secondo la procedura notturna.

## COM01 · Combattimenti ordinari · Revisione notturna del 29 dicembre 2026

Fonte diretta del PROPRIETARIO, 28 dicembre 2026. Richiesta di modifica delle regole, distinta da ESP01.

| ID | Problema | Intervento approvato | Prove previste | Commit correzione | Stato |
| --- | --- | --- | --- | --- | --- |
| COM01 | La resistenza effettiva e il fuoco rapido degli scontri ordinari divergono dal modello classico richiesto. | Allineare le regole dei combattimenti ordinari al modello classico di OGame con implementazione originale di UNIVERSUM, preservando gli attacchi particolari. | Confronto prima/dopo, casi di riferimento e simulazioni ripetute, online simulato, offline, simulatore, regressioni delle missioni speciali e prestazioni. | 8d485396e164aa731720c3cfbc2138729e212a81 | Completata, verificata e pubblicata (C08) |

### Ambito e criteri di verifica

- Verificare le regole documentate e la versione ufficiale prima di intervenire. In C07 il motore in `modules/galaxy/combat.js` usa direttamente lo scafo di catalogo e limita a 40 i colpi per unità e round. Per le unità standard distinguere integrità strutturale e scafo effettivo (un decimo prima dei bonus, Caccia Leggero base 4.000 → 400). Evitare conversioni doppie o modifiche globali ai dati condivisi.
- Verificare bonus di armi, scudi e corazza, ordine di tiro, bersagli casuali, fuoco reciproco, fuoco rapido anche oltre 40 colpi e prestazioni, rigenerazione e arrotondamento degli scudi, soglia di rimbalzo, danni persistenti allo scafo, esplosione, limite di sei round ed esiti. Controllare riparazioni, perdite, detriti, bottino e capienza residua secondo le regole classiche applicabili, mantenendo le particolarità di UNIVERSUM. Esplicitare le eventuali differenze non verificabili nel rapporto.
- Mappare prima tutti gli usi del motore condiviso. Preservare gli attacchi speciali e le regole esclusive, comprese incursioni, razzie, intercettazioni, assedi, occupazione, conquista, distruzioni speciali, trappole, hangar e abilità di Invictus e Crepuscolo. Verificare gli scontri misti e il coordinamento con ESP01 senza cambiare il controspionaggio. Conservare missioni già partite, salvataggi e rapporti storici.
- Usare tutte le risorse di verifica disponibili senza spese. Eseguire casi con esito calcolato indipendentemente e casualità controllata, confronti statistici su flotte piccole, miste e numerose, giocatori e bot. Confrontare motore offline, online simulato e simulatore a parità di dati. Verificare rientri, accrediti unici, risoluzioni concorrenti, errori, assenza di duplicazioni e regressioni speciali rispetto alla versione precedente. Misurare tempi e memoria. Riesaminare il codice e documentare risultati, limiti e procedura di ripristino. Se le verifiche essenziali restano incomplete, mantenere aperta la voce senza pubblicare modifiche parziali al combattimento.

## SIM01 · Esportazione dei rapporti verso simulatori esterni · Revisione notturna del 29 dicembre 2026

Fonte diretta del PROPRIETARIO, 28 dicembre 2026. Funzione approvata insieme a ESP01 e COM01.

| ID | Richiesta | Intervento previsto | Prove previste | Commit correzione | Stato |
| --- | --- | --- | --- | --- | --- |
| SIM01 | Usare i rapporti di spionaggio in simulatori esterni già esistenti. | Copia del codice o dei dati e apertura o copia del collegamento per i simulatori esterni compatibili. | Importazione e simulazione con dati sintetici, rapporti completi e parziali, online simulato e offline, telefono e desktop. | 8d485396e164aa731720c3cfbc2138729e212a81 | APERTA — copia manuale pubblicata, import automatico da verificare |

- Esportare dal rapporto online e offline i dati compatibili con i servizi esterni. Conservare i vecchi rapporti. Nessun lancio di missione.
- Per i siti esterni cercare formati pubblici di importazione. Primo candidato [BattleSim](https://battlesim.logserver.org/it), la cui [documentazione](https://battlesim.logserver.org/en/userprojects) descrive il formato #prefill con dati JSON in Base64 ma riporta esempi su un dominio storico. Verificare il sito effettivo con valori sintetici riconoscibili, controllando i campi caricati, il lato difensore e l'esecuzione di una simulazione. Estendere ad altri simulatori compatibili dove verificabile. Nessuna chiave OGame fittizia. Se il sito accetta solo chiavi ufficiali, offrire dati leggibili da riportare manualmente e chiarire il limite. Non dichiarare verificata l'integrazione esterna sulla sola base della documentazione o di un test locale.
- Esportare solo i dati rilevati e pertinenti della scansione al momento del rapporto. Mai credenziali, identificatori interni o informazioni nascoste. Distinguere ignoto da zero e segnalare prima dell'apertura eventuali dati mancanti, unità esclusive o differenze di regole che rendono la stima parziale. Nessuna sostituzione arbitraria delle unità speciali.
- Nessun invio automatico a terzi. Mostrare destinazione e dati condivisi prima della scelta esplicita. Copia disponibile anche offline con alternativa se gli appunti non sono accessibili. Prove esterne separate dall'ambiente di gioco e dal monitoraggio CPU, solo con dati inventati e senza account o spese. Documentare servizi, esiti e limiti. Se manca una verifica reale di importazione esterna, tenere aperta la voce.

### Progetto separato · Simulatore proprietario UNIVERSUM

Precisazione del PROPRIETARIO del 28 dicembre 2026. Lo sviluppo del simulatore proprietario è un progetto parallelo da avviare dopo le grandi revisioni. È escluso da SIM01 e dal ciclo delle correzioni notturne. Riservare a quel progetto le nuove funzionalità interne di simulazione dal rapporto e di importazione dei codici UNIVERSUM. Per ESP01 e COM01 i riferimenti al simulatore esistente riguardano esclusivamente le prove di compatibilità e regressione. Preservare le funzionalità già presenti.


## C08 · 29 dicembre 2026

Base 3380310 (C07). Diario al ramo docs/controllo-diario-flotta-20261225, HEAD 840fbba. [Commit C08](https://github.com/lombardialessio95-source/universum/commit/8d485396e164aa731720c3cfbc2138729e212a81). Release `rdc4d39b531a7894e6d3f`. Verifiche e limiti nel rapporto in Libreria UNIVERSUM_C08_Rapporto.txt.

| ID | Fonte e problema | Soluzione o riscontro | Verifica | Commit | Stato |
| --- | --- | --- | --- | --- | --- |
| CPU02 | Diario 28/12, audio attivo a riposo dopo clic nel Cantiere | Sospensione dopo l’ultima voce e riattivazione al prossimo suono. | Chromium 133, servizio audio 0,24 → 0,00 s CPU/10 s dopo uscita. Clic sovrapposti ad allarme, successo, fine e errore. Nessuna uscita fisica disponibile. | 8d485396e164aa731720c3cfbc2138729e212a81 | Completata, verificata e pubblicata |
| F06 | Diario F05 del 28/12, esito di Spia rapida sfuggito alla lettura. Distinto da F05 main. | Precisate le due sonde richieste. Se ne resta una il comando viene respinto. Esito della partita non determinabile. | Online simulato, una sonda resta disponibile e nessuna flotta parte. Con due sonde ordine e rientro verificati. Notifica transitoria di 3,4 s. | 8d485396e164aa731720c3cfbc2138729e212a81 (etichetta) | APERTA — in osservazione, nessun invio perso dimostrato |

- ESP01 · Soglie cumulative 1/2/3/5/7 con scarto quadratico firmato per i dettagli. Archivio e guida aggiornati. Solo dati disponibili, nessuna ricostruzione delle tecnologie mancanti di vecchi bersagli. 119 casi di soglia, 80 casi online, cicli offline e online simulati, intercettazione, replay, archivi 360/1280. Il simulatore esistente avvisa in caso di dati incompleti.
- COM01 · Solo attacchi ordinari nuovi con combatVersion 1. Scafo standard ridotto a un decimo, fuoco reciproco, scudi e rimbalzo, catene di fuoco rapido, stiva residua e sequenza del bottino. Bonus, trappole, unità esclusive e distruzioni mantengono le particolarità di UNIVERSUM. Prove deterministiche e statistiche, rientro unico, due client e conflitti, simulatore, 1.440 confronti C07 su percorsi preesistenti. Nessuna equivalenza numerica garantita con un server esterno. I client precedenti vanno aggiornati.
- SIM01 · Riepilogo del difensore selezionabile e copiabile, collegamento pulito e volontario. Prova BattleSim con valori inventati caricati sui lati corretti. Nessun risultato numerico verificabile. Secondo frammento con 11 cargo nella scheda già usata lasciava 13 e i dati precedenti. Nessun prefill automatico pubblicato.
- A02/A03 · Restano in osservazione. Nuova prova su 360/1280 con ingresso, rapporto e selettore coerenti. Nessuna nuova evidenza per le altre voci già chiuse.
- CPU · Mediane totale/renderer in percentuale di un core. C06 → C07 → C08. Panoramica 78,51/8,69 → 17,68/8,29 → 17,57/8,79. Galassia 3,49/1,20 → 2,79/1,00 → 1,10/0,40. Movimento 3,89/1,70 → 2,80/1,00 → 1,00/0,30. Nessuna regressione oltre entrambe le soglie.
- Comunicazioni · ESP01, COM01 e CPU02 pronte per il riepilogo unico previa verifica invii. F06, SIM01, A02 e A03 escluse perché aperte. Le cinque voci C06 sono già comunicate per indicazione del proprietario, senza email.

## C09 · 29 dicembre 2026

Debug richiesto dal PROPRIETARIO sulle implementazioni C08. Base `1584cca`. [Commit C09](https://github.com/lombardialessio95-source/universum/commit/51a5b27b9b5434eb34b0a448ab5d467d8d3ac314). Release `ra0a3558d6be26a90a142`. Prove e limiti in Libreria nel rapporto UNIVERSUM_C09_Rapporto.txt.

| ID | Fonte e problema | Soluzione | Verifica | Commit | Stato |
| --- | --- | --- | --- | --- | --- |
| ESP02 | Debug ESP01. Il lancio offline dal pannello flotta accettava spionaggi senza sonde. | Controllo prima di impegnare mezzi o carburante. Avviso e invio disabilitato da pianeta e Galattica. | Lancio senza sonda respinto a stato invariato, con sonda ammesso. Chromium a 360 e 1280 px. | 51a5b27b9b5434eb34b0a448ab5d467d8d3ac314 | Completata, verificata e pubblicata |
| ESP03 | Debug ESP01. Ai nuovi bot online mancavano le tecnologie generate. Le ricerche locali del bersaglio potevano mancare nel rapporto completo. | Conservati i livelli generati e aggiunte solo ricerche locali ammesse alla soglia prevista. Nessuna ricostruzione per vecchi bot. | Creazione sintetica, 6 e 7 sonde a parità di livello, esclusione dei campi impropri, ripetizione della risoluzione online simulata. | 51a5b27b9b5434eb34b0a448ab5d467d8d3ac314 | Completata, verificata e pubblicata |
| COM02 | Debug COM01. Una flotta interamente distrutta tornava con il carico. | I nuovi attacchi ordinari senza superstiti si concludono sul bersaglio. Restano rapporto e detriti. Ordini precedenti preservati. | Offline e due client simulati, pianeta e Galattica, 100 M + 25 C + 3 D. Nessun accredito, neppure a risoluzione ripetuta. | 51a5b27b9b5434eb34b0a448ab5d467d8d3ac314 | Completata, verificata e pubblicata |
| BOT01 | Debug ESP01 e COM01. Dopo perdite o saccheggi la generazione offline cambiava anche edifici, tecnologie o luna dei bot. | Conservata la sequenza di generazione precedente al primo aggiornamento, anche su salvataggi storici parziali. | Stabili 72 attacchi e 101 intercettazioni anche dopo ricarica. Altri 440 controlli con dati storici sintetici. | 51a5b27b9b5434eb34b0a448ab5d467d8d3ac314 | Completata, verificata e pubblicata |
| COM03 | Debug COM01. Una conquista offline poteva bloccarsi se nasceva una luna dalla perdita di Invictus. | Applicato il diametro predefinito già previsto quando non esiste una luna precedente. Probabilità invariata. | Riprodotto in C08 con due scontri. Entrambi conclusi con una sola conquista e luna di diametro 7.500, anche ripetendo il controllo del rientro. | 51a5b27b9b5434eb34b0a448ab5d467d8d3ac314 | Completata, verificata e pubblicata |

Prove C09 in `tests/test_c09.js`, `tests/test_f_spy.js` e `tests/smoke_controllo_c09.py`. Aggiornata anche la misura della sospensione in `tests/smoke_controllo_c07.py` senza cambiare l’animazione. SIM01 rimane aperta per l’importazione automatica esterna. Nessun cambio di stato per F06, A02 e A03. Resta valida l’esclusione dalle email delle voci C06.
