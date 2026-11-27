import React, { useEffect, useState } from 'react';
import { Save, Shield, Trash2, UserPlus, Users } from 'lucide-react';
import { api } from '../lib/api';
import { AppSettings, AuthUser, UserRole } from '../types';

interface SettingsModuleProps {
  settings: AppSettings;
  currentUser: AuthUser;
  onRefreshAll: () => Promise<void>;
}

export const SettingsModule: React.FC<SettingsModuleProps> = ({
  settings,
  currentUser,
  onRefreshAll,
}) => {
  const [form, setForm] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // User accounts (admin only)
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('tecnico');
  const [userError, setUserError] = useState<string | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    if (currentUser.role === 'admin') {
      api.users.list().then(setUsers).catch(() => setUsers([]));
    }
  }, [currentUser.role]);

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

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserError(null);
    try {
      await api.users.create({
        name: newUserName,
        email: newUserEmail,
        password: newUserPassword,
        role: newUserRole,
      });
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      const updated = await api.users.list();
      setUsers(updated);
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Erro ao criar usuário.');
    }
  };

  const handleDeleteUser = async (id: string) => {
    await api.users.delete(id);
    setUsers(await api.users.list());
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

      {/* Access Control (Admin Only) */}
      {currentUser.role === 'admin' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Shield className="w-4 h-4 text-[#1D5FD6]" />
            <h3 className="text-base font-bold text-slate-900">Controle de Acesso e Usuários</h3>
          </div>

          {userError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {userError}
            </div>
          )}

          <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
            <input
              type="text"
              required
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder="Nome completo"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              type="email"
              required
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              placeholder="E-mail"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              type="password"
              required
              minLength={6}
              value={newUserPassword}
              onChange={(e) => setNewUserPassword(e.target.value)}
              placeholder="Senha (mín. 6)"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <select
              value={newUserRole}
              onChange={(e) => setNewUserRole(e.target.value as UserRole)}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="tecnico">Responsável Técnico</option>
              <option value="admin">Administrador</option>
              <option value="leitor">Somente Leitura</option>
            </select>
            <button
              type="submit"
              className="px-4 py-2 bg-[#0B1E36] hover:bg-slate-800 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Cadastrar usuário
            </button>
          </form>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4">Nome</th>
                  <th className="py-2.5 px-4">E-mail</th>
                  <th className="py-2.5 px-4">Perfil</th>
                  <th className="py-2.5 px-4 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{u.name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{u.email}</td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {u.role === 'admin'
                        ? 'Administrador'
                        : u.role === 'tecnico'
                        ? 'Responsável Técnico'
                        : 'Somente Leitura'}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {u.id !== currentUser.id ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u.id)}
                          className="text-red-600 hover:underline inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remover
                        </button>
                      ) : (
                        <span className="text-slate-400">Sessão atual</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
