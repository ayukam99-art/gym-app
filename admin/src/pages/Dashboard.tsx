import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UserCheck,
  AlertTriangle,
  UserX,
  IndianRupee,
  Wallet,
  Plus,
  MessageCircle,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase, formatSupabaseError } from '../lib/supabase';
import { cachedAdminQuery } from '../lib/adminDataCache';
import { DEFAULT_SETTINGS, fetchSettings } from '../lib/settings';
import type { GymSettings, Member, Payment } from '../types';
import { buildRenewalMessage, openWhatsApp } from '../utils/whatsapp';

export default function Dashboard() {
  const navigate = useNavigate();
  const [members, setMembers] = useState<Member[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [settings, setSettings] = useState<GymSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    const load = async () => {
      const [mRes, pRes, sRes] = await Promise.all([
        cachedAdminQuery('members', () => supabase.from('members').select('*')),
        cachedAdminQuery('dashboard-payments', () =>
          supabase.from('payments').select('*').order('payment_date', { ascending: false }).limit(200)
        ),
        fetchSettings(),
      ]);
      if (mRes.error) toast.error(`Failed to load members: ${formatSupabaseError(mRes.error)}`);
      else if (mRes.data) setMembers(mRes.data as Member[]);

      if (pRes.error) toast.error(`Failed to load payments: ${formatSupabaseError(pRes.error)}`);
      else if (pRes.data) setPayments(pRes.data as Payment[]);

      if (sRes.error) toast.error(`Failed to load settings: ${sRes.error}`);
      setSettings(sRes.data);
    };
    load();
  }, []);

  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = today.slice(0, 7);
  const reminderDays = settings.reminder_days_before ?? 3;
  const currency = settings.currency_symbol || '₹';

  const activeCount = members.filter((m) => m.status === 'active').length;
  const expiredCount = members.filter((m) => m.status === 'expired' || m.expiry_date < today).length;
  const expiringSoon = members.filter((m) => {
    const diff = (new Date(m.expiry_date).getTime() - new Date(today).getTime()) / (1000 * 60 * 60 * 24);
    return m.status === 'active' && diff >= 0 && diff <= reminderDays;
  });

  const todayCollection = payments
    .filter((p) => p.payment_date === today)
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const monthlyRevenue = payments
    .filter((p) => p.payment_date?.startsWith(currentMonth))
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const stats = [
    { label: 'Active Members', value: activeCount, icon: UserCheck, color: 'text-emerald-400 bg-emerald-500/10' },
    {
      label: `Expiring (${reminderDays}d)`,
      value: expiringSoon.length,
      icon: AlertTriangle,
      color: 'text-amber-400 bg-amber-500/10',
    },
    { label: 'Expired Members', value: expiredCount, icon: UserX, color: 'text-rose-400 bg-rose-500/10' },
    {
      label: "Today's Collection",
      value: `${currency}${todayCollection.toLocaleString('en-IN')}`,
      icon: Wallet,
      color: 'text-sky-400 bg-sky-500/10',
    },
    {
      label: "This Month's Revenue",
      value: `${currency}${monthlyRevenue.toLocaleString('en-IN')}`,
      icon: IndianRupee,
      color: 'text-indigo-400 bg-indigo-500/10',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-sm text-slate-400">{settings.gym_name} • Live Supabase overview</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate('/members')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white"
          >
            <Plus className="h-4 w-4" />
            Add Member
          </button>
          <button
            onClick={() => navigate('/payments')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-medium text-white"
          >
            <Plus className="h-4 w-4" />
            Record Payment
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {stats.map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
            <div className={`h-10 w-10 rounded-xl flex items-center justify-center mb-3 ${color}`}>
              <Icon className="h-5 w-5" />
            </div>
            <p className="text-xs text-slate-400">{label}</p>
            <p className="text-xl font-bold mt-1">{value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5">
          <h2 className="font-semibold mb-3">Expiring Soon (Next {reminderDays} Days)</h2>
          {expiringSoon.length === 0 ? (
            <p className="text-sm text-slate-400">No memberships expiring in the next {reminderDays} days.</p>
          ) : (
            <ul className="divide-y divide-slate-800">
              {expiringSoon.slice(0, 8).map((m) => (
                <li key={m.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{m.full_name}</p>
                    <p className="text-xs text-amber-400">Exp: {m.expiry_date}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() =>
                        openWhatsApp(
                          m.phone,
                          buildRenewalMessage(
                            m.full_name,
                            m.expiry_date,
                            settings.gym_name,
                            m.package_name || 'Membership',
                            settings.expiry_template
                          )
                        )
                      }
                      className="p-2 rounded-lg bg-slate-800 hover:bg-green-600/20 text-green-400"
                      title="WhatsApp Reminder"
                    >
                      <MessageCircle className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => navigate('/members')}
                      className="p-2 rounded-lg bg-slate-800 hover:bg-emerald-600/20 text-emerald-400"
                      title="Renew in Members"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5">
          <h2 className="font-semibold mb-3">Recent Payments</h2>
          {payments.length === 0 ? (
            <p className="text-sm text-slate-400">No payments recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-800">
              {payments.slice(0, 8).map((p) => (
                <li key={p.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium">{p.member_name || 'Member'}</p>
                    <p className="text-xs text-slate-400">
                      {p.payment_date} • {p.payment_method.toUpperCase()}
                    </p>
                  </div>
                  <span className="font-semibold text-emerald-400">
                    {currency}
                    {Number(p.amount).toLocaleString('en-IN')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
