// server.js
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = 3000;
const SECRET = 'medmarshrout_secret_key_2025';

app.use(cors());
app.use(express.json());
app.use(express.static('.'));

const db = new sqlite3.Database('db.sqlite', (err) => {
  if (err) console.error('DB Error:', err);
  else console.log('DB connected');
});

// === Создание таблиц ===
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    login TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT NOT NULL,
    name TEXT,
    specialization TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS appeals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER,
    fio TEXT,
    age INTEGER,
    location TEXT,
    chronic TEXT,
    symptoms TEXT,
    status TEXT DEFAULT 'new',
    priority TEXT,
    type TEXT,
    date TEXT,
    doctor_id INTEGER,
    phone TEXT,
    email TEXT
  )`);
});

// === Миграции (добиваем недостающие колонки на старой БД) ===
db.all('PRAGMA table_info(users)', (err, cols) => {
  if (err) return console.error(err);
  const names = cols.map(c => c.name);
  if (!names.includes('name')) db.run('ALTER TABLE users ADD COLUMN name TEXT');
  if (!names.includes('specialization')) db.run('ALTER TABLE users ADD COLUMN specialization TEXT');
});

db.all('PRAGMA table_info(appeals)', (err, cols) => {
  if (err) return console.error(err);
  const names = cols.map(c => c.name);
  if (!names.includes('doctor_id')) {
    db.run('ALTER TABLE appeals ADD COLUMN doctor_id INTEGER', (e) => {
      if (e) console.warn('ALTER TABLE appeals doctor_id:', e.message);
      else console.log('Добавлена колонка doctor_id в appeals');
    });
  }
  if (!names.includes('phone')) {
    db.run('ALTER TABLE appeals ADD COLUMN phone TEXT', (e) => {
      if (e) console.warn('ALTER TABLE appeals phone:', e.message);
      else console.log('Добавлена колонка phone в appeals');
    });
  }
  if (!names.includes('email')) {
    db.run('ALTER TABLE appeals ADD COLUMN email TEXT', (e) => {
      if (e) console.warn('ALTER TABLE appeals email:', e.message);
      else console.log('Добавлена колонка email в appeals');
    });
  }
});

// === Middleware ===
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Токен отсутствует' });
  }
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, SECRET);
    req.userId = decoded.id;
    req.userRole = decoded.role;
    next();
  } catch (err) {
    return res.status(403).json({ error: 'Недействительный токен' });
  }
}

// === Утилиты ===
function calculatePriorityAndType({ age, chronic, symptoms }) {
  let priority = 'low';
  let type = 'плановый';

  const high = ['боль в груди', 'одышка', 'потеря сознания', 'кровь', 'судороги', 'инфаркт', 'инсульт'];
  const medium = ['температура', 'тошнота', 'рвота', 'диарея', 'сильная боль', 'головокружение'];

  const s = (symptoms || '').toLowerCase();
  const hasHigh = high.some(w => s.includes(w));
  const hasMedium = medium.some(w => s.includes(w));
  const hasChronic = chronic && chronic.trim() !== '';

  if (age >= 65 || hasHigh || (hasChronic && hasMedium)) {
    priority = 'high'; type = 'срочный';
  } else if (hasMedium || hasChronic) {
    priority = 'medium'; type = 'первоочередной';
  }
  return { priority, type };
}

function randomPassword(len = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

// === API ===

// Текущий пользователь
app.get('/api/me', authenticate, (req, res) => {
  db.get('SELECT id, login, role, name, specialization FROM users WHERE id = ?', [req.userId], (err, row) => {
    if (err || !row) return res.status(404).json({ error: 'Пользователь не найден' });
    res.json(row);
  });
});

// Регистрация (включая admin для UI)
app.post('/api/register', async (req, res) => {
  const { login, password, role, name, specialization } = req.body;
  if (!login || !password || !['patient', 'doctor', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Неверные данные' });
  }
  const hash = await bcrypt.hash(password, 10);
  db.run(
    'INSERT INTO users (login, password, role, name, specialization) VALUES (?, ?, ?, ?, ?)',
    [login, hash, role, name || null, specialization || null],
    function (err) {
      if (err) return res.status(400).json({ error: 'Логин занят' });
      res.json({ message: 'Успешно' });
    }
  );
});

// Вход
app.post('/api/login', (req, res) => {
  const { login, password } = req.body;
  db.get('SELECT * FROM users WHERE login = ?', [login], async (err, user) => {
    if (err || !user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: 'Неверный логин или пароль' });
    }
    const token = jwt.sign({ id: user.id, role: user.role }, SECRET, { expiresIn: '24h' });
    res.json({ token, role: user.role });
  });
});

// Создать обращение
app.post('/api/appeals', authenticate, (req, res) => {
  const { fio, age, location, chronic, symptoms, phone, email } = req.body;
  if (!fio || !age || !symptoms) return res.status(400).json({ error: 'Заполните обязательные поля' });

  const { priority, type } = calculatePriorityAndType({ age, chronic: chronic || '', symptoms });
  const date = new Date().toLocaleString('ru');

  db.run(
    `INSERT INTO appeals (patient_id, fio, age, location, chronic, symptoms, priority, type, date, doctor_id, phone, email)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    [req.userId, fio, age, location || null, chronic || null, symptoms, priority, type, date, phone || null, email || null],
    function (err) {
      if (err) return res.status(500).json({ error: 'Ошибка сохранения' });
      res.json({ id: this.lastID });
    }
  );
});

// Получить обращения (фильтры для пациента/врача + "мои" + type)
app.get('/api/appeals', authenticate, (req, res) => {
  const { status, my, type: visitType } = req.query;

  let sql = 'SELECT * FROM appeals';
  const where = [];
  const params = [];

  if (req.userRole === 'patient') {
    where.push('patient_id = ?'); params.push(req.userId);
    if (status)   { where.push('status = ?'); params.push(status); }
    if (visitType){ where.push('type = ?');   params.push(visitType); }
  } else if (req.userRole === 'doctor') {
    if (my === '1') {
      where.push('doctor_id = ?'); params.push(req.userId);
      if (status)   { where.push('status = ?'); params.push(status); }
      if (visitType){ where.push('type = ?');   params.push(visitType); }
    } else if (status === 'new') {
      where.push('status = ?'); params.push('new');
      where.push('(doctor_id IS NULL)');
      if (visitType){ where.push('type = ?'); params.push(visitType); }
    } else {
      if (status)   { where.push('status = ?'); params.push(status); }
      if (visitType){ where.push('type = ?');   params.push(visitType); }
    }
  } else {
    if (status)   { where.push('status = ?'); params.push(status); }
    if (visitType){ where.push('type = ?');   params.push(visitType); }
  }

  if (where.length) sql += ' WHERE ' + where.join(' AND ');
  sql += ' ORDER BY date DESC';

  db.all(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Получить одно обращение (карточка)
app.get('/api/appeals/:id', authenticate, (req, res) => {
  db.get('SELECT * FROM appeals WHERE id = ?', [req.params.id], (err, row) => {
    if (err || !row) return res.status(404).json({ error: 'Не найдено' });

    // Доступ: пациент — только своё; врач — своё или ещё не назначенное
    if (req.userRole === 'patient' && row.patient_id !== req.userId) {
      return res.status(403).json({ error: 'Нет доступа' });
    }
    if (req.userRole === 'doctor' && row.doctor_id && row.doctor_id !== req.userId) {
      return res.status(403).json({ error: 'Уже назначено другому врачу' });
    }
    res.json(row);
  });
});

// Обновить статус (и назначить врача при взятии)
app.put('/api/appeals/:id', authenticate, (req, res) => {
  const { status } = req.body;
  if (!status) return res.status(400).json({ error: 'Укажите статус' });

  if (req.userRole === 'doctor' && status === 'in-progress') {
    db.run(
      'UPDATE appeals SET status = ?, doctor_id = ? WHERE id = ? AND (doctor_id IS NULL OR doctor_id = ?)',
      [status, req.userId, req.params.id, req.userId],
      function (err) {
        if (err || this.changes === 0) return res.status(404).json({ error: 'Не найдено или уже занято' });
        return res.json({ success: true });
      }
    );
  } else if (req.userRole === 'doctor' && status === 'done') {
    db.run(
      'UPDATE appeals SET status = ? WHERE id = ? AND doctor_id = ?',
      [status, req.params.id, req.userId],
      function (err) {
        if (err || this.changes === 0) return res.status(404).json({ error: 'Не найдено или нет прав' });
        return res.json({ success: true });
      }
    );
  } else {
    db.run('UPDATE appeals SET status = ? WHERE id = ?', [status, req.params.id], function (err) {
      if (err || this.changes === 0) return res.status(404).json({ error: 'Не найдено' });
      res.json({ success: true });
    });
  }
});

// === Управление врачами (админ) ===
app.get('/api/doctors', authenticate, (req, res) => {
  if (req.userRole !== 'admin') return res.status(403).json({ error: 'Нет доступа' });
  db.all(
    'SELECT id, name, specialization, login FROM users WHERE role = "doctor" ORDER BY id DESC',
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

app.post('/api/doctors', authenticate, async (req, res) => {
  if (req.userRole !== 'admin') return res.status(403).json({ error: 'Нет доступа' });

  const { name, specialization, login, password } = req.body;
  if (!name || !specialization) {
    return res.status(400).json({ error: 'Укажите имя и специальность' });
  }

  const genLogin = login || `dr_${Date.now()}`;
  const plainPass = password || randomPassword(8);
  const hash = await bcrypt.hash(plainPass, 10);

  db.run(
    'INSERT INTO users (login, password, role, name, specialization) VALUES (?, ?, "doctor", ?, ?)',
    [genLogin, hash, name, specialization],
    function (err) {
      if (err) return res.status(400).json({ error: 'Не удалось добавить врача (логин занят?)' });
      res.json({ id: this.lastID, name, specialization, login: genLogin, tempPassword: plainPass });
    }
  );
});

app.delete('/api/doctors/:id', authenticate, (req, res) => {
  if (req.userRole !== 'admin') return res.status(403).json({ error: 'Нет доступа' });
  db.run('DELETE FROM users WHERE id = ? AND role = "doctor"', [req.params.id], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Не найдено' });
    res.json({ success: true });
  });
});

// === Catch-all (только после всех API) ===
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Запуск
app.listen(PORT, () => {
  console.log(`Сервер запущен: http://localhost:${PORT}`);
});
