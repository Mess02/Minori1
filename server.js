const path = require('path');
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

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

// Database Postgres (Supabase)
// Usa preferibilmente la variabile d'ambiente DATABASE_URL (es. da .env con il Session Pooler Supabase)
const DATABASE_URL='postgresql://postgres.qcmoghbovtivaxipfups:lXNniQeeSflmAsfb@aws-1-eu-west-1.pooler.supabase.com:5432/postgres';


const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function initDb() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS player_scores (
        id SERIAL PRIMARY KEY,
        player_name TEXT NOT NULL,
        presenza DOUBLE PRECISION NOT NULL DEFAULT 0,
        puntualita DOUBLE PRECISION NOT NULL DEFAULT 0,
        servizi DOUBLE PRECISION NOT NULL DEFAULT 0,
        bonus DOUBLE PRECISION NOT NULL DEFAULT 0,
        malus DOUBLE PRECISION NOT NULL DEFAULT 0,
        quest_settimanali DOUBLE PRECISION NOT NULL DEFAULT 0,
        sentiero DOUBLE PRECISION NOT NULL DEFAULT 0,
        note TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
  } finally {
    client.release();
  }
}

initDb().catch(err => {
  console.error('Errore inizializzazione database:', err);
  process.exit(1);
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
app.get('/api/leaderboard', async (req, res) => {
  try {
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

    const { rows } = await pool.query(sql);

    const items = rows
      .map(r => ({
        name: r.player_name,
        presenza: Number(r.presenza) || 0,
        puntualita: Number(r.puntualita) || 0,
        servizi: Number(r.servizi) || 0,
        bonus: Number(r.bonus) || 0,
        malus: Number(r.malus) || 0,
        quest_settimanali: Number(r.quest_settimanali) || 0,
        sentiero: Number(r.sentiero) || 0,
        total: computeTotal(r),
        created_at: r.last_created_at
      }))
      .sort((a, b) => b.total - a.total);

    res.json(items);
  } catch (err) {
    console.error('Errore query leaderboard:', err);
    return res.status(500).json({
      error: 'Errore nel recupero della classifica',
      details: err.message
    });
  }
});

// API: storico di un giocatore (tutti i record nel tempo)
app.get('/api/history/:playerName', async (req, res) => {
  const playerName = req.params.playerName;
  const sql = `
    SELECT *
    FROM player_scores
    WHERE player_name = $1
    ORDER BY created_at ASC
  `;

  try {
    const { rows } = await pool.query(sql, [playerName]);

    const history = rows.map(r => ({
      id: r.id,
      name: r.player_name,
      presenza: Number(r.presenza) || 0,
      puntualita: Number(r.puntualita) || 0,
      servizi: Number(r.servizi) || 0,
      bonus: Number(r.bonus) || 0,
      malus: Number(r.malus) || 0,
      quest_settimanali: Number(r.quest_settimanali) || 0,
      sentiero: Number(r.sentiero) || 0,
      note: r.note || '',
      total: computeTotal(r),
      created_at: r.created_at
    }));

    res.json(history);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Errore nel recupero dello storico' });
  }
});

// API: inserimento nuovo punteggio (pannello admin)
app.post('/api/admin/score', requireAdminApi, async (req, res) => {
  const { player_name, presenza, puntualita, servizi, bonus, malus, quest_settimanali, sentiero, note } = req.body || {};

  if (
    !player_name ||
    [presenza, puntualita, servizi, bonus, malus, quest_settimanali, sentiero].some(
      v => typeof v !== 'number'
    )
  ) {
    return res.status(400).json({ error: 'Dati non validi. Inserire nome e punteggi numerici.' });
  }

  const sql = `
    INSERT INTO player_scores (player_name, presenza, puntualita, servizi, bonus, malus, quest_settimanali, sentiero, note)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    RETURNING id
  `;

  try {
    const { rows } = await pool.query(sql, [
      player_name,
      presenza,
      puntualita,
      servizi,
      bonus,
      malus,
      quest_settimanali,
      sentiero,
      note || null
    ]);

    res.status(201).json({
      id: rows[0].id,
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
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Errore durante il salvataggio del punteggio' });
  }
});

// API admin: elenco ultimi punteggi inseriti (storico grezzo)
app.get('/api/admin/scores', requireAdminApi, async (req, res) => {
  const limit = parseInt(req.query.limit, 10) || 20;
  const sql = `
    SELECT *
    FROM player_scores
    ORDER BY created_at DESC
    LIMIT $1
  `;

  try {
    const { rows } = await pool.query(sql, [limit]);

    const items = rows.map(r => ({
      id: r.id,
      name: r.player_name,
      presenza: Number(r.presenza) || 0,
      puntualita: Number(r.puntualita) || 0,
      servizi: Number(r.servizi) || 0,
      bonus: Number(r.bonus) || 0,
      malus: Number(r.malus) || 0,
      quest_settimanali: Number(r.quest_settimanali) || 0,
      sentiero: Number(r.sentiero) || 0,
      note: r.note || '',
      total: computeTotal(r),
      created_at: r.created_at
    }));

    res.json(items);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Errore nel recupero dei punteggi' });
  }
});

// API admin: eliminazione di un punteggio specifico
app.delete('/api/admin/score/:id', requireAdminApi, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'ID non valido' });
  }

  const sql = 'DELETE FROM player_scores WHERE id = $1';
  try {
    const result = await pool.query(sql, [id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Punteggio non trovato' });
    }
    return res.json({ success: true });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Errore durante l\'eliminazione del punteggio' });
  }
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
