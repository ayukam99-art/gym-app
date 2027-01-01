import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Dumbbell, Utensils, ArrowRight, QrCode } from 'lucide-react';
import { toast } from 'sonner';
import { fetchCurrentMember, fetchGymContact } from '../lib/member';
import { supabase } from '../lib/supabase';
import type { DietPlan, GymContactSettings, MemberProfile, WorkoutPlan } from '../types';

export default function Home() {
  const [member, setMember] = useState<MemberProfile | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [gym, setGym] = useState<GymContactSettings | null>(null);
  const [workout, setWorkout] = useState<WorkoutPlan | null>(null);
  const [diet, setDiet] = useState<DietPlan | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [m, g] = await Promise.all([fetchCurrentMember(), fetchGymContact()]);
        setMember(m);
        setMemberId(m?.id || null);
        setGym(g);
        if (m) {
          const [wRes, dRes] = await Promise.all([
            supabase.from('workout_plans').select('*').eq('member_id', m.id).maybeSingle(),
            supabase.from('diet_plans').select('*').eq('member_id', m.id).maybeSingle(),
          ]);
          if (wRes.data) setWorkout(wRes.data as WorkoutPlan);
          if (dRes.data) setDiet(dRes.data as DietPlan);
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to load dashboard');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  useEffect(() => {
    if (!memberId) return;

    const channel = supabase
      .channel(`customer-membership-updates-${memberId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'members',
          filter: `id=eq.${memberId}`,
        },
        async () => {
          const updatedMember = await fetchCurrentMember();
          if (updatedMember) setMember(updatedMember);
        }
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          toast.error('Live membership updates are unavailable. Refresh the app to see changes.');
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [memberId]);

  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const todayWorkout = workout?.days?.find((d) => d.day === todayName);

  const daysLeft = member?.expiry_date
    ? Math.max(0, Math.ceil((new Date(member.expiry_date).getTime() - Date.now()) / 86400000))
    : 0;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 p-4 pb-24 sm:p-6 lg:pb-10 lg:p-8">
      <div className="pt-2">
        <p className="text-xs text-zinc-400">{gym?.gym_name || 'Welcome back,'}</p>
        <h1 className="text-2xl font-bold">{loading ? 'Loading...' : member?.full_name || 'Athlete'}</h1>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="rounded-3xl bg-gradient-to-br from-emerald-600 to-teal-700 p-5 text-white shadow-lg sm:p-7 lg:col-span-1">
          <div className="mb-4 flex items-center justify-between">
            <span className="max-w-[85%] truncate rounded-full bg-white/20 px-2.5 py-1 text-xs font-medium capitalize">
              {member?.status || 'Pending'} • {member?.package_name || 'No Plan Yet'}
            </span>
            <Calendar className="h-5 w-5 shrink-0 opacity-80" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-5xl font-extrabold sm:text-6xl">{daysLeft}</span>
            <span className="text-sm opacity-90">days remaining</span>
          </div>
          <p className="mt-2 text-xs opacity-80">
            {member?.expiry_date ? `Expires on ${member.expiry_date}` : 'Contact your gym owner to activate a plan.'}
          </p>
          <Link
            to="/attendance"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-sm font-medium transition-colors hover:bg-white/25"
          >
            <QrCode className="h-4 w-4" />
            Scan to Check In
          </Link>
        </div>

        <div className="space-y-5 lg:col-span-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link
              to="/workout"
              className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 transition-colors hover:border-emerald-500/40 sm:p-5"
            >
              <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
                <Dumbbell className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold">Today&apos;s Workout</p>
              <p className="mt-0.5 truncate text-xs text-zinc-400">
                {todayWorkout
                  ? `${todayWorkout.focus} • ${todayWorkout.exercises.length} exercises`
                  : workout
                  ? workout.title
                  : 'Not assigned yet'}
              </p>
              <div className="mt-3 flex items-center text-xs font-medium text-emerald-400">
                Start <ArrowRight className="ml-1 h-3 w-3" />
              </div>
            </Link>

            <Link
              to="/diet"
              className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 transition-colors hover:border-amber-500/40 sm:p-5"
            >
              <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400">
                <Utensils className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold">Diet Chart</p>
              <p className="mt-0.5 truncate text-xs text-zinc-400">
                {diet ? `${diet.daily_calories.toLocaleString()} kcal target` : 'Not assigned yet'}
              </p>
              <div className="mt-3 flex items-center text-xs font-medium text-amber-400">
                View <ArrowRight className="ml-1 h-3 w-3" />
              </div>
            </Link>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5">
            <h2 className="mb-1 text-sm font-semibold">Daily Focus</h2>
            <p className="text-xs text-zinc-400">
              Every workout and meal you check off is synced directly to your online Supabase account.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
