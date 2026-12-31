import { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { Member } from '../../types';
import type { MealItem, MemberDietPlan } from '../../types/plans';

interface Props {
  open: boolean;
  member: Member | null;
  initialPlan?: MemberDietPlan | null;
  onClose: () => void;
  onSave: (plan: MemberDietPlan) => Promise<void> | void;
}

export default function MemberDietEditor({ open, member, initialPlan, onClose, onSave }: Props) {
  const defaultMeals = () => [
    { id: crypto.randomUUID(), time: '08:00 AM', name: 'Breakfast', items: 'Oats, 3 eggs, banana', calories: 550 },
    { id: crypto.randomUUID(), time: '01:30 PM', name: 'Lunch', items: 'Chicken breast, rice, salad', calories: 700 },
  ];
  const [title, setTitle] = useState(initialPlan?.title || 'Lean Muscle Diet');
  const [calories, setCalories] = useState(String(initialPlan?.daily_calories || 2200));
  const [protein, setProtein] = useState(String(initialPlan?.protein_g || 150));
  const [carbs, setCarbs] = useState(String(initialPlan?.carbs_g || 220));
  const [fat, setFat] = useState(String(initialPlan?.fat_g || 65));
  const [meals, setMeals] = useState<MealItem[]>(
    initialPlan?.meals?.length ? initialPlan.meals : defaultMeals()
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle(initialPlan?.title || 'Lean Muscle Diet');
      setCalories(String(initialPlan?.daily_calories ?? 2200));
      setProtein(String(initialPlan?.protein_g ?? 150));
      setCarbs(String(initialPlan?.carbs_g ?? 220));
      setFat(String(initialPlan?.fat_g ?? 65));
      setMeals(initialPlan?.meals?.length ? initialPlan.meals : defaultMeals());
    }
  }, [open, member, initialPlan]);

  if (!open || !member) return null;

  const addMeal = () => {
    setMeals((prev) => [
      ...prev,
      { id: crypto.randomUUID(), time: '05:00 PM', name: 'Snack', items: '', calories: 250 },
    ]);
  };

  const updateMeal = (id: string, patch: Partial<MealItem>) => {
    setMeals((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const removeMeal = (id: string) => {
    setMeals((prev) => prev.filter((m) => m.id !== id));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        id: initialPlan?.id,
        member_id: member.id,
        title,
        daily_calories: Number(calories) || 0,
        protein_g: Number(protein) || 0,
        carbs_g: Number(carbs) || 0,
        fat_g: Number(fat) || 0,
        meals,
        updated_at: new Date().toISOString(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-3xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="font-semibold text-lg">Diet Plan Editor</h2>
            <p className="text-xs text-slate-400">{member.full_name}</p>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Plan Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Calories (kcal)</label>
              <input
                type="number"
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Protein (g)</label>
              <input
                type="number"
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Carbs (g)</label>
              <input
                type="number"
                value={carbs}
                onChange={(e) => setCarbs(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Fat (g)</label>
              <input
                type="number"
                value={fat}
                onChange={(e) => setFat(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm outline-none"
              />
            </div>
          </div>

          <div className="space-y-3">
            {meals.map((meal) => (
              <div
                key={meal.id}
                className="grid grid-cols-12 gap-2 items-center bg-slate-950/60 border border-slate-800 p-3 rounded-xl"
              >
                <input
                  value={meal.time}
                  onChange={(e) => updateMeal(meal.id, { time: e.target.value })}
                  placeholder="Time"
                  className="col-span-4 sm:col-span-2 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-sm outline-none"
                />
                <input
                  value={meal.name}
                  onChange={(e) => updateMeal(meal.id, { name: e.target.value })}
                  placeholder="Meal name"
                  className="col-span-8 sm:col-span-3 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-sm outline-none"
                />
                <input
                  value={meal.items}
                  onChange={(e) => updateMeal(meal.id, { items: e.target.value })}
                  placeholder="Food items"
                  className="col-span-9 sm:col-span-4 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-sm outline-none"
                />
                <input
                  type="number"
                  value={meal.calories || ''}
                  onChange={(e) => updateMeal(meal.id, { calories: Number(e.target.value) || 0 })}
                  placeholder="kcal"
                  className="col-span-2 sm:col-span-2 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-sm outline-none"
                />
                <button
                  type="button"
                  onClick={() => removeMeal(meal.id)}
                  className="col-span-1 flex justify-center text-slate-400 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={addMeal}
              className="w-full py-2.5 rounded-xl border border-dashed border-slate-700 text-sm text-slate-300 hover:border-indigo-500 hover:text-indigo-400 flex items-center justify-center gap-2"
            >
              <Plus className="h-4 w-4" />
              Add Meal
            </button>
          </div>
        </div>

        <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-800">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm text-slate-300 hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 rounded-xl text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Diet Plan'}
          </button>
        </div>
      </div>
    </div>
  );
}
