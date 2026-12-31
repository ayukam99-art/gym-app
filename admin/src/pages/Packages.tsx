import { useEffect, useState } from 'react';
import { Plus, Trash2, Pencil, X, Users } from 'lucide-react';
import { toast } from 'sonner';
import { supabase, formatSupabaseError } from '../lib/supabase';
import { cachedAdminQuery, invalidateAdminDataCache } from '../lib/adminDataCache';
import { fetchSettings } from '../lib/settings';
import type { GymPackage, Member } from '../types';
import {
  formatPackageDuration,
  packageDurationDays,
  packageDurationMonths,
} from '../utils/packageDuration';

export default function Packages() {
  const [packages, setPackages] = useState<GymPackage[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [currency, setCurrency] = useState('₹');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<GymPackage | null>(null);

  const [name, setName] = useState('');
  const [duration, setDuration] = useState('1');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const [pRes, mRes, sRes] = await Promise.all([
      cachedAdminQuery('packages', () => supabase.from('packages').select('*').order('duration_days')),
      cachedAdminQuery('members', () => supabase.from('members').select('*')),
      fetchSettings(),
    ]);
    if (pRes.error) toast.error(`Failed to load packages: ${formatSupabaseError(pRes.error)}`);
    else if (pRes.data) setPackages(pRes.data as GymPackage[]);

    if (mRes.error) toast.error(`Failed to load members: ${formatSupabaseError(mRes.error)}`);
    else if (mRes.data) setMembers(mRes.data as Member[]);

    setCurrency(sRes.data.currency_symbol || '₹');
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDuration('1');
    setPrice('');
    setDescription('');
    setModalOpen(true);
  };

  const openEdit = (pkg: GymPackage) => {
    setEditing(pkg);
    setName(pkg.name);
    setDuration(String(packageDurationMonths(pkg.duration_days)));
    setPrice(String(pkg.price));
    setDescription(pkg.description || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        duration_days: packageDurationDays(Number(duration) || 1),
        price: Number(price) || 0,
        description: description.trim() || null,
        is_active: editing ? editing.is_active : true,
      };

      if (editing) {
        const { error } = await supabase.from('packages').update(payload).eq('id', editing.id);
        if (error) throw error;
        toast.success('Package updated');
      } else {
        const { error } = await supabase.from('packages').insert(payload);
        if (error) throw error;
        toast.success('Package added');
      }
      invalidateAdminDataCache();
      setModalOpen(false);
      await load();
    } catch (err) {
      toast.error(formatSupabaseError(err as { message?: string; code?: string }));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (pkg: GymPackage) => {
    const next = !pkg.is_active;
    const { error } = await supabase.from('packages').update({ is_active: next }).eq('id', pkg.id);
    if (error) {
      toast.error(`Failed to update status: ${formatSupabaseError(error)}`);
      return;
    }
    toast.success(`Package marked ${next ? 'active' : 'inactive'}`);
    invalidateAdminDataCache();
    load();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this package? Historical payments will keep their records.')) return;
    const { error } = await supabase.from('packages').delete().eq('id', id);
    if (error) {
      toast.error(`Failed to delete package: ${formatSupabaseError(error)}`);
      return;
    }
    toast.success('Package deleted');
    invalidateAdminDataCache();
    load();
  };

  const activeMemberCount = (pkgId: string) =>
    members.filter((m) => m.package_id === pkgId && m.status === 'active').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Packages</h1>
          <p className="text-sm text-slate-400">Create and manage membership plans</p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white"
        >
          <Plus className="h-4 w-4" />
          Add Package
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {packages.map((pkg) => {
          const count = activeMemberCount(pkg.id);
          return (
            <div
              key={pkg.id}
              className={`rounded-2xl bg-slate-900 border border-slate-800 p-5 flex flex-col justify-between gap-4 ${
                pkg.is_active ? '' : 'opacity-60'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-base">{pkg.name}</h3>
                  <button
                    onClick={() => handleToggleActive(pkg)}
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-colors ${
                      pkg.is_active
                        ? 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                        : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                    }`}
                  >
                    {pkg.is_active ? 'Active' : 'Inactive'}
                  </button>
                </div>
                <p className="text-xs text-slate-400 mt-1">{formatPackageDuration(pkg.duration_days)}</p>
                {pkg.description && <p className="text-xs text-slate-400 mt-2">{pkg.description}</p>}
                <p className="text-2xl font-bold text-indigo-400 mt-3">
                  {currency}
                  {Number(pkg.price).toLocaleString('en-IN')}
                </p>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-800">
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                  <Users className="h-3.5 w-3.5" />
                  {count} active {count === 1 ? 'member' : 'members'}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEdit(pkg)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-400 hover:bg-slate-800"
                    title="Edit package"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(pkg.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                    title="Delete package"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {packages.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-800 p-10 text-center text-sm text-slate-400">
          No packages yet. Click &quot;Add Package&quot; to create your first plan.
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <h2 className="font-semibold text-lg">{editing ? 'Edit Package' : 'Add Package'}</h2>
              <button onClick={() => setModalOpen(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-800">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Package Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Monthly Pro"
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Duration (months) *</label>
                  <input
                    required
                    type="number"
                    min={1}
                    step={1}
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">Each month is counted as 30 days.</p>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Price ({currency}) *</label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Included perks, timings, etc."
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
                  className="px-4 py-2 rounded-xl text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editing ? 'Update Package' : 'Add Package'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
