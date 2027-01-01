import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, RefreshCw, Phone, User, Save } from 'lucide-react';
import { toast } from 'sonner';
import { supabase, formatSupabaseError } from '../lib/supabase';
import { fetchCurrentMember, fetchGymContact } from '../lib/member';
import type { GymContactSettings, MemberProfile } from '../types';
import ReportUiIssueButton from '../components/ReportUiIssueButton';
import { openWhatsApp } from '../utils/whatsapp';

interface ProfileForm {
  full_name: string;
  phone: string;
  email: string;
  age: string;
  weight_kg: string;
  height_cm: string;
  gender: '' | 'male' | 'female' | 'other';
}

export default function Profile() {
  const navigate = useNavigate();
  const [member, setMember] = useState<MemberProfile | null>(null);
  const [gym, setGym] = useState<GymContactSettings | null>(null);
  const [profileForm, setProfileForm] = useState<ProfileForm>({
    full_name: '',
    phone: '',
    email: '',
    age: '',
    weight_kg: '',
    height_cm: '',
    gender: '',
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  useEffect(() => {
    const load = async () => {
      const [m, g] = await Promise.all([fetchCurrentMember(), fetchGymContact()]);
      setMember(m);
      setGym(g);
      if (m) {
        setProfileForm({
          full_name: m.full_name,
          phone: m.phone,
          email: m.email || '',
          age: m.age?.toString() || '',
          weight_kg: m.weight_kg?.toString() || '',
          height_cm: m.height_cm?.toString() || '',
          gender: m.gender || '',
        });
      }
    };
    load();
  }, []);

  const updateProfileField = <K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) => {
    setProfileForm((current) => ({ ...current, [key]: value }));
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member) return;

    setProfileSaving(true);
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;

      const email = profileForm.email.trim();
      const emailChanged = userData.user?.email?.toLowerCase() !== email.toLowerCase();
      const age = profileForm.age ? Number(profileForm.age) : null;
      const weightKg = profileForm.weight_kg ? Number(profileForm.weight_kg) : null;
      const heightCm = profileForm.height_cm ? Number(profileForm.height_cm) : null;
      const { error } = await supabase.rpc('update_customer_profile', {
        input_full_name: profileForm.full_name.trim(),
        input_phone: profileForm.phone.trim(),
        input_email: email,
        input_age: age,
        input_weight_kg: weightKg,
        input_height_cm: heightCm,
        input_gender: profileForm.gender || null,
      });
      if (error) throw new Error(formatSupabaseError(error));

      const updatedMember: MemberProfile = {
        ...member,
        full_name: profileForm.full_name.trim(),
        phone: profileForm.phone.trim(),
        email,
        age,
        weight_kg: weightKg,
        height_cm: heightCm,
        gender: profileForm.gender || null,
      };
      setMember(updatedMember);

      if (emailChanged) {
        const { error: emailError } = await supabase.auth.updateUser({ email });
        if (emailError) {
          toast.error(`Profile saved, but login email update failed: ${emailError.message}`);
          return;
        }
        toast.success('Profile saved. Check your email to confirm the login email change.');
        return;
      }

      toast.success('Profile updated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleResetCache = async () => {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    window.location.reload();
  };

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Signed out');
    navigate('/login');
  };

  const handleDeleteAccount = async () => {
    const confirmed = window.confirm(
      'Permanently delete your account and all gym records, including payments, attendance, workout and diet progress? This cannot be undone. The email can be reused after 10 days.'
    );
    if (!confirmed) return;

    setDeletingAccount(true);
    try {
      const { error } = await supabase.rpc('delete_customer_account');
      if (error) throw new Error(formatSupabaseError(error));

      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
      if (signOutError) {
        toast.error(`Account deleted, but the local session could not be cleared: ${signOutError.message}`);
      } else {
        toast.success('Account and gym records permanently deleted.');
      }
      navigate('/login', { replace: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to permanently delete account');
    } finally {
      setDeletingAccount(false);
    }
  };

  const contactPhone = gym?.whatsapp || gym?.phone || import.meta.env.VITE_SUPPORT_WHATSAPP || '';

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 pb-24 sm:p-6 lg:pb-10 lg:p-8">
      <div className="flex items-center gap-3 pt-2">
        <div className="h-14 w-14 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
          <User className="h-7 w-7" />
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-bold truncate">{member?.full_name || 'Member Profile'}</h1>
          <p className="text-xs text-zinc-400 truncate">
            {member?.phone} • {member?.package_name || 'Pending Plan'}
          </p>
        </div>
      </div>

      {member && (
        <form
          onSubmit={handleProfileSave}
          className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-4"
        >
          <div>
            <h2 className="text-sm font-semibold">Personal Details</h2>
            <p className="text-xs text-zinc-400 mt-1">
              Your saved details are shared with your gym. Changing your login email may require confirmation.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Full name</label>
              <input
                required
                value={profileForm.full_name}
                onChange={(e) => updateProfileField('full_name', e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm focus:border-emerald-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Phone</label>
              <input
                required
                type="tel"
                value={profileForm.phone}
                onChange={(e) => updateProfileField('phone', e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm focus:border-emerald-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Email</label>
              <input
                required
                type="email"
                value={profileForm.email}
                onChange={(e) => updateProfileField('email', e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm focus:border-emerald-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Age (years)</label>
              <input
                type="number"
                min={1}
                max={120}
                step={1}
                value={profileForm.age}
                onChange={(e) => updateProfileField('age', e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm focus:border-emerald-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Weight (kg)</label>
              <input
                type="number"
                min={0.1}
                max={1000}
                step={0.1}
                value={profileForm.weight_kg}
                onChange={(e) => updateProfileField('weight_kg', e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm focus:border-emerald-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Height (cm)</label>
              <input
                type="number"
                min={0.1}
                max={300}
                step={0.1}
                value={profileForm.height_cm}
                onChange={(e) => updateProfileField('height_cm', e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm focus:border-emerald-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Gender</label>
              <select
                value={profileForm.gender}
                onChange={(e) => updateProfileField('gender', e.target.value as ProfileForm['gender'])}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm focus:border-emerald-500 outline-none"
              >
                <option value="">Select gender</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={profileSaving}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-medium text-white disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {profileSaving ? 'Saving...' : 'Save Personal Details'}
          </button>
        </form>
      )}

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {contactPhone && (
          <button
            onClick={() => openWhatsApp(contactPhone, `Hi ${gym?.gym_name || ''}, I have a question about my membership.`)}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-medium text-white"
          >
            <Phone className="h-4 w-4" />
            Contact {gym?.gym_name || 'Gym'} on WhatsApp
          </button>
        )}

        <ReportUiIssueButton />

        <button
          onClick={handleResetCache}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-300 hover:bg-zinc-800"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh App & Clear Cache
        </button>

        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-rose-400 hover:bg-rose-500/10"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>

      <section className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4">
        <h2 className="text-sm font-semibold text-rose-300">Permanently delete account</h2>
        <p className="mt-1 text-xs text-zinc-400">
          This removes your account and all linked gym records. Your email can be used to create a new account
          after 10 days.
        </p>
        <button
          type="button"
          onClick={() => void handleDeleteAccount()}
          disabled={deletingAccount}
          className="mt-3 rounded-xl border border-rose-500/40 px-4 py-2.5 text-sm font-medium text-rose-300 transition-colors hover:bg-rose-500/10 disabled:cursor-wait disabled:opacity-50"
        >
          {deletingAccount ? 'Deleting account...' : 'Delete Account Permanently'}
        </button>
      </section>
    </div>
  );
}
