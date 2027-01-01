import { useCallback, useEffect, useRef, useState } from 'react';
import { Save, Sun, Moon, Copy, RefreshCw, KeyRound, QrCode, Printer } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { supabase, formatSupabaseError } from '../lib/supabase';
import { invalidateAdminDataCache } from '../lib/adminDataCache';
import { applyTheme, DEFAULT_SETTINGS, fetchSettings } from '../lib/settings';
import type { GymSettings } from '../types';

const PLACEHOLDERS = ['{{name}}', '{{package}}', '{{expiry_date}}', '{{amount}}', '{{gym_name}}'];

export default function Settings() {
  const [form, setForm] = useState<GymSettings>(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);
  const [attendanceToken, setAttendanceToken] = useState<string | null>(null);
  const [qrRefreshError, setQrRefreshError] = useState<string | null>(null);
  const [attendanceScannerSaving, setAttendanceScannerSaving] = useState(false);
  const printableQrRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const load = async () => {
      const settingsResult = await fetchSettings();
      if (settingsResult.error) toast.error(`Failed to load settings: ${settingsResult.error}`);
      setForm(settingsResult.data);
    };
    load();
  }, []);

  const loadAttendanceToken = useCallback(async () => {
    setAttendanceScannerSaving(true);
    try {
      const { data, error } = await supabase.rpc('get_gym_qr_token');
      if (error) {
        const message = `Failed to load attendance QR: ${formatSupabaseError(error)}`;
        setQrRefreshError(message);
        toast.error(message);
        return;
      }
      if (typeof data !== 'string' || !data) {
        throw new Error('Supabase did not return the persistent QR token.');
      }
      setAttendanceToken(data);
      setQrRefreshError(null);
    } catch (error) {
      const message = `Failed to load attendance QR: ${
        error instanceof Error ? error.message : 'Unexpected error'
      }`;
      setQrRefreshError(message);
      toast.error(message);
    } finally {
      setAttendanceScannerSaving(false);
    }
  }, []);

  useEffect(() => {
    void loadAttendanceToken();
  }, [loadAttendanceToken]);

  const regenerateAttendanceToken = async () => {
    if (
      attendanceToken &&
      !confirm('The current printed QR will stop working. Reset only when you are ready to print its replacement.')
    ) {
      return;
    }

    setAttendanceScannerSaving(true);
    try {
      const { data, error } = await supabase.rpc('reset_permanent_qr_token');
      if (error) throw new Error(formatSupabaseError(error));
      if (typeof data !== 'string' || !data) {
        throw new Error('Supabase did not return the reset permanent QR token.');
      }
      setAttendanceToken(data);
      setQrRefreshError(null);
      toast.success('Permanent QR token reset. Print and replace the old QR.');
    } catch (error) {
      const message = `Failed to regenerate attendance QR: ${
        error instanceof Error ? error.message : 'Unexpected error'
      }`;
      setQrRefreshError(message);
      toast.error(message);
    } finally {
      setAttendanceScannerSaving(false);
    }
  };

  const printAttendanceQr = () => {
    if (!attendanceToken || !printableQrRef.current) {
      toast.error('The printable attendance QR is not ready yet.');
      return;
    }
    window.print();
  };
  const update = <K extends keyof GymSettings>(key: K, value: GymSettings[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Location is unavailable in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        update('gym_lat', coords.latitude);
        update('gym_lng', coords.longitude);
        toast.success('Gym location added. Save Settings to apply it.');
      },
      (error) => toast.error(`Unable to read current location: ${error.message}`),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const insertPlaceholder = (
    field: 'welcome_template' | 'expiry_template' | 'receipt_template',
    token: string
  ) => {
    update(field, `${form[field]}${form[field].endsWith(' ') ? '' : ' '}${token}`);
  };

  const toggleTheme = async () => {
    const next = form.theme === 'dark' ? 'light' : 'dark';
    update('theme', next);
    applyTheme(next);
    const { error } = await supabase
      .from('settings')
      .update({ theme: next, updated_at: new Date().toISOString() })
      .eq('id', 'default');
    if (error) {
      toast.error(`Failed to save theme to Supabase: ${formatSupabaseError(error)}`);
    } else {
      invalidateAdminDataCache();
      toast.success(`Switched to ${next} mode`);
    }
  };

  const regenerateGymCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'GYM-';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    update('gym_code', code);
    toast.info('New gym code generated — click Save Settings to apply');
  };

  const copyGymCode = async () => {
    await navigator.clipboard.writeText(form.gym_code || '');
    toast.success('Gym code copied');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.require_location_for_qr && (form.gym_lat === null || form.gym_lng === null)) {
      toast.error('Set the gym location before requiring GPS for QR check-in.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        id: 'default',
        reminder_days_before: Number(form.reminder_days_before) || 3,
        updated_at: new Date().toISOString(),
      };
      const { id, ...settingsToSave } = payload;
      const { error } = await supabase.from('settings').update(settingsToSave).eq('id', id);
      if (error) throw error;
      invalidateAdminDataCache();
      applyTheme(payload.theme);
      toast.success('Settings saved to Supabase');
    } catch (err) {
      toast.error(formatSupabaseError(err as { message?: string; code?: string }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Settings</h1>
          <p className="text-sm text-slate-400">Configure gym profile, theme, and WhatsApp templates</p>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm hover:border-indigo-500 transition-colors"
        >
          {form.theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-400" />}
          {form.theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
        </button>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
          <h2 className="font-semibold text-base">Gym Profile</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Gym Name</label>
              <input
                value={form.gym_name}
                onChange={(e) => update('gym_name', e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Owner Name</label>
              <input
                value={form.owner_name}
                onChange={(e) => update('owner_name', e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Phone</label>
              <input
                value={form.phone}
                onChange={(e) => update('phone', e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">WhatsApp Number</label>
              <input
                value={form.whatsapp}
                onChange={(e) => update('whatsapp', e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Currency Symbol</label>
              <input
                value={form.currency_symbol}
                onChange={(e) => update('currency_symbol', e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Reminder Days Before Expiry</label>
              <input
                type="number"
                min={1}
                max={60}
                value={form.reminder_days_before}
                onChange={(e) => update('reminder_days_before', Number(e.target.value) || 3)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Address</label>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) => update('address', e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-emerald-400" />
            <h2 className="font-semibold text-base">Customer Signup Gym Code</h2>
          </div>
          <p className="text-xs text-slate-400">
            Share this code with your members. Customers can only sign up in the Customer App using this exact code,
            and they will automatically appear on your Members page.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              required
              value={form.gym_code}
              onChange={(e) => update('gym_code', e.target.value.toUpperCase())}
              className="flex-1 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 text-sm font-mono tracking-wider uppercase outline-none focus:border-emerald-500"
              placeholder="GYM1234"
            />
            <button
              type="button"
              onClick={copyGymCode}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm"
            >
              <Copy className="h-4 w-4" />
              Copy
            </button>
            <button
              type="button"
              onClick={regenerateGymCode}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm"
            >
              <RefreshCw className="h-4 w-4" />
              Regenerate
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-emerald-400" />
            <h2 className="font-semibold text-base">Customer Attendance Scanner</h2>
          </div>
          <p className="text-xs text-slate-400">
            Print this QR and place it at the gym entrance or desk. It remains active until you manually regenerate
            it; customers must allow location and check in within {form.check_in_radius_meters} meters.
          </p>
          {attendanceToken && (
            <div
              ref={printableQrRef}
              className="printable-attendance-qr flex flex-col items-center gap-3 rounded-xl bg-white p-4 sm:inline-flex"
            >
              <QRCodeSVG value={attendanceToken} size={220} level="H" />
              <p className="text-xs text-slate-600">Scan with the Customer App</p>
              <p className="text-xs font-medium text-slate-700">Persistent printed QR</p>
            </div>
          )}
          {qrRefreshError && <p role="alert" className="text-xs text-rose-400">{qrRefreshError}</p>}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={printAttendanceQr}
              disabled={!attendanceToken || attendanceScannerSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-700 disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              Print / Download QR
            </button>
            <button
              type="button"
              onClick={() => void regenerateAttendanceToken()}
              disabled={attendanceScannerSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
            >
              <RefreshCw className="h-4 w-4" />
              {attendanceScannerSaving ? 'Working...' : 'Reset QR Token'}
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
          <div>
            <h2 className="font-semibold text-base">Attendance Location Check</h2>
            <p className="mt-1 text-xs text-slate-400">
              Customer coordinates are checked during QR validation and are never saved with attendance.
            </p>
          </div>
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={form.require_location_for_qr}
              onChange={(event) => update('require_location_for_qr', event.target.checked)}
              className="h-4 w-4 accent-indigo-500"
            />
            Require GPS Location for QR Check-In
          </label>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Gym Latitude</label>
              <input
                type="number"
                min={-90}
                max={90}
                step="any"
                value={form.gym_lat ?? ''}
                onChange={(event) => update('gym_lat', event.target.value === '' ? null : Number(event.target.value))}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                placeholder="e.g. 19.0760"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Gym Longitude</label>
              <input
                type="number"
                min={-180}
                max={180}
                step="any"
                value={form.gym_lng ?? ''}
                onChange={(event) => update('gym_lng', event.target.value === '' ? null : Number(event.target.value))}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                placeholder="e.g. 72.8777"
              />
            </div>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="w-full sm:max-w-xs">
              <label className="mb-1 block text-xs text-slate-400">Allowed Radius (meters)</label>
              <input
                type="number"
                min={1}
                value={form.check_in_radius_meters}
                onChange={(event) => update('check_in_radius_meters', Math.max(1, Number(event.target.value) || 100))}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="button"
              onClick={useCurrentLocation}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-800 px-3.5 py-2 text-sm hover:bg-slate-700"
            >
              Use Current Location
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-5">
          <div>
            <h2 className="font-semibold text-base">WhatsApp Message Templates</h2>
            <p className="text-xs text-slate-400 mt-0.5">Click any pill to insert a placeholder variable.</p>
          </div>

          {(
            [
              { key: 'welcome_template', label: '1. Welcome Message' },
              { key: 'expiry_template', label: '2. Expiry Reminder Message' },
              { key: 'receipt_template', label: '3. Payment Receipt Message' },
            ] as const
          ).map(({ key, label }) => (
            <div key={key} className="space-y-2">
              <label className="block text-xs font-medium text-slate-300">{label}</label>
              <div className="flex flex-wrap gap-1.5">
                {PLACEHOLDERS.map((token) => (
                  <button
                    key={token}
                    type="button"
                    onClick={() => insertPlaceholder(key, token)}
                    className="px-2 py-0.5 rounded-full text-[11px] bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 border border-indigo-500/30"
                  >
                    {token}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={form[key]}
                onChange={(e) => update(key, e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
