import { useEffect, useState } from 'react';
import { CalendarCheck, Search } from 'lucide-react';
import { toast } from 'sonner';
import { cachedAdminQuery, invalidateAdminDataCache } from '../lib/adminDataCache';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type { Member } from '../types';

interface AttendanceRecord {
  id: string;
  member_id: string;
  attendance_date: string;
  checked_in_at: string;
  check_in_method: 'qr' | 'manual';
}

function todayInGymTimezone() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function formatAttendanceDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(`${date}T00:00:00+05:30`));
}

export default function Attendance() {
  const [selectedDate, setSelectedDate] = useState(todayInGymTimezone);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [manualMemberId, setManualMemberId] = useState('');
  const [manualMarkingMemberId, setManualMarkingMemberId] = useState<string | null>(null);
  const today = todayInGymTimezone();

  useEffect(() => {
    let active = true;

    const load = async () => {
      setLoading(true);
      const [attendanceResult, membersResult] = await Promise.all([
        supabase
          .from('attendance')
          .select('id, member_id, attendance_date, checked_in_at, check_in_method')
          .eq('attendance_date', selectedDate)
          .order('checked_in_at', { ascending: false }),
        cachedAdminQuery('members', () => supabase.from('members').select('*')),
      ]);

      if (!active) return;

      if (attendanceResult.error) {
        toast.error(`Failed to load attendance: ${formatSupabaseError(attendanceResult.error)}`);
      } else {
        setRecords((attendanceResult.data as AttendanceRecord[]) || []);
      }

      if (membersResult.error) {
        toast.error(`Failed to load members: ${formatSupabaseError(membersResult.error)}`);
      } else if (membersResult.data) {
        setMembers(membersResult.data as Member[]);
      }

      setLoading(false);
    };

    load();
    return () => {
      active = false;
    };
  }, [selectedDate, refreshVersion]);

  useEffect(() => {
    const channel = supabase
      .channel('admin-attendance-updates')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'attendance' }, () => {
        invalidateAdminDataCache();
        setRefreshVersion((version) => version + 1);
      })
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          toast.error('Live attendance updates are unavailable. Refresh the page to see new check-ins.');
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const memberById = new Map(members.map((member) => [member.id, member]));
  const normalizedSearch = search.trim().toLowerCase();
  const filteredRecords = records.filter((record) => {
    const member = memberById.get(record.member_id);
    return (
      !normalizedSearch ||
      member?.full_name.toLowerCase().includes(normalizedSearch) ||
      member?.phone.toLowerCase().includes(normalizedSearch)
    );
  });
  const eligibleMembers = members
    .filter((member) => member.status === 'active' && member.expiry_date >= today)
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  const markAttendanceManually = async () => {
    const member = eligibleMembers.find((item) => item.id === manualMemberId);
    if (!member || selectedDate !== today || manualMarkingMemberId) return;

    setManualMarkingMemberId(member.id);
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

      invalidateAdminDataCache();
      setRefreshVersion((version) => version + 1);
    } catch (error) {
      toast.error(
        `Unable to mark attendance: ${formatSupabaseError(
          error instanceof Error ? error : { message: 'Unknown error' }
        )}`
      );
    } finally {
      setManualMarkingMemberId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <CalendarCheck className="h-6 w-6 text-emerald-400" />
            Attendance
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {records.length} check-ins on {selectedDate}
          </p>
        </div>
        <label className="text-xs text-slate-400">
          Attendance date
          <input
            type="date"
            value={selectedDate}
            onChange={(event) => setSelectedDate(event.target.value)}
            className="mt-1 block rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
          />
        </label>
      </div>

      <section className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Manual check-in</h2>
          <p className="mt-1 text-xs text-slate-400">
            Mark an active member present at the front desk for today ({today}).
          </p>
          <select
            value={manualMemberId}
            onChange={(event) => setManualMemberId(event.target.value)}
            disabled={loading || manualMarkingMemberId !== null || selectedDate !== today}
            className="mt-3 block w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <option value="">
              {eligibleMembers.length ? 'Select a member...' : 'No eligible active members'}
            </option>
            {eligibleMembers.map((member) => (
              <option key={member.id} value={member.id}>
                {member.full_name} · {member.phone}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => void markAttendanceManually()}
          disabled={
            !manualMemberId ||
            loading ||
            manualMarkingMemberId !== null ||
            selectedDate !== today
          }
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CalendarCheck className="h-4 w-4" />
          {manualMarkingMemberId ? 'Marking...' : 'Mark Attendance'}
        </button>
        {selectedDate !== today && (
          <p className="text-xs text-amber-400 sm:max-w-48">
            Manual check-in is only available when today&apos;s date is selected.
          </p>
        )}
      </section>

      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by member name or phone..."
          className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-indigo-500"
        />
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center text-sm text-slate-400">
          Loading attendance...
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 p-10 text-center">
          <CalendarCheck className="mx-auto mb-2 h-8 w-8 text-slate-600" />
          <p className="text-sm font-medium">No check-ins found</p>
          <p className="mt-1 text-xs text-slate-400">
            {search ? 'Try another name or phone number.' : 'Customer check-ins will appear here.'}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
          <div className="divide-y divide-slate-800">
            {filteredRecords.map((record) => {
              const member = memberById.get(record.member_id);
              return (
                <div
                  key={record.id}
                  className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{member?.full_name || 'Unknown member'}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-400">{member?.phone || record.member_id}</p>
                  </div>
                  <div className="shrink-0 text-xs text-emerald-400">
                    Checked in {formatAttendanceDate(record.attendance_date)} at{' '}
                    {new Date(record.checked_in_at).toLocaleTimeString([], {
                      hour: 'numeric',
                      minute: '2-digit',
                      hour12: true,
                      timeZone: 'Asia/Kolkata',
                    })}
                    <span className="ml-2 text-slate-400">
                      · {record.check_in_method === 'manual' ? 'Desk' : 'QR'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
