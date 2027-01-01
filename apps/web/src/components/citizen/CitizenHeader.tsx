import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { SignedIn, SignedOut, UserButton, useAuth } from '@clerk/clerk-react';
import { motion, useReducedMotion } from 'framer-motion';
import { getActiveTicketId, isActiveStatus } from '../../lib/ticketStorage.js';
import { NotificationCenter } from './NotificationCenter.js';
import { LanguageSwitcher } from './LanguageSwitcher.js';
import { useLanguage } from '../../i18n/index.js';

export function CitizenHeader({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const { language, t } = useLanguage();
  const { isSignedIn, getToken } = useAuth();
  const hi = language === 'hi';
  const reduced = useReducedMotion();

  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 800px)');
    const sync = () => setMobile(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  const [floating, setFloating] = useState(false);
  const [open, setOpen] = useState(false);
  const [ticket, setTicket] = useState<{ id: string; number: string } | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const sync = () => setFloating(window.scrollY > 60);
    sync();
    window.addEventListener('scroll', sync, { passive: true });
    return () => window.removeEventListener('scroll', sync);
  }, []);

  useEffect(() => {
    setOpen(false);
    const controller = new AbortController();
    let revision = 0;

    async function sync() {
      const version = ++revision;
      const id = getActiveTicketId();
      setTicket(null);
      if (!id || !isSignedIn) return;
      try {
        const token = await getToken();
        if (!token || controller.signal.aborted) return;
        const base = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';
        const response = await fetch(base + '/api/tickets/' + encodeURIComponent(id), {
          headers: { Authorization: 'Bearer ' + token },
          signal: controller.signal,
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted && version === revision && isActiveStatus(data.status)) {
          setTicket({ id, number: data.ticketNumber });
        }
      } catch {
        /* My Token remains available during network interruptions. */
      }
    }

    void sync();
    window.addEventListener('gatimaan-ticket-change', sync);
    window.addEventListener('storage', sync);
    return () => {
      controller.abort();
      window.removeEventListener('gatimaan-ticket-change', sync);
      window.removeEventListener('storage', sync);
    };
  }, [pathname, isSignedIn, getToken]);

  useEffect(() => {
    if (!open || !sheet.current) return;
    const panel = sheet.current;
    const controls = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>('a[href],button,summary,[tabindex="0"]')
      ).filter((el) => el.getClientRects().length && !el.hasAttribute('disabled'));

    controls()[0]?.focus();

    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = controls();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
        event.preventDefault();
        first?.focus();
      }
    }

    const outside = (event: PointerEvent) => {
      if (!panel.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const desktop = window.matchMedia('(min-width: 801px)');
    const resize = () => {
      if (desktop.matches) setOpen(false);
    };

    desktop.addEventListener('change', resize);
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', outside);
    return () => {
      desktop.removeEventListener('change', resize);
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);

  const tokenHref = ticket ? '/ticket/' + ticket.id : '/dashboard';
  const links = [
    { to: '/', label: t('common.home'), active: pathname === '/' },
    { to: '/services', label: t('common.services'), active: pathname === '/services' },
    {
      to: tokenHref,
      label: hi ? 'मेरा टोकन' : 'My Token',
      active: /^\/(tickets?|dashboard|track)(\/|$)/.test(pathname),
      token: true,
    },
  ];

  function navigation(isMobileMenu = false) {
    return links.map((link) => (
      <Link
        key={link.label}
        to={link.to}
        aria-current={link.active ? 'page' : undefined}
        onClick={() => setOpen(false)}
      >
        {link.active && !isMobileMenu && (
          <motion.i
            className="nav-selection"
            layoutId="public-nav-selection"
            transition={{ type: 'spring', duration: reduced ? 0 : 0.35, bounce: 0.15 }}
          />
        )}
        <span>{link.label}</span>
      </Link>
    ));
  }

  const accounts = (
    <>
      <LanguageSwitcher variant="strip" className="public-lang-toggle" />
      <details>
        <summary aria-label={hi ? 'प्रदर्शन विकल्प' : 'Display settings'}>Aa</summary>
        <div className="public-settings">{children}</div>
      </details>
      <SignedIn>
        <NotificationCenter />
        <UserButton afterSignOutUrl="/" />
      </SignedIn>
      <SignedOut>
        <Link to="/sign-in" className="public-signin" onClick={() => setOpen(false)}>
          {t('common.signIn')}
        </Link>
      </SignedOut>
    </>
  );

  return (
    <div className="public-nav-space">
      <motion.header
        className="public-nav"
        data-floating={floating}
        initial={reduced ? false : { y: -85, opacity: 0.9 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', duration: reduced ? 0 : 0.5, bounce: 0.12 }}
      >
        <Link to="/" className="public-brand" aria-label="Gatimaan Home">
          <span>
            Gatimaan<small>{t('common.brandSubtitle')}</small>
          </span>
        </Link>

        <nav className="public-links" aria-label="Primary">
          {navigation()}
        </nav>

        {!mobile && <div className="public-account">{accounts}</div>}

        <Link className="orange-token-cta" to="/services">
          {hi ? 'टोकन लें' : 'Get token'}
        </Link>

        <button
          ref={trigger}
          type="button"
          className="sheet-toggle"
          aria-expanded={open}
          aria-controls="public-sheet"
          aria-label={hi ? 'मेन्यू' : 'Menu'}
          onClick={() => setOpen(!open)}
        >
          ☰
        </button>

        {open && (
          <div
            id="public-sheet"
            ref={sheet}
            className="public-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={hi ? 'मेन्यू' : 'Navigation menu'}
          >
            <div className="sheet-top">
              <span>{hi ? 'मेन्यू' : 'Navigation'}</span>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  trigger.current?.focus();
                }}
                aria-label={hi ? 'मेन्यू बंद करें' : 'Close menu'}
              >
                {hi ? 'बंद करें' : 'Close'} ×
              </button>
            </div>
            <nav aria-label="Mobile">{navigation(true)}</nav>
            <div className="sheet-account">{accounts}</div>
          </div>
        )}
      </motion.header>
    </div>
  );
}
