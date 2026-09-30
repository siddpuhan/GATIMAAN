import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { SignUp } from '@clerk/nextjs';
import { IdentificationCard, ShieldCheck } from '@phosphor-icons/react';

export function SignUpPage() {
  const [searchParams] = useSearchParams();
  const redirectUrl = searchParams.get('redirect_url') || searchParams.get('redirect') || undefined;

  return (
    <div className="grid min-h-[68dvh] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-raised)] shadow-[var(--shadow)] lg:grid-cols-[0.9fr_1.1fr]">
      <div className="hidden bg-[var(--navy)] p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <ShieldCheck size={42} weight="duotone" className="text-orange-300" />
        <div>
          <p className="max-w-[12ch] text-5xl font-black tracking-[-0.05em]">A simpler visit starts here.</p>
          <p className="mt-5 max-w-sm text-sm leading-relaxed text-slate-300">Create your citizen account to request digital tokens and follow every update from one place.</p>
        </div>
      </div>
      <div className="grid place-items-center p-5 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <IdentificationCard size={24} className="text-[var(--accent)]" />
            <p className="font-extrabold text-[var(--ink)]">Create your account</p>
          </div>
          <SignUp
            routing="path"
            path="/sign-up"
            signInUrl={`/sign-in${redirectUrl ? `?redirect_url=${encodeURIComponent(redirectUrl)}` : ''}`}
            forceRedirectUrl={redirectUrl}
            fallbackRedirectUrl={redirectUrl || '/'}
            appearance={{ variables: { colorPrimary: '#087e57', borderRadius: '0.75rem' } }}
          />
        </div>
      </div>
    </div>
  );
}
