'use client';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { ClerkProvider } from '@clerk/clerk-react';
import { LanguageProvider } from '../i18n/index.js';
import { App } from '../App.js';
const fallback = 'pk_test_d29ya2luZy1kdWNrbGluZy00ODg5LmNsZXJrLmFjY291bnRzLmRldiQ';
const rawKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
const key = rawKey?.startsWith('pk_') ? rawKey : fallback;
export default function ClientApp() { return <ClerkProvider publishableKey={key}><BrowserRouter><LanguageProvider><App /></LanguageProvider></BrowserRouter></ClerkProvider>; }
