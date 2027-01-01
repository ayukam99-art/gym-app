import { useEffect, useState } from 'react';
import { Download, Plus, Search, Trash2, MessageCircle, X, Check } from 'lucide-react';
import { toast } from 'sonner';
import { supabase, formatSupabaseError } from '../lib/supabase';
import { cachedAdminQuery, invalidateAdminDataCache } from '../lib/adminDataCache';
import { DEFAULT_SETTINGS, fetchSettings } from '../lib/settings';
import type { GymPackage, GymSettings, Member, MembershipRenewalRequest, Payment } from '../types';
import { exportToCsv } from '../utils/csvExport';
import { buildPaymentReceiptMessage, openWhatsApp } from '../utils/whatsapp';

export default function Payments() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [renewalRequests, setRenewalRequests] = useState<MembershipRenewalRequest[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [packages, setPackages] = useState<GymPackage[]>([]);
  const [settings, setSettings] = useState<GymSettings>(DEFAULT_SETTINGS);

  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [memberId, setMemberId] = useState('');
  const [packageId, setPackageId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<Payment['payment_method']>('upi');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmingRenewalId, setConfirmingRenewalId] = useState<string | null>(null);
  const [renewalMethods, setRenewalMethods] = useState<Record<string, 'cash' | 'upi'>>({});

  const load = async () => {
    const [pRes, mRes, pkgRes, renewalRes, sRes] = await Promise.all([
      cachedAdminQuery('payments', () => supabase.from('payments').select('*').order('payment_date', { ascending: false })),
      cachedAdminQuery('members', () => supabase.from('members').select('*')),
      cachedAdminQuery('packages', () => supabase.from('packages').select('*').order('duration_days')),
      supabase
        .from('membership_renewal_requests')
        .select('*')
        .eq('status', 'pending')
        .order('created_at', { ascending: false }),
      fetchSettings(),
    ]);
    if (pRes.error) toast.error(`Failed to load payments: ${formatSupabaseError(pRes.error)}`);
    else if (pRes.data) setPayments(pRes.data as Payment[]);

    if (mRes.error) toast.error(`Failed to load members: ${formatSupabaseError(mRes.error)}`);
    else if (mRes.data) {
      setMembers([...(mRes.data as Member[])].sort((a, b) => a.full_name.localeCompare(b.full_name)));
    }

    if (pkgRes.error) toast.error(`Failed to load packages: ${formatSupabaseError(pkgRes.error)}`);
    else if (pkgRes.data) setPackages(pkgRes.data as GymPackage[]);

    if (renewalRes.error) {
      toast.error(`Failed to load membership renewal requests: ${formatSupabaseError(renewalRes.error)}`);
    } else if (renewalRes.data) {
      setRenewalRequests(renewalRes.data as MembershipRenewalRequest[]);
    }

    setSettings(sRes.data);
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const channel = supabase
      .channel('admin-membership-renewal-requests')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'membership_renewal_requests' },
        () => {
          invalidateAdminDataCache();
          void load();
        }
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          toast.error('Live membership renewal updates are unavailable. Refresh Payments to see new requests.');
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const filtered = payments.filter((p) => {
    const memberLabel = (p.member_name || '').toLowerCase();
    const matchesSearch = memberLabel.includes(search.toLowerCase());
    const matchesMethod = methodFilter === 'all' || p.payment_method === methodFilter;
    const matchesFrom = !dateFrom || p.payment_date >= dateFrom;
    const matchesTo = !dateTo || p.payment_date <= dateTo;
    return matchesSearch && matchesMethod && matchesFrom && matchesTo;
  });

  const total = filtered.reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedMember = members.find((m) => m.id === memberId);
    if (!selectedMember) {
      toast.error('Please select a member');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        member_id: selectedMember.id,
        member_name: selectedMember.full_name,
        package_id: packageId || null,
        amount: Number(amount) || 0,
        payment_method: paymentMethod,
        payment_date: paymentDate,
        notes: notes.trim() || null,
      };
      const { error } = await supabase.from('payments').insert(payload);
      if (error) throw error;
      toast.success('Payment saved to Supabase');
      invalidateAdminDataCache();
      await load();
      setModalOpen(false);
      setMemberId('');
      setPackageId('');
      setAmount('');
      setNotes('');
    } catch (err) {
      toast.error(formatSupabaseError(err as { message?: string; code?: string }));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this payment record?')) return;
    const { error } = await supabase.from('payments').delete().eq('id', id);
    if (error) {
      toast.error(`Failed to delete payment: ${formatSupabaseError(error)}`);
      return;
    }
    toast.success('Payment deleted');
    invalidateAdminDataCache();
    load();
  };

  const confirmMembershipRenewal = async (request: MembershipRenewalRequest) => {
    const paymentMethod = renewalMethods[request.id] || 'cash';
    setConfirmingRenewalId(request.id);
    try {
      const { data: newExpiry, error } = await supabase.rpc('confirm_membership_renewal', {
        input_request_id: request.id,
        input_payment_method: paymentMethod,
      });
      if (error) {
        toast.error(`Unable to confirm package payment: ${formatSupabaseError(error)}`);
        return;
      }

      toast.success(`Payment recorded. Membership activated or renewed through ${newExpiry}.`);
      invalidateAdminDataCache();
      await load();
    } catch (error) {
      toast.error(
        `Unable to confirm package payment: ${formatSupabaseError(
          error instanceof Error ? { message: error.message } : { message: 'Unknown error' }
        )}`
      );
    } finally {
      setConfirmingRenewalId(null);
    }
  };

  const handleReceipt = (p: Payment) => {
    const member = members.find((m) => m.id === p.member_id);
    if (!member) {
      toast.error('Member phone number not found');
      return;
    }
    const pkg = packages.find((k) => k.id === p.package_id);
    openWhatsApp(
      member.phone,
      buildPaymentReceiptMessage(
        member.full_name,
        Number(p.amount),
        settings.currency_symbol,
        member.expiry_date,
        settings.gym_name,
        pkg?.name || member.package_name || 'Membership',
        settings.receipt_template
      )
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Payments</h1>
          <p className="text-sm text-slate-400">
            Showing {filtered.length} transactions • Total: {settings.currency_symbol}
            {total.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => exportToCsv('payments', filtered as unknown as Record<string, unknown>[])}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white"
          >
            <Plus className="h-4 w-4" />
            Add Payment
          </button>
        </div>
      </div>

      {renewalRequests.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold">Membership package requests</h2>
            <p className="text-xs text-slate-400">
              Confirm the payment method after receiving payment to activate or renew the member&apos;s plan.
            </p>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {renewalRequests.map((request) => {
              const member = members.find((item) => item.id === request.member_id);
              return (
                <article
                  key={request.id}
                  className="space-y-4 rounded-2xl border border-amber-500/30 bg-slate-900 p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{member?.full_name || 'Unknown member'}</p>
                      <p className="mt-0.5 truncate text-xs text-slate-400">
                        {member?.phone || request.member_id}
                      </p>
                      {member?.email && (
                        <p className="mt-0.5 truncate text-xs text-slate-400">{member.email}</p>
                      )}
                      {member && (
                        <>
                          <p className="mt-1 text-xs text-slate-400">
                            Current membership: {member.package_name || 'None'} · {member.status} · Expires{' '}
                            {member.expiry_date}
                          </p>
                          {(member.age || member.gender || member.weight_kg || member.height_cm) && (
                            <p className="mt-0.5 text-xs text-slate-400">
                              {[
                                member.age && `${member.age} years`,
                                member.gender,
                                member.weight_kg && `${member.weight_kg} kg`,
                                member.height_cm && `${member.height_cm} cm`,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </>
                      )}
                      <p className="mt-3 text-sm text-amber-300">{request.package_name}</p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {request.package_duration_days} days · Requested{' '}
                        {new Date(request.created_at).toLocaleString()}
                      </p>
                      {request.package_description && (
                        <p className="mt-1 text-xs text-slate-400">{request.package_description}</p>
                      )}
                    </div>
                    <p className="shrink-0 text-lg font-bold text-emerald-400">
                      {settings.currency_symbol}
                      {Number(request.amount).toLocaleString('en-IN')}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      value={renewalMethods[request.id] || 'cash'}
                      onChange={(event) =>
                        setRenewalMethods((current) => ({
                          ...current,
                          [request.id]: event.target.value as 'cash' | 'upi',
                        }))
                      }
                      disabled={confirmingRenewalId !== null}
                      className="min-w-0 flex-1 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:opacity-50"
                    >
                      <option value="cash">Cash received</option>
                      <option value="upi">UPI received</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void confirmMembershipRenewal(request)}
                      disabled={confirmingRenewalId !== null}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:cursor-wait disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" />
                      {confirmingRenewalId === request.id ? 'Confirming...' : 'Mark as Paid'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search member name..."
            className="w-full rounded-xl bg-slate-900 border border-slate-800 pl-9 pr-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
        </div>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
        >
          <option value="all">All Payment Modes</option>
          <option value="upi">UPI</option>
          <option value="cash">Cash</option>
          <option value="card">Card</option>
          <option value="bank_transfer">Bank Transfer</option>
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
          title="From date"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
          title="To date"
        />
      </div>

      <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-slate-400 border-b border-slate-800">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Method</th>
              <th className="px-4 py-3 text-right">Amount</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {filtered.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3 text-slate-400 whitespace-nowrap">{p.payment_date}</td>
                <td className="px-4 py-3 font-medium">
                  {p.member_name || p.member_id}
                  {p.notes && <p className="text-xs text-slate-400 font-normal">{p.notes}</p>}
                </td>
                <td className="px-4 py-3 uppercase text-xs text-slate-400">{p.payment_method.replace('_', ' ')}</td>
                <td className="px-4 py-3 text-right font-semibold text-emerald-400">
                  {settings.currency_symbol}
                  {Number(p.amount).toLocaleString('en-IN')}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1">
                    <button
                      onClick={() => handleReceipt(p)}
                      className="p-1.5 rounded-lg text-green-400 hover:bg-green-500/10"
                      title="Send WhatsApp Receipt"
                    >
                      <MessageCircle className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(p.id)}
                      className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/10"
                      title="Delete Payment"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  No payments match the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <h2 className="font-semibold text-lg">Record Standalone Payment</h2>
              <button onClick={() => setModalOpen(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-800">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddPayment} className="p-5 space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Member *</label>
                <select
                  required
                  value={memberId}
                  onChange={(e) => setMemberId(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                >
                  <option value="">Select member</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name} ({m.phone})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Package (optional)</label>
                <select
                  value={packageId}
                  onChange={(e) => {
                    setPackageId(e.target.value);
                    const pkg = packages.find((p) => p.id === e.target.value);
                    if (pkg) setAmount(String(pkg.price));
                  }}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                >
                  <option value="">None / Custom</option>
                  {packages.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      {pkg.name} ({settings.currency_symbol}
                      {pkg.price})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Amount ({settings.currency_symbol}) *</label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as Payment['payment_method'])}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  >
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Payment Date</label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Notes</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional reference / note"
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
