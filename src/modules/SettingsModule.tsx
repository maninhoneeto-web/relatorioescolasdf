import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { api } from '../lib/api';
import { AppSettings } from '../types';

interface SettingsModuleProps {
  settings: AppSettings;
  onRefreshAll: () => Promise<void>;
}

export const SettingsModule: React.FC<SettingsModuleProps> = ({
  settings,
  onRefreshAll,
}) => {
  const [form, setForm] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await api.settings.update(form);
      await onRefreshAll();
      setFeedback('Configurações institucionais e de documento salvas com sucesso.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Configurações e Personalização</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Personalize textos institucionais padrão, cores, formato de página e modelos de capa sem vinculação comercial.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Salvando...' : 'Salvar configurações'}
          </button>
        </div>

        {feedback && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 font-medium">
            {feedback}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Nome do relatório padrão</label>
            <input
              type="text"
              value={form.reportName}
              onChange={(e) => setForm({ ...form, reportName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Título do projeto</label>
            <input
              type="text"
              value={form.projectTitle}
              onChange={(e) => setForm({ ...form, projectTitle: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Subtítulo</label>
            <input
              type="text"
              value={form.subtitle}
              onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Identificação do órgão responsável</label>
            <input
              type="text"
              value={form.responsibleBody}
              onChange={(e) => setForm({ ...form, responsibleBody: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Responsável técnico padrão</label>
            <input
              type="text"
              value={form.defaultTechnicalLead}
              onChange={(e) => setForm({ ...form, defaultTechnicalLead: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Período de execução padrão</label>
            <input
              type="text"
              value={form.executionPeriod}
              onChange={(e) => setForm({ ...form, executionPeriod: e.target.value })}
              placeholder="Ex.: Novembro/2026"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Região administrativa padrão</label>
            <input
              type="text"
              value={form.defaultRegion}
              onChange={(e) => setForm({ ...form, defaultRegion: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Cor primária do documento</label>
              <input
                type="color"
                value={form.primaryColor}
                onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
                className="w-full h-9 border border-slate-300 rounded-lg p-1"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Cor secundária</label>
              <input
                type="color"
                value={form.secondaryColor}
                onChange={(e) => setForm({ ...form, secondaryColor: e.target.value })}
                className="w-full h-9 border border-slate-300 rounded-lg p-1"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Cabeçalho padrão</label>
            <input
              type="text"
              value={form.headerText}
              onChange={(e) => setForm({ ...form, headerText: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Rodapé padrão</label>
            <input
              type="text"
              value={form.footerText}
              onChange={(e) => setForm({ ...form, footerText: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Modelo de capa</label>
            <select
              value={form.coverTemplate}
              onChange={(e) =>
                setForm({
                  ...form,
                  coverTemplate: e.target.value as AppSettings['coverTemplate'],
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="executivo">Executivo Institucional (Faixa Azul-Marinho)</option>
              <option value="minimalista">Técnico Minimalista (Linha Superior)</option>
              <option value="estruturado">Estruturado Sobrio</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Modelo de registro fotográfico</label>
            <select
              value={form.photoGridTemplate}
              onChange={(e) =>
                setForm({
                  ...form,
                  photoGridTemplate: e.target.value as AppSettings['photoGridTemplate'],
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="1">1 fotografia por página</option>
              <option value="2">2 fotografias por página</option>
              <option value="3">3 fotografias por página</option>
              <option value="4">4 fotografias por página</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Formato de página</label>
            <select
              value={form.pageFormat}
              onChange={(e) =>
                setForm({ ...form, pageFormat: e.target.value as 'a4' | 'letter' })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="a4">A4 (210 × 297 mm)</option>
              <option value="letter">Carta (Letter)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Orientação da página</label>
            <select
              value={form.pageOrientation}
              onChange={(e) =>
                setForm({
                  ...form,
                  pageOrientation: e.target.value as 'portrait' | 'landscape',
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="portrait">Retrato (Vertical)</option>
              <option value="landscape">Paisagem (Horizontal)</option>
            </select>
          </div>
        </div>
      </form>
    </div>
  );
};
