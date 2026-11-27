import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Download,
  FilePlus2,
  GitBranch,
  Network,
  Plus,
  Save,
  Server,
  Shield,
  Trash2,
  Type,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { DEFAULT_CIADE_DIAGRAM_EDGES, DEFAULT_CIADE_DIAGRAM_NODES } from '../constants/templates';
import { api } from '../lib/api';
import { renderDiagramToDataUrl } from '../lib/diagramRenderer';
import { DiagramEdge, DiagramItem, DiagramNode, DiagramNodeKind, Report, School } from '../types';

interface DiagramStudioModuleProps {
  diagrams: DiagramItem[];
  schools: School[];
  reports: Report[];
  initialDiagramId?: string | null;
  onRefreshAll: () => Promise<void>;
  onOpenReportEditor: (reportId: string) => void;
}

export const DiagramStudioModule: React.FC<DiagramStudioModuleProps> = ({
  diagrams,
  schools,
  reports,
  initialDiagramId,
  onRefreshAll,
  onOpenReportEditor,
}) => {
  const [selectedId, setSelectedId] = useState<string>(initialDiagramId || diagrams[0]?.id || '');
  const [draft, setDraft] = useState<DiagramItem | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DiagramItem | null>(null);
  const [targetReportId, setTargetReportId] = useState<string>(reports[0]?.id || '');

  const canvasRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialDiagramId) setSelectedId(initialDiagramId);
    else if (!selectedId && diagrams[0]?.id) setSelectedId(diagrams[0].id);
  }, [initialDiagramId, diagrams]);

  useEffect(() => {
    const found = diagrams.find((d) => d.id === selectedId) || diagrams[0] || null;
    setDraft(found ? structuredClone(found) : null);
    setSelectedNodeId(null);
    setConnectFromId(null);
  }, [selectedId, diagrams]);

  const handleCreateNew = async (template: 'blank' | 'ciade') => {
    const created = await api.diagrams.create({
      title:
        template === 'ciade'
          ? 'Nova Arquitetura DF360 / CIADE'
          : 'Novo Diagrama de Rede / Fluxograma',
      category: template === 'ciade' ? 'Integração CIADE' : 'Topologia de Rede',
      nodes:
        template === 'ciade'
          ? structuredClone(DEFAULT_CIADE_DIAGRAM_NODES)
          : [
              {
                id: `n-${Date.now()}`,
                kind: 'textbox',
                label: 'ELEMENTO INICIAL',
                sublabel: 'Clique para editar propriedades',
                x: 220,
                y: 80,
                width: 260,
                height: 68,
                fillColor: '#F8FAFC',
                borderColor: '#1D5FD6',
                textColor: '#0B1E36',
              },
            ],
      edges: template === 'ciade' ? structuredClone(DEFAULT_CIADE_DIAGRAM_EDGES) : [],
    });
    await onRefreshAll();
    setSelectedId(created.id);
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    setFeedback(null);
    try {
      await api.diagrams.update(draft.id, draft);
      await onRefreshAll();
      setFeedback('Diagrama salvo com sucesso.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await api.diagrams.delete(deleteTarget.id);
    setDeleteTarget(null);
    setSelectedId('');
    await onRefreshAll();
  };

  const addNode = (kind: DiagramNodeKind, defaultLabel: string) => {
    if (!draft) return;
    const node: DiagramNode = {
      id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      kind,
      label: defaultLabel,
      sublabel: '',
      x: 80 + (draft.nodes.length % 4) * 35,
      y: 60 + (draft.nodes.length % 5) * 40,
      width: 220,
      height: 64,
      fillColor: kind === 'ciade' ? '#0B1E36' : '#F8FAFC',
      borderColor: '#1D5FD6',
      textColor: kind === 'ciade' ? '#FFFFFF' : '#0B1E36',
    };
    setDraft({ ...draft, nodes: [...draft.nodes, node] });
    setSelectedNodeId(node.id);
  };

  const handleNodeClick = (nodeId: string) => {
    if (connectFromId && connectFromId !== nodeId && draft) {
      const edge: DiagramEdge = {
        id: `e-${Date.now()}`,
        fromId: connectFromId,
        toId: nodeId,
        color: '#1D5FD6',
        style: 'solid',
        arrowEnd: true,
      };
      setDraft({ ...draft, edges: [...draft.edges, edge] });
      setConnectFromId(null);
      return;
    }
    setSelectedNodeId(nodeId);
  };

  const handlePointerDown = (e: React.PointerEvent, node: DiagramNode) => {
    if (connectFromId) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDraggingNodeId(node.id);
    setDragOffset({
      x: e.clientX - rect.left - node.x,
      y: e.clientY - rect.top - node.y,
    });
    setSelectedNodeId(node.id);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingNodeId || !draft || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = Math.max(8, Math.min(rect.width - 120, Math.round(e.clientX - rect.left - dragOffset.x)));
    const ny = Math.max(8, Math.min(rect.height - 48, Math.round(e.clientY - rect.top - dragOffset.y)));
    setDraft({
      ...draft,
      nodes: draft.nodes.map((n) => (n.id === draggingNodeId ? { ...n, x: nx, y: ny } : n)),
    });
  };

  const handlePointerUp = () => {
    setDraggingNodeId(null);
  };

  const handleExportPng = async () => {
    if (!draft) return;
    const rendered = await renderDiagramToDataUrl(draft);
    const a = document.createElement('a');
    a.href = rendered.dataUrl;
    a.download = `${draft.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}.png`;
    a.click();
  };

  const handleInsertIntoReport = async () => {
    if (!draft || !targetReportId) return;
    const target = reports.find((r) => r.id === targetReportId);
    if (!target) return;
    await api.diagrams.update(draft.id, draft);
    const newSec = {
      id: `sec-diag-${Date.now()}`,
      title: draft.title.toUpperCase(),
      contentHtml: `<p>${draft.description || 'Diagrama técnico de arquitetura e fluxo de integração.'}</p>`,
      pageBreakBefore: true,
      layoutType: 'diagram' as const,
      diagramId: draft.id,
    };
    await api.reports.update(target.id, {
      sections: [...target.sections, newSec],
      createSnapshot: true,
      snapshotSummary: `Diagrama "${draft.title}" inserido`,
    });
    await onRefreshAll();
    onOpenReportEditor(target.id);
  };

  const selectedNode = draft?.nodes.find((n) => n.id === selectedNodeId) || null;

  const renderNodeIcon = (kind: DiagramNodeKind) => {
    switch (kind) {
      case 'camera':
        return <Camera className="w-3.5 h-3.5 shrink-0" />;
      case 'network':
      case 'switch':
        return <Network className="w-3.5 h-3.5 shrink-0" />;
      case 'server':
        return <Server className="w-3.5 h-3.5 shrink-0" />;
      case 'ciade':
        return <Shield className="w-3.5 h-3.5 shrink-0" />;
      default:
        return <Type className="w-3.5 h-3.5 shrink-0" />;
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Estúdio de Diagramas e Representações Visuais</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Crie fluxogramas, topologias de rede e diagramas personalizáveis para inserir diretamente nos relatórios.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={draft?.id || ''}
            onChange={(e) => setSelectedId(e.target.value)}
            className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white max-w-[240px]"
          >
            {diagrams.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => handleCreateNew('ciade')}
            className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            + Modelo DF360/CIADE
          </button>
          <button
            type="button"
            onClick={() => handleCreateNew('blank')}
            className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            + Diagrama em branco
          </button>
          {draft && (
            <>
              <button
                type="button"
                onClick={handleExportPng}
                className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                PNG
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1D5FD6] hover:bg-blue-700 rounded-lg inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Salvando...' : 'Salvar diagrama'}
              </button>
            </>
          )}
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 font-medium">
          {feedback}
        </div>
      )}

      {draft && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Canvas + Palette */}
          <div className="lg:col-span-9 space-y-3">
            {/* Element Creation Toolbar */}
            <div className="bg-white border border-slate-200 rounded-xl p-2.5 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-600 px-1">Adicionar elemento:</span>
              <button
                type="button"
                onClick={() => addNode('camera', 'CÂMERAS / CAPTAÇÃO')}
                className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1"
              >
                <Camera className="w-3.5 h-3.5 text-[#1D5FD6]" />
                Câmeras
              </button>
              <button
                type="button"
                onClick={() => addNode('network', 'INFRAESTRUTURA DE REDE')}
                className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1"
              >
                <Network className="w-3.5 h-3.5 text-[#1D5FD6]" />
                Rede / Switch
              </button>
              <button
                type="button"
                onClick={() => addNode('server', 'SERVIDOR / NVR')}
                className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1"
              >
                <Server className="w-3.5 h-3.5 text-[#1D5FD6]" />
                Servidor / Integração
              </button>
              <button
                type="button"
                onClick={() => addNode('ciade', 'CIADE – PMDF')}
                className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1"
              >
                <Shield className="w-3.5 h-3.5 text-[#0B1E36]" />
                CIADE
              </button>
              <button
                type="button"
                onClick={() => addNode('textbox', 'CAIXA DE TEXTO')}
                className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1"
              >
                <Type className="w-3.5 h-3.5 text-slate-700" />
                Texto
              </button>
              <div className="h-5 w-px bg-slate-200 mx-1" />
              <button
                type="button"
                disabled={!selectedNodeId}
                onClick={() => setConnectFromId(selectedNodeId)}
                className={`px-2.5 py-1.5 rounded-lg border inline-flex items-center gap-1 disabled:opacity-40 ${
                  connectFromId
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <ArrowRight className="w-3.5 h-3.5" />
                {connectFromId ? 'Clique no bloco de destino...' : 'Conectar seta a partir do bloco'}
              </button>
            </div>

            {/* Interactive Canvas */}
            <div
              ref={canvasRef}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              style={{
                backgroundImage:
                  'linear-gradient(to right, #f1f5f9 1px, transparent 1px), linear-gradient(to bottom, #f1f5f9 1px, transparent 1px)',
                backgroundSize: '24px 24px',
              }}
              className="relative bg-white border border-slate-200 rounded-xl h-[580px] overflow-auto select-none"
            >
              {/* SVG Edges Overlay */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none">
                <defs>
                  <marker
                    id="diag-arrow"
                    markerWidth="10"
                    markerHeight="8"
                    refX="9"
                    refY="4"
                    orient="auto"
                  >
                    <polygon points="0 0, 10 4, 0 8" fill="#1D5FD6" />
                  </marker>
                </defs>
                {draft.edges.map((edge) => {
                  const from = draft.nodes.find((n) => n.id === edge.fromId);
                  const to = draft.nodes.find((n) => n.id === edge.toId);
                  if (!from || !to) return null;
                  const x1 = from.x + from.width / 2;
                  const y1 = from.y + from.height;
                  const x2 = to.x + to.width / 2;
                  const y2 = to.y;
                  return (
                    <line
                      key={edge.id}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={edge.color || '#1D5FD6'}
                      strokeWidth="2"
                      strokeDasharray={edge.style === 'dashed' ? '6 4' : undefined}
                      markerEnd={edge.arrowEnd ? 'url(#diag-arrow)' : undefined}
                    />
                  );
                })}
              </svg>

              {/* Draggable Nodes */}
              {draft.nodes.map((node) => {
                const isSelected = node.id === selectedNodeId;
                return (
                  <div
                    key={node.id}
                    onPointerDown={(e) => handlePointerDown(e, node)}
                    onClick={() => handleNodeClick(node.id)}
                    style={{
                      left: node.x,
                      top: node.y,
                      width: node.width,
                      height: node.height,
                      backgroundColor: node.fillColor,
                      borderColor: isSelected ? '#F59E0B' : node.borderColor,
                      color: node.textColor,
                    }}
                    className={`absolute rounded-lg border-2 px-3 py-2 cursor-move flex flex-col items-center justify-center text-center shadow-sm ${
                      isSelected ? 'ring-2 ring-amber-400/50' : ''
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold leading-tight">
                      {renderNodeIcon(node.kind)}
                      <span>{node.label}</span>
                    </div>
                    {node.sublabel && (
                      <div className="text-[10px] opacity-80 mt-0.5 line-clamp-2">
                        {node.sublabel}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Properties Inspector */}
          <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-4 space-y-4 text-xs">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Propriedades do Diagrama</h3>
              <div className="mt-2.5 space-y-2.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Título</label>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Unidade escolar (opcional)</label>
                  <select
                    value={draft.schoolId || ''}
                    onChange={(e) => setDraft({ ...draft, schoolId: e.target.value || null })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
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
                  <label className="block font-medium text-slate-700 mb-1">Descrição</label>
                  <textarea
                    rows={2}
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
              </div>
            </div>

            {selectedNode && (
              <div className="pt-3 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-slate-900">Bloco Selecionado</h4>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft({
                        ...draft,
                        nodes: draft.nodes.filter((n) => n.id !== selectedNode.id),
                        edges: draft.edges.filter(
                          (e) => e.fromId !== selectedNode.id && e.toId !== selectedNode.id
                        ),
                      });
                      setSelectedNodeId(null);
                    }}
                    className="text-red-600 hover:underline"
                  >
                    Remover bloco
                  </button>
                </div>

                <div>
                  <label className="block text-slate-600 mb-1">Texto principal</label>
                  <input
                    type="text"
                    value={selectedNode.label}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        nodes: draft.nodes.map((n) =>
                          n.id === selectedNode.id ? { ...n, label: e.target.value } : n
                        ),
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Subtítulo / Detalhe</label>
                  <input
                    type="text"
                    value={selectedNode.sublabel || ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        nodes: draft.nodes.map((n) =>
                          n.id === selectedNode.id ? { ...n, sublabel: e.target.value } : n
                        ),
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-600 mb-1">Largura</label>
                    <input
                      type="number"
                      min={100}
                      max={500}
                      value={selectedNode.width}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          nodes: draft.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, width: Number(e.target.value) } : n
                          ),
                        })
                      }
                      className="w-full px-2 py-1 border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Altura</label>
                    <input
                      type="number"
                      min={44}
                      max={200}
                      value={selectedNode.height}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          nodes: draft.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, height: Number(e.target.value) } : n
                          ),
                        })
                      }
                      className="w-full px-2 py-1 border border-slate-300 rounded font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Fundo</span>
                    <input
                      type="color"
                      value={selectedNode.fillColor}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          nodes: draft.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, fillColor: e.target.value } : n
                          ),
                        })
                      }
                      className="w-full h-7 rounded border border-slate-300"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Borda</span>
                    <input
                      type="color"
                      value={selectedNode.borderColor}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          nodes: draft.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, borderColor: e.target.value } : n
                          ),
                        })
                      }
                      className="w-full h-7 rounded border border-slate-300"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Texto</span>
                    <input
                      type="color"
                      value={selectedNode.textColor}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          nodes: draft.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, textColor: e.target.value } : n
                          ),
                        })
                      }
                      className="w-full h-7 rounded border border-slate-300"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Connections list */}
            {draft.edges.length > 0 && (
              <div className="pt-3 border-t border-slate-200 space-y-1.5">
                <h4 className="font-bold text-slate-900">Conexões ({draft.edges.length})</h4>
                <div className="max-h-32 overflow-y-auto space-y-1">
                  {draft.edges.map((edge) => {
                    const fromLabel =
                      draft.nodes.find((n) => n.id === edge.fromId)?.label || 'Origem';
                    const toLabel =
                      draft.nodes.find((n) => n.id === edge.toId)?.label || 'Destino';
                    return (
                      <div
                        key={edge.id}
                        className="flex items-center justify-between gap-2 bg-slate-50 px-2 py-1 rounded text-[11px]"
                      >
                        <span className="truncate">
                          {fromLabel} → {toLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              edges: draft.edges.filter((x) => x.id !== edge.id),
                            })
                          }
                          className="text-red-600 hover:underline shrink-0"
                        >
                          Remover
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Insert into report */}
            {reports.length > 0 && (
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <h4 className="font-bold text-slate-900">Inserir em Relatório</h4>
                <select
                  value={targetReportId}
                  onChange={(e) => setTargetReportId(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  {reports.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleInsertIntoReport}
                  className="w-full py-2 px-3 bg-[#0B1E36] hover:bg-slate-800 text-white font-semibold rounded-lg"
                >
                  Inserir diagrama no relatório
                </button>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeleteTarget(draft)}
                className="text-red-600 hover:underline inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir diagrama
              </button>
            </div>
          </aside>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Excluir diagrama"
        description={`Deseja excluir permanentemente o diagrama "${deleteTarget?.title}"?`}
        confirmLabel="Excluir"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
