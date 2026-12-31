import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Package,
  CreditCard,
  BarChart3,
  Settings,
  LogOut,
  Dumbbell,
  ShieldAlert,
  Copy,
  RefreshCw,
  Utensils,
  MoreHorizontal,
  CalendarCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import ReportUiIssueButton from './ReportUiIssueButton';

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/members', label: 'Members', icon: Users },
  { to: '/packages', label: 'Packages', icon: Package },
  { to: '/payments', label: 'Payments', icon: CreditCard },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/attendance', label: 'Attendance', icon: CalendarCheck },
  { to: '/workout-plans', label: 'Workout Plans', icon: Dumbbell },
  { to: '/diet-plans', label: 'Diet Plans', icon: Utensils },
  { to: '/settings', label: 'Settings', icon: Settings },
];

interface LayoutProps {
  userEmail?: string;
  isAdmin?: boolean;
}

export default function Layout({ userEmail, isAdmin = true }: LayoutProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [refreshing, setRefreshing] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const grantSql = `update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
where email = '${userEmail || 'your-email@example.com'}';`;

  const handleCopySql = async () => {
    await navigator.clipboard.writeText(grantSql);
    toast.success('SQL copied — run it in Supabase SQL Editor');
  };

  const handleRefreshSession = async () => {
    setRefreshing(true);
    try {
      const { data, error } = await supabase.auth.refreshSession();
      if (error) throw error;
      if (data.session?.user.app_metadata?.role === 'admin') {
        toast.success('Admin access confirmed!');
      } else {
        toast.error('Still missing admin role. Run the SQL in Supabase first, then click Refresh again.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to refresh session');
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Signed out');
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex bg-slate-950 text-slate-100 md:h-screen md:min-h-0 md:overflow-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col border-r border-slate-800 bg-slate-900/70">
        <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-800">
          <div className="h-9 w-9 rounded-xl bg-indigo-600 flex items-center justify-center">
            <Dumbbell className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="font-bold text-sm leading-tight">Gym Owner CRM</h1>
            <p className="text-xs text-slate-400 truncate">{userEmail || 'Online • Supabase'}</p>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-2">
          <ReportUiIssueButton />
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 md:h-screen md:min-h-0">
        <header className="md:hidden flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-20">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-indigo-600 flex items-center justify-center shrink-0">
              <Dumbbell className="h-4 w-4 text-white" />
            </div>
            <span className="font-bold text-sm truncate">Gym Owner CRM</span>
          </div>
          <div className="flex items-center gap-2">
            <ReportUiIssueButton compact />
            <button
              onClick={handleLogout}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-400"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 pb-24 md:pb-8 max-w-7xl w-full mx-auto space-y-4 md:min-h-0 md:overflow-y-auto">
          {!isAdmin && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-amber-200 space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">Admin role not granted for {userEmail}</p>
                  <p className="text-xs text-amber-200/80 mt-0.5">
                    Supabase returns <code>403 Forbidden</code> on writes until your user has{' '}
                    <code>app_metadata.role = &quot;admin&quot;</code>. Run this once in Supabase SQL Editor, then click
                    Refresh Access.
                  </p>
                </div>
              </div>
              <pre className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 text-[11px] text-slate-200 overflow-x-auto">
                {grantSql}
              </pre>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleCopySql}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-xs font-medium text-amber-100"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy SQL
                </button>
                <button
                  onClick={handleRefreshSession}
                  disabled={refreshing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  {refreshing ? 'Checking...' : 'Refresh Access'}
                </button>
              </div>
            </div>
          )}
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-slate-900/95 backdrop-blur border-t border-slate-800 pb-safe">
        {moreOpen && (
          <div className="absolute bottom-full right-2 mb-2 w-56 rounded-2xl border border-slate-700 bg-slate-900 p-2 shadow-2xl">
            {navItems.slice(5).map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={() => setMoreOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
                    isActive ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </div>
        )}
        <div className="grid grid-cols-6 gap-1 px-1 py-1.5">
          {navItems.slice(0, 5).map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-1.5 rounded-lg text-[10px] font-medium transition-colors ${
                  isActive ? 'text-indigo-400' : 'text-slate-400 hover:text-slate-200'
                }`
              }
            >
              <Icon className="h-5 w-5 mb-0.5" />
              <span>{label}</span>
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setMoreOpen((open) => !open)}
            aria-expanded={moreOpen}
            aria-label="More navigation options"
            className={`flex flex-col items-center justify-center rounded-lg py-1.5 text-[10px] font-medium transition-colors ${
              moreOpen || navItems.slice(5).some((item) => item.to === location.pathname)
                ? 'text-indigo-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MoreHorizontal className="mb-0.5 h-5 w-5" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
