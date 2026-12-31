import { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { Member } from '../../types';
import type { DayOfWeek, ExerciseItem, MemberWorkoutPlan, WorkoutDayPlan } from '../../types/plans';

const DAYS: DayOfWeek[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

interface Props {
  open: boolean;
  member: Member | null;
  initialPlan?: MemberWorkoutPlan | null;
  onClose: () => void;
  onSave: (plan: MemberWorkoutPlan) => Promise<void> | void;
}

export default function MemberWorkoutEditor({ open, member, initialPlan, onClose, onSave }: Props) {
  const defaultDays = () =>
    DAYS.map((day) => ({ day, focus: day === 'Sunday' ? 'Rest' : 'Full Body', exercises: [] }));
  const [title, setTitle] = useState(initialPlan?.title || 'Strength & Hypertrophy');
  const [activeDay, setActiveDay] = useState<DayOfWeek>('Monday');
  const [days, setDays] = useState<WorkoutDayPlan[]>(
    initialPlan?.days?.length ? initialPlan.days : defaultDays()
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle(initialPlan?.title || 'Strength & Hypertrophy');
      setDays(initialPlan?.days?.length ? initialPlan.days : defaultDays());
      setActiveDay('Monday');
    }
  }, [open, member, initialPlan]);

  if (!open || !member) return null;

  const currentDay = days.find((d) => d.day === activeDay)!;

  const updateDay = (updated: WorkoutDayPlan) => {
    setDays((prev) => prev.map((d) => (d.day === activeDay ? updated : d)));
  };

  const addExercise = () => {
    const newItem: ExerciseItem = {
      id: crypto.randomUUID(),
      name: '',
      sets: '3',
      reps: '10-12',
      rest: '60s',
    };
    updateDay({ ...currentDay, exercises: [...currentDay.exercises, newItem] });
  };

  const updateExercise = (id: string, patch: Partial<ExerciseItem>) => {
    updateDay({
      ...currentDay,
      exercises: currentDay.exercises.map((ex) => (ex.id === id ? { ...ex, ...patch } : ex)),
    });
  };

  const removeExercise = (id: string) => {
    updateDay({
      ...currentDay,
      exercises: currentDay.exercises.filter((ex) => ex.id !== id),
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        id: initialPlan?.id,
        member_id: member.id,
        title,
        days,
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
            <h2 className="font-semibold text-lg">Workout Plan Editor</h2>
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

          <div className="flex gap-2 overflow-x-auto pb-1">
            {DAYS.map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => setActiveDay(day)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  activeDay === day
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {day.slice(0, 3)}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Day Focus ({activeDay})</label>
            <input
              value={currentDay.focus}
              onChange={(e) => updateDay({ ...currentDay, focus: e.target.value })}
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:border-indigo-500 outline-none"
              placeholder="e.g. Push (Chest, Shoulders, Triceps)"
            />
          </div>

          <div className="space-y-3">
            {currentDay.exercises.map((ex) => (
              <div
                key={ex.id}
                className="grid grid-cols-12 gap-2 items-center bg-slate-950/60 border border-slate-800 p-3 rounded-xl"
              >
                <input
                  value={ex.name}
                  onChange={(e) => updateExercise(ex.id, { name: e.target.value })}
                  placeholder="Exercise name"
                  className="col-span-12 sm:col-span-5 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-sm outline-none"
                />
                <input
                  value={ex.sets}
                  onChange={(e) => updateExercise(ex.id, { sets: e.target.value })}
                  placeholder="Sets"
                  className="col-span-4 sm:col-span-2 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-sm outline-none"
                />
                <input
                  value={ex.reps}
                  onChange={(e) => updateExercise(ex.id, { reps: e.target.value })}
                  placeholder="Reps"
                  className="col-span-4 sm:col-span-2 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-sm outline-none"
                />
                <input
                  value={ex.rest || ''}
                  onChange={(e) => updateExercise(ex.id, { rest: e.target.value })}
                  placeholder="Rest"
                  className="col-span-3 sm:col-span-2 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-sm outline-none"
                />
                <button
                  type="button"
                  onClick={() => removeExercise(ex.id)}
                  className="col-span-1 flex justify-center text-slate-400 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={addExercise}
              className="w-full py-2.5 rounded-xl border border-dashed border-slate-700 text-sm text-slate-300 hover:border-indigo-500 hover:text-indigo-400 flex items-center justify-center gap-2"
            >
              <Plus className="h-4 w-4" />
              Add Exercise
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
            {saving ? 'Saving...' : 'Save Workout Plan'}
          </button>
        </div>
      </div>
    </div>
  );
}
