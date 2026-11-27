import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import {
  DEFAULT_CIADE_DIAGRAM_EDGES,
  DEFAULT_CIADE_DIAGRAM_NODES,
  DEFAULT_SETTINGS,
  INITIAL_PHOTO_CATEGORIES,
} from '../src/constants/templates';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const PHOTOS_DIR = path.resolve(DATA_DIR, 'private_storage', 'photos');
export const ATTACHMENTS_DIR = path.resolve(DATA_DIR, 'private_storage', 'attachments');
const DB_PATH = path.resolve(DATA_DIR, 'relatorio360.db');

fs.mkdirSync(PHOTOS_DIR, { recursive: true });
fs.mkdirSync(ATTACHMENTS_DIR, { recursive: true });

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL CHECK (role IN ('admin', 'tecnico', 'leitor')),
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS schools (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      region TEXT NOT NULL DEFAULT 'Recanto das Emas – DF',
      unit_manager TEXT NOT NULL DEFAULT '',
      start_date TEXT NOT NULL DEFAULT '',
      end_date TEXT NOT NULL DEFAULT '',
      technical_lead TEXT NOT NULL DEFAULT '',
      existing_cameras INTEGER NOT NULL DEFAULT 0,
      integrated_cameras INTEGER NOT NULL DEFAULT 0,
      equipment_count INTEGER NOT NULL DEFAULT 0,
      service_status TEXT NOT NULL DEFAULT 'Não iniciado',
      integration_status TEXT NOT NULL DEFAULT 'Não iniciada',
      observations TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS technical_records (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      activity_key TEXT NOT NULL,
      title TEXT NOT NULL,
      confirmed INTEGER NOT NULL DEFAULT 0,
      description TEXT NOT NULL DEFAULT '',
      observations TEXT NOT NULL DEFAULT '',
      technical_lead TEXT NOT NULL DEFAULT '',
      photo_ids_json TEXT NOT NULL DEFAULT '[]',
      attachment_ids_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL,
      UNIQUE(school_id, activity_key),
      FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS photo_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      is_default INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS photos (
      id TEXT PRIMARY KEY,
      school_id TEXT,
      report_id TEXT,
      category TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      caption TEXT NOT NULL DEFAULT '',
      technical_description TEXT NOT NULL DEFAULT '',
      captured_date TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      storage_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      file_size INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      school_id TEXT,
      report_id TEXT,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Documento Técnico',
      description TEXT NOT NULL DEFAULT '',
      storage_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS diagrams (
      id TEXT PRIMARY KEY,
      school_id TEXT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Arquitetura',
      nodes_json TEXT NOT NULL DEFAULT '[]',
      edges_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ciade_integration (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      objective TEXT NOT NULL DEFAULT '',
      project_description TEXT NOT NULL DEFAULT '',
      participating_school_ids_json TEXT NOT NULL DEFAULT '[]',
      infrastructure_used TEXT NOT NULL DEFAULT '',
      communication_architecture TEXT NOT NULL DEFAULT '',
      equipment_involved TEXT NOT NULL DEFAULT '',
      cameras_available_count INTEGER NOT NULL DEFAULT 0,
      connectivity_info TEXT NOT NULL DEFAULT '',
      integration_procedures TEXT NOT NULL DEFAULT '',
      tests_performed TEXT NOT NULL DEFAULT '',
      results_obtained TEXT NOT NULL DEFAULT '',
      photo_ids_json TEXT NOT NULL DEFAULT '[]',
      technical_observations TEXT NOT NULL DEFAULT '',
      pending_issues TEXT NOT NULL DEFAULT '',
      final_considerations TEXT NOT NULL DEFAULT '',
      architecture_confirmed INTEGER NOT NULL DEFAULT 0,
      diagram_id TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('individual', 'consolidado', 'projeto')),
      status TEXT NOT NULL DEFAULT 'Em elaboração',
      school_ids_json TEXT NOT NULL DEFAULT '[]',
      cover_json TEXT NOT NULL,
      formatting_json TEXT NOT NULL,
      sections_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      created_by TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS report_versions (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL,
      version_number INTEGER NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      created_by TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL
    );
  `);

  // Ensure photos.school_id is nullable if DB was created in an earlier session
  const photoCols = db.prepare('PRAGMA table_info(photos)').all() as {
    name: string;
    notnull: number;
  }[];
  const schoolCol = photoCols.find((c) => c.name === 'school_id');
  if (schoolCol && schoolCol.notnull === 1) {
    db.exec(`
      CREATE TABLE photos_migrated (
        id TEXT PRIMARY KEY,
        school_id TEXT,
        report_id TEXT,
        category TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        caption TEXT NOT NULL DEFAULT '',
        technical_description TEXT NOT NULL DEFAULT '',
        captured_date TEXT NOT NULL DEFAULT '',
        location TEXT NOT NULL DEFAULT '',
        storage_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        width INTEGER NOT NULL DEFAULT 0,
        height INTEGER NOT NULL DEFAULT 0,
        file_size INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      INSERT INTO photos_migrated SELECT * FROM photos;
      DROP TABLE photos;
      ALTER TABLE photos_migrated RENAME TO photos;
    `);
  }

  const now = new Date().toISOString();

  // Seed initial 13 photo categories
  const insertCat = db.prepare(
    'INSERT OR IGNORE INTO photo_categories (id, name, is_default) VALUES (?, ?, 1)'
  );
  for (const catName of INITIAL_PHOTO_CATEGORIES) {
    insertCat.run(uuidv4(), catName);
  }

  // Seed default app settings if absent
  const existingSettings = db.prepare('SELECT key FROM settings WHERE key = ?').get('app_settings');
  if (!existingSettings) {
    db.prepare('INSERT INTO settings (key, value_json) VALUES (?, ?)').run(
      'app_settings',
      JSON.stringify(DEFAULT_SETTINGS)
    );
  }

  // Seed editable DF360/CIADE default architecture diagram if none exists
  const diagramCount = db.prepare('SELECT COUNT(*) as c FROM diagrams').get() as { c: number };
  let defaultDiagramId: string | null = null;
  if (diagramCount.c === 0) {
    defaultDiagramId = 'diag-df360-ciade-modelo';
    db.prepare(
      `INSERT INTO diagrams (id, school_id, title, description, category, nodes_json, edges_json, created_at, updated_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      defaultDiagramId,
      'Modelo Editável – Arquitetura DF360 / CIADE',
      'Modelo visual personalizável representando o fluxo de integração. Confirmar arquitetura real por unidade escolar.',
      'Integração CIADE',
      JSON.stringify(DEFAULT_CIADE_DIAGRAM_NODES),
      JSON.stringify(DEFAULT_CIADE_DIAGRAM_EDGES),
      now,
      now
    );
  }

  // Seed CIADE Integration module record if absent
  const existingCiade = db.prepare('SELECT id FROM ciade_integration WHERE id = ?').get('default');
  if (!existingCiade) {
    db.prepare(
      `INSERT INTO ciade_integration (
        id, title, objective, project_description, participating_school_ids_json,
        infrastructure_used, communication_architecture, equipment_involved,
        cameras_available_count, connectivity_info, integration_procedures,
        tests_performed, results_obtained, photo_ids_json,
        technical_observations, pending_issues, final_considerations,
        architecture_confirmed, diagram_id, updated_at
      ) VALUES (?, ?, ?, ?, '[]', '', '', '', 0, '', '', '', '', '[]', '', '', '', 0, ?, ?)`
    ).run(
      'default',
      'INTEGRAÇÃO DO VIDEOMONITORAMENTO ESCOLAR AO CIADE – PROJETO DF360',
      'Documentar de forma técnica e verificável a integração dos sistemas de videomonitoramento das unidades escolares ao Centro Integrado de Operações da Polícia Militar do Distrito Federal – CIADE.',
      'Registro institucional do Projeto DF360 – Integração de Videomonitoramento Escolar ao CIADE. Preencha abaixo somente as informações e testes efetivamente confirmados pela equipe técnica.',
      defaultDiagramId,
      now
    );
  }
}
