import React, { useEffect, useState } from 'react';
import { CheckCircle2, GitBranch, Network, Save, ShieldAlert } from 'lucide-react';
import { AuthImage } from '../components/AuthImage';
import { api } from '../lib/api';
import { renderDiagramToDataUrl } from '../lib/diagramRenderer';
import { CiadeIntegrationRecord, DiagramItem, PhotoItem, School } from '../types';

interface CiadeIntegrationModuleProps {
  ciade: CiadeIntegrationRecord | null;
  schools: School[];
  photos: PhotoItem[];
  diagrams: DiagramItem[];
  onRefreshAll: () => Promise<void>;
  onOpenDiagramEditor: (diagramId: string | null) => void;
}

export const CiadeIntegrationModule: React.FC<CiadeIntegrationModuleProps> = ({
  ciade,
  schools,
  photos,
  diagrams,
  onRefreshAll,
  onOpenDiagramEditor,
}) => {
  const [form, setForm] = useState<CiadeIntegrationRecord | null>(ciade);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [diagramPreviewUrl, setDiagramPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (ciade) setForm(structuredClone(ciade));
  }, [ciade]);

  const activeDiagram =
    diagrams.find((d) => d.id === form?.diagramId) ||
    diagrams.find((d) => d.id === 'diag-df360-ciade-modelo') ||
    diagrams[0] ||
    null;

  useEffect(() => {
    if (!activeDiagram) {
      setDiagramPreviewUrl(null);
      return;
    }
    renderDiagramToDataUrl(activeDiagram)
      .then((res) => setDiagramPreviewUrl(res.dataUrl))
      .catch(() => setDiagramPreviewUrl(null));
  }, [activeDiagram]);

  if (!form) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await api.ciade.update(form);
      await onRefreshAll();
      setFeedback('Documentação de integração DF360 / CIADE salva com sucesso.');
    } finally {
      setSaving(false);
    }
  };

  const toggleSchool = (id: string) => {
    setForm((prev) => {
      if (!prev) return prev;
      const exists = prev.participatingSchoolIds.includes(id);
      return {
        ...prev,
        participatingSchoolIds: exists
          ? prev.participatingSchoolIds.filter((x) => x !== id)
          : [...prev.participatingSchoolIds, id],
      };
    });
  };

  const togglePhoto = (id: string) => {
    setForm((prev) => {
      if (!prev) return prev;
      const exists = prev.photoIds.includes(id);
      return {
        ...prev,
        photoIds: exists ? prev.photoIds.filter((x) => x !== id) : [...prev.photoIds, id],
      };
    });
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#1D5FD6]">Módulo Especial de Integração</p>
          <h2 className="text-xl font-bold text-[#0B1E36] mt-0.5">{form.title}</h2>
          <p className="text-xs text-slate-600 mt-1 max-w-3xl">
            Documente exclusivamente arquiteturas, procedimentos e resultados confirmados pela equipe técnica. Não armazene senhas, usuários ou credenciais de acesso neste módulo.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Salvando...' : 'Salvar documentação CIADE'}
        </button>
      </div>

      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 font-medium">
          {feedback}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3 text-xs text-slate-700">
        <ShieldAlert className="w-4 h-4 text-[#1D5FD6] shrink-0" />
        <span>
          Aviso técnico: O modelo de arquitetura abaixo é ilustrativo e personalizável. Não presuma que todas as unidades utilizam o mesmo caminho de comunicação sem confirmação técnica em campo.
        </span>
      </div>

      {/* Editable Architecture Diagram Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Arquitetura de Integração DF360 / CIADE
            </h3>
            <p className="text-xs text-slate-500">
              Selecione ou edite o diagrama representativo da arquitetura adotada no projeto.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={form.diagramId || ''}
              onChange={(e) => setForm({ ...form, diagramId: e.target.value || null })}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {diagrams.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onOpenDiagramEditor(activeDiagram?.id || null)}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B1E36] hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5"
            >
              <GitBranch className="w-3.5 h-3.5" />
              Personalizar diagrama
            </button>
          </div>
        </div>

        {diagramPreviewUrl && (
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50 flex justify-center">
            <img
              src={diagramPreviewUrl}
              alt="Diagrama de Arquitetura DF360 / CIADE"
              className="max-h-[460px] w-auto rounded bg-white border border-slate-200"
            />
          </div>
        )}

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={form.architectureConfirmed}
            onChange={(e) => setForm({ ...form, architectureConfirmed: e.target.checked })}
          />
          <span>
            Confirmado pelo responsável técnico que a arquitetura representada reflete a topologia validada das unidades selecionadas.
          </span>
        </label>
      </div>

      {/* Participating Schools & Cameras */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900">Unidades Escolares Participantes</h3>
          <div className="flex items-center gap-2 text-xs">
            <label className="font-medium text-slate-700">Total de câmeras disponibilizadas:</label>
            <input
              type="number"
              min={0}
              value={form.camerasAvailableCount}
              onChange={(e) =>
                setForm({ ...form, camerasAvailableCount: Number(e.target.value) })
              }
              className="w-24 px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono tabular-nums"
            />
          </div>
        </div>

        {schools.length === 0 ? (
          <p className="text-xs text-slate-500">Nenhuma escola cadastrada até o momento.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {schools.map((s) => {
              const checked = form.participatingSchoolIds.includes(s.id);
              return (
                <label
                  key={s.id}
                  className={`flex items-start gap-2.5 p-3 border rounded-lg cursor-pointer text-xs ${
                    checked ? 'border-[#1D5FD6] bg-blue-50/40' : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSchool(s.id)}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">{s.name}</div>
                    <div className="text-slate-500">
                      {s.region} · {s.integratedCameras}/{s.existingCameras} câmeras
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </div>

      {/* 15 Structured Editable Technical Fields */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[
          { key: 'objective', label: 'Objetivo da integração' },
          { key: 'projectDescription', label: 'Descrição do projeto' },
          { key: 'infrastructureUsed', label: 'Infraestrutura utilizada' },
          { key: 'communicationArchitecture', label: 'Arquitetura de comunicação' },
          { key: 'equipmentInvolved', label: 'Equipamentos envolvidos' },
          { key: 'connectivityInfo', label: 'Informações de conectividade' },
          { key: 'integrationProcedures', label: 'Procedimentos de integração' },
          { key: 'testsPerformed', label: 'Testes realizados' },
          { key: 'resultsObtained', label: 'Resultados obtidos' },
          { key: 'technicalObservations', label: 'Observações técnicas' },
          { key: 'pendingIssues', label: 'Pendências identificadas' },
          { key: 'finalConsiderations', label: 'Considerações finais' },
        ].map((field) => (
          <div key={field.key}>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {field.label}
            </label>
            <textarea
              rows={3}
              value={String(form[field.key as keyof CiadeIntegrationRecord] || '')}
              onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        ))}
      </div>

      {/* Photographic Evidences */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h3 className="text-base font-bold text-slate-900">
          Evidências Fotográficas da Integração ({form.photoIds.length} selecionada(s))
        </h3>
        {photos.length === 0 ? (
          <p className="text-xs text-slate-500">Nenhuma fotografia cadastrada na galeria ainda.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            {photos.map((p) => {
              const selected = form.photoIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => togglePhoto(p.id)}
                  className={`text-left border-2 rounded-lg overflow-hidden transition-all ${
                    selected ? 'border-[#1D5FD6]' : 'border-slate-200 opacity-75 hover:opacity-100'
                  }`}
                >
                  <div className="aspect-[4/3]">
                    <AuthImage photoId={p.id} alt={p.caption || p.title} />
                  </div>
                  <div className="p-1.5 text-[11px] font-medium text-slate-800 truncate">
                    {p.caption || p.title}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </form>
  );
};
