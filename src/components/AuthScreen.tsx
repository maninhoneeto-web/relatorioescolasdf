import React, { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import { AuthUser } from '../types';
import { BrandMark } from './BrandMark';

interface AuthScreenProps {
  initialized: boolean;
  onAuthenticated: (user: AuthUser) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ initialized, onAuthenticated }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!initialized) {
      if (!name.trim()) {
        setError('Informe o nome completo do administrador responsável.');
        return;
      }
      if (password.length < 6) {
        setError('A senha deve conter pelo menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('As senhas informadas não conferem.');
        return;
      }
    }

    setLoading(true);
    try {
      const res = initialized
        ? await api.auth.login({ email, password })
        : await api.auth.bootstrap({ name, email, password });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha na autenticação.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1E36] flex items-center justify-center p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white rounded-2xl overflow-hidden shadow-2xl border border-slate-800/40">
        {/* Institutional Left Panel */}
        <div className="lg:col-span-5 bg-[#0F294A] text-white p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3.5">
              <BrandMark size={44} variant="light" />
              <div>
                <h1 className="text-xl font-bold tracking-tight text-white">RELATÓRIO 360 DF</h1>
                <p className="text-xs text-blue-200 tracking-wide mt-0.5">
                  GESTÃO, DOCUMENTAÇÃO E RELATÓRIOS TÉCNICOS
                </p>
              </div>
            </div>

            <div className="mt-10 space-y-4">
              <h2 className="text-lg font-semibold text-white leading-snug">
                Projeto DF360 – Integração do Videomonitoramento Escolar ao CIADE
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Plataforma institucional para elaboração, organização, armazenamento privado e emissão
                de relatórios técnicos e fotográficos das unidades escolares do Distrito Federal.
              </p>
            </div>
          </div>

          <div className="pt-8 border-t border-white/10 space-y-2.5 text-xs text-slate-300">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-300 shrink-0" />
              <span>Acesso autenticado com armazenamento privado de mídias</span>
            </div>
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-300 shrink-0" />
              <span>Banco de dados persistente e histórico de versões</span>
            </div>
          </div>
        </div>

        {/* Form Panel */}
        <div className="lg:col-span-7 p-8 sm:p-10 bg-white">
          <div className="max-w-md mx-auto">
            <h2 className="text-2xl font-bold text-slate-900">
              {initialized ? 'Acesso à Plataforma' : 'Configuração Inicial de Administrador'}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {initialized
                ? 'Informe suas credenciais técnicas para acessar os registros e relatórios.'
                : 'Primeiro acesso identificado. Cadastre a conta administrativa principal para proteger os dados e arquivos da plataforma.'}
            </p>

            {error && (
              <div className="mt-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {!initialized && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Nome completo do Administrador / Responsável Técnico
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Coordenação Técnica DF360"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#1D5FD6]"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  E-mail institucional ou técnico
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="responsavel@instituicao.df.gov.br"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#1D5FD6]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Senha de acesso
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo de 6 caracteres"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#1D5FD6]"
                />
              </div>

              {!initialized && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Confirmar senha
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita a senha definida"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#1D5FD6]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-2.5 px-4 bg-[#1D5FD6] hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
              >
                {loading
                  ? 'Validando acesso...'
                  : initialized
                  ? 'Entrar no Sistema'
                  : 'Concluir Configuração e Acessar'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
