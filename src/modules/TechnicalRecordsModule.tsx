import React, { useEffect, useState } from 'react';
import { CheckCircle2, Circle, Paperclip, Plus, Save, ShieldAlert, Wrench } from 'lucide-react';
import { AuthImage } from '../components/AuthImage';
import { TECHNICAL_ACTIVITIES_CATALOG } from '../constants/templates';
import { api } from '../lib/api';
import { AttachmentItem, PhotoItem, School, TechnicalRecord } from '../types';

interface TechnicalRecordsModuleProps {
  schools: School[];
  photos: PhotoItem[];
  attachments: AttachmentItem[];
  initialSchoolId?: string | null;
  onRefreshAll: () => Promise<void>;
}

export const TechnicalRecordsModule: React.FC<TechnicalRecordsModuleProps> = ({
  schools,
  photos,
  attachments,
  initialSchoolId,
  onRefreshAll,
}) => {
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(
    initialSchoolId || schools[0]?.id || ''
  );
  const [records, setRecords] = useState<TechnicalRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  const [newActivityTitle, setNewActivityTitle] = useState('');
  const [showAddActivity, setShowAddActivity] = useState(false);

  useEffect(() => {
    if (initialSchoolId) setSelectedSchoolId(initialSchoolId);
    else if (!selectedSchoolId && schools[0]?.id) setSelectedSchoolId(schools[0].id);
  }, [initialSchoolId, schools]);

  useEffect(() => {
    if (!selectedSchoolId) {
      setRecords([]);
      return;
    }
    setLoading(true);
    api.technical
      .listBySchool(selectedSchoolId)
      .then(setRecords)
      .finally(() => setLoading(false));
  }, [selectedSchoolId]);

  const activeSchool = schools.find((s) => s.id === selectedSchoolId) || null;
  const schoolPhotos = photos.filter((p) => p.schoolId === selectedSchoolId);
  const schoolAttachments = attachments.filter(
    (a) => a.schoolId === selectedSchoolId || !a.schoolId
  );

  const updateLocalRecord = (activityKey: string, patch: Partial<TechnicalRecord>) => {
    setRecords((prev) =>
      prev.map((r) => (r.activityKey === activityKey ? { ...r, ...patch } : r))
    );
  };

  const handleSaveRecord = async (rec: TechnicalRecord) => {
    setSavingKey(rec.activityKey);
    setSavedFeedback(null);
    try {
      const updated = await api.technical.updateActivity(selectedSchoolId, rec.activityKey, rec);
      setRecords((prev) =>
        prev.map((r) => (r.activityKey === rec.activityKey ? updated : r))
      );
      setSavedFeedback(`Atividade "${rec.title}" salva.`);
      await onRefreshAll();
    } finally {
      setSavingKey(null);
    }
  };

  const handleCreateCustomActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newActivityTitle.trim() || !selectedSchoolId) return;
    const created = await api.technical.createActivity(selectedSchoolId, {
      title: newActivityTitle.trim(),
      confirmed: false,
      technicalLead: activeSchool?.technicalLead || '',
    });
    setRecords((prev) => [...prev, created]);
    setNewActivityTitle('');
    setShowAddActivity(false);
  };

  if (schools.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <Wrench className="w-10 h-10 text-slate-300 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-900">Nenhuma unidade escolar cadastrada</h2>
        <p className="text-xs text-slate-500 mt-1">
          Cadastre uma unidade escolar primeiro para documentar os serviços técnicos realizados.
        </p>
      </div>
    );
  }

  const confirmedCount = records.filter((r) => r.confirmed).length;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Documentação Técnica dos Serviços</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Registre apenas procedimentos efetivamente executados e confirmados pelo responsável técnico.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedSchoolId}
            onChange={(e) => setSelectedSchoolId(e.target.value)}
            className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white min-w-[260px]"
          >
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowAddActivity((v) => !v)}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Adicionar atividade
          </button>
        </div>
      </div>

      {/* Security & Verification Notice */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="w-4 h-4 text-[#1D5FD6] shrink-0" />
          <span>
            Segurança: não insira senhas, chaves privadas ou credenciais de acesso aos equipamentos nos campos descritivos.
          </span>
        </div>
        <div className="font-mono tabular-nums font-semibold text-slate-800 shrink-0">
          {confirmedCount} / {records.length} atividades confirmadas
        </div>
      </div>

      {savedFeedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 font-medium">
          {savedFeedback}
        </div>
      )}

      {showAddActivity && (
        <form
          onSubmit={handleCreateCustomActivity}
          className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3"
        >
          <input
            type="text"
            required
            value={newActivityTitle}
            onChange={(e) => setNewActivityTitle(e.target.value)}
            placeholder="Título da atividade técnica adicional..."
            className="flex-1 min-w-[240px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-[#1D5FD6] rounded-lg"
          >
            Incluir atividade
          </button>
        </form>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          Carregando registros técnicos da unidade...
        </div>
      ) : (
        <div className="space-y-4">
          {records.map((rec, idx) => {
            const guidance = TECHNICAL_ACTIVITIES_CATALOG.find(
              (c) => c.key === rec.activityKey
            )?.guidance;

            return (
              <div
                key={rec.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {String(idx + 1).padStart(2, '0')}. {rec.title}
                    </div>
                    {guidance && <p className="text-xs text-slate-500 mt-0.5">{guidance}</p>}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      updateLocalRecord(rec.activityKey, { confirmed: !rec.confirmed })
                    }
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                      rec.confirmed
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {rec.confirmed ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Confirmado pelo Resp. Técnico
                      </>
                    ) : (
                      <>
                        <Circle className="w-3.5 h-3.5 text-slate-400" />
                        Não confirmado
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Descrição detalhada da atividade
                    </label>
                    <textarea
                      rows={3}
                      value={rec.description}
                      onChange={(e) =>
                        updateLocalRecord(rec.activityKey, { description: e.target.value })
                      }
                      placeholder="Descreva objetivamente o que foi inspecionado, configurado ou testado..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Observações livres e ocorrências
                    </label>
                    <textarea
                      rows={3}
                      value={rec.observations}
                      onChange={(e) =>
                        updateLocalRecord(rec.activityKey, { observations: e.target.value })
                      }
                      placeholder="Anotações complementares, restrições identificadas ou encaminhamentos..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                {/* Linked photos & attachments */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div>
                    <div className="text-xs font-medium text-slate-700 mb-1.5">
                      Fotografias vinculadas ({rec.photoIds.length})
                    </div>
                    {schoolPhotos.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Nenhuma foto cadastrada nesta escola.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {schoolPhotos.map((p) => {
                          const linked = rec.photoIds.includes(p.id);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                const next = linked
                                  ? rec.photoIds.filter((x) => x !== p.id)
                                  : [...rec.photoIds, p.id];
                                updateLocalRecord(rec.activityKey, { photoIds: next });
                              }}
                              className={`w-16 h-12 rounded overflow-hidden border-2 transition-all ${
                                linked ? 'border-[#1D5FD6]' : 'border-slate-200 opacity-60 hover:opacity-100'
                              }`}
                              title={p.caption || p.title}
                            >
                              <AuthImage photoId={p.id} alt={p.title} />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="text-xs font-medium text-slate-700 mb-1.5">
                      Documentos anexados ({rec.attachmentIds.length})
                    </div>
                    {schoolAttachments.length === 0 ? (
                      <p className="text-xs text-slate-400">Nenhum anexo disponível.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {schoolAttachments.map((att) => {
                          const linked = rec.attachmentIds.includes(att.id);
                          return (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => {
                                const next = linked
                                  ? rec.attachmentIds.filter((x) => x !== att.id)
                                  : [...rec.attachmentIds, att.id];
                                updateLocalRecord(rec.activityKey, { attachmentIds: next });
                              }}
                              className={`px-2.5 py-1 text-xs rounded-md border inline-flex items-center gap-1 ${
                                linked
                                  ? 'bg-blue-50 border-[#1D5FD6] text-[#1D5FD6] font-medium'
                                  : 'bg-white border-slate-200 text-slate-600'
                              }`}
                            >
                              <Paperclip className="w-3 h-3" />
                              <span className="truncate max-w-[160px]">{att.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>Responsável técnico:</span>
                    <input
                      type="text"
                      value={rec.technicalLead}
                      onChange={(e) =>
                        updateLocalRecord(rec.activityKey, { technicalLead: e.target.value })
                      }
                      placeholder="Nome do responsável"
                      className="px-2 py-1 border border-slate-200 rounded text-slate-800"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={savingKey === rec.activityKey}
                    onClick={() => handleSaveRecord(rec)}
                    className="px-4 py-1.5 text-xs font-semibold text-white bg-[#0B1E36] hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingKey === rec.activityKey ? 'Salvando...' : 'Salvar atividade'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
