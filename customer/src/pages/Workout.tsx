import { useEffect, useState } from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { toast } from 'sonner';
import { fetchCurrentMember } from '../lib/member';
import { supabase, formatSupabaseError } from '../lib/supabase';
import PlanRequestButton from '../components/PlanRequestButton';
import type { WorkoutPlan } from '../types';

export default function Workout() {
  const [memberId, setMemberId] = useState<string | null>(null);
  const [plan, setPlan] = useState<WorkoutPlan | null>(null);
  const [selectedDay, setSelectedDay] = useState<string>('');
  const [completed, setCompleted] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);

  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    const load = async () => {
      try {
        const member = await fetchCurrentMember();
        if (!member) return;
        setMemberId(member.id);

        const [wRes, pRes] = await Promise.all([
          supabase.from('workout_plans').select('*').eq('member_id', member.id).maybeSingle(),
          supabase
            .from('member_progress')
            .select('completed_exercises')
            .eq('member_id', member.id)
            .eq('progress_date', today)
            .maybeSingle(),
        ]);

        if (wRes.error) toast.error(formatSupabaseError(wRes.error));
        if (wRes.data) {
          const wp = wRes.data as WorkoutPlan;
          setPlan(wp);
          const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
          const defaultDay = wp.days?.find((d) => d.day === todayName)?.day || wp.days?.[0]?.day || '';
          setSelectedDay(defaultDay);
        }
        if (pRes.data?.completed_exercises) {
          setCompleted(pRes.data.completed_exercises as Record<string, boolean>);
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [today]);

  const toggle = async (id: string) => {
    if (!memberId) return;
    const next = { ...completed, [id]: !completed[id] };
    setCompleted(next);

    const { error } = await supabase.from('member_progress').upsert(
      {
        member_id: memberId,
        progress_date: today,
        completed_exercises: next,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'member_id,progress_date' }
    );
    if (error) {
      setCompleted(completed);
      toast.error(formatSupabaseError(error));
    }
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-6xl p-4 pb-24 text-sm text-zinc-400 sm:p-6 lg:pb-10 lg:p-8">
        Loading workout plan...
      </div>
    );
  }

  if (!plan || !plan.days?.length) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-3 p-4 pb-24 sm:p-6 lg:pb-10 lg:p-8">
        <h1 className="text-2xl font-bold">Workout Plan</h1>
        <div className="rounded-2xl bg-zinc-900 border border-dashed border-zinc-800 p-8 text-center text-sm text-zinc-400">
          <p>Your trainer hasn&apos;t assigned a workout plan yet.</p>
          <div className="mt-4 flex justify-center">
            <PlanRequestButton memberId={memberId} planType="workout" />
          </div>
        </div>
      </div>
    );
  }

  const currentDay = plan.days.find((d) => d.day === selectedDay) || plan.days[0];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 pb-24 sm:p-6 lg:pb-10 lg:p-8">
      <div>
        <h1 className="text-2xl font-bold">{plan.title}</h1>
        <p className="text-xs text-zinc-400">Tap an exercise to mark it complete (synced online)</p>
        <div className="mt-3">
          <PlanRequestButton memberId={memberId} planType="workout" />
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(250px,0.8fr)_minmax(0,1.5fr)]">
        <div className="space-y-4">
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
            {plan.days.map((d) => (
              <button
                key={d.day}
                onClick={() => setSelectedDay(d.day)}
                className={`rounded-xl px-2 py-2 text-xs font-medium transition-colors ${
                  currentDay.day === d.day
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'border border-zinc-800 bg-zinc-900 text-zinc-300'
                }`}
              >
                {d.day.slice(0, 3)}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
            <p className="text-xs font-medium text-emerald-400">{currentDay.day}</p>
            <h2 className="mt-0.5 font-semibold">{currentDay.focus}</h2>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {currentDay.exercises.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center text-sm text-zinc-400 sm:col-span-2">
              Rest day — recover strong!
            </div>
          ) : (
            currentDay.exercises.map((ex) => {
              const done = Boolean(completed[ex.id]);
              return (
                <button
                  key={ex.id}
                  onClick={() => toggle(ex.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-colors ${
                    done
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-zinc-800 bg-zinc-900 hover:border-zinc-700'
                  }`}
                >
                  <div className="min-w-0">
                    <p className={`text-sm font-medium ${done ? 'line-through text-zinc-400' : ''}`}>
                      {ex.name}
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">
                      {ex.sets} sets × {ex.reps} reps {ex.rest ? `• Rest ${ex.rest}` : ''}
                    </p>
                  </div>
                  {done ? (
                    <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-400" />
                  ) : (
                    <Circle className="h-6 w-6 shrink-0 text-zinc-600" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
