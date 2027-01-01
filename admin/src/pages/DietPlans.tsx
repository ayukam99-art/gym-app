import { useEffect, useState } from 'react';
import { Search, Utensils } from 'lucide-react';
import { toast } from 'sonner';
import MemberDietEditor from '../components/members/MemberDietEditor';
import { cachedAdminQuery, invalidateAdminDataCache } from '../lib/adminDataCache';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type { Member } from '../types';
import type { MemberDietPlan, PlanRequest } from '../types/plans';

export default function DietPlans() {
  const [members, setMembers] = useState<Member[]>([]);
  const [plans, setPlans] = useState<MemberDietPlan[]>([]);
  const [requests, setRequests] = useState<PlanRequest[]>([]);
  const [search, setSearch] = useState('');
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [editingPlan, setEditingPlan] = useState<MemberDietPlan | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const [membersResult, plansResult, requestsResult] = await Promise.all([
        cachedAdminQuery('members', () => supabase.from('members').select('*')),
        supabase.from('diet_plans').select('*'),
        supabase
          .from('plan_requests')
          .select('*')
          .eq('plan_type', 'diet')
          .eq('status', 'pending')
          .order('created_at', { ascending: false }),
      ]);

      if (membersResult.error) {
        toast.error(`Failed to load members: ${formatSupabaseError(membersResult.error)}`);
      } else if (membersResult.data) {
        setMembers(
          [...(membersResult.data as Member[])].sort((a, b) => a.full_name.localeCompare(b.full_name))
        );
      }

      if (plansResult.error) {
        toast.error(`Failed to load diet plans: ${formatSupabaseError(plansResult.error)}`);
      } else if (plansResult.data) {
        setPlans(plansResult.data as MemberDietPlan[]);
      }

      if (requestsResult.error) {
        toast.error(`Failed to load diet requests: ${formatSupabaseError(requestsResult.error)}`);
      } else if (requestsResult.data) {
        setRequests(requestsResult.data as PlanRequest[]);
      }

      setLoading(false);
    };

    load();
  }, []);

  const openEditor = (member: Member) => {
    setEditingMember(member);
    setEditingPlan(plans.find((plan) => plan.member_id === member.id) || null);
  };

  const handleSave = async (plan: MemberDietPlan) => {
    const { id: _id, ...fields } = plan;
    const { data, error } = await supabase
      .from('diet_plans')
      .upsert(fields, { onConflict: 'member_id' })
      .select('*')
      .single();

    if (error) {
      toast.error(`Failed to save diet plan: ${formatSupabaseError(error)}`);
      throw error;
    }

    setPlans((current) => [
      ...(current.filter((savedPlan) => savedPlan.member_id !== plan.member_id)),
      data as MemberDietPlan,
    ]);
    invalidateAdminDataCache();
    toast.success('Diet plan saved');

    const { error: requestError } = await supabase
      .from('plan_requests')
      .update({ status: 'fulfilled', fulfilled_at: new Date().toISOString() })
      .eq('member_id', plan.member_id)
      .eq('plan_type', 'diet')
      .eq('status', 'pending');

    if (requestError) {
      toast.error(`Plan saved, but the request could not be marked complete: ${formatSupabaseError(requestError)}`);
    } else {
      setRequests((current) => current.filter((request) => request.member_id !== plan.member_id));
    }
  };

  const normalizedSearch = search.trim().toLowerCase();
  const filteredMembers = members.filter(
    (member) =>
      member.full_name.toLowerCase().includes(normalizedSearch) ||
      member.phone.toLowerCase().includes(normalizedSearch)
  );
  const assignedCount = plans.filter((plan) => members.some((member) => member.id === plan.member_id)).length;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Utensils className="h-6 w-6 text-amber-400" />
          Diet Plans
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          {assignedCount} of {members.length} members have a diet plan
        </p>
      </div>

      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search members by name or phone..."
          className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-indigo-500"
        />
      </div>

      {loading ? (
        <p className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center text-sm text-slate-400">
          Loading diet plans...
        </p>
      ) : filteredMembers.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-800 p-10 text-center text-sm text-slate-400">
          No members found.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredMembers.map((member) => {
            const plan = plans.find((savedPlan) => savedPlan.member_id === member.id);
            const request = requests.find((item) => item.member_id === member.id);
            return (
              <article
                key={member.id}
                className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate font-semibold">{member.full_name}</h2>
                    <p className="mt-0.5 truncate text-xs text-slate-400">{member.phone}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                      plan
                        ? 'bg-emerald-500/10 text-emerald-400'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {plan ? 'Assigned' : 'Not assigned'}
                  </span>
                </div>

                {plan ? (
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-amber-300">{plan.title}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-lg bg-slate-950/70 p-2.5">
                        <p className="text-xs text-slate-500">Daily calories</p>
                        <p className="text-sm font-semibold">{plan.daily_calories} kcal</p>
                      </div>
                      <div className="rounded-lg bg-slate-950/70 p-2.5">
                        <p className="text-xs text-slate-500">Meals</p>
                        <p className="text-sm font-semibold">{plan.meals.length}</p>
                      </div>
                    </div>
                    <p className="text-xs text-slate-400">
                      Protein {plan.protein_g}g · Carbs {plan.carbs_g}g · Fat {plan.fat_g}g
                    </p>
                    <div className="space-y-1">
                      {plan.meals.slice(0, 3).map((meal) => (
                        <p key={meal.id} className="truncate text-xs text-slate-500">
                          {meal.time} · {meal.name}: {meal.items}
                        </p>
                      ))}
                      {plan.meals.length > 3 && (
                        <p className="text-xs text-slate-500">+{plan.meals.length - 3} more meals</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">No diet plan has been assigned yet.</p>
                )}

                {request && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2">
                    <p className="text-xs font-medium text-amber-300">Diet plan requested</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {new Date(request.created_at).toLocaleString()}
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => openEditor(member)}
                  className="mt-auto w-full rounded-xl bg-amber-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-500"
                >
                  {plan ? 'Edit Diet Plan' : 'Create Diet Plan'}
                </button>
              </article>
            );
          })}
        </div>
      )}

      <MemberDietEditor
        open={Boolean(editingMember)}
        member={editingMember}
        initialPlan={editingPlan}
        onClose={() => {
          setEditingMember(null);
          setEditingPlan(null);
        }}
        onSave={handleSave}
      />
    </div>
  );
}
