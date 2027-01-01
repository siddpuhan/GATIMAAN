import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../i18n/index.js';
import TextLoop from '../components/citizen/TextLoop.jsx';
import { HeroTicket } from '../components/citizen/HeroTicket.js';

export function LandingPage() {
  const { t, language } = useLanguage();

  const hi = language === 'hi';
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPlaying(!preference.matches);
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, []);
  const handleScrollToHowItWorks = (e: React.MouseEvent) => {
    e.preventDefault();
    const element = document.getElementById('how-it-works');
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="queue-home">
      <section className="visit-hero-shell" aria-labelledby="home-title" lang={hi ? 'hi' : 'en'}>
        <div className="hero-text-ribbon" aria-hidden="true">
          <TextLoop
            text={hi ? 'स्मार्ट कतार प्रबंधन' : 'Smart queue management'}
            speed={34}
            curviness={62}
            tilt={-6}
            fontSize={32}
            ribbonWidth={56}
            ribbonColor="#ff630a"
            pauseOnHover={false}
          />
        </div>
        <div className="visit-hero">
        <div className="visit-copy">
          <h1 id="home-title">
            <span className="visit-line-main">{hi ? 'लाइन में नहीं।' : 'Less time in line.'}</span>
            <span className="visit-line-accent">{hi ? 'अपने समय पर।' : 'More time for you.'}</span>
          </h1>
          <p>
            {hi
              ? 'अपने फ़ोन पर टोकन लें, कतार को लाइव आगे बढ़ते देखें और बारी आने पर ही पहुँचें।'
              : "Get a token on your phone, watch the queue move, and arrive when it's your turn."}
          </p>
          <div className="visit-actions">
            <Link to="/services" className="visit-primary">
              {hi ? 'टोकन लें' : 'Get a token'}
            </Link>
            <a href="#how-it-works" onClick={handleScrollToHowItWorks} className="visit-secondary-link">
              {hi ? 'देखें कैसे काम करता है' : 'See how it works'} <span aria-hidden="true">→</span>
            </a>
          </div>
        </div>
        <HeroTicket hi={hi} />
        </div>
      </section>
      <section className="token-rail" aria-labelledby="demo-title">
        <header>
          <div>
            <small>{hi ? 'कतार का उदाहरण' : 'Queue demonstration'}</small>
            <h2 id="demo-title">{t('home.demoTitle')}</h2>
          </div>
          <button type="button" onClick={() => setPlaying(!playing)}>
            {playing ? t('home.demoPause') : t('home.demoPlay')}
          </button>
        </header>
        <div className="rail-window" aria-hidden="true">
          <div className="rail-belt" style={{ animationPlayState: playing ? 'running' : 'paused' }}>
            {[0, 1].map(copy => (
              <div className="rail-set" key={copy}>
                {Array.from({ length: 12 }, (_, index) => (
                  <div className="rail-ticket" key={index}>
                    <small>{hi ? 'मूल निवासी प्रमाण पत्र' : 'Domicile certificate'}</small>
                    <b>DOM-{116 - index}</b>
                    <i aria-hidden="true">→</i>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="rail-caption">
          <span>{hi ? 'टोकन जारी' : 'Token issued'}</span>
          <span>{hi ? 'काउंटर 01 →' : 'Counter 01 →'}</span>
        </div>
        <p>{hi ? 'जब आपका टोकन बुलाया जाए, अपने काउंटर पर जाएँ।' : 'When your token is called, head to your assigned counter.'}</p>
      </section>

      <section className="visit-guide" id="how-it-works" aria-labelledby="how-title">
        <h2 id="how-title">{t('home.processTitle')}</h2>
        <ol className="guide-steps">
          {([1, 2, 3, 4] as const).map(step => (
            <li key={step}>
              <span className="guide-number" aria-hidden="true">0{step}</span>
              <div>
                <h3>{t(`home.step${step}Title`)}</h3>
                <p>{t(`home.step${step}Desc`)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="catalogue-invite" aria-labelledby="catalogue-title">
        <div className="catalogue-invite-copy">
          <h2 id="catalogue-title">{hi ? 'अपनी सेवा खोजें।' : 'Find your service.'}</h2>
          <p>{hi ? 'अपनी सेवा चुनें और कतार में जगह लेने के लिए डिजिटल टोकन लें।' : 'Choose the service you need and get a digital token for your visit.'}</p>
        </div>
        <div className="catalogue-invite-stub">
          <Link to="/services">
            {hi ? 'सेवाएँ देखें' : 'Explore services'}
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
