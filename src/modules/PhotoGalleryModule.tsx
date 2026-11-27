import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Crop,
  FilePlus2,
  FolderPlus,
  Pencil,
  RotateCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AuthImage } from '../components/AuthImage';
import { ConfirmModal } from '../components/ConfirmModal';
import { api, fetchPrivateBlob, blobToDataUrl } from '../lib/api';
import { PhotoCategory, PhotoItem, Report, ReportSection, School } from '../types';

interface PhotoGalleryModuleProps {
  schools: School[];
  photos: PhotoItem[];
  categories: PhotoCategory[];
  reports: Report[];
  initialSchoolId?: string | null;
  onRefreshAll: () => Promise<void>;
  onOpenReportEditor: (reportId: string) => void;
}

export const PhotoGalleryModule: React.FC<PhotoGalleryModuleProps> = ({
  schools,
  photos,
  categories,
  reports,
  initialSchoolId,
  onRefreshAll,
  onOpenReportEditor,
}) => {
  const [filterSchoolId, setFilterSchoolId] = useState<string>(initialSchoolId || '');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [filterDate, setFilterDate] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Upload state
  const [uploadSchoolId, setUploadSchoolId] = useState<string>(
    initialSchoolId || schools[0]?.id || ''
  );
  const [uploadCategory, setUploadCategory] = useState<string>(
    categories[0]?.name || 'Fachada da unidade escolar'
  );
  const [uploadDate, setUploadDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [uploadLocation, setUploadLocation] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // New category
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showAddCategory, setShowAddCategory] = useState(false);

  // Selection for generating report photo pages
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showComposeModal, setShowComposeModal] = useState(false);
  const [composeTargetReportId, setComposeTargetReportId] = useState<string>(reports[0]?.id || 'NEW');
  const [composeLayout, setComposeLayout] = useState<'1' | '2' | '3' | '4' | 'custom'>('2');
  const [composeCols, setComposeCols] = useState(2);

  // Edit metadata / Image editor modal
  const [editingPhoto, setEditingPhoto] = useState<PhotoItem | null>(null);
  const [editForm, setEditForm] = useState<Partial<PhotoItem>>({});
  const [imageEditorPhoto, setImageEditorPhoto] = useState<PhotoItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PhotoItem | null>(null);
  const [refreshMap, setRefreshMap] = useState<Record<string, number>>({});

  useEffect(() => {
    if (initialSchoolId) {
      setFilterSchoolId(initialSchoolId);
      setUploadSchoolId(initialSchoolId);
    } else if (!uploadSchoolId && schools[0]?.id) {
      setUploadSchoolId(schools[0].id);
    }
  }, [initialSchoolId, schools]);

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (!uploadSchoolId) {
      setUploadError('Cadastre e selecione uma unidade escolar antes de enviar fotografias.');
      return;
    }
    setUploadError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      Array.from(fileList).forEach((f) => fd.append('files', f));
      fd.append('schoolId', uploadSchoolId);
      fd.append('category', uploadCategory);
      fd.append('capturedDate', uploadDate);
      fd.append('location', uploadLocation);
      await api.photos.upload(fd);
      await onRefreshAll();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Falha no envio das fotografias.');
    } finally {
      setUploading(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    await api.photoCategories.create(newCategoryName.trim());
    setUploadCategory(newCategoryName.trim());
    setNewCategoryName('');
    setShowAddCategory(false);
    await onRefreshAll();
  };

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPhoto) return;
    await api.photos.updateMeta(editingPhoto.id, editForm);
    setEditingPhoto(null);
    await onRefreshAll();
  };

  const handleDeletePhoto = async () => {
    if (!deleteTarget) return;
    await api.photos.delete(deleteTarget.id);
    setSelectedIds((prev) => prev.filter((x) => x !== deleteTarget.id));
    setDeleteTarget(null);
    await onRefreshAll();
  };

  const handleReplacePhotoFile = async (photoId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    await api.photos.replaceImage(photoId, fd);
    setRefreshMap((prev) => ({ ...prev, [photoId]: (prev[photoId] || 0) + 1 }));
    await onRefreshAll();
  };

  const handleGeneratePhotoPages = async () => {
    const chosen = photos.filter((p) => selectedIds.includes(p.id));
    if (chosen.length === 0) return;

    const newSection: ReportSection = {
      id: `sec-photo-${Date.now()}`,
      title: 'REGISTRO FOTOGRÁFICO SELECIONADO',
      contentHtml: `<p>Registro fotográfico composto por ${chosen.length} fotografia(s) vinculada(s) às unidades escolares.</p>`,
      pageBreakBefore: true,
      layoutType: 'photo_grid',
      photoLayout: composeLayout,
      customGridCols: composeLayout === 'custom' ? composeCols : undefined,
      photoEntries: chosen.map((p) => ({
        photoId: p.id,
        caption: p.caption || p.title || 'Registro fotográfico',
      })),
    };

    let targetId = composeTargetReportId;
    if (targetId === 'NEW' || !reports.some((r) => r.id === targetId)) {
      const schoolIds = Array.from(
        new Set(chosen.map((p) => p.schoolId).filter((id): id is string => Boolean(id)))
      );
      const created = await api.reports.create({
        title: `Registro Fotográfico – ${new Date().toLocaleDateString('pt-BR')}`,
        type: schoolIds.length > 1 ? 'consolidado' : 'individual',
        schoolIds,
      });
      targetId = created.id;
      await api.reports.update(created.id, {
        sections: [...created.sections, newSection],
        createSnapshot: true,
        snapshotSummary: 'Páginas fotográficas geradas automaticamente',
      });
    } else {
      const targetReport = reports.find((r) => r.id === targetId)!;
      await api.reports.update(targetId, {
        sections: [...targetReport.sections, newSection],
        createSnapshot: true,
        snapshotSummary: 'Páginas fotográficas inseridas pela galeria',
      });
    }

    await onRefreshAll();
    setShowComposeModal(false);
    setSelectedIds([]);
    onOpenReportEditor(targetId);
  };

  const filteredPhotos = photos.filter((p) => {
    if (filterSchoolId && p.schoolId !== filterSchoolId) return false;
    if (filterCategory && p.category !== filterCategory) return false;
    if (filterDate && p.capturedDate !== filterDate) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.caption.toLowerCase().includes(q) ||
        p.technicalDescription.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header + Selection Action */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Sistema Avançado de Fotografias</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload múltiplo privado, edição de imagem (recorte, rotação, redimensionamento), legendas e geração de páginas fotográficas.
          </p>
        </div>
        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => setShowComposeModal(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1E36] hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-4 h-4" />
            Gerar página fotográfica ({selectedIds.length} selecionada(s))
          </button>
        )}
      </div>

      {/* Upload Dropzone Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Unidade escolar *</label>
            <select
              value={uploadSchoolId}
              onChange={(e) => setUploadSchoolId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {schools.length === 0 && <option value="">Cadastre uma escola primeiro</option>}
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-700">Categoria</label>
              <button
                type="button"
                onClick={() => setShowAddCategory((v) => !v)}
                className="text-[11px] font-semibold text-[#1D5FD6] hover:underline"
              >
                + Nova categoria
              </button>
            </div>
            <select
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Data do registro</label>
            <input
              type="date"
              value={uploadDate}
              onChange={(e) => setUploadDate(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Local / Ambiente</label>
            <input
              type="text"
              value={uploadLocation}
              onChange={(e) => setUploadLocation(e.target.value)}
              placeholder="Ex.: Pátio central / Rack 01"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {showAddCategory && (
          <form onSubmit={handleAddCategory} className="flex items-center gap-2 pt-1">
            <input
              type="text"
              required
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="Nome da nova categoria..."
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-64"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1D5FD6] rounded-lg inline-flex items-center gap-1"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Criar
            </button>
          </form>
        )}

        {uploadError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {uploadError}
          </div>
        )}

        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleUploadFiles(e.dataTransfer.files);
          }}
          className={`block border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
            dragOver
              ? 'border-[#1D5FD6] bg-blue-50'
              : 'border-slate-300 hover:border-[#1D5FD6] bg-slate-50/70'
          }`}
        >
          <Upload className="w-7 h-7 text-[#1D5FD6] mx-auto mb-2" />
          <div className="text-sm font-semibold text-slate-800">
            {uploading
              ? 'Enviando fotografias para armazenamento privado...'
              : 'Arraste e solte fotografias aqui ou clique para selecionar múltiplos arquivos'}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Compatível com computador, notebook, tablet e celular (JPG, PNG, WebP)
          </p>
          <input
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => handleUploadFiles(e.target.files)}
          />
        </label>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="flex items-center gap-2 border border-slate-300 rounded-lg px-3 py-1.5">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar legenda ou descrição..."
            className="w-full text-xs focus:outline-none"
          />
        </div>
        <select
          value={filterSchoolId}
          onChange={(e) => setFilterSchoolId(e.target.value)}
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">Todas as escolas</option>
          {schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">Todas as categorias</option>
          {categories.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={filterDate}
          onChange={(e) => setFilterDate(e.target.value)}
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
        />
      </div>

      {/* Photo Grid */}
      {filteredPhotos.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Camera className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-800">Nenhuma fotografia encontrada</h3>
          <p className="text-xs text-slate-500 mt-1">
            Envie fotografias reais das vistorias, câmeras, racks, infraestrutura e testes realizados.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredPhotos.map((photo) => {
            const selected = selectedIds.includes(photo.id);
            const schoolName = schools.find((s) => s.id === photo.schoolId)?.name || 'Escola';
            return (
              <div
                key={photo.id}
                className={`bg-white border rounded-xl overflow-hidden transition-colors ${
                  selected ? 'border-[#1D5FD6] ring-2 ring-blue-500/20' : 'border-slate-200'
                }`}
              >
                <div className="relative aspect-[4/3] bg-slate-100">
                  <AuthImage
                    photoId={photo.id}
                    alt={photo.caption || photo.title}
                    refreshKey={refreshMap[photo.id] || 0}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds((prev) =>
                        selected ? prev.filter((x) => x !== photo.id) : [...prev, photo.id]
                      )
                    }
                    className={`absolute top-2.5 left-2.5 w-6 h-6 rounded-md border flex items-center justify-center transition-colors ${
                      selected
                        ? 'bg-[#1D5FD6] border-[#1D5FD6] text-white'
                        : 'bg-white/90 border-slate-300 text-transparent hover:border-[#1D5FD6]'
                    }`}
                    title="Selecionar para composição"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-900 line-clamp-2">
                    {photo.caption || photo.title}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {schoolName} · {photo.category}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                    {photo.capturedDate || 'Sem data'} {photo.location ? `· ${photo.location}` : ''}
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPhoto(photo);
                        setEditForm({ ...photo });
                      }}
                      className="px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 rounded inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3 h-3" />
                      Legenda
                    </button>
                    <button
                      type="button"
                      onClick={() => setImageEditorPhoto(photo)}
                      className="px-2 py-1 text-[11px] font-medium text-[#1D5FD6] hover:bg-blue-50 rounded inline-flex items-center gap-1"
                    >
                      <Crop className="w-3 h-3" />
                      Editar imagem
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(photo)}
                      className="p-1 text-red-600 hover:bg-red-50 rounded"
                      title="Excluir fotografia"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Metadata Modal */}
      {editingPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h4 className="text-base font-bold text-slate-900">Editar Dados da Fotografia</h4>
              <button type="button" onClick={() => setEditingPhoto(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveMetadata} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Legenda para o relatório</label>
                <input
                  type="text"
                  value={editForm.caption || ''}
                  onChange={(e) => setEditForm({ ...editForm, caption: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Descrição técnica</label>
                <textarea
                  rows={3}
                  value={editForm.technicalDescription || ''}
                  onChange={(e) =>
                    setEditForm({ ...editForm, technicalDescription: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Unidade escolar</label>
                  <select
                    value={editForm.schoolId || ''}
                    onChange={(e) => setEditForm({ ...editForm, schoolId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {schools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Categoria</label>
                  <select
                    value={editForm.category || ''}
                    onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Data</label>
                  <input
                    type="date"
                    value={editForm.capturedDate || ''}
                    onChange={(e) => setEditForm({ ...editForm, capturedDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Local</label>
                  <input
                    type="text"
                    value={editForm.location || ''}
                    onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <label className="text-xs font-medium text-[#1D5FD6] hover:underline cursor-pointer">
                  Substituir arquivo da imagem
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        await handleReplacePhotoFile(editingPhoto.id, f);
                        setEditingPhoto(null);
                      }
                    }}
                  />
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingPhoto(null)}
                    className="px-3.5 py-2 border border-slate-300 rounded-lg"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#1D5FD6] text-white font-semibold rounded-lg"
                  >
                    Salvar dados
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Image Crop / Rotate / Resize Modal */}
      {imageEditorPhoto && (
        <ImageTransformModal
          photo={imageEditorPhoto}
          onClose={() => setImageEditorPhoto(null)}
          onSaved={async () => {
            setRefreshMap((prev) => ({
              ...prev,
              [imageEditorPhoto.id]: (prev[imageEditorPhoto.id] || 0) + 1,
            }));
            setImageEditorPhoto(null);
            await onRefreshAll();
          }}
        />
      )}

      {/* Auto-compose Photo Pages Modal */}
      {showComposeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <h4 className="text-base font-bold text-slate-900">
              Gerar Páginas de Registro Fotográfico
            </h4>
            <p className="text-xs text-slate-500">
              {selectedIds.length} fotografia(s) selecionada(s) serão inseridas com suas respectivas legendas.
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Composição por página</label>
                <select
                  value={composeLayout}
                  onChange={(e) =>
                    setComposeLayout(e.target.value as '1' | '2' | '3' | '4' | 'custom')
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="1">1 fotografia por página</option>
                  <option value="2">2 fotografias por página</option>
                  <option value="3">3 fotografias por página</option>
                  <option value="4">4 fotografias por página</option>
                  <option value="custom">Grade personalizada</option>
                </select>
              </div>
              {composeLayout === 'custom' && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Colunas na grade (1 a 4)</label>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    value={composeCols}
                    onChange={(e) => setComposeCols(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">Relatório de destino</label>
                <select
                  value={composeTargetReportId}
                  onChange={(e) => setComposeTargetReportId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="NEW">Criar novo relatório com estas páginas</option>
                  {reports.map((r) => (
                    <option key={r.id} value={r.id}>
                      Inserir em: {r.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowComposeModal(false)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleGeneratePhotoPages}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1D5FD6] rounded-lg"
              >
                Gerar e abrir no editor
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Excluir fotografia"
        description={`Tem certeza que deseja excluir permanentemente "${deleteTarget?.caption || deleteTarget?.title}" do armazenamento privado?`}
        confirmLabel="Excluir fotografia"
        onConfirm={handleDeletePhoto}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

// Interactive Canvas Image Editor (Rotate, Crop, Resize)
const ImageTransformModal: React.FC<{
  photo: PhotoItem;
  onClose: () => void;
  onSaved: () => void;
}> = ({ photo, onClose, onSaved }) => {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [rotation, setRotation] = useState(0);
  const [scalePct, setScalePct] = useState(100);
  const [cropX, setCropX] = useState(0);
  const [cropY, setCropY] = useState(0);
  const [cropW, setCropW] = useState(100);
  const [cropH, setCropH] = useState(100);
  const [saving, setSaving] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    fetchPrivateBlob(api.photos.contentUrl(photo.id))
      .then(blobToDataUrl)
      .then((url) => {
        const img = new Image();
        img.onload = () => {
          imgRef.current = img;
          setDataUrl(url);
        };
        img.src = url;
      });
  }, [photo.id]);

  useEffect(() => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !dataUrl) return;

    const rad = (rotation * Math.PI) / 180;
    const rotated = rotation % 180 !== 0;
    const baseW = rotated ? img.naturalHeight : img.naturalWidth;
    const baseH = rotated ? img.naturalWidth : img.naturalHeight;

    const sx = Math.round((cropX / 100) * baseW);
    const sy = Math.round((cropY / 100) * baseH);
    const sw = Math.max(20, Math.round((cropW / 100) * baseW));
    const sh = Math.max(20, Math.round((cropH / 100) * baseH));

    const outW = Math.max(50, Math.round(sw * (scalePct / 100)));
    const outH = Math.max(50, Math.round(sh * (scalePct / 100)));

    // Render full rotated onto temp canvas first
    const temp = document.createElement('canvas');
    temp.width = baseW;
    temp.height = baseH;
    const tctx = temp.getContext('2d')!;
    tctx.translate(baseW / 2, baseH / 2);
    tctx.rotate(rad);
    tctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(temp, sx, sy, sw, sh, 0, 0, outW, outH);
  }, [dataUrl, rotation, scalePct, cropX, cropY, cropW, cropH]);

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaving(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.92)
      );
      if (!blob) return;
      const fd = new FormData();
      fd.append('file', blob, `${photo.title || 'edited'}.jpg`);
      fd.append('width', String(canvas.width));
      fd.append('height', String(canvas.height));
      await api.photos.replaceImage(photo.id, fd);
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h4 className="text-base font-bold text-slate-900">
            Editor de Imagem – Recorte, Rotação e Redimensionamento
          </h4>
          <button type="button" onClick={onClose}>
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 bg-slate-100 border border-slate-200 rounded-lg p-3 flex items-center justify-center max-h-[380px] overflow-hidden">
            <canvas ref={canvasRef} className="max-w-full max-h-[350px] object-contain shadow-sm" />
          </div>

          <div className="lg:col-span-4 space-y-4 text-xs">
            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              className="w-full py-2 px-3 border border-slate-300 rounded-lg font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Girar 90° ({rotation}°)
            </button>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Redimensionamento: {scalePct}%
              </label>
              <input
                type="range"
                min={20}
                max={100}
                value={scalePct}
                onChange={(e) => setScalePct(Number(e.target.value))}
                className="w-full"
              />
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="font-semibold text-slate-800">Área de Recorte (%)</div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] text-slate-500">Início X (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    value={cropX}
                    onChange={(e) => setCropX(Number(e.target.value))}
                    className="w-full px-2 py-1 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-500">Início Y (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    value={cropY}
                    onChange={(e) => setCropY(Number(e.target.value))}
                    className="w-full px-2 py-1 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-500">Largura (%)</label>
                  <input
                    type="number"
                    min={10}
                    max={100 - cropX}
                    value={cropW}
                    onChange={(e) => setCropW(Number(e.target.value))}
                    className="w-full px-2 py-1 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-500">Altura (%)</label>
                  <input
                    type="number"
                    min={10}
                    max={100 - cropY}
                    value={cropH}
                    onChange={(e) => setCropH(Number(e.target.value))}
                    className="w-full px-2 py-1 border border-slate-300 rounded font-mono"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs border border-slate-300 rounded-lg"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-5 py-2 text-xs font-semibold text-white bg-[#1D5FD6] rounded-lg"
          >
            {saving ? 'Aplicando...' : 'Salvar imagem editada'}
          </button>
        </div>
      </div>
    </div>
  );
};
