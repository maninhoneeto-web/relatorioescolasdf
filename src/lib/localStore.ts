import { buildDefaultReportSections, DEFAULT_SETTINGS } from '../constants/templates';
import {
  AppSettings,
  DiagramItem,
  PhotoItem,
  Report,
  ReportVersion,
  School,
} from '../types';

const STORAGE_KEYS = {
  reports: 'relatorio360_local_reports',
  versions: 'relatorio360_local_versions',
  photosMeta: 'relatorio360_local_photos_meta',
  photoDataFallback: 'relatorio360_local_photos_data',
  settings: 'relatorio360_local_settings',
  schools: 'relatorio360_local_schools',
  diagrams: 'relatorio360_local_diagrams',
};

const IDB_NAME = 'relatorio360_media_db';
const IDB_STORE = 'photos';

function genId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota error
  }
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Erro ao abrir banco local'));
  });
}

async function putPhotoBlob(id: string, blob: Blob): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Erro ao salvar imagem localmente'));
    });
    db.close();
  } catch {
    // Fallback to localStorage dataUrl if IndexedDB is unavailable
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(blob);
    });
    const map = readJson<Record<string, string>>(STORAGE_KEYS.photoDataFallback, {});
    map[id] = dataUrl;
    writeJson(STORAGE_KEYS.photoDataFallback, map);
  }
}

async function getPhotoBlob(id: string): Promise<Blob> {
  try {
    const db = await openMediaDb();
    const result = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error || new Error('Erro ao ler imagem'));
    });
    db.close();
    if (result instanceof Blob) return result;
  } catch {
    // fall through to localStorage fallback
  }

  const map = readJson<Record<string, string>>(STORAGE_KEYS.photoDataFallback, {});
  const dataUrl = map[id];
  if (dataUrl) {
    const res = await fetch(dataUrl);
    return res.blob();
  }
  throw new Error('Imagem não encontrada no armazenamento local.');
}

async function deletePhotoBlob(id: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
  const map = readJson<Record<string, string>>(STORAGE_KEYS.photoDataFallback, {});
  if (id in map) {
    delete map[id];
    writeJson(STORAGE_KEYS.photoDataFallback, map);
  }
}

interface StoredReportVersion extends ReportVersion {
  snapshot?: {
    title: string;
    status: Report['status'];
    schoolIds: string[];
    cover: Report['cover'];
    formatting: Report['formatting'];
    sections: Report['sections'];
  };
}

function getAllVersions(): StoredReportVersion[] {
  return readJson<StoredReportVersion[]>(STORAGE_KEYS.versions, []);
}

function saveAllVersions(list: StoredReportVersion[]) {
  writeJson(STORAGE_KEYS.versions, list);
}

export const localStore = {
  settings: {
    get(): AppSettings {
      return { ...DEFAULT_SETTINGS, ...readJson<Partial<AppSettings>>(STORAGE_KEYS.settings, {}) };
    },
    update(payload: Partial<AppSettings>): AppSettings {
      const next = { ...localStore.settings.get(), ...payload };
      writeJson(STORAGE_KEYS.settings, next);
      return next;
    },
  },

  schools: {
    list(): School[] {
      return readJson<School[]>(STORAGE_KEYS.schools, []);
    },
  },

  diagrams: {
    list(): DiagramItem[] {
      return readJson<DiagramItem[]>(STORAGE_KEYS.diagrams, []);
    },
  },

  photos: {
    list(params?: { schoolId?: string; category?: string }): PhotoItem[] {
      let list = readJson<PhotoItem[]>(STORAGE_KEYS.photosMeta, []);
      if (params?.schoolId) list = list.filter((p) => p.schoolId === params.schoolId);
      if (params?.category) list = list.filter((p) => p.category === params.category);
      return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async upload(formData: FormData): Promise<PhotoItem[]> {
      const files = formData.getAll('files').filter((v): v is File => v instanceof File);
      if (files.length === 0) {
        throw new Error('Nenhuma fotografia enviada.');
      }
      const schoolId = formData.get('schoolId') ? String(formData.get('schoolId')) : null;
      const reportId = formData.get('reportId') ? String(formData.get('reportId')) : null;
      const category = String(formData.get('category') || 'Registro fotográfico');
      const capturedDate = String(
        formData.get('capturedDate') || new Date().toISOString().slice(0, 10)
      );
      const location = String(formData.get('location') || '');
      const captionInput = String(formData.get('caption') || '');
      const technicalDescription = String(formData.get('technicalDescription') || '');

      const now = new Date().toISOString();
      const existing = readJson<PhotoItem[]>(STORAGE_KEYS.photosMeta, []);
      const created: PhotoItem[] = [];

      for (const file of files) {
        const id = genId();
        await putPhotoBlob(id, file);
        const baseTitle = file.name.replace(/\.[^/.]+$/, '') || 'Fotografia';
        const item: PhotoItem = {
          id,
          schoolId,
          reportId,
          category,
          title: baseTitle,
          caption: captionInput || baseTitle,
          technicalDescription,
          capturedDate,
          location,
          mimeType: file.type || 'image/jpeg',
          width: 0,
          height: 0,
          fileSize: file.size,
          createdAt: now,
        };
        created.push(item);
      }

      writeJson(STORAGE_KEYS.photosMeta, [...created, ...existing]);
      return created;
    },

    updateMeta(id: string, payload: Partial<PhotoItem>): PhotoItem {
      const existing = readJson<PhotoItem[]>(STORAGE_KEYS.photosMeta, []);
      const idx = existing.findIndex((p) => p.id === id);
      if (idx === -1) throw new Error('Fotografia não encontrada.');
      const updated = { ...existing[idx], ...payload };
      existing[idx] = updated;
      writeJson(STORAGE_KEYS.photosMeta, existing);
      return updated;
    },

    async delete(id: string): Promise<{ ok: boolean }> {
      const existing = readJson<PhotoItem[]>(STORAGE_KEYS.photosMeta, []);
      writeJson(
        STORAGE_KEYS.photosMeta,
        existing.filter((p) => p.id !== id)
      );
      await deletePhotoBlob(id);
      return { ok: true };
    },

    getBlob(id: string): Promise<Blob> {
      return getPhotoBlob(id);
    },
  },

  reports: {
    list(): Report[] {
      const list = readJson<Report[]>(STORAGE_KEYS.reports, []);
      return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },

    get(id: string): Report {
      const found = localStore.reports.list().find((r) => r.id === id);
      if (!found) throw new Error('Relatório não encontrado.');
      return found;
    },

    create(payload: Partial<Report>): Report {
      const appSettings = localStore.settings.get();
      const now = new Date().toISOString();
      const id = genId();
      const title = (payload.title || 'Laudo Técnico – Projeto DF360').trim();
      const report: Report = {
        id,
        title,
        type: payload.type || 'individual',
        status: payload.status || 'Em elaboração',
        schoolIds: Array.isArray(payload.schoolIds) ? payload.schoolIds : [],
        cover: payload.cover || {
          reportTitle: appSettings.reportName || 'RELATÓRIO 360 DF',
          projectName:
            appSettings.projectTitle ||
            'Projeto DF360 – Integração do Videomonitoramento Escolar ao CIADE',
          subtitle: title,
          region: appSettings.defaultRegion || 'Recanto das Emas – DF',
          executionPeriod: appSettings.executionPeriod || now.slice(0, 10),
          responsibleBody: appSettings.responsibleBody || '',
          technicalLead: appSettings.defaultTechnicalLead || '',
          emissionDate: now.slice(0, 10),
          coverTemplate: appSettings.coverTemplate || 'executivo',
        },
        formatting: payload.formatting || {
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
        },
        sections: Array.isArray(payload.sections)
          ? payload.sections
          : buildDefaultReportSections(),
        createdAt: now,
        updatedAt: now,
        createdBy: 'Responsável Técnico',
      };

      const existing = readJson<Report[]>(STORAGE_KEYS.reports, []);
      writeJson(STORAGE_KEYS.reports, [report, ...existing]);

      const versions = getAllVersions();
      versions.unshift({
        id: genId(),
        reportId: id,
        versionNumber: 1,
        summary: 'Versão inicial criada',
        createdAt: now,
        createdBy: 'Responsável Técnico',
        snapshot: {
          title: report.title,
          status: report.status,
          schoolIds: report.schoolIds,
          cover: report.cover,
          formatting: report.formatting,
          sections: report.sections,
        },
      });
      saveAllVersions(versions);

      return report;
    },

    update(
      id: string,
      payload: Partial<Report> & { createSnapshot?: boolean; snapshotSummary?: string }
    ): Report {
      const existing = readJson<Report[]>(STORAGE_KEYS.reports, []);
      const idx = existing.findIndex((r) => r.id === id);
      if (idx === -1) throw new Error('Relatório não encontrado.');
      const now = new Date().toISOString();
      const current = existing[idx];
      const updated: Report = {
        ...current,
        title: (payload.title ?? current.title).trim() || 'Laudo Técnico',
        type: payload.type ?? current.type,
        status: payload.status ?? current.status,
        schoolIds: payload.schoolIds ?? current.schoolIds,
        cover: payload.cover ?? current.cover,
        formatting: payload.formatting ?? current.formatting,
        sections: payload.sections ?? current.sections,
        updatedAt: now,
      };
      existing[idx] = updated;
      writeJson(STORAGE_KEYS.reports, existing);

      if (payload.createSnapshot) {
        const versions = getAllVersions();
        const maxV = versions
          .filter((v) => v.reportId === id)
          .reduce((m, v) => Math.max(m, v.versionNumber), 0);
        versions.unshift({
          id: genId(),
          reportId: id,
          versionNumber: maxV + 1,
          summary: payload.snapshotSummary || 'Alteração salva',
          createdAt: now,
          createdBy: 'Responsável Técnico',
          snapshot: {
            title: updated.title,
            status: updated.status,
            schoolIds: updated.schoolIds,
            cover: updated.cover,
            formatting: updated.formatting,
            sections: updated.sections,
          },
        });
        saveAllVersions(versions);
      }

      return updated;
    },

    duplicate(id: string): Report {
      const orig = localStore.reports.get(id);
      return localStore.reports.create({
        ...orig,
        title: `${orig.title} (Cópia)`,
        status: 'Em elaboração',
      });
    },

    delete(id: string): { ok: boolean } {
      const existing = readJson<Report[]>(STORAGE_KEYS.reports, []);
      writeJson(
        STORAGE_KEYS.reports,
        existing.filter((r) => r.id !== id)
      );
      saveAllVersions(getAllVersions().filter((v) => v.reportId !== id));
      return { ok: true };
    },

    versions(id: string): ReportVersion[] {
      return getAllVersions()
        .filter((v) => v.reportId === id)
        .map(({ snapshot: _snap, ...rest }) => rest)
        .sort((a, b) => b.versionNumber - a.versionNumber);
    },

    restoreVersion(reportId: string, versionId: string): Report {
      const ver = getAllVersions().find(
        (v) => v.id === versionId && v.reportId === reportId
      );
      if (!ver || !ver.snapshot) throw new Error('Versão não encontrada.');
      const snap = ver.snapshot;
      return localStore.reports.update(reportId, {
        title: snap.title,
        status: snap.status,
        schoolIds: snap.schoolIds,
        cover: snap.cover,
        formatting: snap.formatting,
        sections: snap.sections,
        createSnapshot: true,
        snapshotSummary: `Restaurado a partir da versão #${ver.versionNumber}`,
      });
    },
  },
};
