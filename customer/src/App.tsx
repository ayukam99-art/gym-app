import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, Outlet } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { Toaster, toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import BottomNav from './components/BottomNav';
import { supabase, formatSupabaseError } from './lib/supabase';

const Login = lazy(() => import('./pages/Login'));
const Home = lazy(() => import('./pages/Home'));
const Workout = lazy(() => import('./pages/Workout'));
const Diet = lazy(() => import('./pages/Diet'));
const Payments = lazy(() => import('./pages/Payments'));
const Packages = lazy(() => import('./pages/Packages'));
const Profile = lazy(() => import('./pages/Profile'));
const Attendance = lazy(() => import('./pages/Attendance'));

function AppShell() {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <main className="min-h-screen lg:pl-64">
        <Outlet />
      </main>
      <BottomNav />
    </div>
  );
}

async function ensureMemberLinked(session: Session) {
  const { data: existing } = await supabase
    .from('members')
    .select('id')
    .eq('auth_user_id', session.user.id)
    .maybeSingle();

  if (existing?.id) return;

  const meta = session.user.user_metadata || {};
  if (!meta.gym_code) return;

  const { error } = await supabase.rpc('register_customer_member', {
    input_code: String(meta.gym_code),
    input_full_name: String(meta.full_name || 'New Member'),
    input_phone: String(meta.phone || ''),
    input_email: session.user.email || null,
    input_age: meta.age === null || meta.age === undefined || meta.age === '' ? null : Number(meta.age),
    input_weight_kg:
      meta.weight_kg === null || meta.weight_kg === undefined || meta.weight_kg === ''
        ? null
        : Number(meta.weight_kg),
    input_height_cm:
      meta.height_cm === null || meta.height_cm === undefined || meta.height_cm === ''
        ? null
        : Number(meta.height_cm),
    input_gender: meta.gender ? String(meta.gender) : null,
  });

  if (error) {
    toast.error(formatSupabaseError(error));
  }
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      if (data.session) {
        await ensureMemberLinked(data.session);
      }
      setSession(data.session);
      setCheckingAuth(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (nextSession) {
        await ensureMemberLinked(nextSession);
      }
      setSession(nextSession);
      setCheckingAuth(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-zinc-300">
        <div className="flex items-center gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
          Connecting to Supabase...
        </div>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Toaster richColors position="top-center" />
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-zinc-300">
            <div className="flex items-center gap-2 text-sm">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
              Loading page...
            </div>
          </div>
        }
      >
        <Routes>
          <Route path="/login" element={session ? <Navigate to="/" replace /> : <Login />} />
          <Route element={session ? <AppShell /> : <Navigate to="/login" replace />}>
            <Route path="/" element={<Home />} />
            <Route path="/workout" element={<Workout />} />
            <Route path="/diet" element={<Diet />} />
            <Route path="/payments" element={<Payments />} />
            <Route path="/packages" element={<Packages />} />
            <Route path="/attendance" element={<Attendance />} />
            <Route path="/profile" element={<Profile />} />
          </Route>
          <Route path="*" element={<Navigate to={session ? '/' : '/login'} replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
