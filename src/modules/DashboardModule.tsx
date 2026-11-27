import React from 'react';
import {
  Building2,
  Camera,
  CheckSquare,
  FileCheck2,
  FilePlus2,
  FileText,
  FolderOpen,
  GitBranch,
  PenTool,
  Plus,
  Printer,
  Settings,
  Wrench,
} from 'lucide-react';
import { AppModule, DashboardMetrics, Report, School } from '../types';

interface DashboardModuleProps {
  metrics: DashboardMetrics;
  schools: School[];
  reports: Report[];
  onNavigate: (module: AppModule) => void;
  onNewReport: () => void;
  onNewSchool: () => void;
  onSelectSchool: (schoolId: string) => void;
  onOpenReportEditor: (reportId: string) => void;
  onFilterCompletedReports: () => void;
}

export const DashboardModule: React.FC<DashboardModuleProps> = ({
  metrics,
  schools,
  reports,
  onNavigate,
  onNewReport,
  onNewSchool,
  onSelectSchool,
  onOpenReportEditor,
  onFilterCompletedReports,
}) => {
  const kpiCards = [
    { label: 'Escolas cadastradas', value: metrics.totalSchools },
    { label: 'Escolas documentadas', value: metrics.documentedSchools },
    { label: 'Relatórios criados', value: metrics.totalReports },
    { label: 'Relatórios em elaboração', value: metrics.draftReports },
    { label: 'Relatórios concluídos', value: metrics.completedReports },
    { label: 'Fotografias armazenadas', value: metrics.totalPhotos },
    { label: 'Câmeras registradas', value: metrics.totalCamerasRegistered },
    { label: 'Unidades com integração doc.', value: metrics.documentedIntegrations },
  ];

  const shortcuts: {
    label: string;
    description: string;
    icon: React.ReactNode;
    onClick: () => void;
  }[] = [
    {
      label: 'Novo relatório',
      description: 'Iniciar documento técnico individual ou consolidado',
      icon: <FilePlus2 className="w-4 h-4 text-[#1D5FD6]" />,
      onClick: onNewReport,
    },
    {
      label: 'Cadastrar escola',
      description: 'Registrar nova unidade escolar e quantitativos',
      icon: <Plus className="w-4 h-4 text-[#1D5FD6]" />,
      onClick: onNewSchool,
    },
    {
      label: 'Consultar escolas',
      description: 'Acessar fichas individuais e cadastros',
      icon: <Building2 className="w-4 h-4 text-[#1D5FD6]" />,
      onClick: () => onNavigate('schools'),
    },
    {
      label: 'Editor de relatórios',
      description: 'Editar capítulos, tabelas, páginas e formatação',
      icon: <PenTool className="w-4 h-4 text-[#1D5FD6]" />,
      onClick: () => onNavigate('editor'),
    },
    {
      label: 'Registro fotográfico',
      description: 'Enviar, editar, legendar e organizar imagens',
      icon: <Camera className="w-4 h-4 text-[#1D5FD6]" />,
      onClick: () => onNavigate('gallery'),
    },
    {
      label: 'Documentação técnica',
      description: 'Registrar atividades, testes e pendências de campo',
      icon: <Wrench className="w-4 h-4 text-[#1D5FD6]" />,
      onClick: () => onNavigate('technical'),
    },
    {
      label: 'Diagramas de integração',
      description: 'Desenhar fluxos DF360 / CIADE e topologias',
      icon: <GitBranch className="w-4 h-4 text-[#1D5FD6]" />,
      onClick: () => onNavigate('diagrams'),
    },
    {
      label: 'Relatórios concluídos',
      description: 'Visualizar documentos finalizados para entrega',
      icon: <FileCheck2 className="w-4 h-4 text-[#1D5FD6]" />,
      onClick: onFilterCompletedReports,
    },
    {
      label: 'Exportação de documentos',
      description: 'Gerar PDF completo, individual ou fotográfico',
      icon: <Printer className="w-4 h-4 text-[#1D5FD6]" />,
      onClick: () => onNavigate('pdf'),
    },
    {
      label: 'Configurações',
      description: 'Personalizar projeto, capas, página e acessos',
      icon: <Settings className="w-4 h-4 text-[#1D5FD6]" />,
      onClick: () => onNavigate('settings'),
    },
  ];

  return (
    <div className="space-y-8">
      {/* Institutional Intro Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#1D5FD6]">
            Projeto DF360 · Integração do Videomonitoramento Escolar ao CIADE – PMDF
          </p>
          <h2 className="mt-1 text-2xl font-bold text-slate-900">
            Painel Geral de Gestão e Documentação Técnica
          </h2>
          <p className="mt-1 text-sm text-slate-600 max-w-3xl">
            Indicadores consolidados em tempo real a partir das unidades escolares, registros técnicos,
            evidências fotográficas e relatórios armazenados na plataforma.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onNewSchool}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Cadastrar escola
          </button>
          <button
            type="button"
            onClick={onNewReport}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0"
          >
            Novo relatório
          </button>
        </div>
      </div>

      {/* 8 Real-Data KPIs */}
      <section>
        <h3 className="text-sm font-semibold text-slate-800 mb-3">Indicadores Operacionais</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {kpiCards.map((kpi) => (
            <div
              key={kpi.label}
              className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between"
            >
              <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
              <span className="mt-2 text-2xl font-bold text-[#0B1E36] font-mono tabular-nums">
                {kpi.value}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 10 Functional Shortcuts */}
      <section>
        <h3 className="text-sm font-semibold text-slate-800 mb-3">Acesso Rápido aos Módulos</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {shortcuts.map((sc) => (
            <button
              key={sc.label}
              type="button"
              onClick={sc.onClick}
              className="text-left bg-white border border-slate-200 hover:border-[#1D5FD6] rounded-xl p-4 transition-colors group"
            >
              <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center mb-3 group-hover:bg-blue-100 transition-colors">
                {sc.icon}
              </div>
              <div className="text-sm font-semibold text-slate-900">{sc.label}</div>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">{sc.description}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Two-Column Overview: Schools + Reports */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Schools Table */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Unidades Escolares Cadastradas</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Clique em uma unidade para abrir sua ficha técnica individual
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('schools')}
              className="text-xs font-semibold text-[#1D5FD6] hover:underline whitespace-nowrap shrink-0"
            >
              Ver todas
            </button>
          </div>

          {schools.length === 0 ? (
            <div className="p-8 text-center">
              <Building2 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">Nenhuma escola cadastrada até o momento</p>
              <p className="text-xs text-slate-500 mt-1">
                Cadastre as unidades escolares atendidas (ex.: Recanto das Emas – DF) para iniciar a documentação.
              </p>
              <button
                type="button"
                onClick={onNewSchool}
                className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg"
              >
                Cadastrar primeira escola
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Unidade Escolar</th>
                    <th className="py-2.5 px-4">Região</th>
                    <th className="py-2.5 px-4 text-right">Câmeras</th>
                    <th className="py-2.5 px-4">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {schools.slice(0, 6).map((s) => (
                    <tr
                      key={s.id}
                      onClick={() => onSelectSchool(s.id)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 font-medium text-slate-900">{s.name}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">{s.region}</td>
                      <td className="py-2.5 px-4 text-xs font-mono tabular-nums text-right text-slate-700">
                        {s.integratedCameras}/{s.existingCameras}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-700">
                        {s.serviceStatus} · {s.integrationStatus}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Reports */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Relatórios Recentes</h3>
              <p className="text-xs text-slate-500 mt-0.5">Retome a edição de documentos salvos</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-[#1D5FD6] hover:underline whitespace-nowrap shrink-0"
            >
              Gerenciar
            </button>
          </div>

          {reports.length === 0 ? (
            <div className="p-8 text-center">
              <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">Nenhum relatório criado</p>
              <p className="text-xs text-slate-500 mt-1">
                Crie um relatório técnico a partir do modelo institucional de 12 capítulos.
              </p>
              <button
                type="button"
                onClick={onNewReport}
                className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg"
              >
                Criar primeiro relatório
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {reports.slice(0, 6).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onOpenReportEditor(r.id)}
                  className="w-full text-left px-5 py-3.5 hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{r.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {r.status} · {r.type === 'individual' ? 'Individual' : r.type === 'consolidado' ? 'Consolidado' : 'Projeto'} ·{' '}
                      {new Date(r.updatedAt).toLocaleDateString('pt-BR')}
                    </div>
                  </div>
                  <span className="text-xs font-medium text-[#1D5FD6] shrink-0">Abrir</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
