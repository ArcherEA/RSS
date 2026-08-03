import { NavLink } from "react-router-dom";
import { ArrowLeft, UserRound } from "lucide-react";

const items = [{ to: "avatar", label: "Avatar", icon: UserRound }];

export default function SettingsSidebar() {
  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50">
      <div className="px-3 py-3">
        <NavLink
          to="/"
          className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
        >
          <ArrowLeft className="size-4" />
          Back to reader
        </NavLink>
      </div>

      <div className="px-4 pt-2 pb-1 text-xs font-medium uppercase tracking-wide text-zinc-400">
        Settings
      </div>

      <nav className="flex-1 px-2 py-1">
        {items.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors ${
                isActive
                  ? "bg-blue-50 font-medium text-blue-700"
                  : "text-zinc-700 hover:bg-zinc-100"
              }`
            }
          >
            <Icon className="size-4" />
            {label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
