import 'dotenv/config';
import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { v4 as uuidv4 } from 'uuid';
import { ATTACHMENTS_DIR, db, initDatabase, PHOTOS_DIR } from './server/db';
import {
  buildDefaultReportSections,
  DEFAULT_SETTINGS,
  TECHNICAL_ACTIVITIES_CATALOG,
} from './src/constants/templates';

initDatabase();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '50mb' }));

interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'tecnico' | 'leitor';
  createdAt: string;
}

interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
  authToken?: string;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function resolveConfinedPath(baseDir: string, filename: string): string {
  const safeBase = path.basename(filename);
  const resolved = path.resolve(baseDir, safeBase);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Caminho de arquivo inválido.');
  }
  return resolved;
}

function createSession(userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 7); // 7 days
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, userId, expires.toISOString(), now.toISOString());
  return token;
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticação necessária.' });
    return;
  }
  const token = header.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Token de sessão ausente.' });
    return;
  }
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.created_at as createdAt, s.expires_at as expiresAt
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as (AuthenticatedUser & { expiresAt: string }) | undefined;

  if (!row) {
    res.status(401).json({ error: 'Sessão inválida ou encerrada.' });
    return;
  }

  if (new Date(row.expiresAt).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
    return;
  }

  req.authUser = {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    createdAt: row.createdAt,
  };
  req.authToken = token;
  next();
}

function requireWrite(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    res.status(401).json({ error: 'Não autenticado.' });
    return;
  }
  if (req.authUser.role === 'leitor') {
    res.status(403).json({ error: 'Perfil somente leitura não possui permissão para alterações.' });
    return;
  }
  next();
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Acesso restrito a administradores.' });
    return;
  }
  next();
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Auth status
app.get('/api/auth/status', (_req, res) => {
  const row = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  res.json({
    initialized: row.count > 0,
    envPasscodeConfigured: envPasscode.length > 0,
  });
});

// First-run admin bootstrap (atomically creates first admin only when 0 users exist)
app.post('/api/auth/bootstrap', (req, res) => {
  const { name, email, password } = req.body as {
    name?: string;
    email?: string;
    password?: string;
  };

  if (!name?.trim() || !email?.trim() || !password || password.length < 6) {
    res.status(400).json({
      error: 'Informe nome completo, e-mail válido e senha com no mínimo 6 caracteres.',
    });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const { hash, salt } = hashPassword(password);
  const userId = uuidv4();
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    const countRow = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
    if (countRow.count > 0) {
      return null;
    }
    db.prepare(
      'INSERT INTO users (id, name, email, role, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(userId, name.trim(), normalizedEmail, 'admin', hash, salt, now);
    return {
      id: userId,
      name: name.trim(),
      email: normalizedEmail,
      role: 'admin' as const,
      createdAt: now,
    };
  });

  const user = tx();
  if (!user) {
    res.status(409).json({ error: 'O acesso administrativo inicial já foi configurado.' });
    return;
  }

  const token = createSession(user.id);
  res.status(201).json({ user, token });
});

// Login
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email?.trim() || !password) {
    res.status(400).json({ error: 'Informe e-mail e senha.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const userRow = db
    .prepare(
      'SELECT id, name, email, role, password_hash, password_salt, created_at as createdAt FROM users WHERE email = ?'
    )
    .get(normalizedEmail) as
    | {
        id: string;
        name: string;
        email: string;
        role: 'admin' | 'tecnico' | 'leitor';
        password_hash: string;
        password_salt: string;
        createdAt: string;
      }
    | undefined;

  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();

  // If ADMIN_PASSCODE is configured, allow master override for admin account (or bootstrap admin if none)
  if (envPasscode && password.length === envPasscode.length) {
    const isMaster = crypto.timingSafeEqual(Buffer.from(password), Buffer.from(envPasscode));
    if (isMaster) {
      if (userRow && userRow.role === 'admin') {
        const token = createSession(userRow.id);
        res.json({
          token,
          user: {
            id: userRow.id,
            name: userRow.name,
            email: userRow.email,
            role: userRow.role,
            createdAt: userRow.createdAt,
          },
        });
        return;
      }
      const anyUsers = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
      if (anyUsers.count === 0) {
        const userId = uuidv4();
        const now = new Date().toISOString();
        const { hash, salt } = hashPassword(envPasscode);
        db.prepare(
          'INSERT INTO users (id, name, email, role, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).run(userId, 'Administrador', normalizedEmail, 'admin', hash, salt, now);
        const token = createSession(userId);
        res.json({
          token,
          user: { id: userId, name: 'Administrador', email: normalizedEmail, role: 'admin', createdAt: now },
        });
        return;
      }
    }
  }

  if (!userRow || !verifyPassword(password, userRow.password_hash, userRow.password_salt)) {
    res.status(401).json({ error: 'Credenciais inválidas.' });
    return;
  }

  const token = createSession(userRow.id);
  res.json({
    token,
    user: {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role,
      createdAt: userRow.createdAt,
    },
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthRequest, res) => {
  if (req.authToken) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(req.authToken));
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

// User management (Admin only)
app.get('/api/users', requireAuth, requireAdmin, (_req, res) => {
  const users = db
    .prepare('SELECT id, name, email, role, created_at as createdAt FROM users ORDER BY created_at ASC')
    .all();
  res.json(users);
});

app.post('/api/users', requireAuth, requireAdmin, (req, res) => {
  const { name, email, password, role } = req.body as {
    name?: string;
    email?: string;
    password?: string;
    role?: 'admin' | 'tecnico' | 'leitor';
  };
  if (!name?.trim() || !email?.trim() || !password || password.length < 6) {
    res.status(400).json({ error: 'Dados inválidos. Senha mínima de 6 caracteres.' });
    return;
  }
  const validRole = role === 'admin' || role === 'tecnico' || role === 'leitor' ? role : 'tecnico';
  const normalizedEmail = email.trim().toLowerCase();
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (exists) {
    res.status(409).json({ error: 'Já existe um usuário cadastrado com este e-mail.' });
    return;
  }

  const id = uuidv4();
  const now = new Date().toISOString();
  const { hash, salt } = hashPassword(password);
  db.prepare(
    'INSERT INTO users (id, name, email, role, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, name.trim(), normalizedEmail, validRole, hash, salt, now);

  res.status(201).json({ id, name: name.trim(), email: normalizedEmail, role: validRole, createdAt: now });
});

app.delete('/api/users/:id', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  if (req.params.id === req.authUser?.id) {
    res.status(400).json({ error: 'Não é possível excluir o próprio usuário autenticado.' });
    return;
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// Dashboard KPIs computed strictly from real persisted records
app.get('/api/dashboard', requireAuth, (_req, res) => {
  const totalSchools = (db.prepare('SELECT COUNT(*) as c FROM schools').get() as { c: number }).c;
  const documentedSchools = (
    db
      .prepare(
        `SELECT COUNT(DISTINCT s.id) as c FROM schools s
         WHERE EXISTS (SELECT 1 FROM technical_records tr WHERE tr.school_id = s.id AND (tr.confirmed = 1 OR tr.description != ''))
            OR EXISTS (SELECT 1 FROM photos p WHERE p.school_id = s.id)
            OR s.service_status != 'Não iniciado'`
      )
      .get() as { c: number }
  ).c;
  const totalReports = (db.prepare('SELECT COUNT(*) as c FROM reports').get() as { c: number }).c;
  const draftReports = (
    db.prepare("SELECT COUNT(*) as c FROM reports WHERE status != 'Concluído'").get() as { c: number }
  ).c;
  const completedReports = (
    db.prepare("SELECT COUNT(*) as c FROM reports WHERE status = 'Concluído'").get() as { c: number }
  ).c;
  const totalPhotos = (db.prepare('SELECT COUNT(*) as c FROM photos').get() as { c: number }).c;
  const cameraSums = db
    .prepare(
      'SELECT COALESCE(SUM(existing_cameras), 0) as existingSum, COALESCE(SUM(integrated_cameras), 0) as integratedSum FROM schools'
    )
    .get() as { existingSum: number; integratedSum: number };
  const documentedIntegrations = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM schools
         WHERE integration_status IN ('Em configuração', 'Em testes', 'Integrada ao CIADE')
            OR integrated_cameras > 0`
      )
      .get() as { c: number }
  ).c;

  res.json({
    totalSchools,
    documentedSchools,
    totalReports,
    draftReports,
    completedReports,
    totalPhotos,
    totalCamerasRegistered: cameraSums.existingSum,
    totalCamerasIntegrated: cameraSums.integratedSum,
    documentedIntegrations,
  });
});

// Schools CRUD
function mapSchoolRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    region: row.region,
    unitManager: row.unit_manager,
    startDate: row.start_date,
    endDate: row.end_date,
    technicalLead: row.technical_lead,
    existingCameras: row.existing_cameras,
    integratedCameras: row.integrated_cameras,
    equipmentCount: row.equipment_count,
    serviceStatus: row.service_status,
    integrationStatus: row.integration_status,
    observations: row.observations,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

app.get('/api/schools', requireAuth, (_req, res) => {
  const rows = db.prepare('SELECT * FROM schools ORDER BY name ASC').all() as Record<string, unknown>[];
  res.json(rows.map(mapSchoolRow));
});

app.post('/api/schools', requireAuth, requireWrite, (req, res) => {
  const body = req.body as Record<string, unknown>;
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) {
    res.status(400).json({ error: 'O nome completo da escola é obrigatório.' });
    return;
  }

  const id = uuidv4();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO schools (
      id, name, address, region, unit_manager, start_date, end_date,
      technical_lead, existing_cameras, integrated_cameras, equipment_count,
      service_status, integration_status, observations, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    name,
    String(body.address || '').trim(),
    String(body.region || 'Recanto das Emas – DF').trim(),
    String(body.unitManager || '').trim(),
    String(body.startDate || '').trim(),
    String(body.endDate || '').trim(),
    String(body.technicalLead || '').trim(),
    Math.max(0, Number(body.existingCameras) || 0),
    Math.max(0, Number(body.integratedCameras) || 0),
    Math.max(0, Number(body.equipmentCount) || 0),
    String(body.serviceStatus || 'Não iniciado'),
    String(body.integrationStatus || 'Não iniciada'),
    String(body.observations || '').trim(),
    now,
    now
  );

  // Initialize the 17 technical record slots as unconfirmed (confirmed = 0)
  const insertTech = db.prepare(
    `INSERT INTO technical_records (
      id, school_id, activity_key, title, confirmed, description, observations,
      technical_lead, photo_ids_json, attachment_ids_json, updated_at
    ) VALUES (?, ?, ?, ?, 0, '', '', ?, '[]', '[]', ?)`
  );
  for (const act of TECHNICAL_ACTIVITIES_CATALOG) {
    insertTech.run(uuidv4(), id, act.key, act.title, String(body.technicalLead || '').trim(), now);
  }

  const created = db.prepare('SELECT * FROM schools WHERE id = ?').get(id) as Record<string, unknown>;
  res.status(201).json(mapSchoolRow(created));
});

app.put('/api/schools/:id', requireAuth, requireWrite, (req, res) => {
  const existing = db.prepare('SELECT id FROM schools WHERE id = ?').get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Unidade escolar não encontrada.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) {
    res.status(400).json({ error: 'O nome completo da escola é obrigatório.' });
    return;
  }
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE schools SET
      name = ?, address = ?, region = ?, unit_manager = ?, start_date = ?, end_date = ?,
      technical_lead = ?, existing_cameras = ?, integrated_cameras = ?, equipment_count = ?,
      service_status = ?, integration_status = ?, observations = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    name,
    String(body.address || '').trim(),
    String(body.region || 'Recanto das Emas – DF').trim(),
    String(body.unitManager || '').trim(),
    String(body.startDate || '').trim(),
    String(body.endDate || '').trim(),
    String(body.technicalLead || '').trim(),
    Math.max(0, Number(body.existingCameras) || 0),
    Math.max(0, Number(body.integratedCameras) || 0),
    Math.max(0, Number(body.equipmentCount) || 0),
    String(body.serviceStatus || 'Não iniciado'),
    String(body.integrationStatus || 'Não iniciada'),
    String(body.observations || '').trim(),
    now,
    req.params.id
  );

  const updated = db.prepare('SELECT * FROM schools WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  res.json(mapSchoolRow(updated));
});

app.delete('/api/schools/:id', requireAuth, requireWrite, (req, res) => {
  // Remove physical photos belonging to this school safely
  const schoolPhotos = db
    .prepare('SELECT storage_filename FROM photos WHERE school_id = ?')
    .all(req.params.id) as { storage_filename: string }[];
  for (const p of schoolPhotos) {
    try {
      const full = resolveConfinedPath(PHOTOS_DIR, p.storage_filename);
      if (fs.existsSync(full)) fs.unlinkSync(full);
    } catch {
      // ignore missing files
    }
  }
  db.prepare('DELETE FROM schools WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// Technical records per school
function mapTechRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    schoolId: row.school_id,
    activityKey: row.activity_key,
    title: row.title,
    confirmed: Boolean(row.confirmed),
    description: row.description,
    observations: row.observations,
    technicalLead: row.technical_lead,
    photoIds: safeParseJson<string[]>(row.photo_ids_json as string, []),
    attachmentIds: safeParseJson<string[]>(row.attachment_ids_json as string, []),
    updatedAt: row.updated_at,
  };
}

app.get('/api/schools/:schoolId/technical', requireAuth, (req, res) => {
  const school = db.prepare('SELECT id, technical_lead FROM schools WHERE id = ?').get(req.params.schoolId) as
    | { id: string; technical_lead: string }
    | undefined;
  if (!school) {
    res.status(404).json({ error: 'Escola não encontrada.' });
    return;
  }

  let rows = db
    .prepare('SELECT * FROM technical_records WHERE school_id = ? ORDER BY rowid ASC')
    .all(req.params.schoolId) as Record<string, unknown>[];

  // Ensure all 17 baseline slots exist
  const existingKeys = new Set(rows.map((r) => String(r.activity_key)));
  const now = new Date().toISOString();
  const insertTech = db.prepare(
    `INSERT OR IGNORE INTO technical_records (
      id, school_id, activity_key, title, confirmed, description, observations,
      technical_lead, photo_ids_json, attachment_ids_json, updated_at
    ) VALUES (?, ?, ?, ?, 0, '', '', ?, '[]', '[]', ?)`
  );
  let inserted = false;
  for (const act of TECHNICAL_ACTIVITIES_CATALOG) {
    if (!existingKeys.has(act.key)) {
      insertTech.run(uuidv4(), school.id, act.key, act.title, school.technical_lead || '', now);
      inserted = true;
    }
  }
  if (inserted) {
    rows = db
      .prepare('SELECT * FROM technical_records WHERE school_id = ? ORDER BY rowid ASC')
      .all(req.params.schoolId) as Record<string, unknown>[];
  }

  res.json(rows.map(mapTechRow));
});

app.put('/api/schools/:schoolId/technical/:activityKey', requireAuth, requireWrite, (req, res) => {
  const { schoolId, activityKey } = req.params;
  const body = req.body as Record<string, unknown>;
  const now = new Date().toISOString();

  const existing = db
    .prepare('SELECT id FROM technical_records WHERE school_id = ? AND activity_key = ?')
    .get(schoolId, activityKey) as { id: string } | undefined;

  const photoIds = Array.isArray(body.photoIds) ? body.photoIds.map(String) : [];
  const attachmentIds = Array.isArray(body.attachmentIds) ? body.attachmentIds.map(String) : [];

  if (existing) {
    db.prepare(
      `UPDATE technical_records SET
        title = ?, confirmed = ?, description = ?, observations = ?,
        technical_lead = ?, photo_ids_json = ?, attachment_ids_json = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      String(body.title || activityKey),
      body.confirmed ? 1 : 0,
      String(body.description || ''),
      String(body.observations || ''),
      String(body.technicalLead || ''),
      JSON.stringify(photoIds),
      JSON.stringify(attachmentIds),
      now,
      existing.id
    );
  } else {
    db.prepare(
      `INSERT INTO technical_records (
        id, school_id, activity_key, title, confirmed, description, observations,
        technical_lead, photo_ids_json, attachment_ids_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      uuidv4(),
      schoolId,
      activityKey,
      String(body.title || activityKey),
      body.confirmed ? 1 : 0,
      String(body.description || ''),
      String(body.observations || ''),
      String(body.technicalLead || ''),
      JSON.stringify(photoIds),
      JSON.stringify(attachmentIds),
      now
    );
  }

  const updated = db
    .prepare('SELECT * FROM technical_records WHERE school_id = ? AND activity_key = ?')
    .get(schoolId, activityKey) as Record<string, unknown>;
  res.json(mapTechRow(updated));
});

app.post('/api/schools/:schoolId/technical', requireAuth, requireWrite, (req, res) => {
  const { schoolId } = req.params;
  const body = req.body as Record<string, unknown>;
  const title = String(body.title || '').trim();
  if (!title) {
    res.status(400).json({ error: 'Informe o título da atividade técnica.' });
    return;
  }
  const activityKey = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const id = uuidv4();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO technical_records (
      id, school_id, activity_key, title, confirmed, description, observations,
      technical_lead, photo_ids_json, attachment_ids_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', '[]', ?)`
  ).run(
    id,
    schoolId,
    activityKey,
    title,
    body.confirmed ? 1 : 0,
    String(body.description || ''),
    String(body.observations || ''),
    String(body.technicalLead || ''),
    now
  );

  const created = db.prepare('SELECT * FROM technical_records WHERE id = ?').get(id) as Record<string, unknown>;
  res.status(201).json(mapTechRow(created));
});

// Photo Categories
app.get('/api/photo-categories', requireAuth, (_req, res) => {
  const rows = db
    .prepare('SELECT id, name, is_default as isDefault FROM photo_categories ORDER BY is_default DESC, name ASC')
    .all() as { id: string; name: string; isDefault: number }[];
  res.json(rows.map((r) => ({ id: r.id, name: r.name, isDefault: Boolean(r.isDefault) })));
});

app.post('/api/photo-categories', requireAuth, requireWrite, (req, res) => {
  const name = String((req.body as { name?: string }).name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Informe o nome da categoria.' });
    return;
  }
  const existing = db.prepare('SELECT id, name, is_default as isDefault FROM photo_categories WHERE name = ?').get(name) as
    | { id: string; name: string; isDefault: number }
    | undefined;
  if (existing) {
    res.status(409).json({ error: 'Esta categoria já existe.' });
    return;
  }
  const id = uuidv4();
  db.prepare('INSERT INTO photo_categories (id, name, is_default) VALUES (?, ?, 0)').run(id, name);
  res.status(201).json({ id, name, isDefault: false });
});

// Multer setup for private photos and attachments
const ALLOWED_IMAGE_EXT = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.jfif',
  '.avif',
]);

const photoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, PHOTOS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      const safeExt = ALLOWED_IMAGE_EXT.has(ext) ? ext : '.jpg';
      cb(null, `${uuidv4()}${safeExt}`);
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 25 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (file.mimetype.startsWith('image/') || ALLOWED_IMAGE_EXT.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Formato de imagem não suportado. Selecione um arquivo de imagem válido.'));
    }
  },
});

const attachmentUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, ATTACHMENTS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '');
      cb(null, `${uuidv4()}${ext || '.bin'}`);
    },
  }),
  limits: { fileSize: 35 * 1024 * 1024, files: 10 },
});

function mapPhotoRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    schoolId: row.school_id,
    reportId: row.report_id,
    category: row.category,
    title: row.title,
    caption: row.caption,
    technicalDescription: row.technical_description,
    capturedDate: row.captured_date,
    location: row.location,
    mimeType: row.mime_type,
    width: row.width,
    height: row.height,
    fileSize: row.file_size,
    createdAt: row.created_at,
  };
}

app.get('/api/photos', requireAuth, (req, res) => {
  const schoolId = req.query.schoolId ? String(req.query.schoolId) : null;
  const category = req.query.category ? String(req.query.category) : null;

  let query = 'SELECT * FROM photos WHERE 1=1';
  const params: unknown[] = [];
  if (schoolId) {
    query += ' AND school_id = ?';
    params.push(schoolId);
  }
  if (category) {
    query += ' AND category = ?';
    params.push(category);
  }
  query += ' ORDER BY created_at DESC';

  const rows = db.prepare(query).all(...params) as Record<string, unknown>[];
  res.json(rows.map(mapPhotoRow));
});

app.post(
  '/api/photos/upload',
  requireAuth,
  requireWrite,
  photoUpload.array('files', 25),
  (req, res) => {
    const files = req.files as Express.Multer.File[] | undefined;
    if (!files || files.length === 0) {
      res.status(400).json({ error: 'Nenhuma fotografia enviada.' });
      return;
    }

    const { schoolId, reportId, category, capturedDate, location, caption, technicalDescription } =
      req.body as Record<string, string | undefined>;

    if (schoolId) {
      const schoolExists = db.prepare('SELECT id FROM schools WHERE id = ?').get(schoolId);
      if (!schoolExists) {
        for (const f of files) {
          try {
            fs.unlinkSync(f.path);
          } catch {
            // ignore
          }
        }
        res.status(404).json({ error: 'Unidade escolar não encontrada.' });
        return;
      }
    }

    const now = new Date().toISOString();
    const defaultDate = capturedDate || now.slice(0, 10);
    const createdPhotos: Record<string, unknown>[] = [];

    const insert = db.prepare(
      `INSERT INTO photos (
        id, school_id, report_id, category, title, caption, technical_description,
        captured_date, location, storage_filename, mime_type, width, height, file_size, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const f of files) {
      const id = uuidv4();
      const baseTitle = path.basename(f.originalname, path.extname(f.originalname));
      insert.run(
        id,
        schoolId || null,
        reportId || null,
        category || 'Outros registros',
        baseTitle,
        caption || baseTitle,
        technicalDescription || '',
        defaultDate,
        location || '',
        f.filename,
        f.mimetype,
        0,
        0,
        f.size,
        now
      );
      const row = db.prepare('SELECT * FROM photos WHERE id = ?').get(id) as Record<string, unknown>;
      createdPhotos.push(mapPhotoRow(row));
    }

    res.status(201).json(createdPhotos);
  }
);

app.put('/api/photos/:id', requireAuth, requireWrite, (req, res) => {
  const existing = db.prepare('SELECT * FROM photos WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Fotografia não encontrada.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  db.prepare(
    `UPDATE photos SET
      school_id = ?, category = ?, title = ?, caption = ?,
      technical_description = ?, captured_date = ?, location = ?
     WHERE id = ?`
  ).run(
    body.schoolId !== undefined ? (body.schoolId ? String(body.schoolId) : null) : existing.school_id,
    String(body.category || existing.category),
    String(body.title ?? existing.title),
    String(body.caption ?? existing.caption),
    String(body.technicalDescription ?? existing.technical_description),
    String(body.capturedDate ?? existing.captured_date),
    String(body.location ?? existing.location),
    req.params.id
  );

  const updated = db.prepare('SELECT * FROM photos WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  res.json(mapPhotoRow(updated));
});

// Replace image binary (used for crop, resize, rotate, or replace)
app.put(
  '/api/photos/:id/image',
  requireAuth,
  requireWrite,
  photoUpload.single('file'),
  (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Arquivo de imagem ausente.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM photos WHERE id = ?').get(req.params.id) as
      | { id: string; storage_filename: string }
      | undefined;

    if (!existing) {
      try {
        fs.unlinkSync(file.path);
      } catch {
        // ignore
      }
      res.status(404).json({ error: 'Fotografia não encontrada.' });
      return;
    }

    // Remove old private file
    try {
      const oldPath = resolveConfinedPath(PHOTOS_DIR, existing.storage_filename);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    } catch {
      // ignore
    }

    const width = Math.max(0, Number(req.body.width) || 0);
    const height = Math.max(0, Number(req.body.height) || 0);

    db.prepare(
      'UPDATE photos SET storage_filename = ?, mime_type = ?, file_size = ?, width = ?, height = ? WHERE id = ?'
    ).run(file.filename, file.mimetype, file.size, width, height, req.params.id);

    const updated = db.prepare('SELECT * FROM photos WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json(mapPhotoRow(updated));
  }
);

// Private photo stream (strictly requires Authorization: Bearer)
app.get('/api/photos/:id/content', requireAuth, (req, res) => {
  const row = db
    .prepare('SELECT storage_filename, mime_type, title FROM photos WHERE id = ?')
    .get(req.params.id) as { storage_filename: string; mime_type: string; title: string } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Fotografia não encontrada.' });
    return;
  }

  try {
    const fullPath = resolveConfinedPath(PHOTOS_DIR, row.storage_filename);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Arquivo de imagem ausente no armazenamento.' });
      return;
    }
    res.setHeader('Content-Type', row.mime_type);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(fullPath);
  } catch {
    res.status(400).json({ error: 'Caminho inválido.' });
  }
});

app.delete('/api/photos/:id', requireAuth, requireWrite, (req, res) => {
  const row = db.prepare('SELECT storage_filename FROM photos WHERE id = ?').get(req.params.id) as
    | { storage_filename: string }
    | undefined;
  if (row) {
    try {
      const fullPath = resolveConfinedPath(PHOTOS_DIR, row.storage_filename);
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    } catch {
      // ignore
    }
    db.prepare('DELETE FROM photos WHERE id = ?').run(req.params.id);
  }
  res.json({ ok: true });
});

// Attachments CRUD
function mapAttachmentRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    schoolId: row.school_id,
    reportId: row.report_id,
    name: row.name,
    category: row.category,
    description: row.description,
    mimeType: row.mime_type,
    fileSize: row.file_size,
    createdAt: row.created_at,
  };
}

app.get('/api/attachments', requireAuth, (req, res) => {
  const schoolId = req.query.schoolId ? String(req.query.schoolId) : null;
  const reportId = req.query.reportId ? String(req.query.reportId) : null;
  let query = 'SELECT * FROM attachments WHERE 1=1';
  const params: unknown[] = [];
  if (schoolId) {
    query += ' AND school_id = ?';
    params.push(schoolId);
  }
  if (reportId) {
    query += ' AND report_id = ?';
    params.push(reportId);
  }
  query += ' ORDER BY created_at DESC';
  const rows = db.prepare(query).all(...params) as Record<string, unknown>[];
  res.json(rows.map(mapAttachmentRow));
});

app.post(
  '/api/attachments/upload',
  requireAuth,
  requireWrite,
  attachmentUpload.array('files', 10),
  (req, res) => {
    const files = req.files as Express.Multer.File[] | undefined;
    if (!files || files.length === 0) {
      res.status(400).json({ error: 'Nenhum documento enviado.' });
      return;
    }

    const { schoolId, reportId, category, description } = req.body as Record<string, string | undefined>;
    const now = new Date().toISOString();
    const created: Record<string, unknown>[] = [];

    const insert = db.prepare(
      `INSERT INTO attachments (
        id, school_id, report_id, name, category, description,
        storage_filename, mime_type, file_size, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const f of files) {
      const id = uuidv4();
      insert.run(
        id,
        schoolId || null,
        reportId || null,
        f.originalname,
        category || 'Documento Técnico',
        description || '',
        f.filename,
        f.mimetype || 'application/octet-stream',
        f.size,
        now
      );
      const row = db.prepare('SELECT * FROM attachments WHERE id = ?').get(id) as Record<string, unknown>;
      created.push(mapAttachmentRow(row));
    }
    res.status(201).json(created);
  }
);

app.put(
  '/api/attachments/:id',
  requireAuth,
  requireWrite,
  attachmentUpload.single('file'),
  (req, res) => {
    const existing = db.prepare('SELECT * FROM attachments WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      if (req.file) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // ignore
        }
      }
      res.status(404).json({ error: 'Documento não encontrado.' });
      return;
    }

    const body = req.body as Record<string, string | undefined>;
    let storageFilename = String(existing.storage_filename);
    let mimeType = String(existing.mime_type);
    let fileSize = Number(existing.file_size);
    let name = body.name?.trim() || String(existing.name);

    if (req.file) {
      try {
        const oldPath = resolveConfinedPath(ATTACHMENTS_DIR, storageFilename);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      } catch {
        // ignore
      }
      storageFilename = req.file.filename;
      mimeType = req.file.mimetype || 'application/octet-stream';
      fileSize = req.file.size;
      if (!body.name) name = req.file.originalname;
    }

    db.prepare(
      `UPDATE attachments SET
        school_id = ?, report_id = ?, name = ?, category = ?, description = ?,
        storage_filename = ?, mime_type = ?, file_size = ?
       WHERE id = ?`
    ).run(
      body.schoolId !== undefined ? body.schoolId || null : existing.school_id,
      body.reportId !== undefined ? body.reportId || null : existing.report_id,
      name,
      body.category || String(existing.category),
      body.description !== undefined ? body.description : String(existing.description),
      storageFilename,
      mimeType,
      fileSize,
      req.params.id
    );

    const updated = db.prepare('SELECT * FROM attachments WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json(mapAttachmentRow(updated));
  }
);

app.get('/api/attachments/:id/content', requireAuth, (req, res) => {
  const row = db
    .prepare('SELECT storage_filename, mime_type, name FROM attachments WHERE id = ?')
    .get(req.params.id) as { storage_filename: string; mime_type: string; name: string } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Documento não encontrado.' });
    return;
  }

  try {
    const fullPath = resolveConfinedPath(ATTACHMENTS_DIR, row.storage_filename);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Arquivo ausente no armazenamento.' });
      return;
    }
    res.setHeader('Content-Type', row.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(row.name)}"`);
    res.sendFile(fullPath);
  } catch {
    res.status(400).json({ error: 'Caminho inválido.' });
  }
});

app.delete('/api/attachments/:id', requireAuth, requireWrite, (req, res) => {
  const row = db.prepare('SELECT storage_filename FROM attachments WHERE id = ?').get(req.params.id) as
    | { storage_filename: string }
    | undefined;
  if (row) {
    try {
      const fullPath = resolveConfinedPath(ATTACHMENTS_DIR, row.storage_filename);
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    } catch {
      // ignore
    }
    db.prepare('DELETE FROM attachments WHERE id = ?').run(req.params.id);
  }
  res.json({ ok: true });
});

// Diagrams CRUD
function mapDiagramRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    schoolId: row.school_id,
    title: row.title,
    description: row.description,
    category: row.category,
    nodes: safeParseJson(row.nodes_json as string, []),
    edges: safeParseJson(row.edges_json as string, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

app.get('/api/diagrams', requireAuth, (_req, res) => {
  const rows = db.prepare('SELECT * FROM diagrams ORDER BY updated_at DESC').all() as Record<string, unknown>[];
  res.json(rows.map(mapDiagramRow));
});

app.post('/api/diagrams', requireAuth, requireWrite, (req, res) => {
  const body = req.body as Record<string, unknown>;
  const id = uuidv4();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO diagrams (id, school_id, title, description, category, nodes_json, edges_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    body.schoolId ? String(body.schoolId) : null,
    String(body.title || 'Novo Diagrama Técnico').trim(),
    String(body.description || ''),
    String(body.category || 'Arquitetura'),
    JSON.stringify(Array.isArray(body.nodes) ? body.nodes : []),
    JSON.stringify(Array.isArray(body.edges) ? body.edges : []),
    now,
    now
  );
  const created = db.prepare('SELECT * FROM diagrams WHERE id = ?').get(id) as Record<string, unknown>;
  res.status(201).json(mapDiagramRow(created));
});

app.put('/api/diagrams/:id', requireAuth, requireWrite, (req, res) => {
  const existing = db.prepare('SELECT id FROM diagrams WHERE id = ?').get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Diagrama não encontrado.' });
    return;
  }
  const body = req.body as Record<string, unknown>;
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE diagrams SET
      school_id = ?, title = ?, description = ?, category = ?,
      nodes_json = ?, edges_json = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    body.schoolId ? String(body.schoolId) : null,
    String(body.title || 'Diagrama Técnico').trim(),
    String(body.description || ''),
    String(body.category || 'Arquitetura'),
    JSON.stringify(Array.isArray(body.nodes) ? body.nodes : []),
    JSON.stringify(Array.isArray(body.edges) ? body.edges : []),
    now,
    req.params.id
  );
  const updated = db.prepare('SELECT * FROM diagrams WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  res.json(mapDiagramRow(updated));
});

app.delete('/api/diagrams/:id', requireAuth, requireWrite, (req, res) => {
  db.prepare('DELETE FROM diagrams WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// CIADE / DF360 Integration module
function mapCiadeRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    title: row.title,
    objective: row.objective,
    projectDescription: row.project_description,
    participatingSchoolIds: safeParseJson<string[]>(row.participating_school_ids_json as string, []),
    infrastructureUsed: row.infrastructure_used,
    communicationArchitecture: row.communication_architecture,
    equipmentInvolved: row.equipment_involved,
    camerasAvailableCount: Number(row.cameras_available_count) || 0,
    connectivityInfo: row.connectivity_info,
    integrationProcedures: row.integration_procedures,
    testsPerformed: row.tests_performed,
    resultsObtained: row.results_obtained,
    photoIds: safeParseJson<string[]>(row.photo_ids_json as string, []),
    technicalObservations: row.technical_observations,
    pendingIssues: row.pending_issues,
    finalConsiderations: row.final_considerations,
    architectureConfirmed: Boolean(row.architecture_confirmed),
    diagramId: row.diagram_id,
    updatedAt: row.updated_at,
  };
}

app.get('/api/ciade', requireAuth, (_req, res) => {
  const row = db.prepare('SELECT * FROM ciade_integration WHERE id = ?').get('default') as Record<string, unknown>;
  res.json(mapCiadeRow(row));
});

app.put('/api/ciade', requireAuth, requireWrite, (req, res) => {
  const body = req.body as Record<string, unknown>;
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE ciade_integration SET
      title = ?, objective = ?, project_description = ?, participating_school_ids_json = ?,
      infrastructure_used = ?, communication_architecture = ?, equipment_involved = ?,
      cameras_available_count = ?, connectivity_info = ?, integration_procedures = ?,
      tests_performed = ?, results_obtained = ?, photo_ids_json = ?,
      technical_observations = ?, pending_issues = ?, final_considerations = ?,
      architecture_confirmed = ?, diagram_id = ?, updated_at = ?
     WHERE id = 'default'`
  ).run(
    String(body.title || 'INTEGRAÇÃO DO VIDEOMONITORAMENTO ESCOLAR AO CIADE – PROJETO DF360'),
    String(body.objective || ''),
    String(body.projectDescription || ''),
    JSON.stringify(Array.isArray(body.participatingSchoolIds) ? body.participatingSchoolIds.map(String) : []),
    String(body.infrastructureUsed || ''),
    String(body.communicationArchitecture || ''),
    String(body.equipmentInvolved || ''),
    Math.max(0, Number(body.camerasAvailableCount) || 0),
    String(body.connectivityInfo || ''),
    String(body.integrationProcedures || ''),
    String(body.testsPerformed || ''),
    String(body.resultsObtained || ''),
    JSON.stringify(Array.isArray(body.photoIds) ? body.photoIds.map(String) : []),
    String(body.technicalObservations || ''),
    String(body.pendingIssues || ''),
    String(body.finalConsiderations || ''),
    body.architectureConfirmed ? 1 : 0,
    body.diagramId ? String(body.diagramId) : null,
    now
  );

  const updated = db.prepare('SELECT * FROM ciade_integration WHERE id = ?').get('default') as Record<string, unknown>;
  res.json(mapCiadeRow(updated));
});

// Reports & Version History
function mapReportRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    status: row.status,
    schoolIds: safeParseJson<string[]>(row.school_ids_json as string, []),
    cover: safeParseJson(row.cover_json as string, {}),
    formatting: safeParseJson(row.formatting_json as string, {}),
    sections: safeParseJson(row.sections_json as string, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    createdBy: row.created_by,
  };
}

app.get('/api/reports', requireAuth, (_req, res) => {
  const rows = db.prepare('SELECT * FROM reports ORDER BY updated_at DESC').all() as Record<string, unknown>[];
  res.json(rows.map(mapReportRow));
});

app.get('/api/reports/:id', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Relatório não encontrado.' });
    return;
  }
  res.json(mapReportRow(row));
});

app.post('/api/reports', requireAuth, requireWrite, (req: AuthRequest, res) => {
  const body = req.body as Record<string, unknown>;
  const settingsRow = db.prepare('SELECT value_json FROM settings WHERE key = ?').get('app_settings') as
    | { value_json: string }
    | undefined;
  const appSettings = safeParseJson(settingsRow?.value_json, DEFAULT_SETTINGS);

  const id = uuidv4();
  const now = new Date().toISOString();
  const type = body.type === 'individual' || body.type === 'consolidado' || body.type === 'projeto'
    ? body.type
    : 'individual';
  const schoolIds = Array.isArray(body.schoolIds) ? body.schoolIds.map(String) : [];
  const title = String(body.title || 'Novo Relatório Técnico – Projeto DF360').trim();

  // Build real school summary HTML strictly from selected schools
  let schoolSummaryHtml = '';
  if (schoolIds.length > 0) {
    const placeholders = schoolIds.map(() => '?').join(',');
    const schools = db
      .prepare(`SELECT * FROM schools WHERE id IN (${placeholders}) ORDER BY name ASC`)
      .all(...schoolIds) as Record<string, unknown>[];
    if (schools.length > 0) {
      const rowsHtml = schools
        .map(
          (s) =>
            `<tr><td>${escapeHtml(String(s.name))}</td><td>${escapeHtml(String(s.region))}</td><td>${escapeHtml(String(s.service_status))}</td><td>${Number(s.existing_cameras) || 0}</td><td>${Number(s.integrated_cameras) || 0}</td></tr>`
        )
        .join('');
      schoolSummaryHtml = `<p>Unidades escolares vinculadas a este relatório:</p><table><thead><tr><th>Unidade Escolar</th><th>Região</th><th>Situação dos Serviços</th><th>Câmeras Existentes</th><th>Câmeras Integradas</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
    }
  }

  const cover = body.cover || {
    reportTitle: appSettings.reportName || 'RELATÓRIO 360 DF',
    projectName: appSettings.projectTitle || 'Projeto DF360 – Integração do Videomonitoramento Escolar ao CIADE',
    subtitle: title,
    region: appSettings.defaultRegion || 'Recanto das Emas – DF',
    executionPeriod: appSettings.executionPeriod || '',
    responsibleBody: appSettings.responsibleBody || '',
    technicalLead: appSettings.defaultTechnicalLead || req.authUser?.name || '',
    emissionDate: now.slice(0, 10),
    coverTemplate: appSettings.coverTemplate || 'executivo',
  };

  const formatting = body.formatting || {
    headerText: appSettings.headerText || 'RELATÓRIO 360 DF · Projeto DF360',
    footerText: appSettings.footerText || 'Documentação Técnica Institucional',
    marginTopMm: 20,
    marginBottomMm: 20,
    marginLeftMm: 20,
    marginRightMm: 20,
    lineSpacing: 1.5,
    fontSizePt: 11,
    primaryColor: appSettings.primaryColor || '#0B1E36',
    secondaryColor: appSettings.secondaryColor || '#1D5FD6',
    pageFormat: appSettings.pageFormat || 'a4',
    pageOrientation: appSettings.pageOrientation || 'portrait',
  };

  const sections = Array.isArray(body.sections)
    ? body.sections
    : buildDefaultReportSections(schoolSummaryHtml || undefined);

  db.prepare(
    `INSERT INTO reports (
      id, title, type, status, school_ids_json, cover_json, formatting_json,
      sections_json, created_at, updated_at, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    title,
    type,
    String(body.status || 'Em elaboração'),
    JSON.stringify(schoolIds),
    JSON.stringify(cover),
    JSON.stringify(formatting),
    JSON.stringify(sections),
    now,
    now,
    req.authUser?.name || ''
  );

  // Initial version snapshot
  db.prepare(
    `INSERT INTO report_versions (id, report_id, version_number, summary, snapshot_json, created_at, created_by)
     VALUES (?, ?, 1, ?, ?, ?, ?)`
  ).run(
    uuidv4(),
    id,
    'Versão inicial criada',
    JSON.stringify({ title, status: String(body.status || 'Em elaboração'), schoolIds, cover, formatting, sections }),
    now,
    req.authUser?.name || ''
  );

  const created = db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as Record<string, unknown>;
  res.status(201).json(mapReportRow(created));
});

app.put('/api/reports/:id', requireAuth, requireWrite, (req: AuthRequest, res) => {
  const existing = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Relatório não encontrado.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const now = new Date().toISOString();
  const title = String(body.title ?? existing.title).trim() || 'Relatório sem título';
  const type = body.type || existing.type;
  const status = String(body.status ?? existing.status);
  const schoolIds = Array.isArray(body.schoolIds)
    ? body.schoolIds.map(String)
    : safeParseJson<string[]>(existing.school_ids_json as string, []);
  const cover = body.cover ?? safeParseJson(existing.cover_json as string, {});
  const formatting = body.formatting ?? safeParseJson(existing.formatting_json as string, {});
  const sections = body.sections ?? safeParseJson(existing.sections_json as string, []);

  db.prepare(
    `UPDATE reports SET
      title = ?, type = ?, status = ?, school_ids_json = ?,
      cover_json = ?, formatting_json = ?, sections_json = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    title,
    type,
    status,
    JSON.stringify(schoolIds),
    JSON.stringify(cover),
    JSON.stringify(formatting),
    JSON.stringify(sections),
    now,
    req.params.id
  );

  // Record history checkpoint if explicitly requested
  if (body.createSnapshot) {
    const lastVer = db
      .prepare('SELECT COALESCE(MAX(version_number), 0) as maxV FROM report_versions WHERE report_id = ?')
      .get(req.params.id) as { maxV: number };
    db.prepare(
      `INSERT INTO report_versions (id, report_id, version_number, summary, snapshot_json, created_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      uuidv4(),
      req.params.id,
      lastVer.maxV + 1,
      String(body.snapshotSummary || 'Alteração salva'),
      JSON.stringify({ title, type, status, schoolIds, cover, formatting, sections }),
      now,
      req.authUser?.name || ''
    );
  }

  const updated = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  res.json(mapReportRow(updated));
});

app.post('/api/reports/:id/duplicate', requireAuth, requireWrite, (req: AuthRequest, res) => {
  const existing = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Relatório não encontrado.' });
    return;
  }

  const newId = uuidv4();
  const now = new Date().toISOString();
  const copyTitle = `${String(existing.title)} (Cópia)`;

  db.prepare(
    `INSERT INTO reports (
      id, title, type, status, school_ids_json, cover_json, formatting_json,
      sections_json, created_at, updated_at, created_by
    ) VALUES (?, ?, ?, 'Em elaboração', ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId,
    copyTitle,
    existing.type,
    existing.school_ids_json,
    existing.cover_json,
    existing.formatting_json,
    existing.sections_json,
    now,
    now,
    req.authUser?.name || ''
  );

  const created = db.prepare('SELECT * FROM reports WHERE id = ?').get(newId) as Record<string, unknown>;
  res.status(201).json(mapReportRow(created));
});

app.delete('/api/reports/:id', requireAuth, requireWrite, (req, res) => {
  db.prepare('DELETE FROM reports WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/reports/:id/versions', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      'SELECT id, report_id as reportId, version_number as versionNumber, summary, created_at as createdAt, created_by as createdBy FROM report_versions WHERE report_id = ? ORDER BY version_number DESC'
    )
    .all(req.params.id);
  res.json(rows);
});

app.post('/api/reports/:id/versions/:versionId/restore', requireAuth, requireWrite, (req: AuthRequest, res) => {
  const ver = db
    .prepare('SELECT * FROM report_versions WHERE id = ? AND report_id = ?')
    .get(req.params.versionId, req.params.id) as { snapshot_json: string; version_number: number } | undefined;

  if (!ver) {
    res.status(404).json({ error: 'Versão não encontrada.' });
    return;
  }

  const snap = safeParseJson<Record<string, unknown>>(ver.snapshot_json, {});
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE reports SET
      title = ?, status = ?, school_ids_json = ?, cover_json = ?,
      formatting_json = ?, sections_json = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    String(snap.title || 'Relatório Restaurado'),
    String(snap.status || 'Em elaboração'),
    JSON.stringify(snap.schoolIds || []),
    JSON.stringify(snap.cover || {}),
    JSON.stringify(snap.formatting || {}),
    JSON.stringify(snap.sections || []),
    now,
    req.params.id
  );

  const lastVer = db
    .prepare('SELECT COALESCE(MAX(version_number), 0) as maxV FROM report_versions WHERE report_id = ?')
    .get(req.params.id) as { maxV: number };

  db.prepare(
    `INSERT INTO report_versions (id, report_id, version_number, summary, snapshot_json, created_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    uuidv4(),
    req.params.id,
    lastVer.maxV + 1,
    `Restaurado a partir da versão #${ver.version_number}`,
    ver.snapshot_json,
    now,
    req.authUser?.name || ''
  );

  const updated = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  res.json(mapReportRow(updated));
});

// Settings
app.get('/api/settings', requireAuth, (_req, res) => {
  const row = db.prepare('SELECT value_json FROM settings WHERE key = ?').get('app_settings') as
    | { value_json: string }
    | undefined;
  res.json(safeParseJson(row?.value_json, DEFAULT_SETTINGS));
});

app.put('/api/settings', requireAuth, requireWrite, (req, res) => {
  const currentRow = db.prepare('SELECT value_json FROM settings WHERE key = ?').get('app_settings') as
    | { value_json: string }
    | undefined;
  const current = safeParseJson(currentRow?.value_json, DEFAULT_SETTINGS);
  const next = { ...current, ...(req.body as Record<string, unknown>) };
  db.prepare('INSERT OR REPLACE INTO settings (key, value_json) VALUES (?, ?)').run(
    'app_settings',
    JSON.stringify(next)
  );
  res.json(next);
});

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Multer error handler
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err instanceof multer.MulterError || err instanceof Error) {
    res.status(400).json({ error: err.message || 'Erro no processamento do arquivo.' });
    return;
  }
  next(err);
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RELATÓRIO 360 DF server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
