'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  Calendar,
  CalendarCheck,
  CalendarClock,
  CheckSquare,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Globe,
  Loader2,
  MapPin,
  Megaphone,
  MessageSquare,
  Phone,
  PhoneCall,
  PhoneOff,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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

  const [drilldownTarget, setDrilldownTarget] = useState<
    | { type: 'date'; dateYmd: string; label: string }
    | { type: 'employee'; name: string }
    | { type: 'location'; location: string }
    | { type: 'disease'; category: string }
    | { type: 'ad'; adName: string }
    | null
  >(null);
  const [drilldownDateMode, setDrilldownDateMode] = useState<
    'first_message' | 'expected_appointments' | 'website_done'
  >('first_message');
  const [drilldownStatusFilter, setDrilldownStatusFilter] = useState<
    'all' | 'attended' | 'called' | 'uncalled' | 'booked'
  >('all');
  const [drilldownSearch, setDrilldownSearch] = useState('');
  const [visibleDrilldownLimit, setVisibleDrilldownLimit] = useState(150);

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

  // Unified pool combining scoped leads + cross-date expected appointments / website-done leads
  const combinedDrilldownPool = useMemo(() => {
    if (!report) return [];
    const seen = new Set<string>();
    const pool: MisLeadRow[] = [];
    for (const l of report.leads) {
      if (!seen.has(l.id)) {
        seen.add(l.id);
        pool.push(l);
      }
    }
    for (const l of report.extra_drilldown_leads || []) {
      if (!seen.has(l.id)) {
        seen.add(l.id);
        pool.push(l);
      }
    }
    return pool;
  }, [report]);

  const drilldownDateCounts = useMemo(() => {
    if (!report || drilldownTarget?.type !== 'date') {
      return { firstMessage: 0, expectedAppointments: 0, websiteDone: 0 };
    }
    const ymd = drilldownTarget.dateYmd;
    let firstMessage = 0;
    let expectedAppointments = 0;
    let websiteDone = 0;
    for (const l of report.leads) {
      if (l.date_ymd === ymd) firstMessage++;
    }
    for (const l of combinedDrilldownPool) {
      if (l.expected_appointment_date_ymd === ymd) expectedAppointments++;
      if (l.has_website_booking && l.website_booking_date_ymd === ymd) websiteDone++;
    }
    return { firstMessage, expectedAppointments, websiteDone };
  }, [report, combinedDrilldownPool, drilldownTarget]);

  const drilldownBaseLeads = useMemo(() => {
    if (!report || !drilldownTarget) return [];
    if (drilldownTarget.type === 'date') {
      const ymd = drilldownTarget.dateYmd;
      if (drilldownDateMode === 'expected_appointments') {
        return combinedDrilldownPool.filter((l) => l.expected_appointment_date_ymd === ymd);
      }
      if (drilldownDateMode === 'website_done') {
        return combinedDrilldownPool.filter(
          (l) => l.has_website_booking && l.website_booking_date_ymd === ymd,
        );
      }
      // Default: first message from ad on that date
      return report.leads.filter((l) => l.date_ymd === ymd);
    }
    if (drilldownTarget.type === 'employee') {
      const targetEmp = drilldownTarget.name;
      return report.leads.filter((l) =>
        targetEmp === 'Unassigned / Not Attended Yet'
          ? l.employees_attended.length === 0
          : l.employees_attended.includes(targetEmp),
      );
    }
    if (drilldownTarget.type === 'location') {
      return report.leads.filter((l) => l.location === drilldownTarget.location);
    }
    if (drilldownTarget.type === 'disease') {
      return report.leads.filter((l) => l.disease_category === drilldownTarget.category);
    }
    if (drilldownTarget.type === 'ad') {
      return report.leads.filter((l) => l.ad_name === drilldownTarget.adName);
    }
    return [];
  }, [report, combinedDrilldownPool, drilldownTarget, drilldownDateMode]);

  const drilldownFilteredLeads = useMemo(() => {
    let list = drilldownBaseLeads;
    if (drilldownStatusFilter === 'attended') {
      list = list.filter((l) => l.was_attended);
    } else if (drilldownStatusFilter === 'called') {
      list = list.filter((l) => l.was_called);
    } else if (drilldownStatusFilter === 'uncalled') {
      list = list.filter((l) => l.was_uncalled);
    } else if (drilldownStatusFilter === 'booked') {
      list = list.filter((l) => l.has_system_booking);
    }
    const q = drilldownSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q) ||
        l.location.toLowerCase().includes(q) ||
        l.ad_name.toLowerCase().includes(q) ||
        l.disease_category.toLowerCase().includes(q) ||
        l.employees_attended.some((e) => e.toLowerCase().includes(q)),
    );
  }, [drilldownBaseLeads, drilldownStatusFilter, drilldownSearch]);

  const visibleDrilldownLeads = useMemo(
    () => drilldownFilteredLeads.slice(0, visibleDrilldownLimit),
    [drilldownFilteredLeads, visibleDrilldownLimit],
  );

  const openDrilldown = (
    target: NonNullable<typeof drilldownTarget>,
    dateMode: 'first_message' | 'expected_appointments' | 'website_done' = 'first_message',
  ) => {
    setDrilldownTarget(target);
    setDrilldownDateMode(dateMode);
    setDrilldownStatusFilter('all');
    setDrilldownSearch('');
    setVisibleDrilldownLimit(150);
  };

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
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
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
                  <span>ATTENDED</span>
                  <UserCheck className="h-4 w-4 text-violet-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-violet-600">
                  {summary.attended_leads.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  Tag / Note / Human Reply
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>CALLED / UNCALLED</span>
                  <PhoneCall className="h-4 w-4 text-sky-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-sky-600">
                  {summary.called_leads.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-rose-600 font-medium">
                  {summary.uncalled_leads.toLocaleString()} Uncalled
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
                  <span>EXPECTED APPTS</span>
                  <CalendarClock className="h-4 w-4 text-teal-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-teal-600">
                  {summary.expected_appointments.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  Website Done + Schedule Date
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
                  By Website Done Date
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
            <span className="font-semibold text-muted-foreground">Call &amp; Attend Breakdown:</span>
            <Badge variant="outline" className="bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/30">
              Attended: {summary.attended_leads}
            </Badge>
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
            <Badge variant="outline" className="bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/30">
              Uncalled (No Tag/Note): {summary.uncalled_leads}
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
                <CardTitle className="text-base">Day-by-Day Leads, Attend, Calls, Bookings &amp; Visits</CardTitle>
                <CardDescription className="text-xs">
                  Kisi bhi date row par click karein us din ki saari leads, expected appointments aur website bookings dekhne ke liye ({report.daily_breakdown.length} days)
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2.5 px-3 font-semibold">Date (IST)</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total Leads</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Attend</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Called</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Uncalled</th>
                      <th className="py-2.5 px-3 font-semibold text-right">System Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Expected Appointments</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Website Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Visited</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Converted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.daily_breakdown.map((d) => (
                      <tr
                        key={d.date_ymd}
                        onClick={() => openDrilldown({ type: 'date', dateYmd: d.date_ymd, label: d.label })}
                        className="hover:bg-muted/60 cursor-pointer transition-colors group"
                        title={`${d.label} ki leads kholne ke liye click karein`}
                      >
                        <td className="py-2.5 px-3 font-medium">
                          <span className="inline-flex items-center gap-1.5 text-primary group-hover:underline">
                            <span>{d.label}</span>
                            <ChevronRight className="h-3.5 w-3.5 opacity-60 group-hover:opacity-100" />
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold">{d.total_leads}</td>
                        <td className="py-2.5 px-3 text-right text-violet-600 font-medium">{d.attended_leads}</td>
                        <td className="py-2.5 px-3 text-right text-sky-600">{d.called_leads}</td>
                        <td className="py-2.5 px-3 text-right text-rose-600">{d.uncalled_leads}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-600 font-medium">{d.system_bookings}</td>
                        <td className="py-2.5 px-3 text-right text-teal-600 font-semibold">{d.expected_appointments}</td>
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
                <CardTitle className="text-base">Employee-wise Lead, Attend &amp; Calling Performance</CardTitle>
                <CardDescription className="text-xs">
                  Traced from Tags, Notes, Call Logs &amp; Human Agent Inbox Replies — row par click karke employee ki leads dekhein
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2.5 px-3 font-semibold">Employee Name</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Attend</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Called</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Uncalled</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Confirmed</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Callback</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Not Connected</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Not Interested</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Sys Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Expected Appts</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Web Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Visited</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Converted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.employee_performance.map((emp) => (
                      <tr
                        key={emp.employee_name}
                        onClick={() => openDrilldown({ type: 'employee', name: emp.employee_name })}
                        className="hover:bg-muted/60 cursor-pointer transition-colors group"
                      >
                        <td className="py-2.5 px-3 font-semibold">
                          <span className="inline-flex items-center gap-1 group-hover:text-primary group-hover:underline">
                            <span>{emp.employee_name}</span>
                            <ChevronRight className="h-3.5 w-3.5 opacity-40 group-hover:opacity-100" />
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-violet-600">{emp.leads_attended}</td>
                        <td className="py-2.5 px-3 text-right text-sky-600">{emp.called_leads}</td>
                        <td className="py-2.5 px-3 text-right text-rose-600">{emp.uncalled_leads}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-600">{emp.call_confirmed}</td>
                        <td className="py-2.5 px-3 text-right text-amber-600">{emp.call_callback}</td>
                        <td className="py-2.5 px-3 text-right text-rose-600">{emp.call_not_connected}</td>
                        <td className="py-2.5 px-3 text-right text-muted-foreground">{emp.call_not_interested}</td>
                        <td className="py-2.5 px-3 text-right font-medium text-emerald-700 dark:text-emerald-400">
                          {emp.system_bookings}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-teal-600">
                          {emp.expected_appointments}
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
                  City detected from contact profile, clinic selection, ad campaign &amp; chat — click row to view leads
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2.5 px-3 font-semibold">Location / City</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total Leads</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Attend</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Called</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Uncalled</th>
                      <th className="py-2.5 px-3 font-semibold text-right">System Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Expected Appointments</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Website Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Visited</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.location_breakdown.map((loc) => (
                      <tr
                        key={loc.location}
                        onClick={() => openDrilldown({ type: 'location', location: loc.location })}
                        className="hover:bg-muted/60 cursor-pointer transition-colors group"
                      >
                        <td className="py-2.5 px-3 font-medium">
                          <span className="inline-flex items-center gap-1 group-hover:text-primary group-hover:underline">
                            <span>{loc.location}</span>
                            <ChevronRight className="h-3.5 w-3.5 opacity-40 group-hover:opacity-100" />
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold">{loc.total_leads}</td>
                        <td className="py-2.5 px-3 text-right text-violet-600 font-medium">{loc.attended_leads}</td>
                        <td className="py-2.5 px-3 text-right text-sky-600">{loc.called_leads}</td>
                        <td className="py-2.5 px-3 text-right text-rose-600">{loc.uncalled_leads}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-600">{loc.system_bookings}</td>
                        <td className="py-2.5 px-3 text-right text-teal-600 font-semibold">{loc.expected_appointments}</td>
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
                  Analyzed across patient WhatsApp messages, ad copy, and booking health concerns — click row to view leads
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2.5 px-3 font-semibold">Disease / Health Concern</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total Leads</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Share %</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Attend</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Called</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Uncalled</th>
                      <th className="py-2.5 px-3 font-semibold text-right">System Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Expected Appointments</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Website Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Visited</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.disease_breakdown.map((dis) => (
                      <tr
                        key={dis.category}
                        onClick={() => openDrilldown({ type: 'disease', category: dis.category })}
                        className="hover:bg-muted/60 cursor-pointer transition-colors group"
                      >
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: dis.color }}
                            />
                            <div>
                              <div className="font-semibold group-hover:text-primary group-hover:underline">
                                {dis.category}
                              </div>
                              <div className="text-[11px] text-muted-foreground">{dis.label_hi}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold">{dis.total_leads}</td>
                        <td className="py-2.5 px-3 text-right">{dis.percentage}%</td>
                        <td className="py-2.5 px-3 text-right text-violet-600 font-medium">{dis.attended_leads}</td>
                        <td className="py-2.5 px-3 text-right text-sky-600">{dis.called_leads}</td>
                        <td className="py-2.5 px-3 text-right text-rose-600">{dis.uncalled_leads}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-600">{dis.system_bookings}</td>
                        <td className="py-2.5 px-3 text-right text-teal-600 font-semibold">{dis.expected_appointments}</td>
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
                  Leads, attend, calls, bookings, expected appointments &amp; website confirmations per Meta Ad — click row to view leads
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2.5 px-3 font-semibold">Meta Ad Campaign</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total Leads</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Attend</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Called</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Uncalled</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Sys Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Expected Appts</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Web Bookings</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Visited</th>
                      <th className="py-2.5 px-3 font-semibold">Top Disease</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Conv %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.ad_breakdown.map((ad) => (
                      <tr
                        key={ad.ad_name}
                        onClick={() => openDrilldown({ type: 'ad', adName: ad.ad_name })}
                        className="hover:bg-muted/60 cursor-pointer transition-colors group"
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-semibold group-hover:text-primary group-hover:underline">{ad.ad_name}</div>
                          {ad.ad_id && (
                            <div className="text-[10px] font-mono text-muted-foreground">
                              ID: {ad.ad_id}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold">{ad.total_leads}</td>
                        <td className="py-2.5 px-3 text-right text-violet-600 font-medium">{ad.attended_leads}</td>
                        <td className="py-2.5 px-3 text-right text-sky-600">{ad.called_leads}</td>
                        <td className="py-2.5 px-3 text-right text-rose-600">{ad.uncalled_leads}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-600">{ad.system_bookings}</td>
                        <td className="py-2.5 px-3 text-right text-teal-600 font-semibold">{ad.expected_appointments}</td>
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
                            {l.was_attended && (
                              <Badge className="bg-violet-600 text-white text-[10px]">
                                Attended
                              </Badge>
                            )}
                            <Badge variant="outline" className="text-[10px]">
                              {l.was_called ? `Called (${l.call_status})` : 'Uncalled'}
                            </Badge>
                            {l.has_system_booking && (
                              <Badge className="bg-emerald-600 text-white text-[10px]">
                                Sys Booked
                              </Badge>
                            )}
                            {l.expected_appointment_date_ymd && (
                              <Badge variant="outline" className="border-teal-500/40 text-teal-700 dark:text-teal-300 text-[10px]">
                                Appt: {l.expected_appointment_date_ymd}
                              </Badge>
                            )}
                            {l.has_website_booking && (
                              <Badge className="bg-indigo-600 text-white text-[10px]">
                                Web Done{l.website_booking_date_ymd ? ` (${l.website_booking_date_ymd})` : ''}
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

      {/* Drill-down Leads Dialog (clickable Date / Employee / Location / Disease / Ad rows) */}
      <Dialog
        open={!!drilldownTarget}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDrilldownTarget(null);
        }}
      >
        <DialogContent className="flex h-[90dvh] max-h-[90dvh] w-[96vw] max-w-6xl sm:max-w-6xl flex-col gap-0 overflow-hidden p-0 border-border bg-background shadow-2xl">
          <DialogHeader className="shrink-0 px-5 py-4 pr-12 border-b border-border bg-muted/20">
            <DialogTitle className="text-base flex items-center gap-2">
              <Calendar className="h-4 w-4 text-primary" />
              <span>
                {drilldownTarget?.type === 'date'
                  ? `Leads & Bookings for ${drilldownTarget.label} (${drilldownTarget.dateYmd})`
                  : drilldownTarget?.type === 'employee'
                    ? `Employee Leads — ${drilldownTarget.name}`
                    : drilldownTarget?.type === 'location'
                      ? `Location Leads — ${drilldownTarget.location}`
                      : drilldownTarget?.type === 'disease'
                        ? `Disease Leads — ${drilldownTarget.category}`
                        : drilldownTarget?.type === 'ad'
                          ? `Meta Ad Leads — ${drilldownTarget.adName}`
                          : 'Leads Details'}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {drilldownTarget?.type === 'date'
                ? 'First Message Leads track karte hain jis din patient ne ad se pehla WhatsApp message bheja'
                : 'Showing matching leads in current date range'}
            </DialogDescription>
          </DialogHeader>

          <div className="shrink-0 px-5 py-3 border-b border-border space-y-2.5 bg-background">
            {drilldownTarget?.type === 'date' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={drilldownDateMode === 'first_message' ? 'default' : 'outline'}
                  onClick={() => setDrilldownDateMode('first_message')}
                  className="h-7 text-xs cursor-pointer"
                >
                  First Message Leads ({drilldownDateCounts.firstMessage})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={drilldownDateMode === 'expected_appointments' ? 'default' : 'outline'}
                  onClick={() => setDrilldownDateMode('expected_appointments')}
                  className="h-7 text-xs cursor-pointer"
                >
                  Expected Appointments ({drilldownDateCounts.expectedAppointments})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={drilldownDateMode === 'website_done' ? 'default' : 'outline'}
                  onClick={() => setDrilldownDateMode('website_done')}
                  className="h-7 text-xs cursor-pointer"
                >
                  Website Bookings Done ({drilldownDateCounts.websiteDone})
                </Button>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all' as const, label: `All (${drilldownBaseLeads.length})` },
                  { id: 'attended' as const, label: 'Attended' },
                  { id: 'called' as const, label: 'Called' },
                  { id: 'uncalled' as const, label: 'Uncalled' },
                  { id: 'booked' as const, label: 'Sys Booked' },
                ].map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setDrilldownStatusFilter(pill.id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium border cursor-pointer transition-colors ${
                      drilldownStatusFilter === pill.id
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background text-muted-foreground border-border hover:bg-muted'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={drilldownSearch}
                  onChange={(e) => setDrilldownSearch(e.target.value)}
                  placeholder="Search patient, phone, ad, city..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto px-5 py-3">
            {drilldownFilteredLeads.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground text-xs gap-1">
                <PhoneOff className="h-6 w-6 opacity-50 mb-1" />
                <span>Is filter mein koi matching lead nahi mili.</span>
              </div>
            ) : (
              <>
              <table className="w-full min-w-[780px] text-xs">
                <thead className="sticky top-0 bg-background z-10 border-b border-border">
                  <tr className="text-left text-muted-foreground">
                    <th className="py-2 pr-3 font-semibold">Patient &amp; Phone</th>
                    <th className="py-2 px-2 font-semibold">Location &amp; Ad</th>
                    <th className="py-2 px-2 font-semibold">Disease</th>
                    <th className="py-2 px-2 font-semibold">Attended By</th>
                    <th className="py-2 px-2 font-semibold">Status &amp; Schedule</th>
                    <th className="py-2 pl-2 font-semibold text-right">Inbox</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleDrilldownLeads.map((l) => (
                    <tr key={l.id} className="hover:bg-muted/40">
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold">{l.name}</div>
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <a
                            href={`tel:${l.phone}`}
                            className="inline-flex items-center gap-1 hover:text-primary hover:underline"
                          >
                            <Phone className="h-3 w-3" />
                            <span>{l.phone}</span>
                          </a>
                        </div>
                        <div className="text-[10px] text-muted-foreground mt-0.5">
                          Lead Date: {l.date_ymd}
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-medium">{l.location}</div>
                        <div className="text-[10px] text-muted-foreground max-w-[220px] truncate" title={l.ad_name}>
                          {l.ad_name}
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: l.disease_color }}
                          />
                          <span>{l.disease_category}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-2">
                        {l.employees_attended.length > 0
                          ? l.employees_attended.join(', ')
                          : 'Unassigned'}
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex flex-wrap gap-1">
                          {l.was_attended && (
                            <Badge className="bg-violet-600 text-white text-[10px]">
                              Attended
                            </Badge>
                          )}
                          <Badge variant="outline" className="text-[10px]">
                            {l.was_called ? `Called (${l.call_status})` : 'Uncalled'}
                          </Badge>
                          {l.has_system_booking && (
                            <Badge className="bg-emerald-600 text-white text-[10px]">
                              Sys Booked{l.booking_query_id ? ` #${l.booking_query_id}` : ''}
                            </Badge>
                          )}
                          {l.expected_appointment_date_ymd && (
                            <Badge variant="outline" className="border-teal-500/40 text-teal-700 dark:text-teal-300 text-[10px]">
                              Appt: {l.preferred_date || l.expected_appointment_date_ymd}
                            </Badge>
                          )}
                          {l.has_website_booking && (
                            <Badge className="bg-indigo-600 text-white text-[10px]">
                              Web Done ({l.website_booking_date_ymd})
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 pl-2 text-right">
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
              {drilldownFilteredLeads.length > visibleDrilldownLimit && (
                <div className="flex items-center justify-between pt-3 border-t border-border mt-2">
                  <span className="text-xs text-muted-foreground">
                    Showing {visibleDrilldownLeads.length} of {drilldownFilteredLeads.length} leads
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setVisibleDrilldownLimit((n) => n + 150)}
                    className="h-7 text-xs cursor-pointer"
                  >
                    Show 150 More
                  </Button>
                </div>
              )}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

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
