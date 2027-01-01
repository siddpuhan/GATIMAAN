import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion, AnimatePresence } from 'framer-motion';

interface HeroTicketProps {
  hi: boolean;
}

const TICKET_STEPS = [
  {
    headerEn: 'Sample ticket',
    headerHi: 'नमूना टोकन',
    statusEn: '3 people ahead',
    statusHi: '3 लोग आगे',
    waitEn: 'About 45 min',
    waitHi: 'लगभग 45 मिनट',
    counterEn: 'Counter: assigned when called',
    counterHi: 'काउंटर: बुलाने पर आवंटित',
    isTurn: false,
    delayMs: 2300,
  },
  {
    headerEn: 'Sample ticket',
    headerHi: 'नमूना टोकन',
    statusEn: '2 people ahead',
    statusHi: '2 लोग आगे',
    waitEn: 'About 30 min',
    waitHi: 'लगभग 30 मिनट',
    counterEn: 'Counter: assigned when called',
    counterHi: 'काउंटर: बुलाने पर आवंटित',
    isTurn: false,
    delayMs: 2000,
  },
  {
    headerEn: 'Sample ticket',
    headerHi: 'नमूना टोकन',
    statusEn: '1 person ahead',
    statusHi: '1 व्यक्ति आगे',
    waitEn: 'About 15 min',
    waitHi: 'लगभग 15 मिनट',
    counterEn: 'Counter: assigned when called',
    counterHi: 'काउंटर: बुलाने पर आवंटित',
    isTurn: false,
    delayMs: 2000,
  },
  {
    headerEn: 'Your turn',
    headerHi: 'आपकी बारी',
    statusEn: 'Go to Counter 01',
    statusHi: 'काउंटर 01 पर जाएँ',
    waitEn: 'Ready now',
    waitHi: 'अभी तैयार',
    counterEn: 'Counter 01',
    counterHi: 'काउंटर 01',
    isTurn: true,
    delayMs: 3200,
  },
] as const;

export function HeroTicket({ hi }: HeroTicketProps) {
  const reduced = useReducedMotion();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [inView, setInView] = useState(true);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [canHover, setCanHover] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setCanHover(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => setInView(entries.some((e) => e.isIntersecting)),
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (reduced || !inView) return;
    const current = TICKET_STEPS[step] ?? TICKET_STEPS[0];
    const timer = window.setTimeout(() => {
      setStep((prev) => (prev + 1) % TICKET_STEPS.length);
    }, current.delayMs);
    return () => window.clearTimeout(timer);
  }, [step, inView, reduced]);

  const active = (reduced ? TICKET_STEPS[0] : TICKET_STEPS[step]) ?? TICKET_STEPS[0];

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canHover || reduced || !wrapperRef.current) return;
    const rect = wrapperRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-py * 10).toFixed(2)),
      ry: Number((px * 12).toFixed(2)),
    });
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  return (
    <div
      ref={wrapperRef}
      className="hero-ticket-stage"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      {/* Very soft orange glow strictly behind the ticket */}
      <div className="hero-ticket-glow" aria-hidden="true" />

      <div className="hero-ticket-rig">
        {/* Printer slot lip from which the ticket prints in on load */}
        <div className="hero-ticket-slot" aria-hidden="true">
          <span />
        </div>

        <div className="hero-ticket-print-window">
          <motion.div
            className="hero-ticket-tilt"
            initial={reduced ? false : { y: '-96%', opacity: 0.9 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: reduced ? 0 : 0.9, ease: [0.22, 1, 0.36, 1] }}
            style={
              !reduced && canHover
                ? {
                    transform: `perspective(1000px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
                  }
                : undefined
            }
          >
            <article
              className={`hero-paper-ticket ${active.isTurn ? 'is-turn' : ''}`}
              aria-live="polite"
              aria-label={hi ? 'नमूना टोकन कार्ड' : 'Sample queue ticket'}
            >
              {/* Solid orange ticket header */}
              <header className="hero-paper-head">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={active.isTurn ? 'turn' : 'sample'}
                    initial={reduced ? false : { y: 6, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={reduced ? undefined : { y: -6, opacity: 0 }}
                    transition={{ duration: reduced ? 0 : 0.22 }}
                  >
                    {hi ? active.headerHi : active.headerEn}
                  </motion.span>
                </AnimatePresence>
                {active.isTurn && <i className="hero-turn-pulse" aria-hidden="true" />}
              </header>

              {/* Main ticket body */}
              <div className="hero-paper-body">
                <strong className="hero-paper-token">DOM004</strong>
                <p className="hero-paper-service">
                  {hi ? 'मूल निवासी प्रमाण पत्र' : 'Domicile Certificate'}
                </p>

                <div className="hero-paper-stats">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={active.statusEn}
                      className={`hero-paper-ahead ${active.isTurn ? 'is-turn' : ''}`}
                      initial={reduced ? false : { y: 5, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={reduced ? undefined : { y: -5, opacity: 0 }}
                      transition={{ duration: reduced ? 0 : 0.2 }}
                    >
                      {hi ? active.statusHi : active.statusEn}
                    </motion.span>
                  </AnimatePresence>

                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={active.waitEn}
                      className="hero-paper-wait"
                      initial={reduced ? false : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={reduced ? undefined : { opacity: 0 }}
                      transition={{ duration: reduced ? 0 : 0.2 }}
                    >
                      {hi ? active.waitHi : active.waitEn}
                    </motion.span>
                  </AnimatePresence>
                </div>
              </div>

              {/* Perforated tear line with real semicircular cut-outs */}
              <div className="hero-paper-tear" aria-hidden="true">
                <span className="hero-paper-notch hero-paper-notch--left" />
                <span className="hero-paper-perf" />
                <span className="hero-paper-notch hero-paper-notch--right" />
              </div>

              {/* Clean bottom counter stub (no fake barcode) */}
              <footer className="hero-paper-stub">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={active.counterEn}
                    className={active.isTurn ? 'is-turn' : undefined}
                    initial={reduced ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={reduced ? undefined : { opacity: 0 }}
                    transition={{ duration: reduced ? 0 : 0.2 }}
                  >
                    {hi ? active.counterHi : active.counterEn}
                  </motion.span>
                </AnimatePresence>
              </footer>
            </article>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
