'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  Calendar,
  CalendarCheck,
  CheckSquare,
  Download,
  FileSpreadsheet,
  Globe,
  Loader2,
  MapPin,
  Megaphone,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  Search,
  Square,
  Stethoscope,
  UserCheck,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { QuickInboxModal } from '@/components/shared/quick-inbox-modal';
import type { AnalyticsDateRangePreset } from '@/lib/analytics/types';
import {
  buildMisExportCsv,
  MIS_EXPORT_SECTION_META,
  type MisExportSectionKey,
  type MisLeadRow,
  type MisReportResult,
} from '@/lib/reports/mis-service';

type ReportTab = 'daily' | 'employees' | 'locations' | 'diseases' | 'ads' | 'leads';

const DATE_PRESETS: { key: AnalyticsDateRangePreset; label: string }[] = [
  { key: 'all', label: 'All Time' },
  { key: 'today', label: 'Today (Daily)' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: 'Last 7 Days (Weekly)' },
  { key: '30d', label: 'Last 30 Days' },
  { key: 'this_month', label: 'This Month (Monthly)' },
  { key: 'custom', label: 'Custom Date' },
];

const ALL_EXPORT_KEYS: MisExportSectionKey[] = MIS_EXPORT_SECTION_META.map((s) => s.key);

export default function MisReportsPage() {
  const [rangePreset, setRangePreset] = useState<AnalyticsDateRangePreset>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [appliedCustom, setAppliedCustom] = useState<{ from: string; to: string }>({
    from: '',
    to: '',
  });

  const [report, setReport] = useState<MisReportResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [activeTab, setActiveTab] = useState<ReportTab>('daily');
  const [selectedExportSections, setSelectedExportSections] = useState<MisExportSectionKey[]>(
    ALL_EXPORT_KEYS,
  );
  const [showExportBuilder, setShowExportBuilder] = useState(true);

  const [leadSearch, setLeadSearch] = useState('');
  const [visibleLeadsLimit, setVisibleLeadsLimit] = useState(100);
  const [quickChatLead, setQuickChatLead] = useState<MisLeadRow | null>(null);

  const fetchReport = useCallback(async () => {
    try {
      setRefreshing(true);
      const now = new Date();
      let fromIso: string | undefined;
      let toIso: string | undefined;

      if (rangePreset === 'today') {
        fromIso = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).toISOString();
        toIso = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString();
      } else if (rangePreset === 'yesterday') {
        const y = new Date(now);
        y.setDate(y.getDate() - 1);
        fromIso = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 0, 0, 0, 0).toISOString();
        toIso = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 23, 59, 59, 999).toISOString();
      } else if (rangePreset === '7d') {
        fromIso = new Date(now.getTime() - 7 * 86400000).toISOString();
        toIso = now.toISOString();
      } else if (rangePreset === '30d') {
        fromIso = new Date(now.getTime() - 30 * 86400000).toISOString();
        toIso = now.toISOString();
      } else if (rangePreset === 'this_month') {
        fromIso = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).toISOString();
        toIso = now.toISOString();
      } else if (rangePreset === 'custom') {
        if (appliedCustom.from) {
          fromIso = new Date(`${appliedCustom.from}T00:00:00`).toISOString();
        }
        if (appliedCustom.to) {
          fromIso = fromIso ?? undefined;
          toIso = new Date(`${appliedCustom.to}T23:59:59.999`).toISOString();
        }
      }

      const params = new URLSearchParams();
      params.set('range', rangePreset);
      if (fromIso) params.set('from', fromIso);
      if (toIso) params.set('to', toIso);

      const res = await fetch(`/api/reports?${params.toString()}`, { cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success || !json.data) {
        throw new Error(json?.error || 'Failed to load MIS report');
      }
      setReport(json.data as MisReportResult);
    } catch (err) {
      console.error('[MIS Reports] load error:', err);
      toast.error(err instanceof Error ? err.message : 'MIS report load karne me error aayi');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [rangePreset, appliedCustom]);

  useEffect(() => {
    void fetchReport();
  }, [fetchReport]);

  const toggleExportSection = (key: MisExportSectionKey) => {
    setSelectedExportSections((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const handleDownloadExcelCsv = () => {
    if (!report) return;
    if (selectedExportSections.length === 0) {
      toast.error('Kam se kam 1 report section select karein export karne ke liye');
      return;
    }

    const csv = buildMisExportCsv(report, selectedExportSections);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.download = `gynocci-mis-report-${rangePreset}-${dateStamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`Excel CSV exported (${selectedExportSections.length} sections)`);
  };

  const filteredLeads = useMemo(() => {
    if (!report) return [];
    const q = leadSearch.trim().toLowerCase();
    if (!q) return report.leads;
    return report.leads.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q) ||
        l.location.toLowerCase().includes(q) ||
        l.ad_name.toLowerCase().includes(q) ||
        l.disease_category.toLowerCase().includes(q) ||
        l.employees_attended.some((e) => e.toLowerCase().includes(q)),
    );
  }, [report, leadSearch]);

  const visibleLeads = useMemo(
    () => filteredLeads.slice(0, visibleLeadsLimit),
    [filteredLeads, visibleLeadsLimit],
  );

  const summary = report?.summary;

  return (
    <div className="flex-1 space-y-5 p-4 md:p-8 pt-6">
      {/* Top Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              MIS &amp; Reports
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Daily / Weekly / Monthly leads, employee calls, bookings, clinic visits, locations, AI chat diseases &amp; ads report
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowExportBuilder((v) => !v)}
            className="h-9 gap-1.5 cursor-pointer"
          >
            <CheckSquare className="h-4 w-4 text-primary" />
            <span>{showExportBuilder ? 'Hide Export Options' : 'Choose Export Sections'}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchReport()}
            disabled={refreshing}
            className="h-9 gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleDownloadExcelCsv}
            disabled={!report || selectedExportSections.length === 0}
            className="h-9 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Export Excel ({selectedExportSections.length})</span>
          </Button>
        </div>
      </div>

      {/* Date Range Bar */}
      <Card>
        <CardContent className="p-3.5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground mr-1">
              <Calendar className="h-3.5 w-3.5 text-primary" />
              DATE RANGE:
            </span>
            {DATE_PRESETS.map((p) => {
              const active = rangePreset === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    setRangePreset(p.key);
                    setVisibleLeadsLimit(100);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'border border-border bg-background text-foreground hover:bg-muted'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {rangePreset === 'custom' && (
            <div className="flex flex-wrap items-end gap-3 pt-1 border-t border-border">
              <div>
                <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                  From Date
                </label>
                <Input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="h-8 w-40 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                  To Date
                </label>
                <Input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="h-8 w-40 text-xs"
                />
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => setAppliedCustom({ from: customFrom, to: customTo })}
                disabled={!customFrom && !customTo}
                className="h-8 text-xs cursor-pointer"
              >
                Apply Date Filter
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Customizable Excel Export Selector */}
      {showExportBuilder && (
        <Card className="border-emerald-500/25 bg-emerald-500/[0.03]">
          <CardHeader className="pb-2 pt-3.5 px-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                  Custom Excel Export Builder (Select Sections)
                </CardTitle>
                <CardDescription className="text-xs">
                  Sirf jo sections tick karenge wahi Excel sheet me export honge — team direct download karke bhej sakti hai
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedExportSections(ALL_EXPORT_KEYS)}
                  className="h-7 px-2 text-xs cursor-pointer"
                >
                  Select All
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setSelectedExportSections([
                      'summary',
                      'daily',
                      'employees',
                      'locations',
                      'diseases',
                      'ads',
                    ])
                  }
                  className="h-7 px-2 text-xs cursor-pointer"
                >
                  Summary Tables Only
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedExportSections([])}
                  className="h-7 px-2 text-xs cursor-pointer"
                >
                  Clear
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="px-4 pb-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {MIS_EXPORT_SECTION_META.map((sec) => {
                const checked = selectedExportSections.includes(sec.key);
                return (
                  <button
                    key={sec.key}
                    type="button"
                    onClick={() => toggleExportSection(sec.key)}
                    className={`flex items-start gap-2 rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                      checked
                        ? 'border-emerald-500/50 bg-emerald-500/10 text-foreground'
                        : 'border-border bg-background text-muted-foreground hover:bg-muted/50'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold leading-tight">{sec.label}</div>
                      <div className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">
                        {sec.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Loading State */}
      {loading && !report ? (
        <div className="flex items-center justify-center py-20">
          <div className="flex flex-col items-center gap-2 text-muted-foreground">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
            <span className="text-sm">Analyzing all historical leads, calls, bookings &amp; AI chats...</span>
          </div>
        </div>
      ) : summary && report ? (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>TOTAL LEADS</span>
                  <Users className="h-4 w-4 text-primary" />
                </div>
                <div className="mt-2 text-2xl font-bold">{summary.total_leads.toLocaleString()}</div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {report.daily_breakdown.length} active days
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>CALLED LEADS</span>
                  <PhoneCall className="h-4 w-4 text-sky-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-sky-600">
                  {summary.called_leads.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {summary.uncalled_leads.toLocaleString()} pending call
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>SYSTEM BOOKINGS</span>
                  <CalendarCheck className="h-4 w-4 text-emerald-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-emerald-600">
                  {summary.system_bookings.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {summary.total_leads > 0
                    ? `${Math.round((summary.system_bookings / summary.total_leads) * 1000) / 10}% of leads`
                    : '0%'}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>WEBSITE BOOKINGS</span>
                  <Globe className="h-4 w-4 text-indigo-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-indigo-600">
                  {summary.website_bookings.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  Marked Website Done
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>PATIENTS VISITED</span>
                  <Building2 className="h-4 w-4 text-amber-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-amber-600">
                  {summary.visited_patients.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {summary.converted_patients} Converted · {summary.not_visited_patients} Not Visited
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Call Outcome Quick Breakdown */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-muted-foreground">Call Breakdown:</span>
            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
              Confirmed: {summary.call_confirmed}
            </Badge>
            <Badge variant="outline" className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30">
              Callback / Follow-up: {summary.call_callback}
            </Badge>
            <Badge variant="outline" className="bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30">
              Not Connected: {summary.call_not_connected}
            </Badge>
            <Badge variant="outline" className="bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/30">
              Not Interested: {summary.call_not_interested}
            </Badge>
            <Badge variant="outline" className="bg-muted text-muted-foreground">
              Uncalled: {summary.uncalled_leads}
            </Badge>
          </div>

          {/* Section Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border pb-2">
            {[
              { id: 'daily' as const, label: 'Day-by-Day Leads', icon: Calendar },
              { id: 'employees' as const, label: 'Employee Performance', icon: UserCheck },
              { id: 'locations' as const, label: 'Locations / Cities', icon: MapPin },
              { id: 'diseases' as const, label: 'AI Chat Diseases (Bimari)', icon: Stethoscope },
              { id: 'ads' as const, label: 'Meta Ads Report', icon: Megaphone },
              { id: 'leads' as const, label: `All Leads (${report.leads.length})`, icon: BarChart3 },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab 1: Day-by-Day */}
          {activeTab === 'daily' && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Day-by-Day Leads, Calls, Bookings &amp; Visits</CardTitle>
                <CardDescription className="text-xs">
                  Daily performance history ({report.daily_breakdown.length} days)
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2.5 px-3 font-semibold">Date (IST)</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total Leads</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Called</th>
                      <th className="py-2.5 px-3 font-semibold text-right">System Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Website Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Visited</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Converted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.daily_breakdown.map((d) => (
                      <tr key={d.date_ymd} className="hover:bg-muted/40">
                        <td className="py-2.5 px-3 font-medium">{d.label}</td>
                        <td className="py-2.5 px-3 text-right font-semibold">{d.total_leads}</td>
                        <td className="py-2.5 px-3 text-right text-sky-600">{d.called_leads}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-600 font-medium">{d.system_bookings}</td>
                        <td className="py-2.5 px-3 text-right text-indigo-600 font-medium">{d.website_bookings}</td>
                        <td className="py-2.5 px-3 text-right text-amber-600">{d.visited_patients}</td>
                        <td className="py-2.5 px-3 text-right font-semibold">{d.converted_patients}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          {/* Tab 2: Employee Performance */}
          {activeTab === 'employees' && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Employee-wise Lead &amp; Calling Performance</CardTitle>
                <CardDescription className="text-xs">
                  Traced from Call Log tags (Call By ...), contact notes, and assigned chats
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2.5 px-3 font-semibold">Employee Name</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Attended</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Called</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Confirmed</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Callback</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Not Connected</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Not Interested</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Sys Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Web Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Visited</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Converted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.employee_performance.map((emp) => (
                      <tr key={emp.employee_name} className="hover:bg-muted/40">
                        <td className="py-2.5 px-3 font-semibold">{emp.employee_name}</td>
                        <td className="py-2.5 px-3 text-right font-bold">{emp.leads_attended}</td>
                        <td className="py-2.5 px-3 text-right text-sky-600">{emp.called_leads}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-600">{emp.call_confirmed}</td>
                        <td className="py-2.5 px-3 text-right text-amber-600">{emp.call_callback}</td>
                        <td className="py-2.5 px-3 text-right text-rose-600">{emp.call_not_connected}</td>
                        <td className="py-2.5 px-3 text-right text-muted-foreground">{emp.call_not_interested}</td>
                        <td className="py-2.5 px-3 text-right font-medium text-emerald-700 dark:text-emerald-400">
                          {emp.system_bookings}
                        </td>
                        <td className="py-2.5 px-3 text-right font-medium text-indigo-600">
                          {emp.website_bookings}
                        </td>
                        <td className="py-2.5 px-3 text-right">{emp.visited_patients}</td>
                        <td className="py-2.5 px-3 text-right font-semibold">{emp.converted_patients}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          {/* Tab 3: Locations */}
          {activeTab === 'locations' && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Location / City-wise Leads Breakdown</CardTitle>
                <CardDescription className="text-xs">
                  City detected from contact profile, clinic selection, ad campaign &amp; chat
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2.5 px-3 font-semibold">Location / City</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total Leads</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Called</th>
                      <th className="py-2.5 px-3 font-semibold text-right">System Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Website Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Visited</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.location_breakdown.map((loc) => (
                      <tr key={loc.location} className="hover:bg-muted/40">
                        <td className="py-2.5 px-3 font-medium">{loc.location}</td>
                        <td className="py-2.5 px-3 text-right font-bold">{loc.total_leads}</td>
                        <td className="py-2.5 px-3 text-right text-sky-600">{loc.called_leads}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-600">{loc.system_bookings}</td>
                        <td className="py-2.5 px-3 text-right text-indigo-600">{loc.website_bookings}</td>
                        <td className="py-2.5 px-3 text-right text-amber-600">{loc.visited_patients}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          {/* Tab 4: AI Chat Disease Breakdown */}
          {activeTab === 'diseases' && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">AI Chats Disease / Bimari Breakdown</CardTitle>
                <CardDescription className="text-xs">
                  Analyzed across patient WhatsApp messages, ad copy, and booking health concerns
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2.5 px-3 font-semibold">Disease / Health Concern</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total Leads</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Share %</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Called</th>
                      <th className="py-2.5 px-3 font-semibold text-right">System Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Website Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Visited</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.disease_breakdown.map((dis) => (
                      <tr key={dis.category} className="hover:bg-muted/40">
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: dis.color }}
                            />
                            <div>
                              <div className="font-semibold">{dis.category}</div>
                              <div className="text-[11px] text-muted-foreground">{dis.label_hi}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold">{dis.total_leads}</td>
                        <td className="py-2.5 px-3 text-right">{dis.percentage}%</td>
                        <td className="py-2.5 px-3 text-right text-sky-600">{dis.called_leads}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-600">{dis.system_bookings}</td>
                        <td className="py-2.5 px-3 text-right text-indigo-600">{dis.website_bookings}</td>
                        <td className="py-2.5 px-3 text-right text-amber-600">{dis.visited_patients}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          {/* Tab 5: Meta Ads */}
          {activeTab === 'ads' && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Meta Ads Attribution Report</CardTitle>
                <CardDescription className="text-xs">
                  Leads, calls, bookings, website confirmations &amp; top concern per Meta Ad campaign
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2.5 px-3 font-semibold">Meta Ad Campaign</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total Leads</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Called</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Sys Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Web Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Visited</th>
                      <th className="py-2.5 px-3 font-semibold">Top Disease</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Conv %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.ad_breakdown.map((ad) => (
                      <tr key={ad.ad_name} className="hover:bg-muted/40">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold">{ad.ad_name}</div>
                          {ad.ad_id && (
                            <div className="text-[10px] font-mono text-muted-foreground">
                              ID: {ad.ad_id}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold">{ad.total_leads}</td>
                        <td className="py-2.5 px-3 text-right text-sky-600">{ad.called_leads}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-600">{ad.system_bookings}</td>
                        <td className="py-2.5 px-3 text-right text-indigo-600">{ad.website_bookings}</td>
                        <td className="py-2.5 px-3 text-right text-amber-600">{ad.visited_patients}</td>
                        <td className="py-2.5 px-3">{ad.top_disease}</td>
                        <td className="py-2.5 px-3 text-right font-semibold">{ad.conversion_rate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          {/* Tab 6: Detailed Leads */}
          {activeTab === 'leads' && (
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">Detailed Leads Sheet</CardTitle>
                    <CardDescription className="text-xs">
                      Showing {visibleLeads.length} of {filteredLeads.length} matching leads
                    </CardDescription>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      value={leadSearch}
                      onChange={(e) => {
                        setLeadSearch(e.target.value);
                        setVisibleLeadsLimit(100);
                      }}
                      placeholder="Search name, phone, city, employee, disease..."
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2.5 px-3 font-semibold">Date</th>
                      <th className="py-2.5 px-3 font-semibold">Patient</th>
                      <th className="py-2.5 px-3 font-semibold">Location</th>
                      <th className="py-2.5 px-3 font-semibold">Disease (AI Chat)</th>
                      <th className="py-2.5 px-3 font-semibold">Attended By</th>
                      <th className="py-2.5 px-3 font-semibold">Call / Booking</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Chat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {visibleLeads.map((l) => (
                      <tr key={l.id} className="hover:bg-muted/40">
                        <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">
                          {l.date_ymd}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold">{l.name}</div>
                          <div className="text-[11px] text-muted-foreground">{l.phone}</div>
                        </td>
                        <td className="py-2.5 px-3">{l.location}</td>
                        <td className="py-2.5 px-3">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: l.disease_color }}
                            />
                            <span>{l.disease_category}</span>
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          {l.employees_attended.length > 0
                            ? l.employees_attended.join(', ')
                            : 'Unassigned'}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap gap-1">
                            <Badge variant="outline" className="text-[10px]">
                              {l.was_called ? `Called (${l.call_status})` : 'Not Called'}
                            </Badge>
                            {l.has_system_booking && (
                              <Badge className="bg-emerald-600 text-white text-[10px]">
                                Sys Booked
                              </Badge>
                            )}
                            {l.has_website_booking && (
                              <Badge className="bg-indigo-600 text-white text-[10px]">
                                Web Done
                              </Badge>
                            )}
                            {l.was_visited && (
                              <Badge className="bg-amber-600 text-white text-[10px]">
                                Visited ({l.visit_outcome})
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setQuickChatLead(l)}
                            className="h-7 px-2 text-xs text-primary cursor-pointer"
                          >
                            <MessageSquare className="h-3.5 w-3.5 mr-1" />
                            Chat
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredLeads.length > visibleLeadsLimit && (
                  <div className="flex items-center justify-between pt-3 border-t border-border mt-2">
                    <span className="text-xs text-muted-foreground">
                      Showing {visibleLeads.length} of {filteredLeads.length} leads
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setVisibleLeadsLimit((n) => n + 100)}
                      className="h-7 text-xs cursor-pointer"
                    >
                      Show 100 More
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </>
      ) : null}

      <QuickInboxModal
        open={!!quickChatLead}
        onOpenChange={(isOpen) => {
          if (!isOpen) setQuickChatLead(null);
        }}
        contactId={quickChatLead?.id}
        conversationId={quickChatLead?.conversation_id}
        phone={quickChatLead?.phone}
        leadName={quickChatLead?.name}
      />
    </div>
  );
}
