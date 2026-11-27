import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Camera,
  Copy,
  Download,
  FileCheck,
  FilePlus2,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Plus,
  Printer,
  Redo2,
  Replace,
  Save,
  Table as TableIcon,
  Trash2,
  Underline,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { AuthImage } from '../components/AuthImage';
import { api, blobToDataUrl, fetchPrivateBlob } from '../lib/api';
import { generateInstitutionalPdf } from '../lib/pdfGenerator';
import {
  AppSettings,
  DiagramItem,
  PhotoItem,
  Report,
  ReportSection,
  ReportStatus,
  School,
} from '../types';

interface DocumentEditorModuleProps {
  reports: Report[];
  activeReportId: string | null;
  schools: School[];
  photos: PhotoItem[];
  diagrams: DiagramItem[];
  settings: AppSettings;
  onSelectReport: (id: string) => void;
  onRefreshAll: () => Promise<void>;
  onCreateNewReport: () => void;
}

function stripHydratedDataUrlsFromHtml(html: string): string {
  if (!html || !html.includes('data:image/')) return html;
  const div = document.createElement('div');
  div.innerHTML = html;
  div.querySelectorAll('img[data-photo-id]').forEach((img) => {
    const pid = img.getAttribute('data-photo-id');
    if (pid) {
      img.setAttribute('src', api.photos.contentUrl(pid));
    }
  });
  return div.innerHTML;
}

async function normalizeImageFileForUpload(file: File): Promise<File> {
  if (file.type === 'image/gif' || file.size < 350 * 1024) {
    return file;
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || 0;
        const h = img.naturalHeight || 0;
        if (!w || !h) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob) {
              resolve(file);
              return;
            }
            const base = file.name.replace(/\.[^/.]+$/, '') || 'foto';
            resolve(new File([blob], `${base}.jpg`, { type: 'image/jpeg' }));
          },
          'image/jpeg',
          0.86
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export const DocumentEditorModule: React.FC<DocumentEditorModuleProps> = ({
  reports,
  activeReportId,
  schools,
  photos,
  diagrams,
  settings,
  onSelectReport,
  onRefreshAll,
  onCreateNewReport,
}) => {
  const initialReport = reports.find((r) => r.id === activeReportId) || reports[0] || null;
  const [draft, setDraft] = useState<Report | null>(
    initialReport ? structuredClone(initialReport) : null
  );
  const [activeSectionId, setActiveSectionId] = useState<string>(
    initialReport?.sections[0]?.id || ''
  );
  const [leftTab, setLeftTab] = useState<'estrutura' | 'capa' | 'pagina'>('estrutura');

  // Auto-save & undo/redo state
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveErrorDetail, setSaveErrorDetail] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string>('');
  const [undoStack, setUndoStack] = useState<Report[]>([]);
  const [redoStack, setRedoStack] = useState<Report[]>([]);

  // Rich insertion & direct upload state
  const [showPhotoPicker, setShowPhotoPicker] = useState<'inline' | 'grid' | null>(null);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );
  const [showTableModal, setShowTableModal] = useState(false);
  const [tableRows, setTableRows] = useState(4);
  const [tableCols, setTableCols] = useState(3);
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [linkText, setLinkText] = useState('');
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [findTerm, setFindTerm] = useState('');
  const [replaceTerm, setReplaceTerm] = useState('');

  // Integrated PDF Preview & Download Modal
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [pdfPreview, setPdfPreview] = useState<{
    url: string;
    filename: string;
    pageCount: number;
    saveFile: () => void;
  } | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  const DRAFT_BACKUP_PREFIX = 'relatorio360_draft_backup_';

  const saveLocalDraftBackup = (reportToBackup: Report) => {
    try {
      window.localStorage.setItem(
        `${DRAFT_BACKUP_PREFIX}${reportToBackup.id}`,
        JSON.stringify({
          savedAt: new Date().toISOString(),
          report: {
            ...reportToBackup,
            sections: reportToBackup.sections.map((s) => ({
              ...s,
              contentHtml: stripHydratedDataUrlsFromHtml(s.contentHtml || ''),
            })),
          },
        })
      );
    } catch {
      // ignore storage quota errors
    }
  };

  const clearLocalDraftBackup = (reportId: string) => {
    try {
      window.localStorage.removeItem(`${DRAFT_BACKUP_PREFIX}${reportId}`);
    } catch {
      // ignore
    }
  };

  const editorRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const pendingDraftRef = useRef<Report | null>(null);
  const loadedReportIdRef = useRef<string | null>(null);

  useEffect(() => {
    const target = reports.find((r) => r.id === activeReportId) || reports[0] || null;
    if (target && target.id !== loadedReportIdRef.current) {
      loadedReportIdRef.current = target.id;
      let initialDraft = structuredClone(target);
      try {
        const rawBackup = window.localStorage.getItem(`${DRAFT_BACKUP_PREFIX}${target.id}`);
        if (rawBackup) {
          const parsed = JSON.parse(rawBackup) as { savedAt?: string; report?: Report };
          if (
            parsed?.report &&
            parsed.savedAt &&
            new Date(parsed.savedAt).getTime() > new Date(target.updatedAt).getTime()
          ) {
            initialDraft = parsed.report;
          }
        }
      } catch {
        // ignore invalid local backup
      }
      setDraft(initialDraft);
      setActiveSectionId(initialDraft.sections[0]?.id || '');
      setUndoStack([]);
      setRedoStack([]);
      setSaveState('idle');
      setSaveErrorDetail(null);
    } else if (!target) {
      loadedReportIdRef.current = null;
      setDraft(null);
    }
  }, [activeReportId, reports]);

  useEffect(() => {
    return () => {
      if (pdfPreview?.url) URL.revokeObjectURL(pdfPreview.url);
    };
  }, [pdfPreview?.url]);

  const activeSection =
    draft?.sections.find((s) => s.id === activeSectionId) || draft?.sections[0] || null;

  useEffect(() => {
    if (!editorRef.current || !activeSection) return;
    if (editorRef.current.innerHTML !== (activeSection.contentHtml || '')) {
      editorRef.current.innerHTML = activeSection.contentHtml || '';
    }
    const imgs = editorRef.current.querySelectorAll('img');
    imgs.forEach(async (imgEl) => {
      const src = imgEl.getAttribute('src') || '';
      const pid =
        imgEl.getAttribute('data-photo-id') ||
        src.match(/\/api\/photos\/([^/?#]+)\/content/)?.[1];
      if (!pid) return;
      if (!imgEl.getAttribute('data-photo-id')) {
        imgEl.setAttribute('data-photo-id', pid);
      }
      if (!src.startsWith('data:')) {
        try {
          const blob = await fetchPrivateBlob(api.photos.contentUrl(pid));
          const dataUrl = await blobToDataUrl(blob);
          imgEl.setAttribute('src', dataUrl);
        } catch {
          // ignore missing photo
        }
      }
    });
  }, [activeSectionId, draft?.id]);

  const sanitizeSectionsForApi = (sections: ReportSection[]): ReportSection[] =>
    sections.map((s) => ({
      ...s,
      contentHtml: stripHydratedDataUrlsFromHtml(s.contentHtml || ''),
    }));

  const scheduleAutoSave = useCallback((nextDraft: Report) => {
    saveLocalDraftBackup(nextDraft);
    pendingDraftRef.current = nextDraft;
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    setSaveState('saving');
    setSaveErrorDetail(null);
    autoSaveTimerRef.current = window.setTimeout(async () => {
      const toSave = pendingDraftRef.current;
      if (!toSave) return;
      try {
        await api.reports.update(toSave.id, {
          title: toSave.title,
          status: toSave.status,
          schoolIds: toSave.schoolIds,
          cover: toSave.cover,
          formatting: toSave.formatting,
          sections: sanitizeSectionsForApi(toSave.sections),
        });
        pendingDraftRef.current = null;
        clearLocalDraftBackup(toSave.id);
        setSaveState('saved');
        setSaveErrorDetail(null);
        setLastSavedAt(new Date().toLocaleTimeString('pt-BR'));
      } catch (err) {
        setSaveState('error');
        setSaveErrorDetail(
          err instanceof Error ? err.message : 'Falha de conexão ao salvar alterações.'
        );
      }
    }, 700);
  }, []);

  useEffect(() => {
    const flushPendingSave = () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      const pending = pendingDraftRef.current;
      if (!pending) return;
      saveLocalDraftBackup(pending);
      void api.reports
        .update(pending.id, {
          title: pending.title,
          status: pending.status,
          schoolIds: pending.schoolIds,
          cover: pending.cover,
          formatting: pending.formatting,
          sections: sanitizeSectionsForApi(pending.sections),
        })
        .then(() => {
          pendingDraftRef.current = null;
          clearLocalDraftBackup(pending.id);
        })
        .catch(() => {
          // kept safely in localStorage backup
        });
    };

    window.addEventListener('pagehide', flushPendingSave);
    return () => {
      window.removeEventListener('pagehide', flushPendingSave);
      flushPendingSave();
    };
  }, []);

  const commitDraftChange = useCallback(
    (updater: (prev: Report) => Report, pushHistory = true) => {
      setDraft((prev) => {
        if (!prev) return prev;
        if (pushHistory) {
          setUndoStack((u) => [...u.slice(-24), structuredClone(prev)]);
          setRedoStack([]);
        }
        const next = updater(structuredClone(prev));
        scheduleAutoSave(next);
        return next;
      });
    },
    [scheduleAutoSave]
  );

  const handleUndo = () => {
    if (undoStack.length === 0 || !draft) return;
    const previous = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, structuredClone(draft)]);
    setUndoStack((u) => u.slice(0, -1));
    setDraft(previous);
    scheduleAutoSave(previous);
    if (editorRef.current) {
      const sec = previous.sections.find((s) => s.id === activeSectionId) || previous.sections[0];
      if (sec) editorRef.current.innerHTML = sec.contentHtml || '';
    }
  };

  const handleRedo = () => {
    if (redoStack.length === 0 || !draft) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, structuredClone(draft)]);
    setRedoStack((r) => r.slice(0, -1));
    setDraft(next);
    scheduleAutoSave(next);
    if (editorRef.current) {
      const sec = next.sections.find((s) => s.id === activeSectionId) || next.sections[0];
      if (sec) editorRef.current.innerHTML = sec.contentHtml || '';
    }
  };

  const handleManualSnapshot = async () => {
    if (!draft) return;
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    const cleanSections =
      editorRef.current && activeSection
        ? sanitizeSectionsForApi(
            draft.sections.map((s) =>
              s.id === activeSection.id
                ? { ...s, contentHtml: stripHydratedDataUrlsFromHtml(editorRef.current!.innerHTML) }
                : s
            )
          )
        : sanitizeSectionsForApi(draft.sections);

    setSaveState('saving');
    setSaveErrorDetail(null);
    try {
      await api.reports.update(draft.id, {
        title: draft.title,
        status: draft.status,
        schoolIds: draft.schoolIds,
        cover: draft.cover,
        formatting: draft.formatting,
        sections: cleanSections,
        createSnapshot: true,
        snapshotSummary: `Versão salva (${new Date().toLocaleTimeString('pt-BR')})`,
      });
      await onRefreshAll();
      setSaveState('saved');
      setSaveErrorDetail(null);
      setLastSavedAt(new Date().toLocaleTimeString('pt-BR'));
    } catch (err) {
      setSaveState('error');
      setSaveErrorDetail(
        err instanceof Error ? err.message : 'Falha de conexão ao salvar versão.'
      );
    }
  };

  const handleGenerateAndPreviewPdf = async (downloadDirectly = false) => {
    if (!draft) return;
    setPdfError(null);
    setPdfNotice(null);
    setGeneratingPdf(true);
    try {
      // Capture latest live editor HTML right before building the PDF
      const liveDraft: Report =
        editorRef.current && activeSection
          ? {
              ...draft,
              sections: draft.sections.map((s) =>
                s.id === activeSection.id
                  ? {
                      ...s,
                      contentHtml: stripHydratedDataUrlsFromHtml(editorRef.current!.innerHTML),
                    }
                  : s
              ),
            }
          : draft;

      // Try saving to backend first, but never block PDF generation if a transient save error occurs
      try {
        await api.reports.update(liveDraft.id, {
          title: liveDraft.title,
          status: liveDraft.status,
          schoolIds: liveDraft.schoolIds,
          cover: liveDraft.cover,
          formatting: liveDraft.formatting,
          sections: sanitizeSectionsForApi(liveDraft.sections),
        });
        setSaveState('saved');
        setSaveErrorDetail(null);
        setLastSavedAt(new Date().toLocaleTimeString('pt-BR'));
      } catch (saveErr) {
        setSaveState('error');
        setSaveErrorDetail(
          saveErr instanceof Error ? saveErr.message : 'Falha ao sincronizar com o servidor.'
        );
      }

      const res = await generateInstitutionalPdf({
        mode: 'completo',
        report: liveDraft,
        schools,
        selectedSchoolIds: liveDraft.schoolIds,
        photos,
        diagrams,
        attachments: [],
        selectedAttachmentIds: [],
        technicalBySchool: {},
        settings,
      });

      if (pdfPreview?.url) URL.revokeObjectURL(pdfPreview.url);
      const url = URL.createObjectURL(res.blob);
      if (downloadDirectly) {
        res.saveFile();
        setPdfNotice(`Arquivo "${res.filename}" (${res.pageCount} páginas) gerado e enviado para download.`);
      }
      setPdfPreview({
        url,
        filename: res.filename,
        pageCount: res.pageCount,
        saveFile: res.saveFile,
      });
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Erro ao gerar PDF.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const saveEditorSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !editorRef.current) return;
    const range = sel.getRangeAt(0);
    if (editorRef.current.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const syncEditorHtmlToDraft = () => {
    if (!editorRef.current || !activeSection) return;
    const cleanHtml = stripHydratedDataUrlsFromHtml(editorRef.current.innerHTML);
    commitDraftChange((d) => ({
      ...d,
      sections: d.sections.map((s) =>
        s.id === activeSection.id ? { ...s, contentHtml: cleanHtml } : s
      ),
    }));
  };

  const insertHtmlAtCursor = (html: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();

    const sel = window.getSelection();
    if (sel && savedRangeRef.current && editor.contains(savedRangeRef.current.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }

    let inserted = false;
    if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      inserted = document.execCommand('insertHTML', false, html);
    }

    if (!inserted) {
      const temp = document.createElement('div');
      temp.innerHTML = html;
      const frag = document.createDocumentFragment();
      let lastNode: Node | null = null;
      while (temp.firstChild) {
        lastNode = temp.firstChild;
        frag.appendChild(lastNode);
      }
      editor.appendChild(frag);
      if (sel && lastNode) {
        const range = document.createRange();
        range.setStartAfter(lastNode);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        savedRangeRef.current = range.cloneRange();
      }
    } else {
      saveEditorSelection();
    }

    syncEditorHtmlToDraft();
  };

  const execCmd = (command: string, value?: string) => {
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (
      sel &&
      savedRangeRef.current &&
      editorRef.current?.contains(savedRangeRef.current.commonAncestorContainer)
    ) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
    document.execCommand(command, false, value);
    saveEditorSelection();
    syncEditorHtmlToDraft();
  };

  const handleInsertTable = () => {
    const rCount = Math.max(1, Math.min(20, tableRows));
    const cCount = Math.max(1, Math.min(10, tableCols));
    let html = '<table><thead><tr>';
    for (let c = 0; c < cCount; c++) html += `<th>Coluna ${c + 1}</th>`;
    html += '</tr></thead><tbody>';
    for (let r = 1; r < rCount; r++) {
      html += '<tr>';
      for (let c = 0; c < cCount; c++) html += '<td>Informação</td>';
      html += '</tr>';
    }
    html += '</tbody></table><p></p>';
    insertHtmlAtCursor(html);
    setShowTableModal(false);
  };

  const handleInsertLink = () => {
    const cleanUrl = linkUrl.trim();
    if (!/^https?:\/\//i.test(cleanUrl)) return;
    const label = (linkText.trim() || cleanUrl)
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const safeHref = cleanUrl.replace(/"/g, '&quot;');
    insertHtmlAtCursor(
      `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${label}</a>`
    );
    setShowLinkModal(false);
    setLinkUrl('https://');
    setLinkText('');
  };

  const handleInsertInlinePhoto = async (photo: PhotoItem) => {
    try {
      const blob = await fetchPrivateBlob(api.photos.contentUrl(photo.id));
      const dataUrl = await blobToDataUrl(blob);
      const safeCap = (photo.caption || photo.title || 'Fotografia')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const html = `<figure style="margin:12px 0;text-align:center;"><img src="${dataUrl}" data-photo-id="${photo.id}" alt="${safeCap}" style="max-width:100%;max-height:340px;border-radius:6px;border:1px solid #cbd5e1;display:inline-block;" /><figcaption style="font-size:12px;color:#475569;margin-top:4px;">${safeCap}</figcaption></figure><p><br></p>`;
      insertHtmlAtCursor(html);
      setShowPhotoPicker(null);
    } catch (err) {
      setUploadNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível carregar a imagem.',
      });
    }
  };

  const handleDirectUploadPhotos = async (
    filesInput: FileList | File[] | null,
    target: 'grid' | 'inline'
  ) => {
    const rawFiles = filesInput ? Array.from(filesInput) : [];
    if (rawFiles.length === 0 || !draft) return;
    setUploadingPhotos(true);
    setUploadNotice(null);
    try {
      const prepared = await Promise.all(rawFiles.map(normalizeImageFileForUpload));
      const fd = new FormData();
      prepared.forEach((f) => fd.append('files', f));
      fd.append('reportId', draft.id);
      if (draft.schoolIds[0]) fd.append('schoolId', draft.schoolIds[0]);
      fd.append('category', 'Registro fotográfico');
      fd.append('capturedDate', new Date().toISOString().slice(0, 10));
      const uploaded = await api.photos.upload(fd);
      await onRefreshAll();

      if (target === 'grid' && activeSection) {
        commitDraftChange((d) => ({
          ...d,
          sections: d.sections.map((s) => {
            if (s.id !== activeSection.id) return s;
            const existing = s.photoEntries || [];
            const added = uploaded.map((p) => ({
              photoId: p.id,
              caption: p.caption || p.title || 'Registro fotográfico',
            }));
            return { ...s, photoEntries: [...existing, ...added] };
          }),
        }));
      } else if (target === 'inline') {
        for (const p of uploaded) {
          await handleInsertInlinePhoto(p);
        }
      }
      setUploadNotice({
        type: 'success',
        text: `${uploaded.length} fotografia(s) inserida(s) no laudo.`,
      });
    } catch (err) {
      setUploadNotice({
        type: 'error',
        text:
          err instanceof Error
            ? `Erro ao enviar imagem: ${err.message}`
            : 'Falha ao enviar fotografia.',
      });
    } finally {
      setUploadingPhotos(false);
    }
  };

  const handleEditorPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageFiles = items
      .filter((item) => item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));

    if (imageFiles.length > 0) {
      e.preventDefault();
      saveEditorSelection();
      void handleDirectUploadPhotos(imageFiles, 'inline');
    }
  };

  const handleAddPhotoToGrid = (photo: PhotoItem) => {
    if (!activeSection) return;
    commitDraftChange((d) => ({
      ...d,
      sections: d.sections.map((s) => {
        if (s.id !== activeSection.id) return s;
        const entries = [...(s.photoEntries || [])];
        if (!entries.some((e) => e.photoId === photo.id)) {
          entries.push({ photoId: photo.id, caption: photo.caption || photo.title });
        }
        return { ...s, photoEntries: entries };
      }),
    }));
  };

  const handleAddSection = (layoutType: ReportSection['layoutType']) => {
    if (!draft) return;
    const id = `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newSec: ReportSection = {
      id,
      title:
        layoutType === 'photo_grid'
          ? 'REGISTRO FOTOGRÁFICO COMPLEMENTAR'
          : `${draft.sections.length + 1}. NOVA SEÇÃO TÉCNICA`,
      contentHtml:
        layoutType === 'text'
          ? '<p>Descreva aqui as informações técnicas desta seção...</p>'
          : '<p>Evidências fotográficas complementares com legendas.</p>',
      pageBreakBefore: layoutType === 'photo_grid',
      layoutType,
      photoLayout: layoutType === 'photo_grid' ? '2' : undefined,
      photoEntries: layoutType === 'photo_grid' ? [] : undefined,
    };
    commitDraftChange((d) => ({ ...d, sections: [...d.sections, newSec] }));
    setActiveSectionId(id);
  };

  const handleMoveSection = (index: number, dir: -1 | 1) => {
    if (!draft) return;
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= draft.sections.length) return;
    commitDraftChange((d) => {
      const next = [...d.sections];
      const [item] = next.splice(index, 1);
      next.splice(targetIdx, 0, item);
      return { ...d, sections: next };
    });
  };

  const handleDuplicateSection = (index: number) => {
    if (!draft) return;
    const orig = draft.sections[index];
    const copy: ReportSection = {
      ...structuredClone(orig),
      id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `${orig.title} (Cópia)`,
    };
    commitDraftChange((d) => {
      const next = [...d.sections];
      next.splice(index + 1, 0, copy);
      return { ...d, sections: next };
    });
    setActiveSectionId(copy.id);
  };

  const handleDeleteSection = (id: string) => {
    if (!draft || draft.sections.length <= 1) return;
    const idx = draft.sections.findIndex((s) => s.id === id);
    const remaining = draft.sections.filter((s) => s.id !== id);
    commitDraftChange((d) => ({ ...d, sections: remaining }));
    if (activeSectionId === id) {
      setActiveSectionId(remaining[Math.max(0, idx - 1)]?.id || '');
    }
  };

  const handleFindAndReplaceAll = () => {
    if (!findTerm || !activeSection || !editorRef.current) return;
    const escaped = findTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'g');
    const nextHtml = editorRef.current.innerHTML.replace(regex, replaceTerm);
    editorRef.current.innerHTML = nextHtml;
    syncEditorHtmlToDraft();
  };

  if (!draft) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <FilePlus2 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-900">Nenhum laudo ou relatório aberto</h2>
        <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
          Crie um Laudo Técnico explicativo para registrar o que foi feito, os travamentos identificados e o que precisa ser resolvido para a integração ao CIADE.
        </p>
        <button
          type="button"
          onClick={onCreateNewReport}
          className="mt-4 px-5 py-2.5 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg"
        >
          Criar novo Laudo Técnico
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Editor Action Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <select
            value={draft.id}
            onChange={(e) => {
              loadedReportIdRef.current = null;
              onSelectReport(e.target.value);
            }}
            className="px-3 py-1.5 text-sm font-semibold text-slate-900 border border-slate-300 rounded-lg bg-slate-50 max-w-xs truncate"
          >
            {reports.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>

          <select
            value={draft.status}
            onChange={(e) =>
              commitDraftChange((d) => ({ ...d, status: e.target.value as ReportStatus }))
            }
            className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-700"
          >
            <option value="Em elaboração">Em elaboração</option>
            <option value="Em revisão">Em revisão</option>
            <option value="Concluído">Concluído</option>
          </select>

          <span
            className={`text-xs ${
              saveState === 'error'
                ? 'text-red-600 font-medium'
                : saveState === 'saved'
                ? 'text-emerald-700'
                : 'text-slate-500'
            }`}
            title={saveErrorDetail || undefined}
          >
            {saveState === 'saving'
              ? 'Salvando...'
              : saveState === 'saved'
              ? `Salvo às ${lastSavedAt}`
              : saveState === 'error'
              ? 'Pendente de sincronização'
              : 'Salvamento automático ativo'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Desfazer"
            className="p-2 text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Refazer"
            className="p-2 text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleManualSnapshot}
            className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Salvar versão
          </button>
          <button
            type="button"
            disabled={generatingPdf}
            onClick={() => handleGenerateAndPreviewPdf(false)}
            className="px-3.5 py-2 text-xs font-semibold text-[#1D5FD6] border border-blue-200 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Visualizar PDF
          </button>
          <button
            type="button"
            disabled={generatingPdf}
            onClick={() => handleGenerateAndPreviewPdf(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {generatingPdf ? 'Gerando PDF...' : 'Baixar PDF'}
          </button>
        </div>
      </div>

      {saveState === 'error' && saveErrorDetail && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex flex-wrap items-center justify-between gap-2">
          <span>
            Aviso ao sincronizar com o servidor ({saveErrorDetail}). Você pode continuar editando e baixar o PDF normalmente.
          </span>
          <button
            type="button"
            onClick={handleManualSnapshot}
            className="px-2.5 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 font-semibold rounded"
          >
            Tentar salvar novamente
          </button>
        </div>
      )}

      {uploadNotice && (
        <div
          className={`p-3 rounded-lg text-xs border flex items-center justify-between gap-2 ${
            uploadNotice.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}
        >
          <span>{uploadNotice.text}</span>
          <button
            type="button"
            onClick={() => setUploadNotice(null)}
            className="text-current opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {pdfNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center justify-between gap-2">
          <span>{pdfNotice}</span>
          <button
            type="button"
            onClick={() => setPdfNotice(null)}
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {pdfError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-2">
          <span>{pdfError}</span>
          <button
            type="button"
            onClick={() => setPdfError(null)}
            className="text-red-700 hover:text-red-900"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Organizer Panel */}
        <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50">
            {[
              { id: 'estrutura', label: 'Seções' },
              { id: 'capa', label: 'Capa/Escola' },
              { id: 'pagina', label: 'Página' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setLeftTab(t.id as typeof leftTab)}
                className={`py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                  leftTab === t.id
                    ? 'border-[#1D5FD6] text-[#1D5FD6] bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {leftTab === 'estrutura' && (
            <div className="p-3 space-y-3">
              <div className="space-y-1.5 max-h-[520px] overflow-y-auto pr-1">
                {draft.sections.map((sec, idx) => {
                  const isActive = sec.id === activeSection?.id;
                  return (
                    <div
                      key={sec.id}
                      className={`border rounded-lg p-2.5 transition-colors ${
                        isActive
                          ? 'border-[#1D5FD6] bg-blue-50/50'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveSectionId(sec.id)}
                        className="w-full text-left"
                      >
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {sec.title}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {sec.layoutType === 'photo_grid'
                            ? `Fotos (${sec.photoEntries?.length || 0})`
                            : 'Texto / Tabela'}{' '}
                          {sec.pageBreakBefore ? '· Nova página' : ''}
                        </div>
                      </button>

                      <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveSection(idx, -1)}
                            disabled={idx === 0}
                            title="Subir"
                            className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveSection(idx, 1)}
                            disabled={idx === draft.sections.length - 1}
                            title="Descer"
                            className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateSection(idx)}
                            title="Duplicar"
                            className="p-1 text-slate-500 hover:text-slate-900"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteSection(sec.id)}
                          disabled={draft.sections.length <= 1}
                          title="Excluir"
                          className="p-1 text-red-500 hover:text-red-700 disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-200 grid grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAddSection('text')}
                  className="w-full py-2 px-3 text-xs font-semibold text-[#1D5FD6] bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar seção de texto
                </button>
                <button
                  type="button"
                  onClick={() => handleAddSection('photo_grid')}
                  className="w-full py-1.5 px-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center justify-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Adicionar página de fotos
                </button>
              </div>
            </div>
          )}

          {leftTab === 'capa' && (
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Nome do arquivo / Laudo
                </label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => commitDraftChange((d) => ({ ...d, title: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Unidade Escolar / Local
                </label>
                <input
                  type="text"
                  value={draft.cover.schoolName || ''}
                  onChange={(e) =>
                    commitDraftChange((d) => ({
                      ...d,
                      cover: { ...d.cover, schoolName: e.target.value },
                    }))
                  }
                  placeholder="Ex.: CEF 101 – Recanto das Emas"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Situação da Integração CIADE
                </label>
                <input
                  type="text"
                  value={draft.cover.integrationStatus || ''}
                  onChange={(e) =>
                    commitDraftChange((d) => ({
                      ...d,
                      cover: { ...d.cover, integrationStatus: e.target.value },
                    }))
                  }
                  placeholder="Ex.: Com travamento / Pendente de adequação"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Subtítulo da capa
                </label>
                <input
                  type="text"
                  value={draft.cover.subtitle}
                  onChange={(e) =>
                    commitDraftChange((d) => ({
                      ...d,
                      cover: { ...d.cover, subtitle: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Região</label>
                <input
                  type="text"
                  value={draft.cover.region}
                  onChange={(e) =>
                    commitDraftChange((d) => ({
                      ...d,
                      cover: { ...d.cover, region: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Responsável técnico</label>
                <input
                  type="text"
                  value={draft.cover.technicalLead}
                  onChange={(e) =>
                    commitDraftChange((d) => ({
                      ...d,
                      cover: { ...d.cover, technicalLead: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Data de emissão</label>
                <input
                  type="date"
                  value={draft.cover.emissionDate}
                  onChange={(e) =>
                    commitDraftChange((d) => ({
                      ...d,
                      cover: { ...d.cover, emissionDate: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
            </div>
          )}

          {leftTab === 'pagina' && (
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Cabeçalho do PDF</label>
                <input
                  type="text"
                  value={draft.formatting.headerText}
                  onChange={(e) =>
                    commitDraftChange((d) => ({
                      ...d,
                      formatting: { ...d.formatting, headerText: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Rodapé do PDF</label>
                <input
                  type="text"
                  value={draft.formatting.footerText}
                  onChange={(e) =>
                    commitDraftChange((d) => ({
                      ...d,
                      formatting: { ...d.formatting, footerText: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Espaçamento</label>
                  <input
                    type="number"
                    step={0.1}
                    min={1}
                    max={2.5}
                    value={draft.formatting.lineSpacing}
                    onChange={(e) =>
                      commitDraftChange((d) => ({
                        ...d,
                        formatting: { ...d.formatting, lineSpacing: Number(e.target.value) },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Fonte (pt)</label>
                  <input
                    type="number"
                    min={9}
                    max={14}
                    value={draft.formatting.fontSizePt}
                    onChange={(e) =>
                      commitDraftChange((d) => ({
                        ...d,
                        formatting: { ...d.formatting, fontSizePt: Number(e.target.value) },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Formato</label>
                  <select
                    value={draft.formatting.pageFormat}
                    onChange={(e) =>
                      commitDraftChange((d) => ({
                        ...d,
                        formatting: {
                          ...d.formatting,
                          pageFormat: e.target.value as 'a4' | 'letter',
                        },
                      }))
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="a4">A4</option>
                    <option value="letter">Carta</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Orientação</label>
                  <select
                    value={draft.formatting.pageOrientation}
                    onChange={(e) =>
                      commitDraftChange((d) => ({
                        ...d,
                        formatting: {
                          ...d.formatting,
                          pageOrientation: e.target.value as 'portrait' | 'landscape',
                        },
                      }))
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="portrait">Retrato</option>
                    <option value="landscape">Paisagem</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* Main Document Workspace */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-3">
          {activeSection && (
            <>
              {/* Formatting Toolbar */}
              <div className="bg-white border border-slate-200 rounded-xl p-2.5 flex flex-wrap items-center gap-1.5">
                <select
                  onChange={(e) => {
                    if (e.target.value) execCmd('formatBlock', e.target.value);
                    e.target.value = '';
                  }}
                  defaultValue=""
                  className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-slate-50 text-slate-700"
                >
                  <option value="" disabled>
                    Estilo
                  </option>
                  <option value="P">Parágrafo</option>
                  <option value="H1">Título 1</option>
                  <option value="H2">Subtítulo 2</option>
                  <option value="H3">Seção 3</option>
                </select>

                <label className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-slate-200 rounded-md bg-slate-50 cursor-pointer">
                  <span>Cor</span>
                  <input
                    type="color"
                    defaultValue="#0F172A"
                    onChange={(e) => execCmd('foreColor', e.target.value)}
                    className="w-4 h-4 border-0 p-0 bg-transparent cursor-pointer"
                  />
                </label>

                <div className="h-5 w-px bg-slate-200 mx-0.5" />

                <button type="button" onClick={() => execCmd('bold')} title="Negrito" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
                  <Bold className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => execCmd('italic')} title="Itálico" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
                  <Italic className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => execCmd('underline')} title="Sublinhado" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
                  <Underline className="w-4 h-4" />
                </button>

                <div className="h-5 w-px bg-slate-200 mx-0.5" />

                <button type="button" onClick={() => execCmd('insertUnorderedList')} title="Marcadores" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
                  <List className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => execCmd('insertOrderedList')} title="Numerada" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
                  <ListOrdered className="w-4 h-4" />
                </button>

                <div className="h-5 w-px bg-slate-200 mx-0.5" />

                <button type="button" onClick={() => execCmd('justifyLeft')} title="Esquerda" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
                  <AlignLeft className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => execCmd('justifyCenter')} title="Centro" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
                  <AlignCenter className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => execCmd('justifyRight')} title="Direita" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
                  <AlignRight className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => execCmd('justifyFull')} title="Justificar" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
                  <AlignJustify className="w-4 h-4" />
                </button>

                <div className="h-5 w-px bg-slate-200 mx-0.5" />

                <button
                  type="button"
                  onClick={() => setShowTableModal(true)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded inline-flex items-center gap-1"
                >
                  <TableIcon className="w-3.5 h-3.5" />
                  Tabela
                </button>
                <label className="px-2.5 py-1 text-xs font-medium text-[#1D5FD6] bg-blue-50 hover:bg-blue-100 rounded inline-flex items-center gap-1 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingPhotos ? 'Enviando...' : 'Subir foto no texto'}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      void handleDirectUploadPhotos(e.target.files, 'inline');
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setShowPhotoPicker('inline')}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded inline-flex items-center gap-1"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  Banco de fotos
                </button>
                <button
                  type="button"
                  onClick={() => setShowLinkModal(true)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded inline-flex items-center gap-1"
                >
                  <LinkIcon className="w-3.5 h-3.5" />
                  Link
                </button>
                <button
                  type="button"
                  onClick={() => setShowFindReplace((v) => !v)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded inline-flex items-center gap-1"
                >
                  <Replace className="w-3.5 h-3.5" />
                  Substituir
                </button>
              </div>

              {showFindReplace && (
                <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="text"
                    value={findTerm}
                    onChange={(e) => setFindTerm(e.target.value)}
                    placeholder="Localizar texto..."
                    className="px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                  <input
                    type="text"
                    value={replaceTerm}
                    onChange={(e) => setReplaceTerm(e.target.value)}
                    placeholder="Substituir por..."
                    className="px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                  <button
                    type="button"
                    onClick={handleFindAndReplaceAll}
                    className="px-3 py-1.5 bg-[#1D5FD6] text-white font-semibold rounded-md"
                  >
                    Substituir nesta seção
                  </button>
                </div>
              )}

              {/* Simulated Paper Sheet */}
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                <div className="px-8 py-3 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500">
                  <span>{draft.formatting.headerText}</span>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600">
                    <input
                      type="checkbox"
                      checked={activeSection.pageBreakBefore}
                      onChange={(e) =>
                        commitDraftChange((d) => ({
                          ...d,
                          sections: d.sections.map((s) =>
                            s.id === activeSection.id
                              ? { ...s, pageBreakBefore: e.target.checked }
                              : s
                          ),
                        }))
                      }
                    />
                    <span>Iniciar em nova página no PDF</span>
                  </label>
                </div>

                {/* Editable Section Title */}
                <div className="px-8 pt-6 pb-3 border-b border-slate-100">
                  <input
                    type="text"
                    value={activeSection.title}
                    onChange={(e) =>
                      commitDraftChange((d) => ({
                        ...d,
                        sections: d.sections.map((s) =>
                          s.id === activeSection.id ? { ...s, title: e.target.value } : s
                        ),
                      }))
                    }
                    className="w-full text-xl font-bold text-[#0B1E36] focus:outline-none border-b border-transparent focus:border-[#1D5FD6] pb-1"
                  />
                </div>

                {/* Rich Editable Content Area */}
                <div
                  ref={editorRef}
                  contentEditable
                  suppressContentEditableWarning
                  onInput={syncEditorHtmlToDraft}
                  onKeyUp={saveEditorSelection}
                  onMouseUp={saveEditorSelection}
                  onBlur={saveEditorSelection}
                  onPaste={handleEditorPaste}
                  style={{
                    lineHeight: draft.formatting.lineSpacing || 1.5,
                    fontSize: `${draft.formatting.fontSizePt || 11}pt`,
                  }}
                  className="doc-editor-prose px-8 py-6 min-h-[300px] focus:outline-none text-slate-800"
                />

                {/* Integrated Photo Upload & Grid inside Photo Section */}
                {activeSection.layoutType === 'photo_grid' && (
                  <div className="px-8 pb-6 pt-5 border-t border-slate-200 bg-slate-50/60 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900">
                          Fotografias do Laudo e Legendas
                        </h4>
                        <p className="text-xs text-slate-500">
                          Envie as fotografias diretamente do seu computador ou celular e edite a legenda de cada uma.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={activeSection.photoLayout || '2'}
                          onChange={(e) =>
                            commitDraftChange((d) => ({
                              ...d,
                              sections: d.sections.map((s) =>
                                s.id === activeSection.id
                                  ? {
                                      ...s,
                                      photoLayout: e.target.value as ReportSection['photoLayout'],
                                    }
                                  : s
                              ),
                            }))
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="1">1 foto por página</option>
                          <option value="2">2 fotos por página</option>
                          <option value="3">3 fotos por página</option>
                          <option value="4">4 fotos por página</option>
                        </select>

                        <label className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg cursor-pointer inline-flex items-center gap-1.5">
                          <Upload className="w-3.5 h-3.5" />
                          {uploadingPhotos ? 'Enviando...' : 'Enviar fotografias'}
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            className="hidden"
                            onChange={(e) => {
                              void handleDirectUploadPhotos(e.target.files, 'grid');
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    {(activeSection.photoEntries || []).length === 0 ? (
                      <label className="block p-6 text-center border-2 border-dashed border-slate-300 hover:border-[#1D5FD6] rounded-xl text-xs text-slate-500 cursor-pointer bg-white">
                        <Camera className="w-6 h-6 text-slate-400 mx-auto mb-1.5" />
                        Clique aqui para selecionar uma ou várias fotografias para este laudo.
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            void handleDirectUploadPhotos(e.target.files, 'grid');
                            e.target.value = '';
                          }}
                        />
                      </label>
                    ) : (
                      <div
                        className={`grid gap-4 ${
                          activeSection.photoLayout === '1'
                            ? 'grid-cols-1'
                            : activeSection.photoLayout === '3'
                            ? 'grid-cols-1 sm:grid-cols-3'
                            : 'grid-cols-1 sm:grid-cols-2'
                        }`}
                      >
                        {(activeSection.photoEntries || []).map((entry, eIdx) => (
                          <div
                            key={entry.photoId}
                            className="bg-white border border-slate-200 rounded-lg overflow-hidden"
                          >
                            <div className="aspect-[4/3] bg-slate-100">
                              <AuthImage photoId={entry.photoId} alt={entry.caption} />
                            </div>
                            <div className="p-3 space-y-2">
                              <input
                                type="text"
                                value={entry.caption}
                                onChange={(e) =>
                                  commitDraftChange((d) => ({
                                    ...d,
                                    sections: d.sections.map((s) => {
                                      if (s.id !== activeSection.id) return s;
                                      const nextEntries = [...(s.photoEntries || [])];
                                      nextEntries[eIdx] = {
                                        ...nextEntries[eIdx],
                                        caption: e.target.value,
                                      };
                                      return { ...s, photoEntries: nextEntries };
                                    }),
                                  }))
                                }
                                placeholder="Digite a legenda explicativa desta foto..."
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                              />
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  onClick={() =>
                                    commitDraftChange((d) => ({
                                      ...d,
                                      sections: d.sections.map((s) =>
                                        s.id === activeSection.id
                                          ? {
                                              ...s,
                                              photoEntries: (s.photoEntries || []).filter(
                                                (x) => x.photoId !== entry.photoId
                                              ),
                                            }
                                          : s
                                      ),
                                    }))
                                  }
                                  className="text-[11px] text-red-600 hover:underline"
                                >
                                  Remover foto
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="px-8 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500">
                  <span>{draft.formatting.footerText}</span>
                  <span>Formato {draft.formatting.pageFormat.toUpperCase()}</span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Integrated PDF Preview Modal */}
      {pdfPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-5xl w-full h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <FileCheck className="w-4 h-4 text-emerald-600" />
                <span>
                  PDF pronto: {pdfPreview.filename} · {pdfPreview.pageCount} página(s)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPdfPreview(null)}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 bg-white rounded-lg hover:bg-slate-50"
                >
                  Voltar e corrigir texto
                </button>
                <button
                  type="button"
                  onClick={() => {
                    pdfPreview.saveFile();
                    setPdfNotice(`Arquivo "${pdfPreview.filename}" baixado.`);
                  }}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Baixar PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPdfPreview(null)}
                  className="p-1.5 text-slate-500 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="px-5 py-2 bg-blue-50 border-b border-blue-100 text-[11px] text-blue-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                Caso a visualização abaixo não apareça no navegador, clique no botão azul <strong>Baixar PDF</strong> acima para salvar o arquivo no seu computador.
              </span>
              <a
                href={pdfPreview.url}
                download={pdfPreview.filename}
                className="font-semibold underline hover:text-blue-700"
              >
                Link alternativo de download
              </a>
            </div>
            <object
              data={pdfPreview.url}
              type="application/pdf"
              className="w-full flex-1 bg-slate-100"
            >
              <iframe
                src={pdfPreview.url}
                title="Pré-visualização do Laudo em PDF"
                className="w-full h-full bg-slate-100"
              />
            </object>
          </div>
        </div>
      )}

      {/* Insert Table Modal */}
      {showTableModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-5 shadow-xl space-y-4">
            <h4 className="text-sm font-bold text-slate-900">Inserir Tabela no Laudo</h4>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Linhas</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={tableRows}
                  onChange={(e) => setTableRows(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Colunas</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={tableCols}
                  onChange={(e) => setTableCols(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTableModal(false)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleInsertTable}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-[#1D5FD6] rounded-lg"
              >
                Inserir tabela
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Insert Link Modal */}
      {showLinkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-5 shadow-xl space-y-4">
            <h4 className="text-sm font-bold text-slate-900">Inserir Link</h4>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Texto de exibição</label>
                <input
                  type="text"
                  value={linkText}
                  onChange={(e) => setLinkText(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">URL (https://...)</label>
                <input
                  type="url"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLinkModal(false)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleInsertLink}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-[#1D5FD6] rounded-lg"
              >
                Inserir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Saved Photos Picker Modal */}
      {showPhotoPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold text-slate-900">
                Fotos Armazenadas no Banco Privado
              </h4>
              <button
                type="button"
                onClick={() => setShowPhotoPicker(null)}
                className="text-xs text-slate-600 hover:text-slate-900"
              >
                Fechar
              </button>
            </div>

            <div className="max-h-96 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-3">
              {photos.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    showPhotoPicker === 'inline'
                      ? handleInsertInlinePhoto(p)
                      : handleAddPhotoToGrid(p)
                  }
                  className="text-left border border-slate-200 hover:border-[#1D5FD6] rounded-lg overflow-hidden bg-slate-50"
                >
                  <div className="aspect-[4/3]">
                    <AuthImage photoId={p.id} alt={p.caption || p.title} />
                  </div>
                  <div className="p-2">
                    <div className="text-xs font-medium text-slate-900 truncate">
                      {p.caption || p.title}
                    </div>
                  </div>
                </button>
              ))}
              {photos.length === 0 && (
                <p className="col-span-full text-xs text-slate-500 py-8 text-center">
                  Nenhuma foto enviada ainda. Use "Subir foto no texto" ou "Enviar fotografias".
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
