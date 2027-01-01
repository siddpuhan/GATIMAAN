import React, { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useInView, useReducedMotion, type Variants } from 'framer-motion';
import { useLanguage } from '../../i18n/index.js';

const LETTER_EASE = [0.22, 1, 0.36, 1] as const;
const WORDMARK_LETTERS = ['G', 'a', 't', 'i', 'm', 'a', 'a', 'n'] as const;

const letterVariants: Variants = {
  hidden: { y: 36, opacity: 0 },
  visible: (index: number) => ({
    y: 0,
    opacity: 1,
    transition: {
      delay: index * 0.05,
      duration: 0.45,
      ease: LETTER_EASE,
    },
  }),
};

const ticketVariants: Variants = {
  hidden: { y: -32, opacity: 0, rotate: -14 },
  visible: {
    y: 0,
    opacity: 1,
    rotate: -7,
    transition: {
      delay: 0.52,
      type: 'spring',
      stiffness: 280,
      damping: 18,
    },
  },
};

export function CitizenFooter() {
  const { language } = useLanguage();
  const hi = language === 'hi';
  const reduced = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const inView = useInView(stageRef, { once: true, amount: 0.1 });
  const visible = reduced || inView;

  const handleBackToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: reduced ? 'auto' : 'smooth',
    });
  };

  return (
    <footer className="typo-footer" role="contentinfo" aria-label="GATIMAAN Footer">
      <div className="typo-footer-inner">
        {/* TOP: Editorial CTA on left + 3 real-route link columns on right */}
        <div className="typo-footer-top">
          <div className="typo-footer-cta">
            <h2>{hi ? 'आपकी बारी, बिना इंतज़ार।' : 'Your turn, without the wait.'}</h2>
            <p>
              {hi
                ? 'डिजिटल कतार टोकन लें, लाइव प्रतीक्षा समय देखें और काउंटर तैयार होने पर अलर्ट पाएँ।'
                : 'Digital queue tokens, live wait times, and instant alerts when your counter is ready.'}
            </p>
            <Link to="/services" className="typo-footer-btn">
              <span>{hi ? 'टोकन लें' : 'Get token'}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className="typo-footer-cols">
            <nav className="typo-footer-col" aria-label={hi ? 'सेवाएँ' : 'Services'}>
              <h3>{hi ? 'सेवाएँ' : 'Services'}</h3>
              <Link to="/services">{hi ? 'सभी सेवाएँ' : 'All services'}</Link>
              <Link to="/services">{hi ? 'टोकन बुक करें' : 'Get a token'}</Link>
              <Link to="/dashboard">{hi ? 'मेरा टोकन' : 'My token'}</Link>
            </nav>

            <nav className="typo-footer-col" aria-label={hi ? 'एक्सप्लोर' : 'Explore'}>
              <h3>{hi ? 'एक्सप्लोर' : 'Explore'}</h3>
              <Link to="/">{hi ? 'होम' : 'Home'}</Link>
              <a href="/#how-it-works">{hi ? 'कैसे काम करता है' : 'How it works'}</a>
              <a href="/#demo-title">{hi ? 'कतार डेमो' : 'Queue demo'}</a>
            </nav>

            <nav className="typo-footer-col" aria-label={hi ? 'सहायता' : 'Support'}>
              <h3>{hi ? 'सहायता' : 'Support'}</h3>
              <Link to="/track">{hi ? 'टोकन ट्रैक करें' : 'Track your token'}</Link>
              <Link to="/sign-in">{hi ? 'साइन इन' : 'Sign in'}</Link>
              <Link to="/sign-up">{hi ? 'अकाउंट बनाएँ' : 'Create account'}</Link>
            </nav>
          </div>
        </div>

        {/* MIDDLE: Full-width bold "Gatimaan" wordmark with ticket notches + "Next: you" ticket */}
        <div ref={stageRef} className="typo-wordmark-stage">
          <div className="typo-wordmark-text" role="img" aria-label="Gatimaan">
            {WORDMARK_LETTERS.map((char, index) => {
              const isLast = index === WORDMARK_LETTERS.length - 1;
              const charClass =
                index === 0
                  ? 'typo-char typo-char--notch-g'
                  : index === 3
                    ? 'typo-char typo-char--notch-i'
                    : 'typo-char';

              if (isLast) {
                return (
                  <span key={`${char}-${index}`} className="typo-char-n-wrap">
                    <motion.span
                      custom={index}
                      variants={letterVariants}
                      initial={reduced ? false : 'hidden'}
                      animate={visible ? 'visible' : 'hidden'}
                      aria-hidden="true"
                      className={charClass}
                    >
                      {char}
                    </motion.span>

                    {/* Queue ticket centered squarely on the middle of the last letter ("n") */}
                    <span className="typo-ticket-pos" aria-hidden="true">
                      <motion.div
                        className="typo-ticket-anchor"
                        variants={ticketVariants}
                        initial={reduced ? false : 'hidden'}
                        animate={visible ? 'visible' : 'hidden'}
                        style={{ transformOrigin: '50% 0%' }}
                      >
                        <div className="typo-ticket-clip" />
                        <div className="typo-ticket">
                          <span className="typo-ticket-notch typo-ticket-notch--left" />
                          <span className="typo-ticket-notch typo-ticket-notch--right" />
                          <span className="typo-ticket-kicker">{hi ? 'कतार पास' : 'Queue pass'}</span>
                          <span className="typo-ticket-divider" />
                          <strong className="typo-ticket-label">{hi ? 'अगला: आप' : 'Next: you'}</strong>
                        </div>
                      </motion.div>
                    </span>
                  </span>
                );
              }

              return (
                <motion.span
                  key={`${char}-${index}`}
                  custom={index}
                  variants={letterVariants}
                  initial={reduced ? false : 'hidden'}
                  animate={visible ? 'visible' : 'hidden'}
                  aria-hidden="true"
                  className={charClass}
                >
                  {char}
                </motion.span>
              );
            })}
          </div>
        </div>

        {/* BOTTOM: Thin divider, copyright, MP Online prototype note, and Back to top button */}
        <div className="typo-footer-bottom">
          <div className="typo-footer-legal">
            <span>© 2027 GATIMAAN</span>
            <span className="typo-legal-dot" aria-hidden="true">·</span>
            <span>
              {hi
                ? 'MP Online समस्या कथन के लिए प्रोटोटाइप'
                : 'Prototype for MP Online problem statement'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleBackToTop}
            className="typo-back-to-top"
            aria-label={hi ? 'ऊपर वापस जाएँ' : 'Back to top'}
          >
            <span>{hi ? 'ऊपर जाएँ' : 'Back to top'}</span>
            <span aria-hidden="true">↑</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
