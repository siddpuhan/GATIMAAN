import React, { useState } from 'react';
import { FlameShader } from '../components/citizen/FlameShader.js';

export function FirePreviewPage() {
  const [paused, setPaused] = useState(false);
  const [forceStill, setForceStill] = useState(false);

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#0E1240',
        color: '#FFFFFF',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        fontFamily: "var(--font-sans, 'Figtree'), ui-sans-serif, system-ui, sans-serif",
      }}
    >
      <header
        style={{
          padding: '24px clamp(16px, 4vw, 48px)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.12)',
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontFamily: "var(--font-display, 'Bricolage Grotesque'), sans-serif",
              fontSize: 'clamp(1.35rem, 2.5vw, 1.9rem)',
              fontWeight: 700,
              letterSpacing: '-0.03em',
            }}
          >
            GATIMAAN Fire Shader — Standalone Preview
          </h1>
          <p style={{ margin: '6px 0 0', fontSize: '0.875rem', color: '#D6DCFF' }}>
            WebGL upward-moving noise · 3 speed layers (#2438E8 cobalt, #5B8CFF light blue, #E9FFB0 white-lime) · Pauses off screen
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            style={{
              padding: '8px 16px',
              borderRadius: '999px',
              border: '1px solid rgba(255, 255, 255, 0.25)',
              background: paused ? '#E9FFB0' : 'rgba(255, 255, 255, 0.1)',
              color: paused ? '#0E1240' : '#FFFFFF',
              fontSize: '0.8125rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {paused ? 'Resume' : 'Pause'}
          </button>

          <button
            type="button"
            onClick={() => setForceStill((s) => !s)}
            style={{
              padding: '8px 16px',
              borderRadius: '999px',
              border: '1px solid rgba(255, 255, 255, 0.25)',
              background: forceStill ? '#5B8CFF' : 'rgba(255, 255, 255, 0.1)',
              color: forceStill ? '#0E1240' : '#FFFFFF',
              fontSize: '0.8125rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {forceStill ? 'Exit Still Mode' : 'Preview Reduced Motion'}
          </button>
        </div>
      </header>

      <div
        style={{
          padding: '16px clamp(16px, 4vw, 48px)',
          display: 'flex',
          gap: '16px',
          flexWrap: 'wrap',
          fontSize: '0.8125rem',
          color: '#D6DCFF',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#2438E8', display: 'inline-block' }} />
          Back: #2438E8
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#5B8CFF', display: 'inline-block' }} />
          Middle: #5B8CFF
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#E9FFB0', display: 'inline-block' }} />
          Hot Core: #E9FFB0
        </span>
      </div>

      {/* Unobstructed full-width fire shader rising from the bottom edge */}
      <div style={{ width: '100%', marginTop: 'auto' }}>
        <FlameShader height="clamp(280px, 48vh, 460px)" paused={paused} forceStill={forceStill} />
      </div>
    </div>
  );
}
