import React, { useState } from 'react';
import { Download, Eye, FileText, FolderOpen, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { api, fetchPrivateBlob } from '../lib/api';
import { AttachmentCategory, AttachmentItem, Report, School } from '../types';

interface AttachmentsModuleProps {
  attachments: AttachmentItem[];
  schools: School[];
  reports: Report[];
  onRefreshAll: () => Promise<void>;
}

const CATEGORIES: AttachmentCategory[] = [
  'PDF',
  'Documento Técnico',
  'Planilha',
  'Diagrama',
  'Fotografia',
  'Outro',
];

export const AttachmentsModule: React.FC<AttachmentsModuleProps> = ({
  attachments,
  schools,
  reports,
  onRefreshAll,
}) => {
  const [schoolId, setSchoolId] = useState<string>('');
  const [reportId, setReportId] = useState<string>('');
  const [category, setCategory] = useState<AttachmentCategory>('Documento Técnico');
  const [description, setDescription] = useState('');
  const [uploading, setUploading] = useState(false);

  const [filterSchool, setFilterSchool] = useState('');
  const [previewItem, setPreviewItem] = useState<{ item: AttachmentItem; url: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AttachmentItem | null>(null);

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const fd = new FormData();
      Array.from(files).forEach((f) => fd.append('files', f));
      if (schoolId) fd.append('schoolId', schoolId);
      if (reportId) fd.append('reportId', reportId);
      fd.append('category', category);
      fd.append('description', description);
      await api.attachments.upload(fd);
      setDescription('');
      await onRefreshAll();
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (item: AttachmentItem) => {
    const blob = await fetchPrivateBlob(api.attachments.contentUrl(item.id));
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handlePreview = async (item: AttachmentItem) => {
    const blob = await fetchPrivateBlob(api.attachments.contentUrl(item.id));
    const url = URL.createObjectURL(blob);
    setPreviewItem({ item, url });
  };

  const handleReplace = async (item: AttachmentItem, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    await api.attachments.update(item.id, fd);
    await onRefreshAll();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await api.attachments.delete(deleteTarget.id);
    setDeleteTarget(null);
    await onRefreshAll();
  };

  const filtered = attachments.filter((a) => (!filterSchool ? true : a.schoolId === filterSchool));

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-lg font-bold text-slate-900">Gerenciamento de Documentos e Anexos</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Anexe PDFs, planilhas, documentos técnicos e arquivos de apoio em armazenamento privado, organizados por escola e relatório.
        </p>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Vincular à escola</label>
            <select
              value={schoolId}
              onChange={(e) => setSchoolId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Geral do Projeto DF360</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Vincular ao relatório</label>
            <select
              value={reportId}
              onChange={(e) => setReportId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Sem vínculo direto</option>
              {reports.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Tipo de documento</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as AttachmentCategory)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Observação / Descrição</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Descrição breve..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <label className="mt-4 block border-2 border-dashed border-slate-300 hover:border-[#1D5FD6] rounded-xl p-5 text-center cursor-pointer bg-slate-50/70">
          <Upload className="w-6 h-6 text-[#1D5FD6] mx-auto mb-1.5" />
          <div className="text-xs font-semibold text-slate-800">
            {uploading
              ? 'Armazenando documentos...'
              : 'Clique para enviar PDFs, planilhas, documentos técnicos ou arquivos complementares'}
          </div>
          <input
            type="file"
            multiple
            className="hidden"
            onChange={(e) => handleUpload(e.target.files)}
          />
        </label>
      </div>

      {/* Filter & Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-semibold text-slate-900">
            Arquivos Armazenados ({filtered.length})
          </span>
          <select
            value={filterSchool}
            onChange={(e) => setFilterSchool(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Filtrar: todas as escolas</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <FolderOpen className="w-9 h-9 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">Nenhum anexo armazenado</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Documento</th>
                  <th className="py-2.5 px-4">Categoria</th>
                  <th className="py-2.5 px-4">Escola / Relatório</th>
                  <th className="py-2.5 px-4 text-right">Tamanho</th>
                  <th className="py-2.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((item) => {
                  const sName = schools.find((s) => s.id === item.schoolId)?.name || 'Geral';
                  const rTitle = reports.find((r) => r.id === item.reportId)?.title;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        {item.description && (
                          <div className="text-xs text-slate-500">{item.description}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">{item.category}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {sName}
                        {rTitle ? ` · ${rTitle}` : ''}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-right text-slate-600">
                        {(item.fileSize / 1024).toFixed(1)} KB
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2 text-xs">
                          {(item.mimeType.includes('pdf') || item.mimeType.startsWith('image/')) && (
                            <button
                              type="button"
                              onClick={() => handlePreview(item)}
                              className="text-[#1D5FD6] hover:underline inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Visualizar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDownload(item)}
                            className="text-slate-700 hover:underline inline-flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Baixar
                          </button>
                          <label className="text-slate-700 hover:underline cursor-pointer inline-flex items-center gap-1">
                            <RefreshCw className="w-3.5 h-3.5" />
                            Substituir
                            <input
                              type="file"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleReplace(item, f);
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="text-red-600 hover:underline inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Excluir
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Private Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900 truncate">
                {previewItem.item.name}
              </span>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewItem.url);
                  setPreviewItem(null);
                }}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 p-4 overflow-auto flex items-center justify-center">
              {previewItem.item.mimeType.startsWith('image/') ? (
                <img src={previewItem.url} alt={previewItem.item.name} className="max-h-full rounded" />
              ) : (
                <iframe
                  src={previewItem.url}
                  title={previewItem.item.name}
                  className="w-full h-full rounded border border-slate-300 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Excluir documento"
        description={`Tem certeza que deseja excluir "${deleteTarget?.name}" permanentemente?`}
        confirmLabel="Excluir"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
