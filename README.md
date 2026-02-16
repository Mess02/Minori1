# Leaderboard - Sistema di Classifica Punteggi

Sistema web per la gestione di classifiche basate su punteggi, con area amministratore protetta e storico completo.

## Caratteristiche

- 🏆 Classifica pubblica con visualizzazione grafica dei punteggi
- 📊 Storico completo dei punteggi per ogni squadra
- 🔐 Area amministratore protetta da password
- 📝 Note/spiegazioni visibili per ogni inserimento punteggi
- 📱 Design responsive (mobile-friendly)
- 💾 Database SQLite integrato

## Requisiti

- Node.js 14+ e npm
- Porta disponibile (default: 3000)

## Installazione Locale

1. **Installa le dipendenze:**
   ```bash
   npm install
   ```

2. **Avvia il server:**
   ```bash
   npm start
   ```

3. **Apri il browser:**
   - Classifica pubblica: http://localhost:3000
   - Area amministratore: http://localhost:3000/admin
   - Credenziali default: `RepartoMinori1` / `Minori1@Punteggi!`

## Deployment Online

### Opzione 1: Railway (Consigliato - Gratuito)

1. Vai su [Railway.app](https://railway.app) e crea un account
2. Clicca "New Project" → "Deploy from GitHub repo"
3. Connetti il tuo repository GitHub (o usa "Deploy from local directory")
4. Railway rileva automaticamente Node.js e installa le dipendenze
5. Il sito sarà disponibile su un URL tipo: `tuo-progetto.railway.app`

**Variabili d'ambiente da impostare (opzionale):**
- `PORT` - Lasciare vuoto (Railway lo imposta automaticamente)
- `ADMIN_USER` - Username admin (default: RepartoMinori1)
- `ADMIN_PASSWORD` - Password admin (default: Minori1@Punteggi!)

### Opzione 2: Render

1. Vai su [Render.com](https://render.com) e crea un account
2. Clicca "New" → "Web Service"
3. Connetti il tuo repository GitHub
4. Imposta:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
5. Clicca "Create Web Service"

### Opzione 3: Heroku

1. Installa Heroku CLI
2. Esegui:
   ```bash
   heroku create tuo-nome-app
   git push heroku main
   ```

### Opzione 4: Vercel (con adattamenti)

Vercel è principalmente per siti statici, ma può funzionare con le API routes. Richiede modifiche al codice.

## File da Includere nel Deployment

Assicurati di includere:
- ✅ `package.json`
- ✅ `server.js`
- ✅ Cartella `public/` (con tutti i file HTML)
- ✅ `.gitignore` (per escludere node_modules e database)
- ❌ `node_modules/` (viene ricreato durante il deployment)
- ❌ `leaderboard.db` (viene creato automaticamente)

## Note Importanti

1. **Database SQLite**: Il file `leaderboard.db` viene creato automaticamente alla prima esecuzione
2. **Credenziali**: Cambia le credenziali di default usando le variabili d'ambiente
3. **Porta**: Il server usa la porta definita in `process.env.PORT` o 3000 di default
4. **Cookie di sessione**: Funzionano solo su HTTPS in produzione (la maggior parte degli hosting lo fornisce)

## Struttura Progetto

```
leaderboard/
├── server.js          # Server Express e API
├── package.json       # Dipendenze Node.js
├── public/            # File statici (HTML, CSS, JS)
│   ├── index.html     # Pagina classifica pubblica
│   ├── admin.html     # Area amministratore
│   └── login.html     # Pagina di login
├── leaderboard.db     # Database SQLite (creato automaticamente)
└── README.md          # Questo file
```

## Supporto

Per problemi o domande, controlla:
- Console del server per errori backend
- Console del browser (F12) per errori frontend
- Log dell'hosting per errori di deployment
