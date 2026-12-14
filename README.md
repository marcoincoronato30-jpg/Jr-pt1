# JR - Jarveis

Assistente personale intelligente.
Progetto in sviluppo.

## App installabile

JR è pubblicata come PWA: apri https://marcoincoronato30-jpg.github.io/Jr-pt1/ tramite HTTPS e installala dal browser.

- **iPhone/iPad:** apri il link in Safari, tocca **Condividi** e scegli **Aggiungi alla schermata Home**.
- **Windows:** apri il link in Edge o Chrome e scegli **Installa app** dal menu o dalla barra degli indirizzi.

La shell e gli asset essenziali vengono memorizzati per l'apertura offline. La chat basata su cloud richiede comunque una connessione.

## Funzioni attualmente reali

- Il core locale riconosce saluti, ora/data, alcuni comandi musicali e richieste esplicite di memoria.
- Il riconoscimento vocale si avvia solo dopo aver premuto **Parla con JR**, chiede il permesso del browser e usa la lingua italiana quando il browser lo supporta.
- Se il browser non offre il riconoscimento vocale, JR può registrare una richiesta di massimo 30 secondi e inviarla al backend OpenAI solo dopo aver collegato il servizio e dato il consenso.
- JR Synth genera audio originale nel browser. Non è Spotify e non riproduce brani commerciali.
- La memoria è conservata nel localStorage del dispositivo/browser e non si sincronizza con altri dispositivi.

GitHub Pages da solo non esegue un backend. Per collegare OpenAI, crea il backend con il Blueprint Render incluso in `render.yaml`:

1. Accedi a Render e scegli **New → Blueprint**, quindi collega `marcoincoronato30-jpg/Jr-pt1`.
2. Quando Render richiede i segreti, inserisci la tua `OPENAI_API_KEY` e un `JR_ACCESS_TOKEN` casuale di almeno 32 caratteri. Non condividere nessuno dei due in chat o nel repository.
3. Attendi il deploy e copia l'URL del servizio Render.
4. Nell'app apri **Sistema**, inserisci l'URL Render e il token JR, poi scegli **Verifica collegamento**. Se apri direttamente il sito Render puoi lasciare vuoto l'URL.
5. Attiva il consenso all'invio a OpenAI prima di usare le richieste libere. Il token JR resta nella sessione del browser, non viene salvato in modo permanente.

Puoi anche installare la PWA direttamente dall'URL Render e lasciare vuoto il campo URL backend. Il token è tenuto solo nella sessione corrente; la chiave OpenAI resta sul backend. Le richieste libere vengono inviate a OpenAI e possono generare costi secondo il tuo account e modello. Imposta avvisi/limiti di spesa nel tuo account OpenAI. Il piano gratuito Render può sospendere il servizio dopo inattività, quindi la prima richiesta può essere lenta.

## Avvio del server locale

```bash
npm start
```

Il server usa la porta **8080**. Per testare il backend servono `OPENAI_API_KEY` e `JR_ACCESS_TOKEN` nell'ambiente; per sicurezza l'API resta non disponibile senza entrambi.
