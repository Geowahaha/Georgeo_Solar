import { Link } from "@/i18n/navigation";
import { BadgeCheck, Bot, Building2, ClipboardCheck, FileText, LayoutDashboard, Map, Network, Sun, TrendingUp, Wallet, Wrench } from "lucide-react";

const links = [
  { href: "/dashboard/staff", label: "AI staff", icon: Bot },
  { href: "/dashboard", label: "Leads", icon: LayoutDashboard },
  { href: "/dashboard/map", label: "Map", icon: Map },
  { href: "/dashboard/subsidy", label: "Subsidy quotes", icon: FileText },
  { href: "/dashboard/business", label: "Business inquiries", icon: Building2 },
  { href: "/dashboard/installers", label: "Installers", icon: Wrench },
  { href: "/dashboard/marketplace", label: "Lead routing & fees", icon: Network },
  { href: "/dashboard/filings", label: "Permit filings", icon: ClipboardCheck },
  { href: "/dashboard/subscriptions", label: "Pro subscriptions", icon: BadgeCheck },
  { href: "/dashboard/wallet", label: "Wallet & revenue", icon: Wallet },
  { href: "/dashboard/growth", label: "Growth: LINE & guides", icon: TrendingUp },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-56 shrink-0 border-r border-slate-800 bg-slate-950/90 p-4 md:block">
        <div className="mb-8 flex items-center gap-2 font-semibold">
          <Sun className="h-6 w-6 text-amber-400" />
          JDSOLAR
        </div>
        <nav className="flex flex-col gap-1">
          {links.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-300 hover:bg-slate-900 hover:text-white"
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        {/* Phones: the sidebar is hidden, so the same links scroll sideways at the top. */}
        <nav className="sticky top-0 z-30 flex gap-1 overflow-x-auto border-b border-slate-800 bg-slate-950/95 px-3 py-2 backdrop-blur md:hidden">
          {links.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-900 hover:text-white"
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </Link>
          ))}
        </nav>
        {children}
      </div>
    </div>
  );
}
