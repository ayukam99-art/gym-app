import { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  MessageCircle,
  RefreshCw,
  Pencil,
  Trash2,
  UserPlus,
  CalendarCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase, formatSupabaseError } from '../lib/supabase';
import { cachedAdminQuery, invalidateAdminDataCache } from '../lib/adminDataCache';
import { DEFAULT_SETTINGS, fetchSettings } from '../lib/settings';
import type { GymPackage, GymSettings, Member, Payment } from '../types';
import MemberFormModal from '../components/members/MemberFormModal';
import RenewPaymentModal from '../components/members/RenewPaymentModal';
import { buildRenewalMessage, buildWelcomeMessage, openWhatsApp } from '../utils/whatsapp';

export default function Members() {
  const [members, setMembers] = useState<Member[]>([]);
  const [packages, setPackages] = useState<GymPackage[]>([]);
  const [settings, setSettings] = useState<GymSettings>(DEFAULT_SETTINGS);
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [renewMember, setRenewMember] = useState<Member | null>(null);
  const [manualCheckInMemberId, setManualCheckInMemberId] = useState<string | null>(null);

  const loadData = async () => {
    const [mRes, pRes, sRes] = await Promise.all([
      cachedAdminQuery('members', () => supabase.from('members').select('*')),
      cachedAdminQuery('packages', () => supabase.from('packages').select('*').order('duration_days')),
      fetchSettings(),
    ]);
    if (mRes.error) toast.error(`Failed to load members: ${formatSupabaseError(mRes.error)}`);
    else if (mRes.data) {
      setMembers(
        [...(mRes.data as Member[])].sort((a, b) =>
          (b.created_at || '').localeCompare(a.created_at || '')
        )
      );
    }

    if (pRes.error) toast.error(`Failed to load packages: ${formatSupabaseError(pRes.error)}`);
    else if (pRes.data) setPackages(pRes.data as GymPackage[]);

    setSettings(sRes.data);
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    const channel = supabase
      .channel('admin-member-updates')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'members' }, () => {
        invalidateAdminDataCache();
        void loadData();
      })
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          toast.error('Live member updates are unavailable. Refresh the Members page to see changes.');
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const handleSaveMember = async (payload: Omit<Member, 'id'> & { id?: string }) => {
    const { id, ...fields } = payload;
    if (id) {
      const { error } = await supabase.from('members').update(fields).eq('id', id);
      if (error) {
        toast.error(`Failed to update member: ${formatSupabaseError(error)}`);
        throw error;
      }
      toast.success('Member updated in Supabase');
    } else {
      const { error } = await supabase.from('members').insert(fields);
      if (error) {
        toast.error(`Failed to add member: ${formatSupabaseError(error)}`);
        throw error;
      }
      toast.success('Member added to Supabase');
    }
    invalidateAdminDataCache();
    await loadData();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this member?')) return;
    const { error } = await supabase.from('members').delete().eq('id', id);
    if (error) {
      toast.error(`Failed to delete member: ${formatSupabaseError(error)}`);
      return;
    }
    toast.success('Member deleted');
    invalidateAdminDataCache();
    loadData();
  };

  const handleRenew = async (payment: Omit<Payment, 'id'>, newExpiry: string, packageId: string | null) => {
    const { error: payErr } = await supabase.from('payments').insert(payment);
    if (payErr) {
      toast.error(`Payment failed: ${formatSupabaseError(payErr)}`);
      return;
    }
    invalidateAdminDataCache();
    const pkg = packages.find((p) => p.id === packageId);
    const { error: memErr } = await supabase
      .from('members')
      .update({ expiry_date: newExpiry, status: 'active', package_id: packageId, package_name: pkg?.name || null })
      .eq('id', payment.member_id);
    if (memErr) {
      toast.error(`Failed to update member expiry: ${formatSupabaseError(memErr)}`);
      return;
    }
    toast.success('Payment recorded & membership renewed');
    invalidateAdminDataCache();
    loadData();
  };

  const markAttendanceManually = async (member: Member) => {
    setManualCheckInMemberId(member.id);
    try {
      const { data, error } = await supabase.rpc('mark_attendance_manual', {
        input_member_id: member.id,
      });
      if (error) throw error;
      const result = Array.isArray(data) ? data[0] : data;
      if (result?.status === 'already_marked') {
        toast.info(`${member.full_name} is already checked in today.`);
      } else if (result?.status === 'marked') {
        toast.success(`Attendance marked for ${member.full_name}.`);
      } else {
        throw new Error('Supabase returned an incomplete attendance response.');
      }
    } catch (error) {
      toast.error(
        `Unable to mark attendance: ${formatSupabaseError(
          error instanceof Error ? error : { message: 'Unknown error' }
        )}`
      );
    } finally {
      setManualCheckInMemberId(null);
    }
  };

  const filtered = members.filter(
    (m) =>
      m.full_name.toLowerCase().includes(search.toLowerCase()) ||
      m.phone.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Members</h1>
          <p className="text-sm text-slate-400">{members.length} total members</p>
        </div>
        <button
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white"
        >
          <Plus className="h-4 w-4" />
          Add Member
        </button>
      </div>

      <div className="relative">
        <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or phone..."
          className="w-full rounded-xl bg-slate-900 border border-slate-800 pl-10 pr-4 py-2.5 text-sm focus:border-indigo-500 outline-none"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((m) => (
          <div key={m.id} className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold">{m.full_name}</h3>
                <p className="text-xs text-slate-400">{m.phone}</p>
                {m.email && <p className="text-xs text-slate-400">{m.email}</p>}
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                  m.status === 'active'
                    ? 'bg-emerald-500/10 text-emerald-400'
                    : m.status === 'frozen'
                    ? 'bg-sky-500/10 text-sky-400'
                    : 'bg-rose-500/10 text-rose-400'
                }`}
              >
                {m.status}
              </span>
            </div>

            <div className="text-xs text-slate-400 flex items-center justify-between">
              <span>{m.package_name || 'No package'}</span>
              <span>Exp: {m.expiry_date}</span>
            </div>
            {(m.age || m.gender || m.weight_kg || m.height_cm) && (
              <p className="text-xs text-slate-400">
                {[m.age && `${m.age} yrs`, m.gender, m.weight_kg && `${m.weight_kg} kg`, m.height_cm && `${m.height_cm} cm`]
                  .filter(Boolean)
                  .join(' • ')}
              </p>
            )}

            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => void markAttendanceManually(m)}
                disabled={manualCheckInMemberId === m.id}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-2.5 py-2 text-xs text-emerald-400 hover:bg-emerald-600/20 disabled:opacity-50"
                title="Mark Attendance"
              >
                <CalendarCheck className="h-4 w-4" />
                {manualCheckInMemberId === m.id ? 'Marking...' : 'Mark Attendance'}
              </button>
              <button
                onClick={() => setRenewMember(m)}
                className="p-2 rounded-lg bg-slate-800 hover:bg-emerald-600/20 text-emerald-400"
                title="Renew Payment"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
              <button
                onClick={() =>
                  openWhatsApp(
                    m.phone,
                    buildWelcomeMessage(
                      m.full_name,
                      m.package_name || 'Membership',
                      m.expiry_date,
                      settings.gym_name,
                      settings.welcome_template
                    )
                  )
                }
                className="p-2 rounded-lg bg-slate-800 hover:bg-sky-600/20 text-sky-400"
                title="WhatsApp Welcome"
              >
                <UserPlus className="h-4 w-4" />
              </button>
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
                onClick={() => {
                  setEditing(m);
                  setFormOpen(true);
                }}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 ml-auto"
                title="Edit"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                onClick={() => handleDelete(m.id)}
                className="p-2 rounded-lg bg-slate-800 hover:bg-rose-600/20 text-rose-400"
                title="Delete"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-800 p-10 text-center text-sm text-slate-400">
          No members found. Add your first member to get started.
        </div>
      )}

      <MemberFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSave={handleSaveMember}
        packages={packages}
        initialMember={editing}
      />
      <RenewPaymentModal
        open={Boolean(renewMember)}
        member={renewMember}
        packages={packages}
        settings={settings}
        onClose={() => setRenewMember(null)}
        onConfirm={handleRenew}
      />
    </div>
  );
}
