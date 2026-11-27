import React, { useEffect, useState } from 'react';
import { ArrowLeft, Download, Eye, FileCheck, Printer } from 'lucide-react';
import { api } from '../lib/api';
import { generateInstitutionalPdf, PdfExportMode } from '../lib/pdfGenerator';
import {
  AppSettings,
  AttachmentItem,
  DiagramItem,
  PhotoItem,
  Report,
  School,
  TechnicalRecord,
} from '../types';

interface PdfExportModuleProps {
  reports: Report[];
  activeReportId: string | null;
  schools: School[];
  photos: PhotoItem[];
  diagrams: DiagramItem[];
  attachments: AttachmentItem[];
  settings: AppSettings;
  onReturnToEditor: (reportId: string) => void;
}

export const PdfExportModule: React.FC<PdfExportModuleProps> = ({
  reports,
  activeReportId,
  schools,
  photos,
  diagrams,
  attachments,
  settings,
  onReturnToEditor,
}) => {
  const [mode, setMode] = useState<PdfExportMode>('completo');
  const [selectedReportId, setSelectedReportId] = useState<string>(
    activeReportId || reports[0]?.id || ''
  );
  const [selectedSchoolIds, setSelectedSchoolIds] = useState<string[]>([]);
  const [selectedAttachmentIds, setSelectedAttachmentIds] = useState<string[]>([]);
  const [generating, setGenerating] = useState(false);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [previewFilename, setPreviewFilename] = useState<string>('relatorio-360-df.pdf');
  const [previewPages, setPreviewPages] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeReportId) setSelectedReportId(activeReportId);
    else if (!selectedReportId && reports[0]?.id) setSelectedReportId(reports[0].id);
  }, [activeReportId, reports]);

  useEffect(() => {
    return () => {
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
    };
  }, [previewPdfUrl]);

  const handleGenerate = async (downloadDirectly = false) => {
    setError(null);
    if (mode === 'completo' && !selectedReportId) {
      setError('Selecione ou crie um relatório antes de exportar o relatório completo.');
      return;
    }

    setGenerating(true);
    try {
      // Load technical records for target schools
      const targetSchoolList =
        selectedSchoolIds.length > 0 ? selectedSchoolIds : schools.map((s) => s.id);
      const techMap: Record<string, TechnicalRecord[]> = {};
      await Promise.all(
        targetSchoolList.map(async (sid) => {
          try {
            techMap[sid] = await api.technical.listBySchool(sid);
          } catch {
            techMap[sid] = [];
          }
        })
      );

      const report = reports.find((r) => r.id === selectedReportId) || null;
      const result = await generateInstitutionalPdf({
        mode,
        report,
        schools,
        selectedSchoolIds,
        photos,
        diagrams,
        attachments,
        selectedAttachmentIds,
        technicalBySchool: techMap,
        settings,
      });

      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
      const url = URL.createObjectURL(result.blob);
      setPreviewPdfUrl(url);
      setPreviewFilename(result.filename);
      setPreviewPages(result.pageCount);

      if (downloadDirectly) {
        const a = document.createElement('a');
        a.href = url;
        a.download = result.filename;
        a.click();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar arquivo PDF.');
    } finally {
      setGenerating(false);
    }
  };

  const modes: { id: PdfExportMode; title: string; desc: string }[] = [
    {
      id: 'completo',
      title: '1. Exportar relatório completo',
      desc: 'Capa, sumário automático, todos os capítulos, tabelas, fotos e diagramas do relatório selecionado.',
    },
    {
      id: 'individual_escola',
      title: '2. Relatório individual de uma escola',
      desc: 'Ficha cadastral, atividades técnicas confirmadas e galeria da unidade escolhida.',
    },
    {
      id: 'consolidado',
      title: '3. Relatório consolidado de várias escolas',
      desc: 'Quadro comparativo e detalhamento técnico consolidado das escolas selecionadas.',
    },
    {
      id: 'fotografico',
      title: '4. Somente o registro fotográfico',
      desc: 'Caderno fotográfico organizado por unidade escolar com legendas e grade configurada.',
    },
    {
      id: 'tecnica',
      title: '5. Somente documentação técnica',
      desc: 'Consolidado das atividades técnicas, confirmações, observações e pendências.',
    },
    {
      id: 'anexos',
      title: '6. Exportar anexos selecionados',
      desc: 'Relação de documentos anexados e renderização em alta definição dos diagramas.',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Geração e Exportação Profissional de PDF</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Visualize o documento institucional completo com capa, sumário automático, numeração de páginas e fotografias antes de baixar.
          </p>
        </div>

        {selectedReportId && (
          <button
            type="button"
            onClick={() => onReturnToEditor(selectedReportId)}
            className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Retornar ao editor
          </button>
        )}
      </div>

      {/* Mode Selection */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            className={`text-left p-4 rounded-xl border transition-colors ${
              mode === m.id
                ? 'bg-blue-50/60 border-[#1D5FD6]'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="text-sm font-bold text-slate-900">{m.title}</div>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">{m.desc}</p>
          </button>
        ))}
      </div>

      {/* Mode Parameters */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        {mode === 'completo' && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Selecionar relatório para exportação
            </label>
            <select
              value={selectedReportId}
              onChange={(e) => setSelectedReportId(e.target.value)}
              className="w-full max-w-xl px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {reports.length === 0 && <option value="">Nenhum relatório cadastrado</option>}
              {reports.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} ({r.status})
                </option>
              ))}
            </select>
          </div>
        )}

        {(mode === 'individual_escola' ||
          mode === 'consolidado' ||
          mode === 'fotografico' ||
          mode === 'tecnica') && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {mode === 'individual_escola'
                ? 'Selecione a unidade escolar'
                : 'Selecione as unidades escolares (vazio = incluir todas)'}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
              {schools.map((s) => {
                const checked = selectedSchoolIds.includes(s.id);
                return (
                  <label
                    key={s.id}
                    className={`flex items-center gap-2 p-2.5 border rounded-lg text-xs cursor-pointer ${
                      checked ? 'border-[#1D5FD6] bg-blue-50/40' : 'border-slate-200'
                    }`}
                  >
                    <input
                      type={mode === 'individual_escola' ? 'radio' : 'checkbox'}
                      name="pdf-school-select"
                      checked={checked}
                      onChange={() => {
                        if (mode === 'individual_escola') {
                          setSelectedSchoolIds([s.id]);
                        } else {
                          setSelectedSchoolIds((prev) =>
                            prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id]
                          );
                        }
                      }}
                    />
                    <span className="truncate font-medium text-slate-800">{s.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {mode === 'anexos' && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Selecione os anexos para constar no caderno (vazio = todos)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
              {attachments.map((a) => {
                const checked = selectedAttachmentIds.includes(a.id);
                return (
                  <label
                    key={a.id}
                    className="flex items-center gap-2 p-2.5 border border-slate-200 rounded-lg text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedAttachmentIds((prev) =>
                          prev.includes(a.id) ? prev.filter((x) => x !== a.id) : [...prev, a.id]
                        )
                      }
                    />
                    <span className="truncate">{a.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            disabled={generating}
            onClick={() => handleGenerate(false)}
            className="px-4 py-2.5 text-xs font-semibold text-white bg-[#0B1E36] hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5"
          >
            <Eye className="w-4 h-4" />
            {generating ? 'Gerando visualização...' : 'Visualizar documento completo'}
          </button>

          <button
            type="button"
            disabled={generating}
            onClick={() => handleGenerate(true)}
            className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            Gerar e baixar PDF
          </button>
        </div>
      </div>

      {/* Interactive PDF Preview */}
      {previewPdfUrl && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-semibold text-slate-800 flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-emerald-600" />
              <span>
                Pré-visualização pronta: {previewFilename} · {previewPages} página(s)
              </span>
            </div>
            <div className="flex items-center gap-2">
              {selectedReportId && (
                <button
                  type="button"
                  onClick={() => onReturnToEditor(selectedReportId)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 bg-white rounded-lg"
                >
                  Fazer correções no editor
                </button>
              )}
              <a
                href={previewPdfUrl}
                download={previewFilename}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D5FD6] rounded-lg inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                Baixar arquivo PDF
              </a>
            </div>
          </div>

          <iframe
            src={previewPdfUrl}
            title="Pré-visualização do Relatório PDF"
            className="w-full h-[760px] bg-slate-100"
          />
        </div>
      )}
    </div>
  );
};
