"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  Info,
  LayoutDashboard,
  Menu,
  Search,
  ShieldCheck,
  UserCheck,
  X,
  LogOut,
  LogIn,
} from "lucide-react";
import {
  createBrowserSupabaseClient,
  isSupabaseBrowserConfigured,
} from "@/lib/supabase/client";

const BASE_NAV_LINKS = [
  { href: "/discover", label: "Discover", icon: Search },
  { href: "/profile", label: "Qualification Profile", icon: UserCheck },
  { href: "/about", label: "About", icon: Info },
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
];

const ADMIN_NAV_LINK = { href: "/admin", label: "Admin", icon: ShieldCheck };

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!isSupabaseBrowserConfigured()) return;
    const supabase = createBrowserSupabaseClient();

    async function syncUserAndRole(userId?: string | null, email?: string | null) {
      setUserEmail(email ?? null);
      if (!userId) {
        setIsAdmin(false);
        return;
      }
      const { data: adminRow } = await supabase
        .from("admin_users")
        .select("role")
        .eq("user_id", userId)
        .maybeSingle();
      setIsAdmin(Boolean(adminRow?.role));
    }

    supabase.auth.getSession().then(({ data }) => {
      syncUserAndRole(data.session?.user?.id, data.session?.user?.email);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      syncUserAndRole(session?.user?.id, session?.user?.email);
    });
    return () => subscription.unsubscribe();
  }, []);

  const navLinks = isAdmin ? [...BASE_NAV_LINKS, ADMIN_NAV_LINK] : BASE_NAV_LINKS;

  async function handleSignOut() {
    if (!isSupabaseBrowserConfigured()) return;
    const supabase = createBrowserSupabaseClient();
    await supabase.auth.signOut();
    setUserEmail(null);
    setIsAdmin(false);
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex flex-col justify-center">
          <Image
            src="/logo.png"
            alt="Avsarfinder"
            width={156}
            height={34}
            loading="eager"
            className="h-7 w-auto object-contain sm:h-8"
          />
          <span className="hidden text-[10px] font-medium tracking-wide text-slate-500 sm:block">
            Find the best avsar for you
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {navLinks.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={item.href === "/dashboard" || item.href === "/admin" ? false : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-[#0b192c]"
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {userEmail ? (
            <div className="flex items-center gap-2">
              <span className="max-w-[160px] truncate rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                {userEmail}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/auth/login"
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                <LogIn className="h-4 w-4" />
                Sign in
              </Link>
              <Link
                href="/profile"
                className="inline-flex items-center rounded-lg bg-[#0b192c] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
              >
                Check Eligibility
              </Link>
            </div>
          )}
        </div>

        <button
          type="button"
          aria-label="Toggle navigation menu"
          onClick={() => setMobileOpen((v) => !v)}
          className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 md:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            {navLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={item.href === "/dashboard" || item.href === "/admin" ? false : undefined}
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Icon className="h-4 w-4 text-blue-600" />
                  {item.label}
                </Link>
              );
            })}
            <div className="mt-2 border-t border-slate-100 pt-2">
              {userEmail ? (
                <div className="space-y-1">
                  <p className="truncate px-3 py-1 text-xs font-medium text-slate-500">
                    {userEmail}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      void handleSignOut();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <Link
                    href="/auth/login"
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <LogIn className="h-4 w-4" />
                    Sign in
                  </Link>
                  <Link
                    href="/profile"
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center justify-center rounded-lg bg-[#0b192c] px-3 py-2 text-sm font-semibold text-white"
                  >
                    Check Eligibility
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
