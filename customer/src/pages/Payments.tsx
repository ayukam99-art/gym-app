import { useEffect, useState } from 'react';
import { CreditCard } from 'lucide-react';
import { toast } from 'sonner';
import { fetchCurrentMember, fetchGymContact } from '../lib/member';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type { GymContactSettings, PaymentRecord } from '../types';

export default function Payments() {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [gym, setGym] = useState<GymContactSettings | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [member, gymSettings] = await Promise.all([fetchCurrentMember(), fetchGymContact()]);
        setGym(gymSettings);

        if (!member) {
          setPayments([]);
          return;
        }

        const { data, error } = await supabase
          .from('payments')
          .select('id, amount, payment_date, payment_method, notes')
          .eq('member_id', member.id)
          .order('payment_date', { ascending: false });

        if (error) {
          toast.error(formatSupabaseError(error));
          return;
        }
        setPayments((data as PaymentRecord[]) || []);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to load payment history');
      } finally {
        setLoading(false);
      }
    };

    load();
  }, []);

  const currency = gym?.currency_symbol || '₹';

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 pb-24 sm:p-6 lg:pb-10 lg:p-8">
      <div className="pt-2">
        <div className="flex items-center gap-2 text-emerald-400">
          <CreditCard className="h-5 w-5" />
          <h1 className="text-2xl font-bold text-zinc-100">Payments</h1>
        </div>
        <p className="text-xs text-zinc-400 mt-1">Your complete payment history</p>
      </div>

      {loading ? (
        <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-6 text-center text-sm text-zinc-400">
          Loading payments...
        </div>
      ) : payments.length === 0 ? (
        <div className="rounded-2xl bg-zinc-900 border border-dashed border-zinc-800 p-8 text-center">
          <CreditCard className="h-8 w-8 text-zinc-600 mx-auto mb-2" />
          <p className="text-sm font-medium">No payments yet</p>
          <p className="text-xs text-zinc-400 mt-1">Your recorded payments will appear here.</p>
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
                <p className="text-xs text-zinc-400 mt-1">{payment.payment_date}</p>
                {payment.notes && <p className="text-xs text-zinc-500 mt-1 truncate">{payment.notes}</p>}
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
  );
}
