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
- JR Synth genera audio originale nel browser. Non è Spotify e non riproduce brani commerciali.
- La memoria è conservata nel localStorage del dispositivo/browser e non si sincronizza con altri dispositivi.

Il sito statico GitHub Pages non ospita un backend o un modello generativo. Per interpretare richieste libere serve scegliere un provider AI, configurare un backend HTTPS e conservare la chiave API solo nei segreti del backend. Non inserire mai una chiave nel codice pubblico o nel browser.

## Avvio del server locale

```bash
npm start
```

Il server usa la porta **8080**. Al momento espone soltanto uno stato locale: l'API AI non è configurata.
