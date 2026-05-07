import { AnimatePresence, motion } from 'framer-motion';
import { BarChart3, BellRing, FlaskConical, LayoutDashboard, ListFilter, Radar, Settings, UserRoundSearch } from 'lucide-react';
import { useEffect } from 'react';
import { type AppPage, useAppStore } from '../store/appStore';
import { useMarketStore } from '../store/marketStore';
import DashboardPage from './pages/DashboardPage';
import AlertsPage from './pages/AlertsPage';
import MarketsPage from './pages/MarketsPage';
import OpportunitiesPage from './pages/OpportunitiesPage';
import OpportunityDetailsPage from './pages/OpportunityDetailsPage';
import ProfilesPage from './pages/ProfilesPage';
import SandboxPage from './pages/SandboxPage';
import SettingsPage from './pages/SettingsPage';

const navItems: Array<{ page: AppPage; label: string; icon: typeof LayoutDashboard }> = [
  { page: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { page: 'opportunities', label: 'Opportunities', icon: ListFilter },
  { page: 'markets', label: 'Markets', icon: BarChart3 },
  { page: 'details', label: 'Details', icon: Radar },
  { page: 'alerts', label: 'Alerts', icon: BellRing },
  { page: 'sandbox', label: 'Sandbox', icon: FlaskConical },
  { page: 'settings', label: 'Settings', icon: Settings },
  { page: 'profiles', label: 'Profiles', icon: UserRoundSearch }
];

export default function App() {
  const page = useAppStore((state) => state.page);
  const setPage = useAppStore((state) => state.setPage);
  const initialize = useMarketStore((state) => state.initialize);
  const snapshot = useMarketStore((state) => state.snapshot);

  useEffect(() => {
    initialize();
  }, [initialize]);

  return (
    <div className="terminal-grid flex h-screen min-h-[760px] w-[1180px] overflow-hidden bg-radar-bg text-slate-100">
      <aside className="flex w-[220px] flex-col border-r border-white/10 bg-black/20 p-4">
        <div className="mb-8 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-lg border border-radar-green/30 bg-radar-green/10 text-radar-green shadow-neon">
            <Radar size={22} />
          </div>
          <div>
            <div className="text-lg font-black text-slate-50">FLIP RADAR</div>
            <div className="text-xs text-slate-400">Binance · MEXC</div>
          </div>
        </div>

        <nav className="space-y-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = page === item.page;
            return (
              <button
                key={item.page}
                onClick={() => setPage(item.page)}
                className={`flex h-10 w-full items-center gap-3 rounded-md border px-3 text-sm transition ${
                  active ? 'border-radar-green/35 bg-radar-green/10 text-radar-green' : 'border-transparent text-slate-400 hover:border-white/10 hover:bg-white/5 hover:text-slate-100'
                }`}
              >
                <Icon size={16} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto rounded-lg border border-white/10 bg-white/5 p-3">
          <div className="metric-label">Runtime</div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-slate-400">Mode</span>
            <span className={snapshot.status.mockMode ? 'font-semibold text-radar-yellow' : 'font-semibold text-radar-green'}>{snapshot.status.mockMode ? 'MOCK' : 'LIVE'}</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-slate-400">Pairs</span>
            <span className="font-semibold text-slate-100">{snapshot.status.symbols.length}</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-slate-400">Opps</span>
            <span className="font-semibold text-radar-green">{snapshot.opportunities.length}</span>
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-auto p-5">
        <AnimatePresence mode="wait">
          <motion.div key={page} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
            {page === 'dashboard' && <DashboardPage />}
            {page === 'opportunities' && <OpportunitiesPage />}
            {page === 'markets' && <MarketsPage />}
            {page === 'details' && <OpportunityDetailsPage />}
            {page === 'alerts' && <AlertsPage />}
            {page === 'sandbox' && <SandboxPage />}
            {page === 'settings' && <SettingsPage />}
            {page === 'profiles' && <ProfilesPage />}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
