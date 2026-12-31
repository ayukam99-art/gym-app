import { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import type { GymPackage, GymSettings, Member, Payment } from '../../types';
import { buildPaymentReceiptMessage, openWhatsApp } from '../../utils/whatsapp';
import { formatPackageDuration } from '../../utils/packageDuration';

interface Props {
  open: boolean;
  member: Member | null;
  packages: GymPackage[];
  settings?: GymSettings | null;
  onClose: () => void;
  onConfirm: (payment: Omit<Payment, 'id'>, newExpiryDate: string, packageId: string | null) => Promise<void> | void;
}

export default function RenewPaymentModal({ open, member, packages, settings, onClose, onConfirm }: Props) {
  const [packageId, setPackageId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<Payment['payment_method']>('upi');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newExpiry, setNewExpiry] = useState('');
  const [notes, setNotes] = useState('');
  const [sendReceipt, setSendReceipt] = useState(true);

  useEffect(() => {
    if (member && open) {
      const defaultPkg = packages.find((p) => p.id === member.package_id) || packages[0];
      setPackageId(defaultPkg?.id || '');
      setAmount(defaultPkg ? String(defaultPkg.price) : '');
      const base = new Date(member.expiry_date) > new Date() ? new Date(member.expiry_date) : new Date();
      base.setDate(base.getDate() + (defaultPkg?.duration_days || 30));
      setNewExpiry(base.toISOString().slice(0, 10));
      setNotes('');
    }
  }, [member, open, packages]);

  if (!open || !member) return null;

  const handlePkgChange = (id: string) => {
    setPackageId(id);
    const pkg = packages.find((p) => p.id === id);
    if (pkg) {
      setAmount(String(pkg.price));
      const base = new Date(member.expiry_date) > new Date() ? new Date(member.expiry_date) : new Date();
      base.setDate(base.getDate() + pkg.duration_days);
      setNewExpiry(base.toISOString().slice(0, 10));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount) || 0;
    await onConfirm(
      {
        member_id: member.id,
        member_name: member.full_name,
        package_id: packageId || null,
        amount: numericAmount,
        payment_method: method,
        payment_date: paymentDate,
        notes: notes.trim() || null,
      },
      newExpiry,
      packageId || null
    );
    if (sendReceipt) {
      const pkg = packages.find((p) => p.id === packageId);
      openWhatsApp(
        member.phone,
        buildPaymentReceiptMessage(
          member.full_name,
          numericAmount,
          settings?.currency_symbol || '₹',
          newExpiry,
          settings?.gym_name || 'Our Gym',
          pkg?.name || member.package_name || 'Membership',
          settings?.receipt_template
        )
      );
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="font-semibold text-lg">Renew Membership</h2>
            <p className="text-xs text-slate-400">{member.full_name}</p>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Package</label>
            <select
              value={packageId}
              onChange={(e) => handlePkgChange(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
            >
              {packages.map((pkg) => (
                <option key={pkg.id} value={pkg.id}>
                  {pkg.name} ({formatPackageDuration(pkg.duration_days)} - ₹{pkg.price})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Amount (₹)</label>
              <input
                required
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Method</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as Payment['payment_method'])}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
              >
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank Transfer</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Payment Date</label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">New Expiry Date</label>
              <input
                type="date"
                value={newExpiry}
                onChange={(e) => setNewExpiry(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Transaction ref / remarks"
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={sendReceipt}
              onChange={(e) => setSendReceipt(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-indigo-600"
            />
            Send WhatsApp payment receipt
          </label>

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
              className="px-4 py-2 rounded-xl text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-white"
            >
              Record Payment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
