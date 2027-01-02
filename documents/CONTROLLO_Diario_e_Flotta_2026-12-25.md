# UNIVERSUM · Diario di bordo e selezione missione

**Per CONTROLLO · 25 dicembre 2026 · Segnalazioni aperte**

La priorità è aggiornare il Diario dopo una missione online. Due consegne e uno schieramento risultavano nei Rapporti mentre la Panoramica mostrava ancora eventi precedenti. Chi si affida al Diario può ripetere un ordine già eseguito. **Nessuna perdita di risorse o navi e nessun doppio invio sono stati osservati nei tre casi.**

| ID | Priorità proposta | Esito |
| --- | --- | --- |
| D01 | Alta | Diario arretrato rispetto ai Rapporti. Osservato in partita e riprodotto con dati simulati. |
| D02 | Media | Orario assente nel Diario per messaggi con il solo campo `timestamp`. Riprodotto durante la verifica. |
| F01 | Media | «Attacca Bersaglio» resta preselezionato anche verso una propria colonia. Il ritorno automatico ad attacco dopo una scelta esplicita resta da verificare. |

## Riscontri in partita

Orari italiani del 25 dicembre. Nomi, coordinate e identificativi della partita sono omessi.

| Ora | Evento | Verifica |
| --- | --- | --- |
| 17:48:25 | Rifornimento di una colonia propria | Accreditati 9.000 metallo, 6.400 cristallo e 1.800 deuterio. Consegna presente nei Rapporti, assente nel Diario anche cambiando pianeta. Visibile al successivo accesso. |
| 18:47:40 | Seconda consegna | Presente nei Rapporti, assente dal Diario al controllo successivo. |
| 18:50:25 | Schieramento | Presente nei Rapporti, assente dal Diario nello stesso controllo. |

In attesa della verifica, prima di ripetere un ordine controllare i **Rapporti**, i movimenti e il saldo o la guarnigione a destinazione.

## D01 · Diario arretrato

**Riproduzione.** Entrare online con uno storico breve. Completare un trasporto tra pianeti propri, aprire Rapporti, tornare in Panoramica e cambiare pianeta. Ripetere con uno schieramento. Confrontare gli ultimi sei eventi, quindi rientrare nell’universo. Mantenere meno di sei eventi nuovi per escludere il normale limite del Diario.

**Riscontro tecnico su C03.** [Ingresso nell’universo](https://github.com/lombardialessio95-source/universum/blob/a05a90dc8926d6fab50d786d2fe2785e18248bf1/modules/online/universes.js#L649-L657) legge fino a 20 messaggi e [li inserisce nello stato locale](https://github.com/lombardialessio95-source/universum/blob/a05a90dc8926d6fab50d786d2fe2785e18248bf1/modules/online/universes.js#L700-L707). Il [Diario](https://github.com/lombardialessio95-source/universum/blob/a05a90dc8926d6fab50d786d2fe2785e18248bf1/modules/ui/navigation.js#L184-L186) prende i primi sei da `uni.messages`. La [pagina Rapporti](https://github.com/lombardialessio95-source/universum/blob/a05a90dc8926d6fab50d786d2fe2785e18248bf1/ui-social.js#L15-L24) richiama [getReports](https://github.com/lombardialessio95-source/universum/blob/a05a90dc8926d6fab50d786d2fe2785e18248bf1/modules/online/communications.js#L16-L28) e riceve fino a 100 messaggi aggiornati. In questo percorso il risultato rimane nella pagina e non aggiorna la lista del Diario. Nella prova bastavano due messaggi per riprodurre lo scarto. Non è stato misurato un ritardo di rete.

**Criterio di chiusura.** Dopo la conferma della missione, i sei eventi più recenti del destinatario devono comparire in ordine nel Diario senza nuovo accesso, anche senza aprire prima Rapporti. Verificare anche più di sei eventi, cambio pianeta, ritorno dalla sospensione e assenza di doppioni. Aggiornare la lista quando cambiano i dati, evitando letture a ogni ciclo di gioco o ridisegni del pianeta per il solo Diario.

## D02 · Orario assente dopo l’aggiornamento della lista

**Prova distinta da D01.** Caricare in entrambe le viste lo stesso messaggio online con `timestamp` valido e senza `time`. Il Diario mostra titolo e testo senza l’ora, mentre Rapporti mostra anche data e ora. Il difetto resta visibile anche dopo aver aggiornato la copia locale.

Il [motore online](https://github.com/lombardialessio95-source/universum/blob/a05a90dc8926d6fab50d786d2fe2785e18248bf1/modules/online/combat-resolver.js#L1088-L1097) salva `timestamp`. [Rapporti](https://github.com/lombardialessio95-source/universum/blob/a05a90dc8926d6fab50d786d2fe2785e18248bf1/ui-social.js#L60-L73) legge `timestamp` oppure `time`, mentre il [Diario](https://github.com/lombardialessio95-source/universum/blob/a05a90dc8926d6fab50d786d2fe2785e18248bf1/modules/ui/navigation.js#L273-L281) controlla solo `time`.

**Criterio di chiusura.** Stessa data e ora nelle due viste per un rapporto online. Preservare i messaggi offline con solo `time` e verificare che un messaggio senza data resti leggibile.

## F01 · Missione proposta per il rifornimento

Durante il primo tentativo di rifornimento il selettore mostrava «Attacca Bersaglio». Nessuna flotta è partita in quel tentativo. Il trasporto successivo è riuscito alle 17:48:25.

**Prova.** Aprire Flotta con lo stato iniziale e inserire le coordinate della seconda colonia propria. La missione rimane «Attacca Bersaglio». Scegliere «Trasporta Risorse» e far aggiornare nuovamente le coordinate. Nella simulazione la scelta è rimasta «Trasporta Risorse». Non è dimostrato né un cambio forzato dopo la selezione né un attacco effettivo alla propria colonia.

Lo [stato iniziale](https://github.com/lombardialessio95-source/universum/blob/a05a90dc8926d6fab50d786d2fe2785e18248bf1/ui-core.js#L34-L37) imposta `attack`. Il [selettore](https://github.com/lombardialessio95-source/universum/blob/a05a90dc8926d6fab50d786d2fe2785e18248bf1/modules/ui/fleet.js#L257-L266) riflette tale stato. I [gestori delle modifiche](https://github.com/lombardialessio95-source/universum/blob/a05a90dc8926d6fab50d786d2fe2785e18248bf1/modules/ui/fleet.js#L531-L547) [rileggono missione e coordinate](https://github.com/lombardialessio95-source/universum/blob/a05a90dc8926d6fab50d786d2fe2785e18248bf1/modules/ui/fleet.js#L472-L478) prima di ridisegnare la schermata.

**Decisione per CONTROLLO.** Valutare una scelta esplicita tra le missioni ammesse quando la destinazione è propria. Prima di intervenire, provare su dispositivo il menu personalizzato, la modifica delle coordinate, del carico e delle navi. Verificare che missione visibile e ordine preparato coincidano e che restino disponibili le azioni militari consentite su pianeti occupati.

## Versioni e limiti della verifica

- **Fonte di progetto** · `UNIVERSUM_ATTUALE.zip`, README del 22/11/2026, cache `universum-deposits-current-build-v5`. Riferimenti locali in `modules/ui/navigation.js` righe 181 e 312–318, `ui-social.js` righe 15–24 e 61, `ui-core.js` riga 36 e `modules/ui/fleet.js` righe 121–122, 268–271 e 320–330.
- **Confronto GitHub** · [main C03, a05a90d](https://github.com/lombardialessio95-source/universum/commit/a05a90dc8926d6fab50d786d2fe2785e18248bf1), release `r7a7a8e26a091722aab34`. Lo ZIP e C03 sono versioni diverse. La versione caricata dal dispositivo durante gli episodi non è stata identificata.
- **Metodo** · Su entrambe le versioni sono state eseguite in Node.js le funzioni di visualizzazione e i gestori di modifica con DOM e risposte Firestore simulati. La prova isola il comportamento dell’interfaccia. Non riproduce i tempi reali di rete né l’interazione tattile. Nessuna nuova missione inviata, nessuna modifica al gioco, ai salvataggi o a Firebase.


## F02 · Selezione dello squadrone

**Ora italiana** · 25/12/2026, circa le 22:47  
**Schermata** · Flotta e missioni, selezione squadrone e gestione stiva.  
**Azione** · Durante la preparazione di un trasporto, dopo aver impostato la destinazione ho premuto «Tutti» e inserito il carico.  
**Atteso** · Il cargo disponibile risulta selezionato e la stiva ha capacità positiva.  
**Osservato** · Al controllo prima dell’invio, il cargo indicava una nave disponibile e zero selezionate. Il riepilogo mostrava capacità zero con carico inserito e viaggio di zero secondi. Non ho potuto distinguere un mancato recepimento del clic nel browser da una variazione della selezione nel gioco.  
**Impatto** · Ho sospeso l’invio in questa configurazione. Nessuna missione partita da questa schermata.


## S01 · Silo missilistico

**Ora italiana** · 25/12/2026, circa le 22:50  
**Schermata** · Difesa planetaria.  
**Azione** · Apertura del pannello per consultare le difese disponibili.  
**Atteso** · I posti occupati non superano la capacità indicata.  
**Osservato** · Il riepilogo mostrava «Silo missilistico · 9/0 posti occupati», con zero posti in coda e zero liberi.  
**Impatto** · Dal riepilogo non è possibile stabilire la capacità effettiva del silo. Nessun ordine missilistico impartito.


## P01 · Produzione oraria in Panoramica

**Ora italiana** · 25/12/2026, circa le 22:52  
**Schermata** · Panoramica ed Edifici e risorse.  
**Azione** · Al termine dell’ampliamento di una miniera, consultazione degli edifici per scegliere il lavoro successivo.  
**Atteso** · La produzione oraria riportata in Panoramica riflette il nuovo livello della miniera.  
**Osservato** · Il lavoro era sparito dalla coda e il saldo energetico era già cambiato. La Panoramica mostrava ancora la produzione di cristallo precedente e il numero di campi occupati precedente. All’apertura di Edifici e risorse la miniera risultava ampliata e la produzione indicata era più alta.  
**Impatto** · Si può sottostimare la produzione disponibile. Nessuna perdita di risorse accertata. Non è nota la durata del disallineamento.


## A01 · Rapporto di assenza online

**Ora italiana** · 25/12/2026, circa le 23:44  
**Schermata** · Rapporto di assenza online e Panoramica al rientro.  
**Azione** · Rientro nella partita online.  
**Atteso** · Consultare il riepilogo della produzione maturata e lo stato delle lavorazioni.  
**Osservato** · Il rapporto indicava un’assenza di 00:24:50 e «Produzione non ricostruibile dai salvataggi disponibili». Nella schermata iniziale sottostante una ricerca con fine prevista alle 23:31:59 figurava ancora attiva a 0 s.  
**Impatto** · Dal rapporto non era possibile quantificare la produzione del periodo. Il primo fotogramma non permette di stabilire se la coda fosse ancora in aggiornamento. Nessuna perdita accertata.


## A02 · Testo al rientro online

**Ora italiana** · 26/12/2026, circa le 02:40  
**Schermata** · Panoramica con rapporto di assenza online aperto.  
**Azione** · Rientro nella partita online.  
**Atteso** · Un eventuale messaggio di conferma indica a quale evento si riferisce.  
**Osservato** · Il browser riportava «✓undefined» in fondo al testo accessibile della pagina. Il rapporto mostrava la produzione maturata. Non è verificata la resa grafica della dicitura né la sua origine.  
**Impatto** · Dal testo non si può identificare l’evento confermato. Nessuna perdita accertata.

## A03 · Selettore del pianeta

**Ora italiana** · 26/12/2026, circa le 07:03  
**Schermata** · Edifici e risorse, barra superiore.  
**Azione** · Dopo il controllo di una miniera, apertura del selettore per passare a un altro pianeta.  
**Atteso** · Il testo del pulsante e la sua etichetta accessibile identificano lo stesso pianeta.  
**Osservato** · In una lettura del browser l’etichetta indicava il pianeta precedente, mentre il testo del pulsante e il titolo degli edifici indicavano quello corrente. Anche le percentuali di riempimento lette dal browser coincidevano con quelle del pianeta precedente. La lettura è avvenuta dopo un’interruzione dello strumento di navigazione. Non è accertato se la discrepanza fosse presente nel gioco o solo nella lettura esterna.  
**Impatto** · Identificazione incerta del pianeta dalla sola etichetta accessibile. Nessun ordine errato osservato.

## F03 · Stima del viaggio senza navi selezionate

**Ora italiana** · 26/12/2026, circa le 07:47  
**Schermata** · Flotta e missioni, selezione squadrone e gestione stiva.  
**Azione** · Apertura del modulo e scelta di un altro pianeta proprio prima di selezionare le navi e la missione.  
**Atteso** · Con lo squadrone vuoto, indicare che tempi e consumi dipendono dalle navi da scegliere oppure specificare che si tratta di una stima preliminare.  
**Osservato** · Tutte le quantità erano a zero, la stiva indicava 0 / 0 e la missione era ancora da scegliere. Il modulo mostrava 1 D di carburante riservato e un viaggio di 19:26:50, poi 04:21:41 al cambio di destinazione.  
**Impatto** · Si possono scambiare questi valori per tempi e costi di una flotta già configurata. Nessun invio in questa fase e nessun addebito accertato.


## A04 · Intervallo coperto dal rapporto di assenza

**Ora italiana** · 26/12/2026, circa le 14:40  
**Schermata** · Rapporto di assenza online, Panoramica e Riepilogo imperiale.  
**Azione** · Rientro online e consultazione delle scorte dopo una consegna.  
**Atteso** · Poter ricostruire il periodo a cui si riferisce la produzione indicata.  
**Osservato** · Tra le due letture nel browser sono trascorsi circa 47 minuti, dalle 13:53 alle 14:40. Il rapporto indicava «Assenza 00:08:04» e produzione calcolata per tutti i pianeti. Su un pianeta il cristallo era passato da circa 3.500 a 4.640 con una produzione indicata di 6.420 all’ora. La consegna riportata riguardava solo metallo. Dal browser non è possibile accertare la durata della disconnessione effettiva, eventuali accessi intermedi o altri movimenti nel frattempo.  
**Impatto** · Il riepilogo non permette di riconciliare il saldo con tutto l’intervallo fra le letture. Nessuna perdita accertata.

## F04 · Tempo residuo del volo in Panoramica

**Ora italiana** · 26/12/2026, circa le 15:44  
**Schermata** · Panoramica, Movimenti flotta e Movimento Flotta.  
**Azione** · Consultazione delle code e del volo dopo la partenza di un trasporto.  
**Atteso** · Leggere il tempo residuo del volo anche in Panoramica.  
**Osservato** · In Panoramica il trasporto di andata mostrava `--:--` sia sul pianeta di arrivo sia su quello di partenza. Subito dopo, Movimento Flotta indicava 00:21:44 per lo stesso volo. Non è accertato quanto duri l’indicazione provvisoria.  
**Impatto** · Per conoscere il tempo residuo è stato necessario aprire Movimento Flotta. Nessun ritardo del volo accertato.

**Ora italiana** · 26/12/2026, 16:41 circa  
**Schermata** · Panoramica, Diario di bordo e Rapporti.  
**Azione** · Accesso online e controllo del rientro dello stesso trasporto.  
**Atteso** · Poter distinguere l’orario di arrivo della nave da quello di registrazione del rapporto.  
**Osservato** · Il viaggio indicato alla partenza era di 22 min 28 s. La consegna risulta alle 16:06:43. Al successivo accesso la Panoramica mostrava ancora il rientro con `0s`. Poco dopo non risultavano più voli e il rapporto di rientro riportava le 16:41:20, ossia 34 min 37 s dopo la consegna. Il browser non ha osservato il volo nell’intervallo. Non è verificata una durata identica delle due tratte.  
**Impatto** · La nave era disponibile dopo l’aggiornamento. Dai dati visibili non si può stabilire da quando fosse riutilizzabile né se il rientro abbia subito un ritardo.

**Ora italiana** · 26/12/2026, 18:40:53  
**Schermata** · Movimento Flotta, Panoramica e Rapporti.  
**Azione** · Controllo di una spedizione al rientro online.  
**Atteso** · Poter confrontare il rientro previsto con gli orari del ritrovamento e del ritorno alla base.  
**Osservato** · Movimento Flotta indicava il rientro alle 18:19:57. All’accesso successivo la Panoramica mostrava ancora l’andata con `--:--`. Poco dopo non risultavano più voli. I rapporti del ritrovamento e del rientro riportavano entrambi le 18:40:53, 20 min 56 s dopo la previsione. Il browser non ha osservato la partita all’ora prevista.  
**Impatto** · Il carico risulta rientrato integro. Gli orari non consentono di distinguere un eventuale ritardo effettivo dalla registrazione contemporanea dei due eventi.

## COL01 · Astrofisica non limita il numero di colonie

**Ora italiana** · 27/12/2026, dopo mezzanotte, ora esatta non rilevata. Segnalazione aperta, da correggere.  
**Schermata** · Ricerche, Cantiere Navale, Flotta e Missioni, Guida.  
**Azione di gioco** · Fondare un’altra colonia su una posizione libera con una Colonizzatrice, a parità di livello di Astrofisica. Verifica del codice online e offline, senza invii di prova in partita.  
**Atteso** · Il livello di Astrofisica determina quante colonie si possono fondare oltre al pianeta madre. Raggiunto il limite, il gioco segnala il requisito mancante prima della partenza.  
**Decisione del PROPRIETARIO del 27/12/2026 per la revisione serale** · Online e offline, ogni livello dispari di Astrofisica concede una colonia aggiuntiva. Con livello `A`, le colonie consentite sono `⌊(A + 1) / 2⌋`. Il pianeta madre e le lune sono esclusi. Nessun tetto assoluto, nemmeno a 15 colonie. Il livello 29 consente 15 colonie, il 30 ancora 15 e il 31 ne consente 16.  
**Compatibilità con le partite esistenti** · Tutte le colonie già fondate rimangono al proprietario e pienamente operative, anche se superano la capacità attuale. Contano tutte per le fondazioni successive. Senza aumenti automatici della ricerca, chi possiede `C` colonie può fondare la prossima da Astrofisica `2 × C + 1`. Per esempio, con 4 colonie e Astrofisica 1 si mantengono tutte e quattro. Al livello 7 si è in regola e dal livello 9 si può fondare la quinta.  
**Osservato** · La guida richiama i requisiti di Astrofisica. Per costruire la Colonizzatrice basta Astrofisica 1 insieme agli altri requisiti di cantiere e propulsione. Nei controlli di partenza e arrivo esaminati, il gioco verifica la presenza della nave e la disponibilità della posizione, ma non confronta il numero di colonie con il livello di Astrofisica.  
**Impatto** · Si potrebbero fondare ulteriori colonie senza progredire nella ricerca, con un vantaggio economico che altera il bilanciamento. Il superamento del limite non è stato provato in una partita reale.

## CPU01 · Consumo CPU molto elevato in Panoramica

**27/12/2026 · Priorità alta · Aperta, da correggere al prossimo controllo.**

**Richiesta del PROPRIETARIO** · Ridurre sensibilmente il consumo di CPU mantenendo il pianeta animato, visibile e fluido in Panoramica, online e offline. Conservare l’aspetto e la velocità di rotazione. Spegnere l’animazione o sostituirla con un’immagine statica non risolve la segnalazione.

**Prova su C06** · Release `r8276e67ed25f7e9c8198`, Chromium 133 a 1280 × 820 con accelerazione GPU disabilitata, partita locale simulata con quattro pianeti, scheda visibile e nessuna interazione. La mediana di tre misure da 10 secondi è stata del **79,0% in Panoramica**, del 3,3% in Galassia e del 2,7% in Movimento Flotta.

**Verifica nella stessa Panoramica** · In una seconda prova, su intervalli di 7 secondi, il consumo è passato dal 74,9% con il pianeta in movimento al 4,1% fermando solo l’animazione e all’86,2% riattivandola. Le percentuali sommano il tempo CPU dei processi di Chromium, con il 100% equivalente a un core logico. Il test non misura la CPU totale del computer della partita reale di Zurg. L’entità del consumo con accelerazione hardware resta da verificare.

**Verifica richiesta prima della chiusura** · Esaminare i ridisegni in `modules/ui/planet-canvas.js`. Confrontare prima e dopo a parità di condizioni **con animazione attiva in entrambe le misure** e riportare i valori. Controllare fluidità, cambio pianeta, uscita e rientro in Panoramica e ripresa dopo il ritorno alla scheda, senza avviare più cicli di animazione contemporaneamente.

## E01 · Avviso energetico e comando di costruzione

**Ora italiana** · 27/12/2026, 11:50  
**Schermata** · Edifici & Risorse, scheda della miniera di metallo.  
**Azione di gioco** · Consultazione del potenziamento durante la produzione di satelliti solari.  
**Atteso** · Avviso energetico e disponibilità del comando coerenti al variare dell’energia.  
**Osservato** · Con saldo +131 il pulsante era disabilitato. Al passaggio a +159 il pulsante risultava abilitato, ma nella stessa lettura dell’interfaccia compariva ancora «Energia insufficiente».  
**Impatto** · Indicazioni discordanti sulla possibilità di avviare il potenziamento. La sola osservazione non stabilisce la durata della discordanza né l’esistenza di un blocco effettivo.


## NAV01 · Passaggio da Classifica a Panoramica

**27/12/2026, 20:48 italiane · Classifica online.** Durante il calcolo della classifica è stata selezionata Panoramica. **Atteso** · Visualizzare la panoramica e le code. **Osservato** · Alla lettura successiva era visibile la classifica completa con il focus sul pulsante Panoramica. L’attesa di 10 secondi per il Diario è scaduta nello strumento del browser. Il focus da solo non conferma che il gioco abbia recepito il cambio di schermata. Causa non accertata. **Impatto** · In quel passaggio non è stato possibile leggere le code dalla Panoramica.


**Ora italiana** · 29/12/2026, circa le 18:40.  
**Schermata** · Rapporti e Panoramica online.  
**Azione** · Dopo la consultazione dei rapporti, cambio del pianeta selezionato e selezione di Panoramica per controllare le code.  
**Atteso** · La voce Panoramica evidenziata corrisponde al contenuto mostrato nella schermata principale.  
**Osservato** · Dopo oltre 12 secondi, l'interfaccia mostrava ancora «PAGINA RAPPORTI (100)», con Panoramica evidenziata nel menu e il nuovo pianeta nella barra superiore. La discrepanza era visibile anche in una schermata del browser, non soltanto nel testo accessibile. È un riscontro singolo durante l'uso ordinario, senza riproduzione; origine e durata non accertate.  
**Impatto** · Le code non erano leggibili dalla schermata selezionata. Nessun ordine impartito in quella vista.

## CPU02 · Attività audio a riposo dopo un clic nel Cantiere Navale

**28/12/2026, 19:05–19:14 italiane · Da esaminare al controllo di mezzanotte.** C07 `rae79479da415759e7bf3`. Manifest di main e GitHub Pages identici, verificati 83 file e service worker. CPU01 riguarda la Panoramica ed è registrata come corretta in C07.

**Prova** · Chromium 133.0.6943.0 headless isolato, 1280 × 820, GPU disabilitata, grafica software. Partita offline simulata 10× con quattro pianeti, scheda visibile, animazioni predefinite. Aprire il Cantiere, cambiare la quantità di un cargo da 1 a 10 e di nuovo a 1 senza produrre. Lasciare la pagina per Movimento Flotta. Attendere 5 s dopo ogni passaggio e misurare a riposo tre intervalli da 10 s per fase. Mediane del tempo CPU sommato sui processi Chromium via CDP, con 100% pari a un core logico.

| Serie | Scheda vuota | Cantiere | Dopo l’uscita |
| --- | ---: | ---: | ---: |
| Schede delle navi in vista | 0,01 s (0,1%) | 1,32 s (13,2%) | 1,44 s (14,3%) |
| Nuova sessione, barra risorse visibile | 0,00 s (0,0%) | 1,48 s (14,8%) | 1,68 s (16,8%) |

**Riscontro** · Terminato il suono del clic, il contesto audio resta attivo anche dopo l’uscita. Prova separata nello stesso Cantiere, con grafica invariata e finestre da 10 s. Sospendendo e riattivando due volte il solo AudioContext, la CPU totale di Chromium passa da 23,5% a 8,2%, 11,0%, 3,7% e 9,4%. Il servizio audio usa rispettivamente 0,73, 0,00, 0,30, 0,00 e 0,33 s di CPU. Anche una pagina vuota con il solo AudioContext attivo raggiunge il 5,9% complessivo. In due cambi di vista nessuna ulteriore mutazione nelle schede rimosse e nessun callback di animazione residuo. In entrambe le viste si osservano circa 10 frame in 10 s, compatibili con gli aggiornamenti delle risorse.

**Impatto e conferma** · Costo audio persistente ripetuto in laboratorio, potenzialmente evitabile durante il silenzio. L’entità dipende anche dal browser e dal dispositivo audio. Nessuna prova di un ciclo grafico anomalo del Cantiere. La misura non rappresenta la CPU totale del PC di gioco. Verificare su browser con uscita audio reale e accelerazione hardware prima di intervenire. Conservare animazioni, funzionalità, suoni e tempestività degli allarmi.


## F05 · Esito non visibile della partenza rapida di una sonda

**Ora italiana** · 28/12/2026, circa le 19:47–19:49.  
**Schermata** · Galassia, Movimento Flotta e Rapporti.  
**Azione** · Selezionato una volta il comando «Spia» su un pianeta di un altro giocatore durante il normale gioco.  
**Atteso** · Conferma esplicita di partenza o di mancata partenza; in caso di invio, movimento o rapporto e disponibilità della sonda coerenti.  
**Osservato** · È apparso «PARTENZA IN VERIFICA» con l’indicazione di non ripetere l’invio, poi la schermata Galassia. Nelle letture successive non risultavano una missione di spionaggio in transito né un nuovo rapporto; una sonda risultava ancora disponibile. Non è stato osservato un messaggio conclusivo esplicito: una notifica transitoria potrebbe essere sfuggita alla lettura del browser. Nessuna prova ulteriore effettuata.  
**Impatto** · L’esito dell’ordine non è stato accertato; nessun secondo invio effettuato e nessuna perdita accertata. Non è dimostrato un difetto del gioco né escluso un normale rifiuto della partenza.

**Ora italiana** · 31/12/2026, circa le 19:47.
**Schermata** · Flotta e Missioni, Movimento Flotta e Panoramica.
**Azione di gioco** · Preparazione di una spedizione ordinaria con navi selezionate e un solo clic su «Invia flotta in missione».
**Atteso** · Stima di stiva e carburante aggiornata nella schermata e un esito esplicito del comando di partenza.
**Osservato** · Prima del clic il modulo indicava 99.975 di stiva libera e 25 D di carburante; nella lettura successiva con le stesse quantità di navi e la stessa destinazione indicava 111.580 e 420 D. Nessuna conferma di partenza o rifiuto rilevata; Movimento Flotta e Panoramica non mostravano voli in transito. Le letture sono state effettuate mediante browser remoto; non è accertato se il clic sia stato recepito dal gioco, se la stima iniziale fosse ancora in aggiornamento o se una notifica transitoria sia sfuggita alla lettura. Nessuna riproduzione.
**Impatto** · Stima iniziale e partenza non confermate. L'invio non è stato ripetuto e nessuna perdita è stata accertata.


## Q01 · Quantità ordinata in Difesa Planetaria

**Ora italiana** · 31/12/2026, circa le 21:50.
**Schermata** · Difesa Planetaria e Panoramica.
**Azione di gioco** · Con sei posti liberi nel silo, inserita la quantità 6 per i missili antibalistici e azionato una volta «Produci unità».
**Atteso** · Una coda di sei unità, oppure un'indicazione esplicita di una quantità ammessa inferiore.
**Osservato** · Prima dell'ordine il campo numerico, letto dal browser remoto, conteneva 6 e il pulsante era abilitato. In Panoramica la coda riportava 0/1 prodotte e 1 residua, con durata di 2 min 08 s. La variazione delle risorse era compatibile con una sola unità. Non è accertato se il valore del campo fosse già acquisito dai gestori dell'interfaccia o vi fosse una discrepanza dell'automazione del browser. Nessuna prova ulteriore.
**Impatto** · Risulta ordinata una sola unità, non sei; non è accertata alcuna perdita. Ordine non ripetuto.


**Ora italiana** · 02/01/2027, circa le 13:40.
**Schermata** · Difesa Planetaria e Panoramica.
**Azione di gioco** · Inserita la quantità 4 per i laser pesanti e azionato una volta «Produci unità».
**Atteso** · Una coda di quattro unità, oppure un'indicazione esplicita di una quantità ammessa inferiore.
**Osservato** · Il campo numerico, ancora attivo nella lettura del browser remoto, mostrava 4 e il pulsante era abilitato. In Panoramica la nuova coda riportava 0/1 prodotte, 1 residua e durata 2 min 08 s. Questa osservazione riguarda una difesa non soggetta ai posti del silo. Non è accertato se il valore fosse già acquisito dall’interfaccia al clic o se il browser remoto abbia inciso sulla discrepanza. Nessun test o ripetizione dell'ordine.
**Impatto** · Una sola unità confermata invece delle quattro previste. Nessuna perdita accertata; il gioco ordinario è proseguito con altri ordini.
