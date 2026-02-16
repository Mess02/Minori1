const path = require('path');
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(cors());
app.use(express.static(path.join(__dirname, 'public')));

// Configurazione semplice di autenticazione admin (login con form e cookie)
const ADMIN_USER = process.env.ADMIN_USER || 'RepartoMinori1';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Minori1@Punteggi!';

function parseCookies(req) {
  const header = req.headers.cookie;
  const list = {};
  if (!header) return list;
  header.split(';').forEach(cookie => {
    const parts = cookie.split('=');
    const key = parts[0]?.trim();
    const value = parts.slice(1).join('=').trim();
    if (key) list[key] = decodeURIComponent(value || '');
  });
  return list;
}

function requireAdminWeb(req, res, next) {
  const cookies = parseCookies(req);
  if (cookies.admin_auth === '1') {
    return next();
  }
  const redirectTo = encodeURIComponent(req.originalUrl || '/admin');
  return res.redirect(`/login?redirect=${redirectTo}`);
}

function requireAdminApi(req, res, next) {
  const cookies = parseCookies(req);
  if (cookies.admin_auth === '1') {
    return next();
  }
  return res.status(401).json({ error: 'Non autorizzato' });
}

// Database setup
const dbPath = path.join(__dirname, 'leaderboard.db');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS player_scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_name TEXT NOT NULL,
      presenza REAL NOT NULL DEFAULT 0,
      puntualita REAL NOT NULL DEFAULT 0,
      servizi REAL NOT NULL DEFAULT 0,
      bonus REAL NOT NULL DEFAULT 0,
      malus REAL NOT NULL DEFAULT 0,
      quest_settimanali REAL NOT NULL DEFAULT 0,
      sentiero REAL NOT NULL DEFAULT 0,
      note TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  
  // Migrazione: aggiungi colonne solo se non esistono (gestisce database esistenti)
  db.all("PRAGMA table_info(player_scores)", [], (err, columns) => {
    if (err) {
      console.error('Errore nel controllo colonne:', err);
      return;
    }
    
    const existingColumns = columns.map(c => c.name);
    const columnsToAdd = [
      { name: 'presenza', type: 'REAL DEFAULT 0' },
      { name: 'puntualita', type: 'REAL DEFAULT 0' },
      { name: 'servizi', type: 'REAL DEFAULT 0' },
      { name: 'bonus', type: 'REAL DEFAULT 0' },
      { name: 'malus', type: 'REAL DEFAULT 0' },
      { name: 'quest_settimanali', type: 'REAL DEFAULT 0' },
      { name: 'sentiero', type: 'REAL DEFAULT 0' },
      { name: 'note', type: 'TEXT' }
    ];
    
    columnsToAdd.forEach(col => {
      if (!existingColumns.includes(col.name)) {
        db.run(`ALTER TABLE player_scores ADD COLUMN ${col.name} ${col.type}`, (err) => {
          if (err && !err.message.includes('duplicate column')) {
            console.error(`Errore aggiunta colonna ${col.name}:`, err);
          }
        });
      }
    });
  });
});

// Helper: calcola totale
function computeTotal(row) {
  return (row.presenza || 0) + 
         (row.puntualita || 0) + 
         (row.servizi || 0) + 
         (row.bonus || 0) + 
         (row.malus || 0) + 
         (row.quest_settimanali || 0) + 
         (row.sentiero || 0);
}

// API: classifica totale (somma di tutti i punteggi storici per giocatore)
app.get('/api/leaderboard', (req, res) => {
  // Prima verifica se la tabella esiste e ha le colonne corrette
  db.all("PRAGMA table_info(player_scores)", [], (err, columns) => {
    if (err) {
      console.error('Errore controllo colonne:', err);
      return res.status(500).json({ 
        error: 'Errore nel controllo del database',
        details: err.message 
      });
    }
    
    const columnNames = columns.map(c => c.name);
    const requiredColumns = ['presenza', 'puntualita', 'servizi', 'bonus', 'malus', 'quest_settimanali', 'sentiero'];
    const missingColumns = requiredColumns.filter(col => !columnNames.includes(col));
    
    if (missingColumns.length > 0) {
      console.error('Colonne mancanti:', missingColumns);
      return res.status(500).json({ 
        error: 'Database non aggiornato. Elimina il file leaderboard.db e riavvia il server per ricreare il database con la struttura corretta.',
        details: `Colonne mancanti: ${missingColumns.join(', ')}`
      });
    }
    
    const sql = `
      SELECT
        player_name,
        COALESCE(SUM(presenza), 0) AS presenza,
        COALESCE(SUM(puntualita), 0) AS puntualita,
        COALESCE(SUM(servizi), 0) AS servizi,
        COALESCE(SUM(bonus), 0) AS bonus,
        COALESCE(SUM(malus), 0) AS malus,
        COALESCE(SUM(quest_settimanali), 0) AS quest_settimanali,
        COALESCE(SUM(sentiero), 0) AS sentiero,
        MAX(created_at) AS last_created_at
      FROM player_scores
      GROUP BY player_name
    `;

    db.all(sql, [], (err, rows) => {
      if (err) {
        console.error('Errore query leaderboard:', err);
        return res.status(500).json({ 
          error: 'Errore nel recupero della classifica',
          details: err.message 
        });
      }

      const items = rows
        .map(r => ({
          name: r.player_name,
          presenza: r.presenza || 0,
          puntualita: r.puntualita || 0,
          servizi: r.servizi || 0,
          bonus: r.bonus || 0,
          malus: r.malus || 0,
          quest_settimanali: r.quest_settimanali || 0,
          sentiero: r.sentiero || 0,
          total: computeTotal(r),
          created_at: r.last_created_at
        }))
        .sort((a, b) => b.total - a.total);

      res.json(items);
    });
  });
});

// API: storico di un giocatore (tutti i record nel tempo)
app.get('/api/history/:playerName', (req, res) => {
  const playerName = req.params.playerName;
  const sql = `
    SELECT *
    FROM player_scores
    WHERE player_name = ?
    ORDER BY datetime(created_at) ASC
  `;

  db.all(sql, [playerName], (err, rows) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ error: 'Errore nel recupero dello storico' });
    }

    const history = rows.map(r => ({
      id: r.id,
      name: r.player_name,
      presenza: r.presenza || 0,
      puntualita: r.puntualita || 0,
      servizi: r.servizi || 0,
      bonus: r.bonus || 0,
      malus: r.malus || 0,
      quest_settimanali: r.quest_settimanali || 0,
      sentiero: r.sentiero || 0,
      note: r.note || '',
      total: computeTotal(r),
      created_at: r.created_at
    }));

    res.json(history);
  });
});

// API: inserimento nuovo punteggio (pannello admin)
app.post('/api/admin/score', requireAdminApi, (req, res) => {
  const { player_name, presenza, puntualita, servizi, bonus, malus, quest_settimanali, sentiero, note } = req.body || {};

  if (!player_name || 
      [presenza, puntualita, servizi, bonus, malus, quest_settimanali, sentiero].some(v => typeof v !== 'number')) {
    return res.status(400).json({ error: 'Dati non validi. Inserire nome e punteggi numerici.' });
  }

  const sql = `
    INSERT INTO player_scores (player_name, presenza, puntualita, servizi, bonus, malus, quest_settimanali, sentiero, note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  db.run(sql, [player_name, presenza, puntualita, servizi, bonus, malus, quest_settimanali, sentiero, note || null], function (err) {
    if (err) {
      console.error(err);
      return res.status(500).json({ error: 'Errore durante il salvataggio del punteggio' });
    }

    res.status(201).json({
      id: this.lastID,
      player_name,
      presenza,
      puntualita,
      servizi,
      bonus,
      malus,
      quest_settimanali,
      sentiero,
      note
    });
  });
});

// API admin: elenco ultimi punteggi inseriti (storico grezzo)
app.get('/api/admin/scores', requireAdminApi, (req, res) => {
  const limit = parseInt(req.query.limit, 10) || 20;
  const sql = `
    SELECT *
    FROM player_scores
    ORDER BY datetime(created_at) DESC
    LIMIT ?
  `;

  db.all(sql, [limit], (err, rows) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ error: 'Errore nel recupero dei punteggi' });
    }

    const items = rows.map(r => ({
      id: r.id,
      name: r.player_name,
      presenza: r.presenza || 0,
      puntualita: r.puntualita || 0,
      servizi: r.servizi || 0,
      bonus: r.bonus || 0,
      malus: r.malus || 0,
      quest_settimanali: r.quest_settimanali || 0,
      sentiero: r.sentiero || 0,
      note: r.note || '',
      total: computeTotal(r),
      created_at: r.created_at
    }));

    res.json(items);
  });
});

// API admin: eliminazione di un punteggio specifico
app.delete('/api/admin/score/:id', requireAdminApi, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'ID non valido' });
  }

  const sql = 'DELETE FROM player_scores WHERE id = ?';
  db.run(sql, [id], function (err) {
    if (err) {
      console.error(err);
      return res.status(500).json({ error: 'Errore durante l\'eliminazione del punteggio' });
    }

    if (this.changes === 0) {
      return res.status(404).json({ error: 'Punteggio non trovato' });
    }

    return res.json({ success: true });
  });
});

// Pagina principale e admin (per sicurezza, in caso di SPA routing)
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Pagina di login
app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

// Endpoint login
app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};

  if (username === ADMIN_USER && password === ADMIN_PASSWORD) {
    // Imposta cookie di sessione molto semplice per admin
    res.cookie
      ? res.cookie('admin_auth', '1', { httpOnly: false })
      : res.setHeader('Set-Cookie', 'admin_auth=1; Path=/');

    return res.json({ success: true });
  }

  return res.status(401).json({ error: 'Credenziali non valide' });
});

// Logout: invalida il cookie di sessione
app.post('/api/logout', (req, res) => {
  if (res.clearCookie) {
    res.clearCookie('admin_auth');
  } else {
    res.setHeader('Set-Cookie', 'admin_auth=; Path=/; Max-Age=0');
  }
  return res.json({ success: true });
});

app.get('/admin', requireAdminWeb, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.listen(PORT, () => {
  console.log(`Server in ascolto su http://localhost:${PORT}`);
});
