import {
  AppSettings,
  AttachmentItem,
  AuthUser,
  CiadeIntegrationRecord,
  DashboardMetrics,
  DiagramItem,
  PhotoCategory,
  PhotoItem,
  Report,
  ReportVersion,
  School,
  TechnicalRecord,
  UserRole,
} from '../types';
import { localStore } from './localStore';

const SESSION_TOKEN_KEY = 'relatorio360_session_token';

function readStoredToken(): string | null {
  try {
    return window.sessionStorage.getItem(SESSION_TOKEN_KEY);
  } catch {
    return null;
  }
}

let authToken: string | null = typeof window !== 'undefined' ? readStoredToken() : null;

export function setAuthToken(token: string | null) {
  authToken = token;
  try {
    if (token) {
      window.sessionStorage.setItem(SESSION_TOKEN_KEY, token);
    } else {
      window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

export function getAuthToken(): string | null {
  if (!authToken && typeof window !== 'undefined') {
    authToken = readStoredToken();
  }
  return authToken;
}

let backendAvailabilityPromise: Promise<boolean> | null = null;

export async function isBackendAvailable(): Promise<boolean> {
  if (!backendAvailabilityPromise) {
    backendAvailabilityPromise = (async () => {
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (!res.ok) return false;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return false;
        const json = (await res.json()) as { ok?: boolean };
        return json?.ok === true;
      } catch {
        return false;
      }
    })();
  }
  return backendAvailabilityPromise;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    let errMsg = `Erro ${res.status}`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) errMsg = json.error;
    } catch {
      // fallback
    }
    throw new Error(errMsg);
  }
  return res.json() as Promise<T>;
}

export async function fetchPrivateBlob(url: string): Promise<Blob> {
  const match = url.match(/^\/api\/photos\/([^/?#]+)\/content/);
  const hasBackend = await isBackendAvailable();
  if (!hasBackend && match) {
    return localStore.photos.getBlob(match[1]);
  }
  const headers = new Headers();
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    if (match) {
      return localStore.photos.getBlob(match[1]);
    }
    throw new Error('Falha ao carregar recurso privado.');
  }
  return res.blob();
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Erro ao converter imagem.'));
    reader.readAsDataURL(blob);
  });
}

async function withFallback<T>(serverCall: () => Promise<T>, localCall: () => T | Promise<T>): Promise<T> {
  const hasBackend = await isBackendAvailable();
  if (!hasBackend) {
    return localCall();
  }
  return serverCall();
}

export const api = {
  auth: {
    status: () => apiFetch<{ initialized: boolean; envPasscodeConfigured: boolean }>('/api/auth/status'),
    bootstrap: (payload: { name: string; email: string; password: string }) =>
      apiFetch<{ user: AuthUser; token: string }>('/api/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    login: (payload: { email: string; password: string }) =>
      apiFetch<{ user: AuthUser; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
    me: () => apiFetch<{ user: AuthUser }>('/api/auth/me'),
  },
  users: {
    list: () => apiFetch<AuthUser[]>('/api/users'),
    create: (payload: { name: string; email: string; password: string; role: UserRole }) =>
      apiFetch<AuthUser>('/api/users', { method: 'POST', body: JSON.stringify(payload) }),
    delete: (id: string) => apiFetch<{ ok: boolean }>(`/api/users/${id}`, { method: 'DELETE' }),
  },
  dashboard: () => apiFetch<DashboardMetrics>('/api/dashboard'),
  schools: {
    list: () => withFallback(() => apiFetch<School[]>('/api/schools'), () => localStore.schools.list()),
    create: (payload: Partial<School>) =>
      apiFetch<School>('/api/schools', { method: 'POST', body: JSON.stringify(payload) }),
    update: (id: string, payload: Partial<School>) =>
      apiFetch<School>(`/api/schools/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
    delete: (id: string) => apiFetch<{ ok: boolean }>(`/api/schools/${id}`, { method: 'DELETE' }),
  },
  technical: {
    listBySchool: (schoolId: string) => apiFetch<TechnicalRecord[]>(`/api/schools/${schoolId}/technical`),
    updateActivity: (schoolId: string, activityKey: string, payload: Partial<TechnicalRecord>) =>
      apiFetch<TechnicalRecord>(`/api/schools/${schoolId}/technical/${activityKey}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    createActivity: (
      schoolId: string,
      payload: {
        title: string;
        description?: string;
        observations?: string;
        confirmed?: boolean;
        technicalLead?: string;
      }
    ) =>
      apiFetch<TechnicalRecord>(`/api/schools/${schoolId}/technical`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  },
  photoCategories: {
    list: () => apiFetch<PhotoCategory[]>('/api/photo-categories'),
    create: (name: string) =>
      apiFetch<PhotoCategory>('/api/photo-categories', { method: 'POST', body: JSON.stringify({ name }) }),
  },
  photos: {
    list: (params?: { schoolId?: string; category?: string }) => {
      const qs = new URLSearchParams();
      if (params?.schoolId) qs.set('schoolId', params.schoolId);
      if (params?.category) qs.set('category', params.category);
      const q = qs.toString();
      return withFallback(
        () => apiFetch<PhotoItem[]>(`/api/photos${q ? `?${q}` : ''}`),
        () => localStore.photos.list(params)
      );
    },
    upload: (formData: FormData) =>
      withFallback(
        () => apiFetch<PhotoItem[]>('/api/photos/upload', { method: 'POST', body: formData }),
        () => localStore.photos.upload(formData)
      ),
    updateMeta: (id: string, payload: Partial<PhotoItem>) =>
      withFallback(
        () => apiFetch<PhotoItem>(`/api/photos/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
        () => localStore.photos.updateMeta(id, payload)
      ),
    replaceImage: (id: string, formData: FormData) =>
      apiFetch<PhotoItem>(`/api/photos/${id}/image`, { method: 'PUT', body: formData }),
    delete: (id: string) =>
      withFallback(
        () => apiFetch<{ ok: boolean }>(`/api/photos/${id}`, { method: 'DELETE' }),
        () => localStore.photos.delete(id)
      ),
    contentUrl: (id: string) => `/api/photos/${id}/content`,
  },
  attachments: {
    list: (params?: { schoolId?: string; reportId?: string }) => {
      const qs = new URLSearchParams();
      if (params?.schoolId) qs.set('schoolId', params.schoolId);
      if (params?.reportId) qs.set('reportId', params.reportId);
      const q = qs.toString();
      return apiFetch<AttachmentItem[]>(`/api/attachments${q ? `?${q}` : ''}`);
    },
    upload: (formData: FormData) =>
      apiFetch<AttachmentItem[]>('/api/attachments/upload', { method: 'POST', body: formData }),
    update: (id: string, formData: FormData) =>
      apiFetch<AttachmentItem>(`/api/attachments/${id}`, { method: 'PUT', body: formData }),
    delete: (id: string) => apiFetch<{ ok: boolean }>(`/api/attachments/${id}`, { method: 'DELETE' }),
    contentUrl: (id: string) => `/api/attachments/${id}/content`,
  },
  diagrams: {
    list: () => withFallback(() => apiFetch<DiagramItem[]>('/api/diagrams'), () => localStore.diagrams.list()),
    create: (payload: Partial<DiagramItem>) =>
      apiFetch<DiagramItem>('/api/diagrams', { method: 'POST', body: JSON.stringify(payload) }),
    update: (id: string, payload: Partial<DiagramItem>) =>
      apiFetch<DiagramItem>(`/api/diagrams/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
    delete: (id: string) => apiFetch<{ ok: boolean }>(`/api/diagrams/${id}`, { method: 'DELETE' }),
  },
  ciade: {
    get: () => apiFetch<CiadeIntegrationRecord>('/api/ciade'),
    update: (payload: Partial<CiadeIntegrationRecord>) =>
      apiFetch<CiadeIntegrationRecord>('/api/ciade', { method: 'PUT', body: JSON.stringify(payload) }),
  },
  reports: {
    list: () => withFallback(() => apiFetch<Report[]>('/api/reports'), () => localStore.reports.list()),
    get: (id: string) => withFallback(() => apiFetch<Report>(`/api/reports/${id}`), () => localStore.reports.get(id)),
    create: (payload: Partial<Report>) =>
      withFallback(
        () => apiFetch<Report>('/api/reports', { method: 'POST', body: JSON.stringify(payload) }),
        () => localStore.reports.create(payload)
      ),
    update: (
      id: string,
      payload: Partial<Report> & { createSnapshot?: boolean; snapshotSummary?: string }
    ) =>
      withFallback(
        () => apiFetch<Report>(`/api/reports/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
        () => localStore.reports.update(id, payload)
      ),
    duplicate: (id: string) =>
      withFallback(
        () => apiFetch<Report>(`/api/reports/${id}/duplicate`, { method: 'POST' }),
        () => localStore.reports.duplicate(id)
      ),
    delete: (id: string) =>
      withFallback(
        () => apiFetch<{ ok: boolean }>(`/api/reports/${id}`, { method: 'DELETE' }),
        () => localStore.reports.delete(id)
      ),
    versions: (id: string) =>
      withFallback(() => apiFetch<ReportVersion[]>(`/api/reports/${id}/versions`), () => localStore.reports.versions(id)),
    restoreVersion: (reportId: string, versionId: string) =>
      withFallback(
        () => apiFetch<Report>(`/api/reports/${reportId}/versions/${versionId}/restore`, { method: 'POST' }),
        () => localStore.reports.restoreVersion(reportId, versionId)
      ),
  },
  settings: {
    get: () => withFallback(() => apiFetch<AppSettings>('/api/settings'), () => localStore.settings.get()),
    update: (payload: Partial<AppSettings>) =>
      withFallback(
        () => apiFetch<AppSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(payload) }),
        () => localStore.settings.update(payload)
      ),
  },
};
