import { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import type { GymPackage, Member } from '../../types';
import { formatPackageDuration } from '../../utils/packageDuration';

interface Props {
  open: boolean;
  onClose: () => void;
  onSave: (member: Omit<Member, 'id'> & { id?: string }) => Promise<void> | void;
  packages: GymPackage[];
  initialMember?: Member | null;
}

export default function MemberFormModal({ open, onClose, onSave, packages, initialMember }: Props) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('male');
  const [packageId, setPackageId] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [status, setStatus] = useState<'active' | 'expired' | 'frozen'>('active');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialMember) {
      setFullName(initialMember.full_name);
      setPhone(initialMember.phone);
      setEmail(initialMember.email || '');
      setGender(initialMember.gender || 'male');
      setPackageId(initialMember.package_id || '');
      setStartDate(initialMember.start_date);
      setExpiryDate(initialMember.expiry_date);
      setStatus(initialMember.status);
      setNotes(initialMember.notes || '');
    } else {
      setFullName('');
      setPhone('');
      setEmail('');
      setGender('male');
      setPackageId(packages[0]?.id || '');
      const today = new Date();
      setStartDate(today.toISOString().slice(0, 10));
      const d = new Date(today);
      d.setDate(d.getDate() + (packages[0]?.duration_days || 30));
      setExpiryDate(d.toISOString().slice(0, 10));
      setStatus('active');
      setNotes('');
    }
  }, [initialMember, open, packages]);

  if (!open) return null;

  const handlePackageChange = (id: string) => {
    setPackageId(id);
    const pkg = packages.find((p) => p.id === id);
    if (pkg && startDate) {
      const d = new Date(startDate);
      d.setDate(d.getDate() + pkg.duration_days);
      setExpiryDate(d.toISOString().slice(0, 10));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const pkg = packages.find((p) => p.id === packageId);
      await onSave({
        id: initialMember?.id,
        full_name: fullName.trim(),
        phone: phone.trim(),
        email: email.trim() || null,
        gender,
        package_id: packageId || null,
        package_name: pkg?.name || null,
        start_date: startDate,
        expiry_date: expiryDate,
        status,
        notes: notes.trim() || null,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <h2 className="font-semibold text-lg">{initialMember ? 'Edit Member' : 'Add Member'}</h2>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Full Name *</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
                placeholder="John Doe"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Phone *</label>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
                placeholder="9876543210"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
                placeholder="john@example.com"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Gender</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as 'male' | 'female' | 'other')}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Package</label>
              <select
                value={packageId}
                onChange={(e) => handlePackageChange(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
              >
                <option value="">Select package</option>
                {packages.map((pkg) => (
                  <option key={pkg.id} value={pkg.id}>
                    {pkg.name} ({formatPackageDuration(pkg.duration_days)} - ₹{pkg.price})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'active' | 'expired' | 'frozen')}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
              >
                <option value="active">Active</option>
                <option value="expired">Expired</option>
                <option value="frozen">Frozen</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Expiry Date</label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
              placeholder="Goals, injuries, preferences..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : initialMember ? 'Update Member' : 'Add Member'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
