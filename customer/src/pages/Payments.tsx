import { useEffect, useState } from 'react';
import { CreditCard } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { fetchCurrentMember, fetchGymContact } from '../lib/member';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type { GymContactSettings, MembershipRenewalRequest, PaymentRecord } from '../types';

export default function Payments() {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [renewalRequests, setRenewalRequests] = useState<MembershipRenewalRequest[]>([]);
  const [gym, setGym] = useState<GymContactSettings | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [member, gymSettings] = await Promise.all([fetchCurrentMember(), fetchGymContact()]);
        setGym(gymSettings);

        if (!member) {
          setMemberId(null);
          setPayments([]);
          setRenewalRequests([]);
          return;
        }
        setMemberId(member.id);

        const [paymentsResult, requestsResult] = await Promise.all([
          supabase
            .from('payments')
            .select('id, amount, payment_date, payment_method, notes')
            .eq('member_id', member.id)
            .order('payment_date', { ascending: false }),
          supabase
            .from('membership_renewal_requests')
            .select('id, package_name, package_description, package_duration_days, amount, status, payment_method, created_at, paid_at')
            .eq('member_id', member.id)
            .order('created_at', { ascending: false }),
        ]);

        if (paymentsResult.error) toast.error(formatSupabaseError(paymentsResult.error));
        else setPayments((paymentsResult.data as PaymentRecord[]) || []);

        if (requestsResult.error) toast.error(formatSupabaseError(requestsResult.error));
        else setRenewalRequests((requestsResult.data as MembershipRenewalRequest[]) || []);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to load payment history');
      } finally {
        setLoading(false);
      }
    };

    load();
  }, []);

  useEffect(() => {
    if (!memberId) return;

    const channel = supabase
      .channel(`customer-renewal-updates-${memberId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'membership_renewal_requests',
        },
        async () => {
          const [paymentsResult, requestsResult] = await Promise.all([
            supabase
              .from('payments')
              .select('id, amount, payment_date, payment_method, notes')
              .eq('member_id', memberId)
              .order('payment_date', { ascending: false }),
            supabase
              .from('membership_renewal_requests')
              .select('id, package_name, package_description, package_duration_days, amount, status, payment_method, created_at, paid_at')
              .eq('member_id', memberId)
              .order('created_at', { ascending: false }),
          ]);

          if (paymentsResult.error) toast.error(formatSupabaseError(paymentsResult.error));
          else setPayments((paymentsResult.data as PaymentRecord[]) || []);

          if (requestsResult.error) toast.error(formatSupabaseError(requestsResult.error));
          else setRenewalRequests((requestsResult.data as MembershipRenewalRequest[]) || []);
        }
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          toast.error('Live package request updates are unavailable. Refresh Payments to see the latest status.');
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [memberId]);

  const currency = gym?.currency_symbol || '₹';

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 pb-24 sm:p-6 lg:pb-10 lg:p-8">
      <div className="pt-2">
        <div className="flex items-center gap-2 text-emerald-400">
          <CreditCard className="h-5 w-5" />
          <h1 className="text-2xl font-bold text-zinc-100">Payments</h1>
        </div>
        <p className="text-xs text-zinc-400 mt-1">Your complete payment history</p>
        <Link
          to="/packages"
          className="mt-3 inline-flex rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
        >
          View membership packages
        </Link>
      </div>

      {loading ? (
        <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-6 text-center text-sm text-zinc-400">
          Loading payments...
        </div>
      ) : (
        <div className="space-y-5">
          {renewalRequests.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold">Membership package requests</h2>
              <div className="grid gap-3 md:grid-cols-2">
                {renewalRequests.map((request) => (
                  <article
                    key={request.id}
                    className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold">{request.package_name}</p>
                        <p className="mt-1 text-xs text-zinc-400">
                          {request.package_duration_days} days · Requested{' '}
                          {new Date(request.created_at).toLocaleDateString('en-IN')}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                          request.status === 'paid'
                            ? 'bg-emerald-500/10 text-emerald-400'
                            : 'bg-amber-500/10 text-amber-300'
                        }`}
                      >
                        {request.status === 'paid' ? 'Paid' : 'Pending'}
                      </span>
                    </div>
                    <p className="mt-3 text-sm font-semibold text-emerald-400">
                      {currency}
                      {Number(request.amount).toLocaleString('en-IN')}
                    </p>
                    {request.package_description && (
                      <p className="mt-1 text-xs text-zinc-400">{request.package_description}</p>
                    )}
                    {request.payment_method && (
                      <p className="mt-1 text-xs text-zinc-400">
                        Payment confirmed by {request.payment_method.toUpperCase()}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}

          {payments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900 p-8 text-center">
              <CreditCard className="mx-auto mb-2 h-8 w-8 text-zinc-600" />
              <p className="text-sm font-medium">No payments yet</p>
              <p className="mt-1 text-xs text-zinc-400">Your recorded payments will appear here.</p>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {payments.map((payment) => (
                <div
                  key={payment.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {payment.payment_method.replace('_', ' ').toUpperCase()}
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">{payment.payment_date}</p>
                    {payment.notes && (
                      <p className="mt-1 truncate text-xs text-zinc-500">{payment.notes}</p>
                    )}
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-emerald-400">
                    {currency}
                    {Number(payment.amount).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
