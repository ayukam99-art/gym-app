import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { Toaster, toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import Layout from './components/Layout';
import { supabase } from './lib/supabase';
import { fetchSettings } from './lib/settings';
import { cachedAdminQuery, invalidateAdminDataCache } from './lib/adminDataCache';

const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Members = lazy(() => import('./pages/Members'));
const Packages = lazy(() => import('./pages/Packages'));
const Payments = lazy(() => import('./pages/Payments'));
const Reports = lazy(() => import('./pages/Reports'));
const Settings = lazy(() => import('./pages/Settings'));
const WorkoutPlans = lazy(() => import('./pages/WorkoutPlans'));
const DietPlans = lazy(() => import('./pages/DietPlans'));
const Attendance = lazy(() => import('./pages/Attendance'));

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const warmedUserId = useRef<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const warmAdminData = (nextSession: Session | null) => {
      if (!nextSession) {
        warmedUserId.current = null;
        invalidateAdminDataCache();
        return;
      }

      const userId = nextSession.user.id;
      if (warmedUserId.current === userId || nextSession.user.app_metadata?.role !== 'admin') return;
      warmedUserId.current = userId;

      void Promise.all([
        cachedAdminQuery('members', () => supabase.from('members').select('*')),
        cachedAdminQuery('packages', () => supabase.from('packages').select('*').order('duration_days')),
        cachedAdminQuery('payments', () =>
          supabase.from('payments').select('*').order('payment_date', { ascending: false })
        ),
        cachedAdminQuery('dashboard-payments', () =>
          supabase.from('payments').select('*').order('payment_date', { ascending: false }).limit(200)
        ),
        fetchSettings(),
      ]).then(([members, packages, payments, dashboardPayments, settings]) => {
        const results = [
          ['members', members.error],
          ['packages', packages.error],
          ['payments', payments.error],
          ['dashboard payments', dashboardPayments.error],
        ] as const;
        results.forEach(([label, error]) => {
          if (error) toast.error(`Failed to preload ${label}: ${error.message}`);
        });
        if (settings.error) toast.error(`Failed to preload settings: ${settings.error}`);
      });
    };

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setCheckingAuth(false);
      warmAdminData(data.session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setCheckingAuth(false);
      warmAdminData(nextSession);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-300">
        <div className="flex items-center gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
          Connecting to Supabase...
        </div>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Toaster richColors position="top-right" />
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
            <div className="flex items-center gap-2 text-sm">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
              Loading page...
            </div>
          </div>
        }
      >
        <Routes>
          <Route path="/login" element={session ? <Navigate to="/" replace /> : <Login />} />
          <Route
            element={
              session ? (
                <Layout
                  userEmail={session.user.email}
                  isAdmin={session.user.app_metadata?.role === 'admin'}
                />
              ) : (
                <Navigate to="/login" replace />
              )
            }
          >
            <Route path="/" element={<Dashboard />} />
            <Route path="/members" element={<Members />} />
            <Route path="/packages" element={<Packages />} />
            <Route path="/payments" element={<Payments />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/attendance" element={<Attendance />} />
            <Route path="/workout-plans" element={<WorkoutPlans />} />
            <Route path="/diet-plans" element={<DietPlans />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to={session ? '/' : '/login'} replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
