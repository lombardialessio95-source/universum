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
