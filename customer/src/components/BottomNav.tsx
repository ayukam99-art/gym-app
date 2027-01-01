import { NavLink } from 'react-router-dom';
import { CalendarCheck, Dumbbell, Utensils, CreditCard, User, Home, Package } from 'lucide-react';

const tabs = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/workout', label: 'Workout', icon: Dumbbell },
  { to: '/diet', label: 'Diet', icon: Utensils },
  { to: '/payments', label: 'Payments', icon: CreditCard },
  { to: '/packages', label: 'Packages', icon: Package },
  { to: '/attendance', label: 'Attendance', icon: CalendarCheck },
  { to: '/profile', label: 'Profile', icon: User },
];

export default function BottomNav() {
  return (
    <>
      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-zinc-800 bg-zinc-900/95 pb-safe backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-3xl grid-cols-7 gap-1 px-2 py-2">
          {tabs.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-w-0 flex-col items-center justify-center rounded-xl py-1.5 text-[10px] font-medium transition-colors sm:text-[11px] ${
                  isActive ? 'bg-emerald-500/10 text-emerald-400' : 'text-zinc-400 hover:text-zinc-200'
                }`
              }
            >
              <Icon className="mb-0.5 h-5 w-5" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-zinc-800 bg-zinc-900/95 p-5 backdrop-blur lg:flex">
        <div className="mb-8 flex items-center gap-3 px-2 pt-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500">
            <Dumbbell className="h-5 w-5 text-zinc-950" />
          </div>
          <div>
            <p className="font-bold">My Gym App</p>
            <p className="text-xs text-zinc-400">Member portal</p>
          </div>
        </div>
        <nav className="space-y-1">
          {tabs.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-emerald-500/10 text-emerald-400'
                    : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
                }`
              }
            >
              <Icon className="h-5 w-5" />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>
    </>
  );
}
