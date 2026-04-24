/**
 * MR Natação API – Marcela Rayane
 * Node.js + Express + PostgreSQL (Neon) + Auth
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const { neon } = require('@neondatabase/serverless');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

if (!process.env.DATABASE_URL) {
  console.error('❌ DATABASE_URL não definida.');
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);

// ─── HASH SIMPLES (SHA-256 + salt fixo) ──────────────────────────────────────
// Para produção real, use bcrypt. Aqui mantemos sem dependência extra.

const SALT = process.env.PASSWORD_SALT || 'mr_natacao_salt_2024';

function hashPassword(password) {
  return crypto.createHmac('sha256', SALT).update(password).digest('hex');
}

// ─── INIT DB ──────────────────────────────────────────────────────────────────

async function initDB() {
  // Usuários / autenticação
  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      name         TEXT NOT NULL,
      email        TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role         TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('teacher','student')),
      avatar       TEXT,
      level        TEXT DEFAULT 'Iniciante',
      created_at   TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS workouts (
      id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      title       TEXT NOT NULL,
      level       TEXT NOT NULL DEFAULT 'Iniciante',
      duration    TEXT,
      category    TEXT,
      assigned_to TEXT DEFAULT 'all',
      exercises   JSONB DEFAULT '[]',
      created_at  TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS stretchings (
      id           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      type         TEXT NOT NULL CHECK (type IN ('pre','post')),
      title        TEXT NOT NULL,
      duration     INTEGER DEFAULT 30,
      description  TEXT,
      instructions TEXT,
      created_at   TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS classes (
      id         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      title      TEXT NOT NULL,
      date       DATE NOT NULL DEFAULT CURRENT_DATE,
      time       TEXT NOT NULL,
      spots      INTEGER DEFAULT 10,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS presences (
      id           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      student_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      class_id     TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      date         DATE NOT NULL DEFAULT CURRENT_DATE,
      confirmed_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(student_id, class_id)
    )
  `;

  // ── Seed usuários ─────────────────────────────────────────────────────────
  const [uCount] = await sql`SELECT COUNT(*)::int as count FROM users`;
  if (uCount.count === 0) {
    const teacherHash = hashPassword('marcela123');
    const studentHash = hashPassword('aluno123');

    await sql`
      INSERT INTO users (name, email, password_hash, role, avatar, level) VALUES
      ('Marcela Rayane',  'marcela@natacao.com',  ${teacherHash}, 'teacher', 'MR', null),
      ('Ana Beatriz',     'ana@natacao.com',       ${studentHash}, 'student', 'AB', 'Iniciante'),
      ('Carlos Eduardo',  'carlos@natacao.com',    ${studentHash}, 'student', 'CE', 'Intermediário'),
      ('Fernanda Lima',   'fernanda@natacao.com',  ${studentHash}, 'student', 'FL', 'Avançado'),
      ('João Paulo',      'joao@natacao.com',      ${studentHash}, 'student', 'JP', 'Iniciante')
    `;
  }

  // ── Seed workouts ─────────────────────────────────────────────────────────
  const [wCount] = await sql`SELECT COUNT(*)::int as count FROM workouts`;
  if (wCount.count === 0) {
    await sql`
      INSERT INTO workouts (title, level, duration, category, exercises) VALUES
      ('Treino A – Nado Livre', 'Iniciante', '45 min', 'Técnica',
        '[{"id":"e1","name":"Aquecimento borboleta","sets":"4","reps":"25m","rest":"30s","notes":"Manter braços estendidos"},{"id":"e2","name":"Nado crawl completo","sets":"6","reps":"50m","rest":"45s","notes":"Foco na respiração bilateral"},{"id":"e3","name":"Pernada com prancha","sets":"4","reps":"25m","rest":"20s","notes":"Tornozelos relaxados"},{"id":"e4","name":"Desaceleração costas","sets":"2","reps":"50m","rest":"1min","notes":"Recuperação ativa"}]'::jsonb
      ),
      ('Treino B – Resistência', 'Intermediário', '60 min', 'Resistência',
        '[{"id":"e5","name":"Série de sprints","sets":"8","reps":"25m","rest":"15s","notes":"Máxima intensidade"},{"id":"e6","name":"Nado medley individual","sets":"3","reps":"100m","rest":"2min","notes":"Sequência: borboleta, costas, peito, livre"},{"id":"e7","name":"Pull buoy crawl","sets":"4","reps":"50m","rest":"40s","notes":"Foco total nos braços"},{"id":"e8","name":"Volta calma","sets":"1","reps":"100m","rest":"","notes":"Ritmo livre e confortável"}]'::jsonb
      ),
      ('Treino C – Técnica de Peito', 'Avançado', '55 min', 'Técnica',
        '[{"id":"e9","name":"Pernada borboleta","sets":"6","reps":"25m","rest":"30s","notes":"Ondulação do quadril"},{"id":"e10","name":"Braçada isolada peito","sets":"4","reps":"25m","rest":"30s","notes":"Pernas imóveis com boia"},{"id":"e11","name":"Peito completo","sets":"5","reps":"50m","rest":"1min","notes":"Deslize máximo após braçada"},{"id":"e12","name":"Viragem técnica","sets":"10","reps":"viradas","rest":"20s","notes":"Treino de saída da parede"}]'::jsonb
      )
    `;
  }

  // ── Seed stretchings ──────────────────────────────────────────────────────
  const [sCount] = await sql`SELECT COUNT(*)::int as count FROM stretchings`;
  if (sCount.count === 0) {
    await sql`
      INSERT INTO stretchings (type, title, duration, description, instructions) VALUES
      ('pre',  'Mobilidade de Ombros',      30, 'Rotações amplas dos ombros para frente e para trás, ativando o manguito rotador.', 'Faça 10 rotações lentas para frente e 10 para trás em cada ombro.'),
      ('pre',  'Aquecimento de Tornozelos', 20, 'Circundução dos pés para preparar a pernada.', 'Sentado na beira, faça círculos com os pés por 20 segundos cada.'),
      ('pre',  'Mobilização de Quadril',    40, 'Abre o quadril para facilitar a ondulação da pernada borboleta.', 'Em pé, eleve os joelhos alternadamente fazendo circundução ampla.'),
      ('pre',  'Neck Rolls – Pescoço',      30, 'Mobilidade cervical essencial para a respiração lateral.', 'Incline a cabeça lateralmente, segure 5s, repita 4x de cada lado.'),
      ('post', 'Alongamento de Tríceps',    45, 'Relaxa a musculatura posterior do braço após as braçadas.', 'Eleve o braço, dobre o cotovelo atrás da cabeça e pressione suavemente. 45s cada lado.'),
      ('post', 'Panturrilha e Sóleo',       60, 'Alongamento essencial após treinos intensos de pernada.', 'Apoie o pé na parede com o calcanhar no chão. Incline-se para frente 60s cada.'),
      ('post', 'Rotação de Coluna',         60, 'Descomprime a coluna após os movimentos ondulatórios.', 'Deitado, leve os joelhos ao lado com os braços abertos. 60s cada lado.'),
      ('post', 'Postura da Criança',        90, 'Alongamento completo das costas e ombros.', 'De joelhos, estenda os braços à frente, relaxe o quadril nos calcanhares por 90s.')
    `;
  }

  // ── Seed classes ──────────────────────────────────────────────────────────
  const [cCount] = await sql`SELECT COUNT(*)::int as count FROM classes`;
  if (cCount.count === 0) {
    await sql`
      INSERT INTO classes (title, date, time, spots) VALUES
      ('Turma Manhã', CURRENT_DATE, '07:00', 10),
      ('Turma Tarde',  CURRENT_DATE, '16:00', 8),
      ('Turma Noite',  CURRENT_DATE, '19:00', 12)
    `;
  }

  console.log('✅ Banco de dados inicializado com sucesso');
}

// ─── HELPERS ──────────────────────────────────────────────────────────────────

const rowToUser = r => ({
  id: r.id, name: r.name, email: r.email,
  role: r.role, avatar: r.avatar, level: r.level,
});
const rowToWorkout = r => ({
  id: r.id, title: r.title, level: r.level, duration: r.duration,
  category: r.category, assignedTo: r.assigned_to, exercises: r.exercises || [],
});
const rowToStretching = r => ({
  id: r.id, type: r.type, title: r.title, duration: r.duration,
  description: r.description, instructions: r.instructions,
});
const rowToClass = r => ({
  id: r.id, title: r.title, date: r.date, time: r.time, spots: r.spots,
});
const rowToPresence = r => ({
  id: r.id, studentId: r.student_id, classId: r.class_id,
  date: r.date, confirmedAt: r.confirmed_at,
});

// ─── AUTH ─────────────────────────────────────────────────────────────────────

app.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ error: 'Email e senha são obrigatórios.' });

    const [user] = await sql`
      SELECT * FROM users WHERE email = ${email.toLowerCase().trim()}
    `;

    if (!user)
      return res.status(401).json({ error: 'Email ou senha incorretos.' });

    const hash = hashPassword(password);
    if (hash !== user.password_hash)
      return res.status(401).json({ error: 'Email ou senha incorretos.' });

    res.json({ success: true, user: rowToUser(user) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── WORKOUTS ─────────────────────────────────────────────────────────────────

app.get('/workouts', async (req, res) => {
  try {
    const rows = await sql`SELECT * FROM workouts ORDER BY created_at ASC`;
    res.json(rows.map(rowToWorkout));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/workouts/:id', async (req, res) => {
  try {
    const [row] = await sql`SELECT * FROM workouts WHERE id = ${req.params.id}`;
    row ? res.json(rowToWorkout(row)) : res.status(404).json({ error: 'Not found' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/workouts', async (req, res) => {
  try {
    const { title, level = 'Iniciante', duration = '', category = 'Técnica', assignedTo = 'all', exercises = [] } = req.body;
    const [row] = await sql`
      INSERT INTO workouts (title, level, duration, category, assigned_to, exercises)
      VALUES (${title}, ${level}, ${duration}, ${category}, ${assignedTo}, ${JSON.stringify(exercises)}::jsonb)
      RETURNING *
    `;
    res.status(201).json(rowToWorkout(row));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put('/workouts/:id', async (req, res) => {
  try {
    const { title, level, duration, category, assignedTo, exercises } = req.body;
    const [row] = await sql`
      UPDATE workouts SET
        title       = COALESCE(${title ?? null}, title),
        level       = COALESCE(${level ?? null}, level),
        duration    = COALESCE(${duration ?? null}, duration),
        category    = COALESCE(${category ?? null}, category),
        assigned_to = COALESCE(${assignedTo ?? null}, assigned_to),
        exercises   = COALESCE(${exercises ? JSON.stringify(exercises) : null}::jsonb, exercises)
      WHERE id = ${req.params.id} RETURNING *
    `;
    row ? res.json(rowToWorkout(row)) : res.status(404).json({ error: 'Not found' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/workouts/:id', async (req, res) => {
  try {
    await sql`DELETE FROM workouts WHERE id = ${req.params.id}`;
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── STRETCHINGS ──────────────────────────────────────────────────────────────

app.get('/stretchings', async (req, res) => {
  try {
    const { type } = req.query;
    const rows = type
      ? await sql`SELECT * FROM stretchings WHERE type = ${type} ORDER BY created_at ASC`
      : await sql`SELECT * FROM stretchings ORDER BY type ASC, created_at ASC`;
    res.json(rows.map(rowToStretching));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/stretchings', async (req, res) => {
  try {
    const { type, title, duration = 30, description = '', instructions = '' } = req.body;
    const [row] = await sql`
      INSERT INTO stretchings (type, title, duration, description, instructions)
      VALUES (${type}, ${title}, ${duration}, ${description}, ${instructions})
      RETURNING *
    `;
    res.status(201).json(rowToStretching(row));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put('/stretchings/:id', async (req, res) => {
  try {
    const { type, title, duration, description, instructions } = req.body;
    const [row] = await sql`
      UPDATE stretchings SET
        type         = COALESCE(${type ?? null}, type),
        title        = COALESCE(${title ?? null}, title),
        duration     = COALESCE(${duration ?? null}, duration),
        description  = COALESCE(${description ?? null}, description),
        instructions = COALESCE(${instructions ?? null}, instructions)
      WHERE id = ${req.params.id} RETURNING *
    `;
    row ? res.json(rowToStretching(row)) : res.status(404).json({ error: 'Not found' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/stretchings/:id', async (req, res) => {
  try {
    await sql`DELETE FROM stretchings WHERE id = ${req.params.id}`;
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── STUDENTS ─────────────────────────────────────────────────────────────────

app.get('/students', async (req, res) => {
  try {
    const rows = await sql`SELECT * FROM users WHERE role = 'student' ORDER BY name ASC`;
    res.json(rows.map(rowToUser));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── CLASSES ──────────────────────────────────────────────────────────────────

app.get('/classes', async (req, res) => {
  try {
    const rows = await sql`SELECT * FROM classes WHERE date = CURRENT_DATE ORDER BY time ASC`;
    res.json(rows.map(rowToClass));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/classes', async (req, res) => {
  try {
    const { title, date, time, spots = 10 } = req.body;
    const [row] = await sql`
      INSERT INTO classes (title, date, time, spots)
      VALUES (${title}, ${date || new Date().toISOString().split('T')[0]}, ${time}, ${spots})
      RETURNING *
    `;
    res.status(201).json(rowToClass(row));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/presences', async (req, res) => {
  try {
    const { classId, studentId } = req.query;
    let rows;
    if (classId && studentId) {
      rows = await sql`SELECT * FROM presences WHERE class_id = ${classId} AND student_id = ${studentId}`;
    } else if (classId) {
      rows = await sql`SELECT * FROM presences WHERE class_id = ${classId}`;
    } else if (studentId) {
      rows = await sql`SELECT * FROM presences WHERE student_id = ${studentId}`;
    } else {
      rows = await sql`SELECT * FROM presences ORDER BY confirmed_at DESC`;
    }
    res.json(rows.map(rowToPresence));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/presences/toggle', async (req, res) => {
  try {
    const { studentId, classId } = req.body;
    const existing = await sql`SELECT id FROM presences WHERE student_id = ${studentId} AND class_id = ${classId}`;
    if (existing.length > 0) {
      await sql`DELETE FROM presences WHERE student_id = ${studentId} AND class_id = ${classId}`;
      return res.json({ confirmed: false });
    }
    const [row] = await sql`
      INSERT INTO presences (student_id, class_id, date)
      VALUES (${studentId}, ${classId}, CURRENT_DATE) RETURNING *
    `;
    res.status(201).json({ confirmed: true, presence: rowToPresence(row) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/presences/summary', async (req, res) => {
  try {
    const classes = await sql`SELECT * FROM classes WHERE date = CURRENT_DATE ORDER BY time ASC`;
    const summary = await Promise.all(classes.map(async (c) => {
      const confirmed = await sql`
        SELECT u.id, u.name, u.avatar
        FROM presences p JOIN users u ON u.id = p.student_id
        WHERE p.class_id = ${c.id}
      `;
      return {
        classId: c.id, classTitle: c.title, time: c.time,
        confirmedCount: confirmed.length,
        confirmedStudents: confirmed.map(u => ({ id: u.id, name: u.name, avatar: u.avatar })),
      };
    }));
    res.json(summary);
  } catch (e) { res.status(500).json({ error: e.message }); }
});


app.get('/health', async (req, res) => {
  try {
    await sql`SELECT 1`;
    res.json({ status: 'ok', db: 'neon-postgres' });
  } catch (e) { res.status(500).json({ status: 'error', message: e.message }); }
});


initDB().then(() => {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🏊 MR Natação API → http://localhost:${PORT}`);
    console.log(`🐘 Banco: Neon PostgreSQL`);
    console.log(`\n👩‍🏫 Professora: marcela@natacao.com / marcela123`);
    console.log(`🎓 Alunos:      ana@natacao.com / aluno123`);
  });
}).catch(err => {
  console.error('❌ Falha ao inicializar:', err.message);
  process.exit(1);
});