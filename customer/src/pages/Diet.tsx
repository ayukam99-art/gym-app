import { useEffect, useState } from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { toast } from 'sonner';
import { fetchCurrentMember } from '../lib/member';
import { supabase, formatSupabaseError } from '../lib/supabase';
import PlanRequestButton from '../components/PlanRequestButton';
import type { DietPlan } from '../types';

export default function Diet() {
  const [memberId, setMemberId] = useState<string | null>(null);
  const [plan, setPlan] = useState<DietPlan | null>(null);
  const [eaten, setEaten] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);

  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    const load = async () => {
      try {
        const member = await fetchCurrentMember();
        if (!member) return;
        setMemberId(member.id);

        const [dRes, pRes] = await Promise.all([
          supabase.from('diet_plans').select('*').eq('member_id', member.id).maybeSingle(),
          supabase
            .from('member_progress')
            .select('completed_meals')
            .eq('member_id', member.id)
            .eq('progress_date', today)
            .maybeSingle(),
        ]);

        if (dRes.error) toast.error(formatSupabaseError(dRes.error));
        if (dRes.data) setPlan(dRes.data as DietPlan);
        if (pRes.data?.completed_meals) {
          setEaten(pRes.data.completed_meals as Record<string, boolean>);
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [today]);

  const toggle = async (id: string) => {
    if (!memberId) return;
    const next = { ...eaten, [id]: !eaten[id] };
    setEaten(next);

    const { error } = await supabase.from('member_progress').upsert(
      {
        member_id: memberId,
        progress_date: today,
        completed_meals: next,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'member_id,progress_date' }
    );
    if (error) {
      setEaten(eaten);
      toast.error(formatSupabaseError(error));
    }
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-6xl p-4 pb-24 text-sm text-zinc-400 sm:p-6 lg:pb-10 lg:p-8">
        Loading diet chart...
      </div>
    );
  }

  if (!plan || !plan.meals?.length) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-3 p-4 pb-24 sm:p-6 lg:pb-10 lg:p-8">
        <h1 className="text-2xl font-bold">Diet Chart</h1>
        <div className="rounded-2xl bg-zinc-900 border border-dashed border-zinc-800 p-8 text-center text-sm text-zinc-400">
          <p>Your trainer hasn&apos;t assigned a diet chart yet.</p>
          <div className="mt-4 flex justify-center">
            <PlanRequestButton memberId={memberId} planType="diet" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 pb-24 sm:p-6 lg:pb-10 lg:p-8">
      <div>
        <h1 className="text-2xl font-bold">{plan.title}</h1>
        <p className="text-xs text-zinc-400">Daily macros & meal checklist (synced online)</p>
        <div className="mt-3">
          <PlanRequestButton memberId={memberId} planType="diet" />
        </div>
      </div>

      {/* Macros Banner */}
      <div className="grid grid-cols-2 gap-3 rounded-3xl border border-zinc-800 bg-zinc-900 p-4 text-center sm:grid-cols-4 sm:gap-2">
        <div>
          <p className="text-lg font-bold text-white">{plan.daily_calories}</p>
          <p className="text-[10px] text-zinc-400">kcal</p>
        </div>
        <div>
          <p className="text-lg font-bold text-emerald-400">{plan.protein_g}g</p>
          <p className="text-[10px] text-zinc-400">Protein</p>
        </div>
        <div>
          <p className="text-lg font-bold text-amber-400">{plan.carbs_g}g</p>
          <p className="text-[10px] text-zinc-400">Carbs</p>
        </div>
        <div>
          <p className="text-lg font-bold text-sky-400">{plan.fat_g}g</p>
          <p className="text-[10px] text-zinc-400">Fat</p>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {plan.meals.map((meal) => {
          const done = Boolean(eaten[meal.id]);
          return (
            <button
              key={meal.id}
              onClick={() => toggle(meal.id)}
            className={`flex w-full items-start justify-between gap-3 rounded-2xl border p-4 text-left transition-colors ${
                done
                  ? 'bg-emerald-500/10 border-emerald-500/40'
                  : 'bg-zinc-900 border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <div>
                <p className="text-[11px] text-amber-400 font-medium">
                  {meal.time} {meal.calories ? `• ${meal.calories} kcal` : ''}
                </p>
                <p className={`font-semibold text-sm mt-0.5 ${done ? 'line-through text-zinc-400' : ''}`}>
                  {meal.name}
                </p>
                <p className="text-xs text-zinc-400 mt-1">{meal.items}</p>
              </div>
              {done ? (
                <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0 mt-1" />
              ) : (
                <Circle className="h-6 w-6 text-zinc-600 shrink-0 mt-1" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
