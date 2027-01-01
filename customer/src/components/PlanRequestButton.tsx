import { useEffect, useState } from 'react';
import { Bell, Check, LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import { formatSupabaseError, supabase } from '../lib/supabase';

type PlanType = 'workout' | 'diet';
type RequestStatus = 'pending' | 'fulfilled';

interface PlanRequestButtonProps {
  memberId: string | null;
  planType: PlanType;
}

export default function PlanRequestButton({ memberId, planType }: PlanRequestButtonProps) {
  const [status, setStatus] = useState<RequestStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [requestLoaded, setRequestLoaded] = useState(false);

  useEffect(() => {
    if (!memberId) return;

    let active = true;
    setRequestLoaded(false);
    const loadRequest = async () => {
      const { data, error } = await supabase
        .from('plan_requests')
        .select('status')
        .eq('member_id', memberId)
        .eq('plan_type', planType)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        toast.error(`Failed to load plan request: ${formatSupabaseError(error)}`);
      } else if (active) {
        setStatus(data?.status as RequestStatus | null);
      }
      if (active) setRequestLoaded(true);
    };

    void loadRequest();
    return () => {
      active = false;
    };
  }, [memberId, planType]);

  const requestPlan = async () => {
    if (!memberId || loading || status === 'pending') return;

    setLoading(true);
    const { data, error } = await supabase
      .from('plan_requests')
      .insert({ member_id: memberId, plan_type: planType })
      .select('status')
      .single();

    if (error) {
      toast.error(`Failed to request plan: ${formatSupabaseError(error)}`);
    } else {
      setStatus(data.status as RequestStatus);
      toast.success('Your request has been sent to the gym owner');
    }
    setLoading(false);
  };

  if (!memberId) return null;

  if (!requestLoaded || status === 'pending') {
    return (
      <p className="flex items-center gap-2 text-xs text-amber-400" role="status">
        {requestLoaded ? <Check className="h-4 w-4" /> : <LoaderCircle className="h-4 w-4 animate-spin" />}
        {requestLoaded ? 'Plan requested — waiting for the gym owner' : 'Checking plan request...'}
      </p>
    );
  }

  return (
    <button
      type="button"
      onClick={requestPlan}
      disabled={loading}
      className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-sm font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20 disabled:cursor-wait disabled:opacity-60"
    >
      {loading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}
      {loading ? 'Sending request...' : status === 'fulfilled' ? 'Request another plan' : 'Request a plan'}
    </button>
  );
}
