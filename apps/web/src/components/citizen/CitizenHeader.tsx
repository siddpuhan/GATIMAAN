import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Show, UserButton } from '@clerk/nextjs';
import { ArrowRight, List, Ticket, X } from '@phosphor-icons/react';
import { getActiveTicketId } from '../../lib/ticketStorage.js';
import { NotificationCenter } from './NotificationCenter.js';
import { BrandMark } from '../brand/BrandMark.js';
import { ThemeToggle } from '../theme/ThemeToggle.js';

export function CitizenHeader() {
  const location = useLocation();
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const scrollSentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveTicketId(getActiveTicketId());
    setMobileMenuOpen(false);
  }, [location]);

  useEffect(() => {
    const sentinel = scrollSentinelRef.current;
    if (!sentinel) return undefined;

    const observer = new IntersectionObserver(([entry]) => {
      setIsScrolled(!entry.isIntersecting);
    });

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  const desktopLinks = [
    { to: '/', label: 'Home' },
    { to: '/services', label: 'Services' },
  ];

  return (
    <>
      <div ref={scrollSentinelRef} aria-hidden="true" className="absolute top-0 h-px w-px" />
      <header className={`sticky top-0 z-40 ${isScrolled ? 'px-3 pt-3 sm:px-6' : 'bg-[var(--page)]'}`}>
        <div
          className={`mx-auto flex h-[72px] max-w-[1180px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 ${
            isScrolled
              ? 'border border-[var(--line)] bg-[var(--page)] shadow-[var(--shadow-small)]'
              : ''
          }`}
        >
        <div className="flex min-w-0 items-center gap-3 sm:gap-5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            className="grid h-10 w-10 place-items-center text-[var(--ink)] md:hidden"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
            aria-controls="citizen-mobile-nav"
          >
            {mobileMenuOpen ? <X size={19} weight="bold" /> : <List size={20} weight="bold" />}
          </button>

          <Link to="/" className="shrink-0" aria-label="Gatimaan Home">
            <BrandMark compact />
          </Link>

          <p className="hidden border-l border-[var(--line)] pl-5 text-[11px] font-medium leading-tight text-[var(--ink-soft)] lg:block">
            Government of Madhya Pradesh <span className="text-[var(--line-strong)]">/</span> मध्य प्रदेश शासन
          </p>

          <nav aria-label="Primary" className="hidden items-center gap-1 md:ml-2 md:flex">
            {desktopLinks.map((item) => {
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={`px-3 py-2 text-sm font-medium transition ${
                    active
                      ? 'text-[var(--ink)]'
                      : 'text-[var(--ink-soft)] hover:text-[var(--ink)]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}

            <Link
              to={activeTicketId ? `/ticket/${activeTicketId}` : '/services'}
              className={`ml-1 inline-flex items-center gap-2 px-3 py-2 text-sm font-medium transition ${
                activeTicketId
                  ? 'text-[var(--positive)]'
                  : 'text-[var(--ink-soft)] hover:text-[var(--ink)]'
              }`}
            >
              <Ticket size={16} weight={activeTicketId ? 'fill' : 'regular'} />
              My token
            </Link>
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle compact />

          <Show when="signed-in">
            <NotificationCenter />
            <UserButton />
          </Show>
          <Show when="signed-out">
            <Link
              to="/sign-in"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--ink)] px-4 text-xs font-semibold text-[var(--page)] transition hover:-translate-y-0.5 active:scale-[0.98]"
            >
              Sign in
              <ArrowRight size={15} weight="bold" />
            </Link>
          </Show>
        </div>
      </div>

        {mobileMenuOpen ? (
          <nav
            id="citizen-mobile-nav"
            aria-label="Primary mobile"
            className={`bg-[var(--page)] p-4 md:hidden ${
              isScrolled
                ? 'mx-auto mt-2 max-w-[1180px] border border-[var(--line)] shadow-[var(--shadow-small)]'
                : 'border-t border-[var(--line)]'
            }`}
          >
            <p className="mb-3 text-[11px] font-medium leading-tight text-[var(--ink-soft)]">
              Government of Madhya Pradesh / मध्य प्रदेश शासन
            </p>
            <div className="grid gap-1">
              {desktopLinks.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                >
                  {item.label}
                </Link>
              ))}
              <Link
                to={activeTicketId ? `/ticket/${activeTicketId}` : '/services'}
                className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
              >
                <Ticket size={17} />
                My token
              </Link>
            </div>
          </nav>
        ) : null}
      </header>
    </>
  );
}
