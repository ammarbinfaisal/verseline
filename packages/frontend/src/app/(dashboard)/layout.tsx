"use client";

import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuthStore } from "@/stores/auth-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useMountEffect } from "@/hooks/useMountEffect";
import { Spinner, ToastViewport } from "@/components/ui";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const isEditor = /^\/projects\/[^/]+\/?$/.test(pathname);
  const { user, loading, loadUser, logout } = useAuthStore();

  useMountEffect(() => {
    loadUser().then(() => {
      const { user } = useAuthStore.getState();
      if (!user) {
        router.replace("/login");
        return;
      }
      // Pull theme + shortcuts from /me/prefs once authenticated.
      useSettingsStore.getState().hydrateFromServer();
    });
  });

  if (loading && !user) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center">
        <Spinner size={20} />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--text)] flex flex-col">
      {/* Top nav */}
      <nav
        aria-label="Workspace"
        className={`${isEditor ? "hidden lg:flex" : "flex"} min-h-12 shrink-0 flex-wrap items-center justify-between gap-x-2 px-3 pt-[env(safe-area-inset-top)] border-b border-[var(--border)] bg-[var(--surface-1)] sm:justify-start sm:gap-x-5 sm:px-5`}
      >
        <Link
          href="/projects"
          className="hidden sm:inline-flex items-center min-h-11 text-[var(--text-fs-2)] uppercase tracking-[0.18em] text-[var(--brand-primary)] font-mono font-semibold"
        >
          Verseline
        </Link>
        <div className="hidden sm:block h-5 w-px bg-[var(--border)]" />
        <Link
          href="/projects"
          className="inline-flex items-center min-h-11 text-[var(--text-fs-2)] text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
        >
          Projects
        </Link>
        <Link
          href="/library"
          className="inline-flex items-center min-h-11 text-[var(--text-fs-2)] text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
        >
          Library
        </Link>
        <Link
          href="/docs"
          className="inline-flex items-center min-h-11 text-[var(--text-fs-2)] text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
        >
          Docs
        </Link>
        <div className="hidden sm:block sm:flex-1" />
        <Link
          href="/settings"
          className="inline-flex items-center min-h-11 text-[var(--text-fs-2)] text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
        >
          Settings
        </Link>
        {user && (
          <span className="text-[var(--text-fs-1)] text-[var(--text-faint)] hidden md:block font-mono">
            {user.email}
          </span>
        )}
        <button
          onClick={() => {
            logout();
            router.push("/login");
          }}
          className="min-h-11 text-[var(--text-fs-2)] text-[var(--text-muted)] hover:text-[var(--text)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] rounded-sm px-1"
        >
          Log out
        </button>
      </nav>

      <main className="flex-1 min-h-0">
        {children}
      </main>

      <ToastViewport />
    </div>
  );
}
