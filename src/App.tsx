import React, { useCallback, useEffect, useState } from 'react';
import {
  FileText,
  LogOut,
  Menu,
  PenTool,
  Settings,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { BrandMark } from './components/BrandMark';
import { DEFAULT_SETTINGS } from './constants/templates';
import { api, getAuthToken, setAuthToken } from './lib/api';
import { DocumentEditorModule } from './modules/DocumentEditorModule';
import { ReportsModule } from './modules/ReportsModule';
import { SettingsModule } from './modules/SettingsModule';
import {
  AppSettings,
  AuthUser,
  DiagramItem,
  PhotoItem,
  Report,
  School,
} from './types';

type SimpleTab = 'reports' | 'editor' | 'settings';

const NAV_ITEMS: { id: SimpleTab; label: string; icon: React.ReactNode }[] = [
  { id: 'reports', label: 'Laudos e Relatórios', icon: <FileText className="w-4 h-4" /> },
  { id: 'editor', label: 'Editor e PDF', icon: <PenTool className="w-4 h-4" /> },
  { id: 'settings', label: 'Configurações', icon: <Settings className="w-4 h-4" /> },
];

export default function App() {
  const [authInitialized, setAuthInitialized] = useState<boolean | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<SimpleTab>('reports');
  const [loadingData, setLoadingData] = useState(false);

  const [schools, setSchools] = useState<School[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [diagrams, setDiagrams] = useState<DiagramItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [activeReportId, setActiveReportId] = useState<string | null>(null);
  const [openReportCreate, setOpenReportCreate] = useState(false);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const status = await api.auth.status();
        if (!active) return;
        setAuthInitialized(status.initialized);
        if (status.initialized && getAuthToken()) {
          try {
            const me = await api.auth.me();
            if (active && me.user) {
              setCurrentUser(me.user);
            }
          } catch {
            setAuthToken(null);
          }
        }
      } catch {
        if (active) setAuthInitialized(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  const refreshAllData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [sc, rp, ph, dg, st] = await Promise.all([
        api.schools.list(),
        api.reports.list(),
        api.photos.list(),
        api.diagrams.list(),
        api.settings.get(),
      ]);
      setSchools(sc);
      setReports(rp);
      setPhotos(ph);
      setDiagrams(dg);
      setSettings(st);
      setActiveReportId((prev) => prev || (rp[0]?.id ?? null));
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (currentUser) {
      refreshAllData();
    }
  }, [currentUser, refreshAllData]);

  const handleLogout = async () => {
    try {
      await api.auth.logout();
    } catch {
      // ignore
    }
    setAuthToken(null);
    setCurrentUser(null);
    setActiveTab('reports');
  };

  const navigateTo = (tab: SimpleTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  if (authInitialized === null) {
    return (
      <div className="min-h-screen bg-[#0B1E36] flex items-center justify-center text-white text-sm">
        Carregando RELATÓRIO 360 DF...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthScreen
        initialized={authInitialized}
        onAuthenticated={(user) => {
          setAuthInitialized(true);
          setCurrentUser(user);
        }}
      />
    );
  }

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Laudos e Relatórios';

  return (
    <div className="min-h-screen bg-[#F5F7FA] flex flex-col lg:flex-row">
      {/* Compact Desktop Sidebar (3 focused tabs) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[248px] lg:shrink-0 bg-[#0B1E36] text-white border-r border-slate-800 min-h-screen sticky top-0 max-h-screen">
        <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
          <BrandMark size={34} variant="light" />
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-white truncate">
              RELATÓRIO 360 DF
            </div>
            <div className="text-[10px] text-blue-200 truncate">
              LAUDOS E RELATÓRIOS TÉCNICOS
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-colors text-left ${
                  active
                    ? 'bg-[#1D5FD6] text-white font-semibold'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-4 border-t border-white/10 text-xs text-slate-300">
          <div className="font-semibold text-white truncate">{currentUser.name}</div>
          <div className="text-[11px] text-slate-400 truncate mt-0.5">{currentUser.email}</div>
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="lg:hidden bg-[#0B1E36] text-white px-4 py-3 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-2.5">
          <BrandMark size={28} variant="light" />
          <span className="text-sm font-bold tracking-tight">RELATÓRIO 360 DF</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="p-2 rounded-lg text-slate-200 hover:bg-white/10"
          aria-label="Abrir menu"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-950/60 flex">
          <div className="w-72 bg-[#0B1E36] text-white h-full flex flex-col p-4">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <BrandMark size={30} variant="light" />
                <span className="text-sm font-bold">RELATÓRIO 360 DF</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium ${
                      active ? 'bg-[#1D5FD6] text-white' : 'text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-2 w-full py-2.5 px-3 bg-white/10 rounded-lg text-xs font-medium text-white flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Sair
            </button>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-6">
          <div className="text-xs text-slate-500 truncate">
            RELATÓRIO 360 DF /{' '}
            <span className="font-semibold text-slate-800">{activeNavLabel}</span>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-600">{currentUser.name}</span>
            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-7 max-w-[1440px] w-full mx-auto">
          {loadingData && reports.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Carregando documentos salvos...
            </div>
          ) : (
            <>
              {activeTab === 'reports' && (
                <ReportsModule
                  reports={reports}
                  photos={photos}
                  settings={settings}
                  openCreateModalInitially={openReportCreate}
                  onClearCreateModalFlag={() => setOpenReportCreate(false)}
                  onRefreshAll={refreshAllData}
                  onOpenEditor={(reportId) => {
                    setActiveReportId(reportId);
                    navigateTo('editor');
                  }}
                />
              )}

              {activeTab === 'editor' && (
                <DocumentEditorModule
                  reports={reports}
                  activeReportId={activeReportId}
                  schools={schools}
                  photos={photos}
                  diagrams={diagrams}
                  settings={settings}
                  onSelectReport={setActiveReportId}
                  onRefreshAll={refreshAllData}
                  onCreateNewReport={() => {
                    setOpenReportCreate(true);
                    navigateTo('reports');
                  }}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsModule
                  settings={settings}
                  currentUser={currentUser}
                  onRefreshAll={refreshAllData}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
