'use client';

import Link from 'next/link';
import { useTheme } from 'next-themes';
import { useSession, signOut } from 'next-auth/react';
import { Bookmark, Building2, ChevronDown, GraduationCap, LayoutDashboard, Megaphone, Moon, Sun, Menu, LogIn, LogOut, User, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from '@/components/ui/sheet';
import { useEffect, useRef, useState } from 'react';
import { clearTokenCache } from '@/lib/api';
import { admin } from '@/lib/admin';
import { LanguageSwitcher, useExamLanguage } from '@/components/exampro/exam-language';
import { PwaInstallBanner } from '@/components/pwa/pwa-install-banner';

export function Header() {
  const { setTheme } = useTheme();
  const { data: session, status } = useSession();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [adminAccount, setAdminAccount] = useState<string | null>(null);
  const closeMoreTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { language, t } = useExamLanguage();
  const account = session?.user?.email;

  useEffect(() => {
    if (status !== 'authenticated' || !account) return;
    let cancelled = false;
    void admin('/me').then(result => {
      if (!cancelled && result.ok) setAdminAccount(account);
      if (!cancelled && !result.ok && result.status !== 403 && result.status !== 401) console.warn('Admin access check failed:', result.message);
    });
    return () => { cancelled = true; };
  }, [account, status]);

  useEffect(() => () => {
    if (closeMoreTimer.current) clearTimeout(closeMoreTimer.current);
  }, []);

  const cancelCloseMore = () => {
    if (closeMoreTimer.current) clearTimeout(closeMoreTimer.current);
  };
  const scheduleCloseMore = () => {
    cancelCloseMore();
    closeMoreTimer.current = setTimeout(() => setMoreOpen(false), 150);
  };

  return (
    <header className="sticky top-0 z-50 w-full overflow-visible border-b border-border bg-background/95 shadow-sm shadow-black/10 backdrop-blur-xl supports-[backdrop-filter]:bg-background/90">
      <div className="container mx-auto flex min-h-16 items-center justify-between gap-2 overflow-visible px-4 py-2">
        {/* Logo */}
        <Link href="/" className="ep-link-motion flex shrink-0 items-center gap-2 rounded-lg transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-md shadow-transparent/20">
            <GraduationCap className="h-5 w-5" />
          </div>
          <span className="hidden text-xl font-extrabold tracking-tight sm:inline-block lg:hidden xl:inline-block">
            ExamPro
          </span>
        </Link>

        {/* Desktop Navigation */}
        <nav lang={language} aria-label="Primary navigation" className="hidden min-w-0 flex-1 items-center gap-1 whitespace-nowrap lg:flex">
          <Link href="/" className="rounded-lg px-1.5 py-2 text-xs font-medium text-muted-foreground hover:text-accent-ink xl:text-sm">{t('quizzes')}</Link>
          <Link href="/india-mocks" className="truncate rounded-lg px-1.5 py-2 text-xs font-medium text-muted-foreground hover:text-accent-ink xl:text-sm">{language === 'en' ? 'Govt Mocks' : t('indiaMocks')}</Link>
          <Link href="/certifications" className="truncate rounded-lg px-1.5 py-2 text-xs font-medium text-muted-foreground hover:text-accent-ink xl:text-sm">{language === 'en' ? 'IT Career & Ebooks' : t('certifications')}</Link>
          <Link href="/government-jobs" className="truncate rounded-lg px-1.5 py-2 text-xs font-medium text-muted-foreground hover:text-accent-ink xl:text-sm">{language === 'en' ? 'Jobs' : t('govtJobs')}</Link>
          <Link href="/study-plans" className="rounded-lg px-1.5 py-2 text-xs font-medium text-muted-foreground hover:text-accent-ink xl:text-sm">Study Plans</Link>
          <Link href="/pricing" className="flex items-center gap-1 rounded-lg px-1.5 py-2 text-xs font-medium text-muted-foreground hover:text-accent-ink xl:text-sm">{t('pricing')} <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">Pro</span></Link>
          <DropdownMenu open={moreOpen} onOpenChange={setMoreOpen}>
            <DropdownMenuTrigger asChild>
              <button type="button" onPointerEnter={(event) => { if (event.pointerType === 'mouse') { cancelCloseMore(); setMoreOpen(true); } }} onPointerLeave={(event) => { if (event.pointerType === 'mouse') scheduleCloseMore(); }} className="inline-flex items-center gap-1 rounded-lg px-1.5 py-2 text-xs font-medium text-muted-foreground hover:text-accent-ink xl:text-sm">
                More <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72" onPointerEnter={cancelCloseMore} onPointerLeave={(event) => { if (event.pointerType === 'mouse') scheduleCloseMore(); }}>
              {([
                ['/exampro', t('examHall'), 'Enter your exam workspace', GraduationCap],
                ['/institutes', t('institutes'), 'Explore institute learning', Building2],
                ['/bookmarks', t('bookmarks'), 'Return to saved questions', Bookmark],
                ['/advertise', 'Advertise With Us', 'Reach ExamPro learners', Megaphone],
              ] as const).map(([href, label, description, Icon]) => (
                <DropdownMenuItem key={href} render={<Link href={href} />} className="gap-3 px-3 py-2">
                  <Icon className="h-4 w-4 text-accent-ink" />
                  <span><span className="block font-semibold">{label}</span><span className="block text-xs text-muted-foreground">{description}</span></span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>

        {/* Right Side Actions */}
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          {/* Language selection persists across ExamPro and the exam hall. */}
          <LanguageSwitcher small />
          {/* Wide screens only: on phones this control overflowed the 320px header. It lives in the menu below. */}
          <div className="hidden empty:hidden lg:block"><PwaInstallBanner compact /></div>

          {/* Theme Toggle */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-9 w-9">
                <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
                <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
                <span className="sr-only">{t('toggleTheme')}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setTheme('light')}>
                {t('light')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTheme('dark')}>
                {t('dark')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTheme('system')}>
                {t('system')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Auth */}
          {status !== 'loading' && (
            <>
              {session?.user ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="hidden gap-2 rounded-full lg:flex" aria-label={session.user.name || t('signedIn')}>
                      {session.user.image ? (
                        <img
                          src={session.user.image}
                          alt=""
                          className="h-6 w-6 rounded-full"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <User className="h-4 w-4" />
                      )}
                      <span className="hidden max-w-[80px] truncate text-sm 2xl:inline">
                        {session.user.name || 'User'}
                      </span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem disabled className="text-xs text-muted-foreground">
                      {session.user.email || t('guest')}
                    </DropdownMenuItem>
                    <DropdownMenuItem render={<Link href="/dashboard" />}><LayoutDashboard className="mr-2 h-4 w-4" />{t('dashboard')}</DropdownMenuItem>
                    <DropdownMenuItem render={<Link href="/bookmarks" />}><Bookmark className="mr-2 h-4 w-4" />{t('bookmarks')}</DropdownMenuItem>
                    {status === 'authenticated' && account && adminAccount === account && <DropdownMenuItem render={<Link href="/admin" />}><ShieldCheck className="mr-2 h-4 w-4" />Admin</DropdownMenuItem>}
                    <DropdownMenuItem render={<Link href="/account/payments" />}>Payments & receipts</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => { clearTokenCache(); signOut({ callbackUrl: '/' }); }}>
                      <LogOut className="mr-2 h-4 w-4" />
                      {t('signOut')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Button variant="ghost" size="sm" asChild className="hidden lg:flex">
                  <Link href="/auth/signin">
                    <LogIn className="mr-2 h-4 w-4" />
                    {t('signIn')}
                  </Link>
                </Button>
              )}
            </>
          )}

          {/* Mobile Menu */}
          <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <SheetTrigger asChild className="lg:hidden">
              <Button variant="ghost" size="icon" className="h-9 w-9">
                <Menu className="h-5 w-5" />
                <span className="sr-only">{t('openMenu')}</span>
              </Button>
            </SheetTrigger>
            <SheetContent
              side="right"
              className="w-[min(88vw,22rem)] max-w-none gap-0 overflow-y-auto border-l border-border bg-background px-0 pb-6 pt-14 text-foreground shadow-2xl"
            >
              <div className="border-b border-border/70 px-5 pb-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-accent-ink dark:text-accent-ink">{t('explore')}</p>
                <p className="mt-1 text-sm text-muted-foreground">{t('learningSpace')}</p>
              </div>
              <nav lang={language} aria-label="Mobile navigation" className="grid gap-1 px-3 py-3">
                {([
                  ['/', 'quizzes'],
                  ['/exampro', 'examHall'],
                  ['/certifications', 'certifications'],
                  ['/government-jobs', 'govtJobs'] as const,
                  ['/india-mocks', 'indiaMocks'],
                  ['/dashboard', 'dashboard'],
                  ['/institutes', 'institutes'],
                  ['/bookmarks', 'bookmarks'],
                  ['/pricing', 'pricing'],
                ] as const).map(([href, label]) => (
                  <Link
                    key={href}
                    href={href}
                    className="flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-medium leading-5 text-foreground transition-colors hover:bg-muted hover:text-accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring dark:hover:text-accent-ink sm:text-base"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {t(label)}
                  </Link>
                ))}
                <Link href="/study-plans" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-3 text-sm font-semibold">Study Plans</Link>
                <Link href="/advertise" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2 text-sm">Advertise With Us</Link>
                <Link href="/account/payments" onClick={() => setMobileMenuOpen(false)} className="flex min-h-11 items-center rounded-lg px-3 py-2 text-sm">Payments & receipts</Link>
              </nav>
              <div className="px-5 pt-3 empty:hidden"><PwaInstallBanner /></div>
              <div className="border-t border-border/70 px-5 pt-4">
                {status === 'loading' ? (
                  <p className="text-sm text-muted-foreground" role="status">{t('checking')}</p>
                ) : session?.user ? (
                  <div className="grid gap-3">
                    <div className="flex min-w-0 items-center gap-3 rounded-lg bg-muted/40 p-2">
                      {session.user.image ? (
                        <img
                          src={session.user.image}
                          alt=""
                          className="h-9 w-9 shrink-0 rounded-full"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft dark:bg-accent-soft">
                          <User className="h-4 w-4" />
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{session.user.name || t('signedIn')}</p>
                        <p className="truncate text-xs text-muted-foreground">{session.user.email || t('guest')}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        clearTokenCache();
                        void signOut({ callbackUrl: '/' });
                      }}
                    >
                      <LogOut className="h-4 w-4" />
                      {t('signOut')}
                    </button>
                  </div>
                ) : (
                  <Link
                    href="/auth/signin"
                    className="inline-flex min-h-11 w-full items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <LogIn className="h-4 w-4" />
                    {t('signIn')}
                  </Link>
                )}
              </div>
              {/* Owner administration stays at /admin and is protected by Render.
                  Do not display a public admin link without a verified owner role. */}
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
