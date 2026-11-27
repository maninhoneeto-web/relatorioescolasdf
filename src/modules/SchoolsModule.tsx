import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Camera,
  CheckCircle2,
  FilePlus2,
  FileText,
  GitBranch,
  Plus,
  Search,
  Table as TableIcon,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { AuthImage } from '../components/AuthImage';
import { ConfirmModal } from '../components/ConfirmModal';
import { api } from '../lib/api';
import {
  AttachmentItem,
  DiagramItem,
  IntegrationStatus,
  PhotoItem,
  School,
  ServiceStatus,
  TechnicalRecord,
} from '../types';

interface SchoolsModuleProps {
  schools: School[];
  photos: PhotoItem[];
  attachments: AttachmentItem[];
  diagrams: DiagramItem[];
  selectedSchoolId: string | null;
  defaultRegion: string;
  defaultTechnicalLead: string;
  openCreateModalInitially?: boolean;
  onClearCreateModalFlag?: () => void;
  onSelectSchool: (id: string | null) => void;
  onRefreshAll: () => Promise<void>;
  onCreateIndividualReport: (schoolId: string) => void;
  onCreateConsolidatedReport: (schoolIds: string[]) => void;
  onOpenTechnicalModule: (schoolId: string) => void;
  onOpenGalleryForSchool: (schoolId: string) => void;
  onOpenDiagramsModule: () => void;
}

const SERVICE_STATUSES: ServiceStatus[] = [
  'Não iniciado',
  'Em levantamento',
  'Em execução',
  'Concluído',
  'Com pendências',
];

const INTEGRATION_STATUSES: IntegrationStatus[] = [
  'Não iniciada',
  'Em configuração',
  'Em testes',
  'Integrada ao CIADE',
  'Com pendências',
];

export const SchoolsModule: React.FC<SchoolsModuleProps> = ({
  schools,
  photos,
  attachments,
  diagrams,
  selectedSchoolId,
  defaultRegion,
  defaultTechnicalLead,
  openCreateModalInitially,
  onClearCreateModalFlag,
  onSelectSchool,
  onRefreshAll,
  onCreateIndividualReport,
  onCreateConsolidatedReport,
  onOpenTechnicalModule,
  onOpenGalleryForSchool,
  onOpenDiagramsModule,
}) => {
  const [search, setSearch] = useState('');
  const [selectedForConsolidated, setSelectedForConsolidated] = useState<string[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<School | null>(null);
  const [activeTab, setActiveTab] = useState<'ficha' | 'tecnico' | 'galeria' | 'tabelas' | 'anexos'>('ficha');

  // Form state for create/edit
  const emptyForm = (): Partial<School> => ({
    name: '',
    address: '',
    region: defaultRegion || 'Recanto das Emas – DF',
    unitManager: '',
    startDate: '',
    endDate: '',
    technicalLead: defaultTechnicalLead || '',
    existingCameras: 0,
    integratedCameras: 0,
    equipmentCount: 0,
    serviceStatus: 'Não iniciado',
    integrationStatus: 'Não iniciada',
    observations: '',
  });

  const [form, setForm] = useState<Partial<School>>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [schoolTechRecords, setSchoolTechRecords] = useState<TechnicalRecord[]>([]);
  const [quickTableRows, setQuickTableRows] = useState<string[][]>([
    ['Equipamento / Ponto', 'Localização', 'Quantidade', 'Condição Confirmada'],
    ['', '', '', ''],
  ]);
  const [quickTableNotice, setQuickTableNotice] = useState<string | null>(null);

  useEffect(() => {
    if (openCreateModalInitially) {
      setForm(emptyForm());
      setShowCreateModal(true);
      onClearCreateModalFlag?.();
    }
  }, [openCreateModalInitially]);

  const activeSchool = schools.find((s) => s.id === selectedSchoolId) || null;

  useEffect(() => {
    if (activeSchool) {
      setForm({ ...activeSchool });
      setStatusMessage(null);
      api.technical
        .listBySchool(activeSchool.id)
        .then(setSchoolTechRecords)
        .catch(() => setSchoolTechRecords([]));
    }
  }, [activeSchool?.id]);

  const filteredSchools = schools.filter((s) => {
    const q = search.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.region.toLowerCase().includes(q) ||
      s.address.toLowerCase().includes(q) ||
      s.technicalLead.toLowerCase().includes(q)
    );
  });

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await api.schools.create(form);
      await onRefreshAll();
      setShowCreateModal(false);
      onSelectSchool(created.id);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveActiveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSchool) return;
    setSaving(true);
    setStatusMessage(null);
    try {
      await api.schools.update(activeSchool.id, form);
      await onRefreshAll();
      setStatusMessage('Ficha da unidade escolar atualizada no banco de dados.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Erro ao atualizar.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSchool = async () => {
    if (!deleteTarget) return;
    await api.schools.delete(deleteTarget.id);
    if (selectedSchoolId === deleteTarget.id) onSelectSchool(null);
    setDeleteTarget(null);
    await onRefreshAll();
  };

  const toggleConsolidatedCheck = (id: string) => {
    setSelectedForConsolidated((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleQuickAttachmentUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !activeSchool) return;
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append('files', f));
    fd.append('schoolId', activeSchool.id);
    fd.append('category', 'Documento Técnico');
    await api.attachments.upload(fd);
    await onRefreshAll();
  };

  const handleCreateTableInIndividualReport = async () => {
    if (!activeSchool) return;
    const htmlRows = quickTableRows
      .map(
        (r, rIdx) =>
          `<tr>${r
            .map((cell) =>
              rIdx === 0 ? `<th>${cell || '—'}</th>` : `<td>${cell || '—'}</td>`
            )
            .join('')}</tr>`
      )
      .join('');
    const tableHtml = `<table><tbody>${htmlRows}</tbody></table>`;
    const created = await api.reports.create({
      title: `Levantamento Técnico – ${activeSchool.name}`,
      type: 'individual',
      schoolIds: [activeSchool.id],
    });
    const updatedSections = created.sections.map((sec, idx) =>
      idx === 4 ? { ...sec, contentHtml: sec.contentHtml + tableHtml } : sec
    );
    await api.reports.update(created.id, {
      sections: updatedSections,
      createSnapshot: true,
      snapshotSummary: 'Tabela técnica inserida a partir da ficha da escola',
    });
    await onRefreshAll();
    setQuickTableNotice('Relatório individual criado com a tabela técnica no Capítulo 5.');
  };

  // ==================== INDIVIDUAL SCHOOL PAGE ====================
  if (activeSchool) {
    const schoolPhotos = photos.filter((p) => p.schoolId === activeSchool.id);
    const schoolAttachments = attachments.filter((a) => a.schoolId === activeSchool.id);
    const schoolDiagrams = diagrams.filter((d) => d.schoolId === activeSchool.id || !d.schoolId);
    const confirmedCount = schoolTechRecords.filter((r) => r.confirmed).length;

    return (
      <div className="space-y-6">
        {/* Top bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => onSelectSchool(null)}
              className="mt-0.5 p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              aria-label="Voltar à lista de escolas"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="text-xs text-slate-500">
                Unidade Escolar · {activeSchool.region} · {activeSchool.serviceStatus}
              </div>
              <h2 className="text-xl font-bold text-slate-900 mt-0.5">{activeSchool.name}</h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenTechnicalModule(activeSchool.id)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Registrar atividades e testes
            </button>
            <button
              type="button"
              onClick={() => onOpenGalleryForSchool(activeSchool.id)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Adicionar fotografias
            </button>
            <button
              type="button"
              onClick={() => onCreateIndividualReport(activeSchool.id)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0"
            >
              Criar relatório individual
            </button>
          </div>
        </div>

        {/* School summary metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-xs text-slate-500">Câmeras existentes</div>
            <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {activeSchool.existingCameras}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-xs text-slate-500">Câmeras integradas</div>
            <div className="text-xl font-bold text-[#1D5FD6] font-mono tabular-nums mt-1">
              {activeSchool.integratedCameras}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-xs text-slate-500">Equipamentos</div>
            <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {activeSchool.equipmentCount}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-xs text-slate-500">Atividades confirmadas</div>
            <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {confirmedCount}/{schoolTechRecords.length || 17}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-xs text-slate-500">Fotografias</div>
            <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {schoolPhotos.length}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {[
            { id: 'ficha', label: 'Ficha Cadastral' },
            { id: 'tecnico', label: 'Serviços e Testes' },
            { id: 'galeria', label: 'Galeria da Escola' },
            { id: 'tabelas', label: 'Tabelas e Diagramas' },
            { id: 'anexos', label: 'Documentos e Anexos' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: FICHA CADASTRAL */}
        {activeTab === 'ficha' && (
          <form onSubmit={handleSaveActiveSchool} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-semibold text-slate-900">Dados Cadastrais da Unidade</h3>
              {statusMessage && <span className="text-xs font-medium text-emerald-700">{statusMessage}</span>}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Nome completo da escola</label>
                <input
                  type="text"
                  required
                  value={form.name || ''}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Endereço completo</label>
                <input
                  type="text"
                  value={form.address || ''}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Região administrativa</label>
                <input
                  type="text"
                  value={form.region || ''}
                  onChange={(e) => setForm({ ...form, region: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nome do responsável pela unidade</label>
                <input
                  type="text"
                  value={form.unitManager || ''}
                  onChange={(e) => setForm({ ...form, unitManager: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Responsável técnico</label>
                <input
                  type="text"
                  value={form.technicalLead || ''}
                  onChange={(e) => setForm({ ...form, technicalLead: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Data de início dos serviços</label>
                <input
                  type="date"
                  value={form.startDate || ''}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Data de conclusão</label>
                <input
                  type="date"
                  value={form.endDate || ''}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 md:col-span-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Qtd. câmeras existentes</label>
                  <input
                    type="number"
                    min={0}
                    value={form.existingCameras ?? 0}
                    onChange={(e) => setForm({ ...form, existingCameras: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Qtd. câmeras integradas</label>
                  <input
                    type="number"
                    min={0}
                    value={form.integratedCameras ?? 0}
                    onChange={(e) => setForm({ ...form, integratedCameras: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Qtd. equipamentos</label>
                  <input
                    type="number"
                    min={0}
                    value={form.equipmentCount ?? 0}
                    onChange={(e) => setForm({ ...form, equipmentCount: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Situação dos serviços</label>
                <select
                  value={form.serviceStatus || 'Não iniciado'}
                  onChange={(e) => setForm({ ...form, serviceStatus: e.target.value as ServiceStatus })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {SERVICE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Situação da integração ao CIADE</label>
                <select
                  value={form.integrationStatus || 'Não iniciada'}
                  onChange={(e) =>
                    setForm({ ...form, integrationStatus: e.target.value as IntegrationStatus })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {INTEGRATION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Observações técnicas e gerais</label>
                <textarea
                  rows={4}
                  value={form.observations || ''}
                  onChange={(e) => setForm({ ...form, observations: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  placeholder="Registre observações relevantes sobre a infraestrutura ou atendimento da escola..."
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeleteTarget(activeSchool)}
                className="px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir escola
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg"
              >
                {saving ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </div>
          </form>
        )}

        {/* TAB 2: SERVIÇOS E TESTES */}
        {activeTab === 'tecnico' && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Resumo dos Serviços e Testes da Unidade
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Apenas atividades marcadas como confirmadas são consideradas executadas.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenTechnicalModule(activeSchool.id)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg"
              >
                Abrir registro técnico completo
              </button>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {schoolTechRecords.map((rec) => (
                <div key={rec.id} className="p-3.5 flex items-start justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-slate-900">{rec.title}</div>
                    <p className="text-xs text-slate-600 mt-1">
                      {rec.description || 'Sem descrição registrada até o momento.'}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      rec.confirmed ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {rec.confirmed ? 'Confirmado' : 'Não confirmado'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: GALERIA DA ESCOLA */}
        {activeTab === 'galeria' && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Galeria Fotográfica – {activeSchool.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {schoolPhotos.length} fotografia(s) vinculada(s) em armazenamento privado.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenGalleryForSchool(activeSchool.id)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" />
                Gerenciar / Enviar fotos
              </button>
            </div>

            {schoolPhotos.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-slate-300 rounded-xl">
                <p className="text-sm text-slate-600">Nenhuma fotografia vinculada a esta unidade.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {schoolPhotos.map((p) => (
                  <div key={p.id} className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                    <div className="aspect-[4/3] bg-slate-100">
                      <AuthImage photoId={p.id} alt={p.caption || p.title} />
                    </div>
                    <div className="p-3">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {p.caption || p.title}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {p.category} · {p.capturedDate || 'Sem data'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: TABELAS E DIAGRAMAS */}
        {activeTab === 'tabelas' && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Construtor Rápido de Tabela Técnica
                  </h3>
                  <p className="text-xs text-slate-500">
                    Monte uma tabela estruturada de equipamentos ou pontos da escola e gere um relatório com ela.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setQuickTableRows((prev) => [
                        ...prev,
                        new Array(prev[0]?.length || 4).fill(''),
                      ])
                    }
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    + Linha
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateTableInIndividualReport}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg"
                  >
                    Salvar em relatório da escola
                  </button>
                </div>
              </div>

              {quickTableNotice && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
                  {quickTableNotice}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <tbody>
                    {quickTableRows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="border border-slate-300 p-1">
                            <input
                              type="text"
                              value={cell}
                              onChange={(e) => {
                                const next = quickTableRows.map((rr, ri) =>
                                  ri === rIdx
                                    ? rr.map((cc, ci) => (ci === cIdx ? e.target.value : cc))
                                    : rr
                                );
                                setQuickTableRows(next);
                              }}
                              className={`w-full px-2 py-1.5 text-xs focus:outline-none ${
                                rIdx === 0 ? 'font-semibold bg-slate-50 text-slate-900' : 'text-slate-700'
                              }`}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Diagramas Vinculados</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {schoolDiagrams.length} diagrama(s) disponível(is) para arquitetura e topologia desta escola.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenDiagramsModule}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1E36] hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5"
              >
                <GitBranch className="w-3.5 h-3.5" />
                Abrir estúdio de diagramas
              </button>
            </div>
          </div>
        )}

        {/* TAB 5: ANEXOS */}
        {activeTab === 'anexos' && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Documentos e Anexos – {activeSchool.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  PDFs, planilhas e documentos técnicos armazenados com acesso restrito.
                </p>
              </div>
              <label className="px-4 py-2 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg cursor-pointer inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                Anexar arquivo
                <input
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => handleQuickAttachmentUpload(e.target.files)}
                />
              </label>
            </div>

            {schoolAttachments.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">Nenhum documento anexado a esta escola.</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {schoolAttachments.map((att) => (
                  <div key={att.id} className="p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-slate-900">{att.name}</div>
                      <div className="text-xs text-slate-500">
                        {att.category} · {(att.fileSize / 1024).toFixed(1)} KB
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <ConfirmModal
          open={Boolean(deleteTarget)}
          title="Excluir unidade escolar"
          description={`Tem certeza que deseja excluir "${deleteTarget?.name}"? Todos os registros técnicos e fotografias vinculados a esta unidade também serão removidos permanentemente.`}
          confirmLabel="Excluir definitivamente"
          onConfirm={handleDeleteSchool}
          onCancel={() => setDeleteTarget(null)}
        />
      </div>
    );
  }

  // ==================== SCHOOLS LIST VIEW ====================
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Cadastro e Gerenciamento das Unidades Escolares</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Cadastre unidades escolares ilimitadas, acompanhe serviços e gere relatórios individuais ou consolidados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {selectedForConsolidated.length > 0 && (
            <button
              type="button"
              onClick={() => onCreateConsolidatedReport(selectedForConsolidated)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1E36] hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Gerar relatório consolidado ({selectedForConsolidated.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setForm(emptyForm());
              setShowCreateModal(true);
            }}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Cadastrar escola
          </button>
        </div>
      </div>

      {/* Search bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3">
        <Search className="w-4 h-4 text-slate-400 shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nome da escola, região administrativa, endereço ou responsável técnico..."
          className="w-full text-sm text-slate-800 focus:outline-none"
        />
      </div>

      {/* Schools Data Grid */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredSchools.length === 0 ? (
          <div className="p-10 text-center">
            <Building2 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-slate-800">Nenhuma unidade escolar encontrada</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Cadastre as unidades escolares do Recanto das Emas – DF ou de outras regiões administrativas para iniciar o registro técnico.
            </p>
            <button
              type="button"
              onClick={() => {
                setForm(emptyForm());
                setShowCreateModal(true);
              }}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg"
            >
              Cadastrar primeira unidade escolar
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 w-10">
                    <span className="sr-only">Selecionar</span>
                  </th>
                  <th className="py-3 px-4">Escola</th>
                  <th className="py-3 px-4">Região</th>
                  <th className="py-3 px-4">Resp. Técnico</th>
                  <th className="py-3 px-4 text-right">Câm. Exist.</th>
                  <th className="py-3 px-4 text-right">Câm. Integr.</th>
                  <th className="py-3 px-4">Serviços</th>
                  <th className="py-3 px-4">Integração CIADE</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredSchools.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        checked={selectedForConsolidated.includes(s.id)}
                        onChange={() => toggleConsolidatedCheck(s.id)}
                        aria-label={`Selecionar ${s.name} para relatório consolidado`}
                        className="rounded border-slate-300"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onSelectSchool(s.id)}
                        className="font-semibold text-[#0B1E36] hover:text-[#1D5FD6] text-left"
                      >
                        {s.name}
                      </button>
                      <div className="text-xs text-slate-500">{s.address || 'Endereço não informado'}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">{s.region}</td>
                    <td className="py-3 px-4 text-xs text-slate-700">{s.technicalLead || '—'}</td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-right text-slate-800">
                      {s.existingCameras}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-right text-[#1D5FD6] font-semibold">
                      {s.integratedCameras}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">{s.serviceStatus}</td>
                    <td className="py-3 px-4 text-xs text-slate-700">{s.integrationStatus}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectSchool(s.id)}
                          className="text-xs font-medium text-[#1D5FD6] hover:underline"
                        >
                          Ficha
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(s)}
                          className="text-xs font-medium text-red-600 hover:underline"
                        >
                          Excluir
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

      {/* Create School Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 my-8 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Cadastrar Nova Unidade Escolar</h3>
            <p className="text-xs text-slate-500 mt-1">
              Informe apenas os dados confirmados para a unidade escolar.
            </p>

            <form onSubmit={handleCreateSchool} className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Nome completo da escola *</label>
                <input
                  type="text"
                  required
                  value={form.name || ''}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ex.: Centro de Ensino Fundamental 101 do Recanto das Emas"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Endereço</label>
                <input
                  type="text"
                  value={form.address || ''}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Região administrativa</label>
                <input
                  type="text"
                  value={form.region || ''}
                  onChange={(e) => setForm({ ...form, region: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Responsável pela unidade</label>
                <input
                  type="text"
                  value={form.unitManager || ''}
                  onChange={(e) => setForm({ ...form, unitManager: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Responsável técnico</label>
                <input
                  type="text"
                  value={form.technicalLead || ''}
                  onChange={(e) => setForm({ ...form, technicalLead: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Data de início</label>
                <input
                  type="date"
                  value={form.startDate || ''}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Data de conclusão</label>
                <input
                  type="date"
                  value={form.endDate || ''}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 md:col-span-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Câm. existentes</label>
                  <input
                    type="number"
                    min={0}
                    value={form.existingCameras ?? 0}
                    onChange={(e) => setForm({ ...form, existingCameras: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Câm. integradas</label>
                  <input
                    type="number"
                    min={0}
                    value={form.integratedCameras ?? 0}
                    onChange={(e) => setForm({ ...form, integratedCameras: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Equipamentos</label>
                  <input
                    type="number"
                    min={0}
                    value={form.equipmentCount ?? 0}
                    onChange={(e) => setForm({ ...form, equipmentCount: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Situação dos serviços</label>
                <select
                  value={form.serviceStatus || 'Não iniciado'}
                  onChange={(e) => setForm({ ...form, serviceStatus: e.target.value as ServiceStatus })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {SERVICE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Situação da integração</label>
                <select
                  value={form.integrationStatus || 'Não iniciada'}
                  onChange={(e) =>
                    setForm({ ...form, integrationStatus: e.target.value as IntegrationStatus })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {INTEGRATION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Observações</label>
                <textarea
                  rows={3}
                  value={form.observations || ''}
                  onChange={(e) => setForm({ ...form, observations: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="md:col-span-2 flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg"
                >
                  {saving ? 'Salvando...' : 'Salvar escola'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Excluir unidade escolar"
        description={`Tem certeza que deseja excluir "${deleteTarget?.name}"? Todos os registros técnicos e fotografias vinculados serão removidos.`}
        confirmLabel="Excluir"
        onConfirm={handleDeleteSchool}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
