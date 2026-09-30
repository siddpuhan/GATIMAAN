import React from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Badge } from '../components/ui/Badge.js';
import { ArrowLeft, ArrowRight, Wrench } from '@phosphor-icons/react';

interface AdminPlaceholderPageProps {
  title: string;
  category: string;
  description: string;
  upcomingPhase: string;
  icon?: React.ReactNode;
}

export function AdminPlaceholderPage({
  title,
  category,
  description,
  upcomingPhase,
  icon = <Wrench size={24} weight="duotone" />,
}: AdminPlaceholderPageProps) {
  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link to="/admin" className="hover:text-slate-800 transition">
          Admin Portal
        </Link>
        <span>/</span>
        <span className="text-slate-400">{category}</span>
        <span>/</span>
        <span className="font-semibold text-slate-900">{title}</span>
      </div>

      <Card className="p-4 sm:p-6 bg-white border border-slate-200 shadow-sm">
        <CardHeader className="text-center sm:text-left space-y-2 pb-4 border-b border-slate-100">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                {icon}
              </div>
              <div>
                <CardTitle className="text-xl font-bold text-slate-900">{title}</CardTitle>
                <CardDescription className="text-xs text-slate-500 mt-0.5">
                  {category} / {upcomingPhase}
                </CardDescription>
              </div>
            </div>
            <Badge variant="navy" size="md">
              ROADMAP MODULE
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="pt-4 space-y-6 text-xs text-slate-600">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
            <h4 className="font-bold text-slate-900 text-sm">Module Purpose & Scope</h4>
            <p className="leading-relaxed">{description}</p>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <Link to="/admin">
              <Button variant="outline" size="sm">
                <ArrowLeft size={15} weight="bold" /><span>Back to Overview</span>
              </Button>
            </Link>
            <Link to="/admin/queue">
              <Button variant="primary" size="sm">
                <span>Open Queue Desk</span><ArrowRight size={15} weight="bold" />
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
