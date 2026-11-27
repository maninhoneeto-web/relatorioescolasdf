import React, { useEffect, useState } from 'react';
import {
  Copy,
  Download,
  FilePlus2,
  FileText,
  History,
  PenTool,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { api } from '../lib/api';
import { generateInstitutionalPdf } from '../lib/pdfGenerator';
import {
  AppSettings,
  PhotoItem,
  Report,
  ReportStatus,
  ReportVersion,
} from '../types';

interface ReportsModuleProps {
  reports: Report[];
  photos: PhotoItem[];
  settings: AppSettings;
  openCreateModalInitially?: boolean;
  onClearCreateModalFlag?: () => void;
  onRefreshAll: () => Promise<void>;
  onOpenEditor: (reportId: string) => void;
}

export const ReportsModule: React.FC<ReportsModuleProps> = ({
  reports,
  photos,
  settings,
  openCreateModalInitially,
  onClearCreateModalFlag,
  onRefreshAll,
  onOpenEditor,
}) => {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'Todos' | ReportStatus>('Todos');
  const [showCreate, setShowCreate] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [region, setRegion] = useState(settings.defaultRegion || 'Recanto das Emas – DF');
  const [integrationStatus, setIntegrationStatus] = useState('Com travamento / Pendente de adequação');
  const [technicalLead, setTechnicalLead] = useState(settings.defaultTechnicalLead || '');
  const [creating, setCreating] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Report | null>(null);
  const [versionsTarget, setVersionsTarget] = useState<Report | null>(null);
  const [versions, setVersions] = useState<ReportVersion[]>([]);

  useEffect(() => {
    if (openCreateModalInitially) {
      setNewTitle('Laudo Técnico – Impedimentos à Integração CIADE');
      setSchoolName('');
      setRegion(settings.defaultRegion || 'Recanto das Emas – DF');
      setIntegrationStatus('Com travamento / Pendente de adequação');
      setTechnicalLead(settings.defaultTechnicalLead || '');
      setShowCreate(true);
      onClearCreateModalFlag?.();
    }
  }, [openCreateModalInitially]);

  const filteredReports = reports.filter((r) => {
    if (filterStatus !== 'Todos' && r.status !== filterStatus) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        r.title.toLowerCase().includes(q) ||
        (r.cover.schoolName || '').toLowerCase().includes(q) ||
        (r.cover.region || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await api.reports.create({
        title: newTitle.trim() || 'Laudo Técnico – Projeto DF360',
        type: 'individual',
        schoolIds: [],
        cover: {
          reportTitle: settings.reportName || 'RELATÓRIO 360 DF',
          projectName:
            settings.projectTitle ||
            'Projeto DF360 – Integração do Videomonitoramento Escolar ao CIADE',
          subtitle: newTitle.trim() || 'Laudo Técnico de Integração ao CIADE',
          schoolName: schoolName.trim(),
          integrationStatus: integrationStatus.trim(),
          region: region.trim() || 'Recanto das Emas – DF',
          executionPeriod: new Date().toLocaleDateString('pt-BR'),
          responsibleBody: settings.responsibleBody || '',
          technicalLead: technicalLead.trim() || settings.defaultTechnicalLead || '',
          emissionDate: new Date().toISOString().slice(0, 10),
          coverTemplate: settings.coverTemplate || 'executivo',
        },
      });
      await onRefreshAll();
      setShowCreate(false);
      onOpenEditor(created.id);
    } finally {
      setCreating(false);
    }
  };

  const handleQuickPdfDownload = async (report: Report) => {
    setDownloadingId(report.id);
    try {
      const res = await generateInstitutionalPdf({
        mode: 'completo',
        report,
        schools: [],
        selectedSchoolIds: [],
        photos,
        diagrams: [],
        attachments: [],
        selectedAttachmentIds: [],
        technicalBySchool: {},
        settings,
      });
      res.saveFile();
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDuplicate = async (id: string) => {
    await api.reports.duplicate(id);
    await onRefreshAll();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await api.reports.delete(deleteTarget.id);
    setDeleteTarget(null);
    await onRefreshAll();
  };

  const openVersionsModal = async (report: Report) => {
    setVersionsTarget(report);
    const list = await api.reports.versions(report.id);
    setVersions(list);
  };

  const handleRestoreVersion = async (versionId: string) => {
    if (!versionsTarget) return;
    await api.reports.restoreVersion(versionsTarget.id, versionId);
    await onRefreshAll();
    const list = await api.reports.versions(versionsTarget.id);
    setVersions(list);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#1D5FD6]">
            Projeto DF360 · Integração ao CIADE – PMDF
          </p>
          <h2 className="text-xl font-bold text-slate-900 mt-0.5">
            Laudos e Relatórios Técnicos
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Crie, edite e exporte em PDF laudos explicativos sobre os serviços executados, travamentos identificados e providências para resolução.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setNewTitle('Laudo Técnico – Impedimentos à Integração CIADE');
            setSchoolName('');
            setRegion(settings.defaultRegion || 'Recanto das Emas – DF');
            setIntegrationStatus('Com travamento / Pendente de adequação');
            setTechnicalLead(settings.defaultTechnicalLead || '');
            setShowCreate(true);
          }}
          className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <FilePlus2 className="w-4 h-4" />
          Novo Laudo Técnico
        </button>
      </div>

      {/* Search & Status Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {(['Todos', 'Em elaboração', 'Em revisão', 'Concluído'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStatus(st)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filterStatus === st
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 bg-white border border-slate-300 rounded-lg px-3 py-1.5 sm:w-72">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar laudo ou escola..."
            className="w-full text-xs focus:outline-none"
          />
        </div>
      </div>

      {/* Reports List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredReports.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-slate-800">
              Nenhum laudo técnico criado ainda
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Clique em "Novo Laudo Técnico" para abrir o modelo pronto com seções para o que foi feito, travamentos que impedem a integração, o que precisa ser resolvido e fotos.
            </p>
            <button
              type="button"
              onClick={() => {
                setNewTitle('Laudo Técnico – Impedimentos à Integração CIADE');
                setShowCreate(true);
              }}
              className="mt-4 px-5 py-2 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg"
            >
              Criar primeiro Laudo Técnico
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Título do Laudo / Relatório</th>
                  <th className="py-3 px-4">Unidade / Local</th>
                  <th className="py-3 px-4">Situação</th>
                  <th className="py-3 px-4">Atualizado em</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredReports.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onOpenEditor(r.id)}
                        className="font-semibold text-[#0B1E36] hover:text-[#1D5FD6] text-left"
                      >
                        {r.title}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {r.cover.schoolName || r.cover.region || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">{r.status}</td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-500">
                      {new Date(r.updatedAt).toLocaleString('pt-BR')}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenEditor(r.id)}
                          className="px-2.5 py-1 text-xs font-semibold text-[#1D5FD6] hover:bg-blue-50 rounded-md inline-flex items-center gap-1"
                        >
                          <PenTool className="w-3.5 h-3.5" />
                          Editar
                        </button>
                        <button
                          type="button"
                          disabled={downloadingId === r.id}
                          onClick={() => handleQuickPdfDownload(r)}
                          className="px-2.5 py-1 text-xs font-semibold text-white bg-[#0B1E36] hover:bg-slate-800 rounded-md inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {downloadingId === r.id ? 'Gerando...' : 'PDF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openVersionsModal(r)}
                          className="px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md inline-flex items-center gap-1"
                          title="Versões"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(r.id)}
                          className="px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md inline-flex items-center gap-1"
                          title="Duplicar"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(r)}
                          className="px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 rounded-md inline-flex items-center gap-1"
                          title="Excluir"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Laudo Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Novo Laudo Técnico Explicativo</h3>
            <p className="text-xs text-slate-500 mt-1">
              O documento já abre estruturado com seções para o que foi feito, travamentos que impedem a integração, providências necessárias e fotos.
            </p>

            <form onSubmit={handleCreate} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Título do Laudo / Relatório *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Unidade Escolar / Conjunto atendido
                </label>
                <input
                  type="text"
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder="Ex.: CEF 101 do Recanto das Emas – DF"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Região</label>
                  <input
                    type="text"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Responsável técnico</label>
                  <input
                    type="text"
                    value={technicalLead}
                    onChange={(e) => setTechnicalLead(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Situação da integração
                </label>
                <input
                  type="text"
                  value={integrationStatus}
                  onChange={(e) => setIntegrationStatus(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg"
                >
                  {creating ? 'Criando...' : 'Abrir no Editor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Version History Modal */}
      {versionsTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">Histórico de Versões</h3>
                <p className="text-xs text-slate-500">{versionsTarget.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setVersionsTarget(null)}
                className="text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Fechar
              </button>
            </div>

            <div className="mt-4 max-h-80 overflow-y-auto divide-y divide-slate-100">
              {versions.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">Nenhuma versão registrada.</p>
              ) : (
                versions.map((v) => (
                  <div key={v.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        Versão #{v.versionNumber} · {v.summary}
                      </div>
                      <div className="text-xs text-slate-500">
                        {new Date(v.createdAt).toLocaleString('pt-BR')} · {v.createdBy || 'Sistema'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreVersion(v.id)}
                      className="px-3 py-1.5 text-xs font-medium text-[#1D5FD6] border border-blue-200 hover:bg-blue-50 rounded-lg inline-flex items-center gap-1 shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restaurar
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Excluir laudo"
        description={`Deseja excluir permanentemente "${deleteTarget?.title}"?`}
        confirmLabel="Excluir"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
