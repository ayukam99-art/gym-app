import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { supabase, formatSupabaseError } from '../lib/supabase';
import { cachedAdminQuery } from '../lib/adminDataCache';
import { DEFAULT_SETTINGS, fetchSettings } from '../lib/settings';
import type { GymSettings, Member, Payment } from '../types';
import { exportToCsv } from '../utils/csvExport';

const PIE_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#0ea5e9'];
const METHODS: Payment['payment_method'][] = ['upi', 'cash', 'card', 'bank_transfer'];

export default function Reports() {
  const [tab, setTab] = useState<'daily' | 'monthly'>('daily');
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [payments, setPayments] = useState<Payment[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [settings, setSettings] = useState<GymSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    const load = async () => {
      const [pRes, mRes, sRes] = await Promise.all([
        cachedAdminQuery('payments', () => supabase.from('payments').select('*').order('payment_date', { ascending: false })),
        cachedAdminQuery('members', () => supabase.from('members').select('*')),
        fetchSettings(),
      ]);
      if (pRes.error) toast.error(`Failed to load payments: ${formatSupabaseError(pRes.error)}`);
      else if (pRes.data) setPayments(pRes.data as Payment[]);

      if (mRes.error) toast.error(`Failed to load members: ${formatSupabaseError(mRes.error)}`);
      else if (mRes.data) setMembers(mRes.data as Member[]);

      setSettings(sRes.data);
    };
    load();
  }, []);

  const currency = settings.currency_symbol || '₹';

  // Daily report data
  const dailyPayments = useMemo(
    () => payments.filter((p) => p.payment_date === selectedDate),
    [payments, selectedDate]
  );
  const dailyTotal = dailyPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const dailyNewJoins = members.filter((m) => m.start_date === selectedDate).length;
  const dailyByMethod = METHODS.map((method) => ({
    method,
    label: method.replace('_', ' ').toUpperCase(),
    total: dailyPayments
      .filter((p) => p.payment_method === method)
      .reduce((s, p) => s + Number(p.amount || 0), 0),
  }));

  // Monthly report data
  const monthlyPayments = useMemo(
    () => payments.filter((p) => p.payment_date?.startsWith(selectedMonth)),
    [payments, selectedMonth]
  );
  const monthlyTotal = monthlyPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const monthlyNewJoins = members.filter((m) => m.start_date?.startsWith(selectedMonth)).length;
  const monthlyRenewals = Math.max(0, monthlyPayments.length - monthlyNewJoins);

  const dailyBarData = useMemo(() => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, i) => {
      const dayStr = `${selectedMonth}-${String(i + 1).padStart(2, '0')}`;
      const amount = monthlyPayments
        .filter((p) => p.payment_date === dayStr)
        .reduce((s, p) => s + Number(p.amount || 0), 0);
      return { day: String(i + 1), amount };
    });
  }, [monthlyPayments, selectedMonth]);

  const methodPieData = useMemo(
    () =>
      METHODS.map((m) => ({
        name: m.replace('_', ' ').toUpperCase(),
        value: monthlyPayments
          .filter((p) => p.payment_method === m)
          .reduce((s, p) => s + Number(p.amount || 0), 0),
      })).filter((d) => d.value > 0),
    [monthlyPayments]
  );

  const handleExport = () => {
    if (tab === 'daily') {
      exportToCsv(`daily-report-${selectedDate}`, dailyPayments as unknown as Record<string, unknown>[]);
    } else {
      exportToCsv(`monthly-report-${selectedMonth}`, monthlyPayments as unknown as Record<string, unknown>[]);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Reports</h1>
          <p className="text-sm text-slate-400">Daily and monthly revenue analytics</p>
        </div>
        <button
          onClick={handleExport}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white"
        >
          <Download className="h-4 w-4" />
          Export {tab === 'daily' ? 'Daily' : 'Monthly'} CSV
        </button>
      </div>

      {/* Tabs + Picker */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-900 border border-slate-800 p-1">
          <button
            onClick={() => setTab('daily')}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              tab === 'daily' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Daily Report
          </button>
          <button
            onClick={() => setTab('monthly')}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              tab === 'monthly' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Monthly Report
          </button>
        </div>

        {tab === 'daily' ? (
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
        ) : (
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
        )}
      </div>

      {tab === 'daily' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5">
              <p className="text-xs text-slate-400">Total Revenue ({selectedDate})</p>
              <p className="text-3xl font-bold text-emerald-400 mt-1">
                {currency}
                {dailyTotal.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5">
              <p className="text-xs text-slate-400">Transactions</p>
              <p className="text-3xl font-bold mt-1">{dailyPayments.length}</p>
            </div>
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5">
              <p className="text-xs text-slate-400">New Joins</p>
              <p className="text-3xl font-bold text-indigo-400 mt-1">{dailyNewJoins}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {dailyByMethod.map((item) => (
              <div key={item.method} className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
                <p className="text-xs text-slate-400">{item.label}</p>
                <p className="text-lg font-bold mt-1">
                  {currency}
                  {item.total.toLocaleString('en-IN')}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {dailyPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium">{p.member_name || p.member_id}</td>
                    <td className="px-4 py-3 uppercase text-xs text-slate-400">{p.payment_method.replace('_', ' ')}</td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-400">
                      {currency}
                      {Number(p.amount).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
                {dailyPayments.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-slate-400">
                      No transactions on {selectedDate}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5">
              <p className="text-xs text-slate-400">Total Revenue ({selectedMonth})</p>
              <p className="text-3xl font-bold text-indigo-400 mt-1">
                {currency}
                {monthlyTotal.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5">
              <p className="text-xs text-slate-400">New Joins</p>
              <p className="text-3xl font-bold text-emerald-400 mt-1">{monthlyNewJoins}</p>
            </div>
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5">
              <p className="text-xs text-slate-400">Renewals</p>
              <p className="text-3xl font-bold text-amber-400 mt-1">{monthlyRenewals}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-2xl bg-slate-900 border border-slate-800 p-5">
              <h2 className="font-semibold mb-4">Daily Revenue ({selectedMonth})</h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailyBarData}>
                    <XAxis dataKey="day" stroke="#64748b" fontSize={11} />
                    <YAxis stroke="#64748b" fontSize={11} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: 12 }}
                    />
                    <Bar dataKey="amount" fill="#6366f1" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5">
              <h2 className="font-semibold mb-4">Payment Mode Split</h2>
              <div className="h-72">
                {methodPieData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-slate-400">
                    No payments this month
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={methodPieData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={55}
                        outerRadius={85}
                        paddingAngle={4}
                      >
                        {methodPieData.map((_, i) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: 12 }}
                      />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
