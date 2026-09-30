import React from 'react';

export function IndianFlag({ className = '' }: { className?: string }) {
  return (
    <span className={`indian-flag ${className}`} role="img" aria-label="Flag of India">
      <span className="indian-flag__saffron" />
      <span className="indian-flag__white"><span className="indian-flag__chakra" /></span>
      <span className="indian-flag__green" />
    </span>
  );
}

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="brand-lockup">
      <span className="brand-symbol brand-symbol--flag" aria-hidden="true">
        <IndianFlag className="brand-flag" />
      </span>
      <span className="brand-copy">
        <strong>Gatimaan</strong>
        {compact ? null : <span>Smart citizen queue</span>}
      </span>
    </span>
  );
}
