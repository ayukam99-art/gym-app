import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Package, Send } from 'lucide-react';
import { toast } from 'sonner';
import { fetchCurrentMember, fetchGymContact } from '../lib/member';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type { CustomerPackage, GymContactSettings, MemberProfile } from '../types';

function todayInGymTimezone() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

export default function Packages() {
  const navigate = useNavigate();
  const [member, setMember] = useState<MemberProfile | null>(null);
  const [gym, setGym] = useState<GymContactSettings | null>(null);
  const [packages, setPackages] = useState<CustomerPackage[]>([]);
  const [pendingRequest, setPendingRequest] = useState<{
    package_name: string;
    amount: number;
    created_at: string;
  } | null>(null);
  const [selectedPackageId, setSelectedPackageId] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const today = todayInGymTimezone();
  const membershipUnassigned =
    member !== null &&
    !member.package_id &&
    (!member.package_name?.trim() ||
      member.package_name.trim().toLowerCase() === 'pending assignment');
  const canRequestPackage =
    member !== null &&
    (membershipUnassigned || member.status === 'expired' || member.expiry_date < today);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [currentMember, gymSettings, packageResult] = await Promise.all([
          fetchCurrentMember(),
          fetchGymContact(),
          supabase
            .from('packages')
            .select('id, name, duration_days, price, description')
            .eq('is_active', true)
            .order('duration_days'),
        ]);
        if (!active) return;

        setMember(currentMember);
        setGym(gymSettings);

        if (packageResult.error) {
          toast.error(`Failed to load packages: ${formatSupabaseError(packageResult.error)}`);
        } else {
          setPackages((packageResult.data as CustomerPackage[]) || []);
        }

        if (currentMember) {
          const { data, error } = await supabase
            .from('membership_renewal_requests')
            .select('package_name, amount, created_at')
            .eq('member_id', currentMember.id)
            .eq('status', 'pending')
            .maybeSingle();

          if (!active) return;
          if (error) {
            toast.error(`Failed to load package request: ${formatSupabaseError(error)}`);
          } else if (data) {
            setPendingRequest(data);
          }
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to load packages');
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, []);

  const requestRenewal = async () => {
    if (!selectedPackageId || !member || !canRequestPackage || pendingRequest || submitting) return;

    setSubmitting(true);
    try {
      const { error } = await supabase.rpc('request_membership_renewal', {
        input_package_id: selectedPackageId,
      });

      if (error) {
        toast.error(`Unable to send package request: ${formatSupabaseError(error)}`);
        return;
      }

      toast.success('Package request sent to the gym owner');
      navigate('/payments');
    } catch (error) {
      toast.error(
        `Unable to send package request: ${formatSupabaseError(
          error instanceof Error ? { message: error.message } : { message: 'Unknown error' }
        )}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const currency = gym?.currency_symbol || '₹';

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 pb-24 sm:p-6 lg:pb-10 lg:p-8">
      <div className="pt-2">
        <div className="flex items-center gap-2 text-emerald-400">
          <Package className="h-5 w-5" />
          <h1 className="text-2xl font-bold text-zinc-100">Membership Packages</h1>
        </div>
        <p className="mt-1 text-xs text-zinc-400">
          Choose a package to request membership activation or renewal.
        </p>
      </div>

      {member && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <p className="text-sm font-medium">{member.full_name}</p>
          <p className="mt-1 text-xs text-zinc-400">
            {membershipUnassigned
              ? 'No membership package assigned yet'
              : `Current membership: ${member.package_name || 'No package'} · Expires ${member.expiry_date}`}
          </p>
        </div>
      )}

      {pendingRequest && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <p className="text-sm font-semibold text-amber-300">Package request pending</p>
            <p className="mt-1 text-xs text-zinc-300">
              {pendingRequest.package_name} · {currency}
              {Number(pendingRequest.amount).toLocaleString('en-IN')}. The gym owner will confirm after
              receiving your payment.
            </p>
          </div>
        </div>
      )}

      {!loading && !member && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
          Your account is not linked to a gym membership. Please contact the front desk.
        </p>
      )}

      {member && membershipUnassigned && (
        <p className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-4 text-sm text-sky-200">
          No membership has been assigned yet. Select a package below to request activation.
        </p>
      )}

      {member && !membershipUnassigned && !canRequestPackage && (
        <p className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-4 text-sm text-sky-200">
          Package renewal requests are available after your membership expires.
        </p>
      )}

      {loading ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center text-sm text-zinc-400">
          Loading packages...
        </div>
      ) : packages.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900 p-8 text-center text-sm text-zinc-400">
          No active packages are available right now.
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {packages.map((item) => {
              const selected = selectedPackageId === item.id;
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => setSelectedPackageId(item.id)}
                  disabled={!canRequestPackage || Boolean(pendingRequest)}
                  className={`rounded-2xl border p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-70 ${
                    selected
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : 'border-zinc-800 bg-zinc-900 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">{item.name}</p>
                      <p className="mt-1 text-xs text-zinc-400">
                        {item.duration_days} {item.duration_days === 1 ? 'day' : 'days'}
                      </p>
                    </div>
                    {selected && <CheckCircle2 className="h-5 w-5 text-emerald-400" />}
                  </div>
                  <p className="mt-4 text-xl font-bold text-emerald-400">
                    {currency}
                    {Number(item.price).toLocaleString('en-IN')}
                  </p>
                  {item.description && (
                    <p className="mt-2 text-xs text-zinc-400">{item.description}</p>
                  )}
                </button>
              );
            })}
          </div>

          {canRequestPackage && !pendingRequest && (
            <button
              type="button"
              onClick={() => void requestRenewal()}
              disabled={!selectedPackageId || submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {submitting ? 'Sending request...' : 'Request this package'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
