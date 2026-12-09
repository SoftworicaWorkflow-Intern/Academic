import { useEffect, useMemo, useState } from 'react';
import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    Legend,
    Line,
    LineChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import {
    ArrowDownToLine,
    BookOpenCheck,
    CalendarCheck,
    ChartNoAxesCombined,
    Check,
    ChevronDown,
    ClipboardList,
    FileBarChart,
    GraduationCap,
    Printer,
    Receipt,
    Search,
    UsersRound,
} from 'lucide-react';
import { api, getErrorMessage, getWorkspaceUser } from './api';

type ReportDataKind = 'students' | 'teachers' | 'attendance' | 'marks' | 'finance' | 'expenses';
type DatePreset = 'today' | 'week' | 'month' | 'year' | 'custom';

interface ReportDefinition {
    id: string;
    title: string;
    description: string;
    dataKind: ReportDataKind;
}

interface ReportCategory {
    id: string;
    title: string;
    description: string;
    permission: string;
    icon: typeof GraduationCap;
    tone: string;
    reports: ReportDefinition[];
}

interface ReportRecord {
    id: number;
    admission_number?: string;
    roll_number?: string | null;
    employee_code?: string;
    first_name?: string;
    last_name?: string;
    email?: string | null;
    phone?: string | null;
    department?: string | null;
    admission_date?: string | null;
    attended_on?: string;
    status?: string;
    workflow_status?: string;
    created_at?: string;
    school_class?: { id: number; name: string } | null;
    section?: { id: number; name: string } | null;
    student?: {
        admission_number?: string;
        roll_number?: string | null;
        first_name?: string;
        last_name?: string;
        name?: string;
        school_class?: { id: number; name: string } | null;
        section?: { id: number; name: string } | null;
    } | null;
    subject?: { id: number; name: string } | null;
    examination?: { id: number; name: string; exam_type: string } | null;
    obtained_marks?: number;
    full_marks?: number;
    pass_marks?: number;
    percentage?: number;
    grade?: string;
    result?: string;
}

interface ReportResponse {
    data: ReportRecord[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    summary: {
        total: number;
        status_counts?: Record<string, number>;
        workflow_status_counts?: Record<string, number>;
        attendance_rate?: number;
    };
}

interface ReportFilters {
    search: string;
    schoolClassId: string;
    sectionId: string;
    subjectId: string;
    terminal: string;
    examinationId: string;
    status: string;
    sortBy: string;
    sortDirection: 'asc' | 'desc';
    page: number;
}

interface DateRange {
    preset: DatePreset;
    from: string;
    to: string;
}

interface ClassLookup {
    id: number;
    name: string;
    sections: Array<{ id: number; name: string; school_class_id: number }>;
}

interface LookupResponse {
    classes: ClassLookup[];
    subjects: Array<{ id: number; name: string }>;
    examinations: Array<{ id: number; name: string; exam_type: string; starts_on: string | null }>;
}

interface ReportAnalytics {
    currency: string;
    metrics: {
        total_students: number;
        total_teachers: number;
        average_attendance: number;
        examination_performance: number;
        fee_collection_total?: number;
        outstanding_fees?: number;
    };
    charts: {
        student_distribution_by_class: Array<{ label: string; total: number }>;
        monthly_attendance_trends: Array<{ month: string; attendance_rate: number; total: number }>;
        examination_performance_by_terminal: Array<{ label: string; average_percentage: number; pass_rate: number; count: number }>;
        subject_wise_performance: Array<{ label: string; average_percentage: number; count: number }>;
        monthly_fee_collection_trends?: Array<{ month: string; amount: number }>;
        income_vs_expenses?: Array<{ month: string; income: number; expenses: number }>;
    };
}

interface FinanceReport {
    currency: string;
    from: string;
    to: string;
    summary?: {
        collection_total: number;
        invoiced_total: number;
        paid_total: number;
        outstanding_total: number;
        invoice_count: number;
        expense_total: number;
        pending_expense_total: number;
    };
    trend?: Array<{ period: string; amount: number }>;
    outstanding_count?: number;
    paid_total?: number;
    pending_total?: number;
    income_total?: number;
    net?: number;
    categories?: Array<{ name: string; amount: number }>;
}

const reportCategories: ReportCategory[] = [
    {
        id: 'students',
        title: 'Student Reports',
        description: 'Enrollment, class placement, and student records.',
        permission: 'students.view',
        icon: GraduationCap,
        tone: 'bg-blue-50 text-blue-700',
        reports: [
            { id: 'student-details', title: 'Student Details Report', description: 'Student profiles, class, section, admission number, and status.', dataKind: 'students' },
            { id: 'class-students', title: 'Class-wise Student Report', description: 'Compare enrollment across classes.', dataKind: 'students' },
            { id: 'section-students', title: 'Section-wise Student Report', description: 'Review student records by class section.', dataKind: 'students' },
            { id: 'student-admissions', title: 'Student Admission Report', description: 'Review student admissions within a date range.', dataKind: 'students' },
        ],
    },
    {
        id: 'teachers',
        title: 'Teacher Reports',
        description: 'Teacher information, departments, and status.',
        permission: 'teachers.view',
        icon: UsersRound,
        tone: 'bg-violet-50 text-violet-700',
        reports: [
            { id: 'teacher-details', title: 'Teacher Details Report', description: 'Contact, employee code, department, and status.', dataKind: 'teachers' },
            { id: 'teacher-information', title: 'Teacher Information Report', description: 'Review teacher records and key details.', dataKind: 'teachers' },
            { id: 'teacher-status', title: 'Teacher Status Report', description: 'Compare active and inactive teachers.', dataKind: 'teachers' },
        ],
    },
    {
        id: 'academic',
        title: 'Academic Reports',
        description: 'Examination results and subject performance.',
        permission: 'marks.view',
        icon: BookOpenCheck,
        tone: 'bg-indigo-50 text-indigo-700',
        reports: [
            { id: 'marks-results', title: 'Marks & Results Report', description: 'Marks, grades, percentages, and outcomes.', dataKind: 'marks' },
            { id: 'class-results', title: 'Class-wise Results', description: 'Review results for a selected class and section.', dataKind: 'marks' },
            { id: 'subject-performance', title: 'Subject-wise Performance', description: 'Compare marks by subject.', dataKind: 'marks' },
            { id: 'terminal-exams', title: 'Terminal Examination Report', description: 'Review results by examination terminal.', dataKind: 'marks' },
            { id: 'pass-fail', title: 'Pass and Fail Analysis', description: 'Review published examination outcomes.', dataKind: 'marks' },
        ],
    },
    {
        id: 'attendance',
        title: 'Attendance Reports',
        description: 'Daily attendance, absence, and trends.',
        permission: 'attendance.view',
        icon: CalendarCheck,
        tone: 'bg-emerald-50 text-emerald-700',
        reports: [
            { id: 'daily-attendance', title: 'Daily Attendance Report', description: 'Review attendance on a selected date.', dataKind: 'attendance' },
            { id: 'monthly-attendance', title: 'Monthly Attendance Report', description: 'Review attendance history over a date range.', dataKind: 'attendance' },
            { id: 'class-attendance', title: 'Class-wise Attendance', description: 'Compare attendance by class and section.', dataKind: 'attendance' },
            { id: 'student-attendance', title: 'Student Attendance Summary', description: 'Review the attendance history of a student.', dataKind: 'attendance' },
            { id: 'absent-students', title: 'Absent Student Report', description: 'Find absent students within the selected dates.', dataKind: 'attendance' },
        ],
    },
    {
        id: 'finance',
        title: 'Financial Reports',
        description: 'Fee collection, payments, balances, and expenses.',
        permission: 'finance.view',
        icon: Receipt,
        tone: 'bg-amber-50 text-amber-700',
        reports: [
            { id: 'fee-collection', title: 'Fee Collection Report', description: 'Review collection totals and monthly trends.', dataKind: 'finance' },
            { id: 'payments', title: 'Payment Report', description: 'Review posted payments and payment periods.', dataKind: 'finance' },
            { id: 'outstanding-fees', title: 'Outstanding Fees Report', description: 'Review unpaid balances and overdue invoices.', dataKind: 'finance' },
            { id: 'expenses', title: 'Expense Report', description: 'Review paid expenses by category.', dataKind: 'expenses' },
            { id: 'income-expense', title: 'Income and Expense Summary', description: 'Compare posted income against paid expenses.', dataKind: 'expenses' },
        ],
    },
];

const initialFilters: ReportFilters = {
    search: '',
    schoolClassId: '',
    sectionId: '',
    subjectId: '',
    terminal: '',
    examinationId: '',
    status: '',
    sortBy: 'admission_number',
    sortDirection: 'asc',
    page: 1,
};

const fieldClass = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100';

export function ReportsPage() {
    const user = getWorkspaceUser();
    const permissions = user?.permissions ?? [];
    const canViewFinance = permissions.some((permission) => ['finance.view', 'finance.manage', 'finance.collect'].includes(permission));
    const availableCategories = useMemo(
        () => reportCategories.filter((category) => permissions.includes(category.permission)),
        [permissions],
    );
    const availableReports = useMemo(
        () => availableCategories.flatMap((category) => category.reports),
        [availableCategories],
    );
    const [selectedReportId, setSelectedReportId] = useState(availableReports[0]?.id ?? 'student-details');
    const [reportSearch, setReportSearch] = useState('');
    const initialReportFilters = {
        ...initialFilters,
        sortBy: defaultSortBy(availableReports[0]?.dataKind ?? 'students'),
        sortDirection: availableReports[0]?.dataKind === 'attendance' ? 'desc' as const : 'asc' as const,
    };
    const [filters, setFilters] = useState<ReportFilters>(initialReportFilters);
    const [appliedFilters, setAppliedFilters] = useState<ReportFilters>(initialReportFilters);
    const [dateRange, setDateRange] = useState<DateRange>(() => dateRangeFor('year'));
    const [lookups, setLookups] = useState<LookupResponse>({ classes: [], subjects: [], examinations: [] });
    const [analytics, setAnalytics] = useState<ReportAnalytics | null>(null);
    const [analyticsLoading, setAnalyticsLoading] = useState(true);
    const [analyticsError, setAnalyticsError] = useState<string | null>(null);
    const [reportData, setReportData] = useState<ReportResponse | null>(null);
    const [financeData, setFinanceData] = useState<FinanceReport | null>(null);
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [lookupError, setLookupError] = useState<string | null>(null);

    const selectedReport = availableReports.find((report) => report.id === selectedReportId) ?? availableReports[0];
    const selectedCategory = availableCategories.find((category) => category.reports.some((report) => report.id === selectedReport?.id));

    useEffect(() => {
        if (!availableReports.some((report) => report.id === selectedReportId)) {
            const firstReport = availableReports[0];
            setSelectedReportId(firstReport?.id ?? '');

            if (firstReport) {
                const nextFilters = {
                    ...initialFilters,
                    sortBy: defaultSortBy(firstReport.dataKind),
                    sortDirection: firstReport.dataKind === 'attendance' ? 'desc' as const : 'asc' as const,
                };
                setFilters(nextFilters);
                setAppliedFilters(nextFilters);
            }
        }
    }, [availableReports, selectedReportId]);

    useEffect(() => {
        if (!permissions.some((permission) => ['students.view', 'attendance.view', 'marks.view', 'marks.enter'].includes(permission))) {
            return;
        }

        let active = true;
        api.get<{ data: LookupResponse }>('/api/institution/reports/lookups')
            .then(({ data }) => {
                if (active) {
                    setLookups(data.data);
                    setLookupError(null);
                }
            })
            .catch((reason: unknown) => {
                if (active) {
                    setLookupError(getErrorMessage(reason, 'Unable to load report filters.'));
                }
            });

        return () => {
            active = false;
        };
    }, [permissions]);

    useEffect(() => {
        if (!permissions.includes('reports.view')) {
            setAnalyticsLoading(false);

            return;
        }

        let active = true;
        setAnalyticsLoading(true);
        setAnalyticsError(null);
        api.get<{ data: ReportAnalytics }>('/api/institution/reports/analytics', {
            params: { from: dateRange.from, to: dateRange.to },
        })
            .then(({ data }) => {
                if (active) {
                    setAnalytics(data.data);
                }
            })
            .catch((reason: unknown) => {
                if (active) {
                    setAnalyticsError(getErrorMessage(reason, 'Unable to load school analytics.'));
                }
            })
            .finally(() => {
                if (active) {
                    setAnalyticsLoading(false);
                }
            });

        return () => {
            active = false;
        };
    }, [dateRange.from, dateRange.to, permissions]);

    useEffect(() => {
        if (!selectedReport || !permissions.includes('reports.view')) {
            setLoading(false);

            return;
        }

        let active = true;
        setLoading(true);
        setError(null);
        setReportData(null);
        setFinanceData(null);
        const params = reportParams(selectedReport.dataKind, appliedFilters, dateRange);

        async function loadReport(): Promise<void> {
            try {
                if (selectedReport.dataKind === 'finance') {
                    const { data } = await api.get<{ data: FinanceReport }>('/api/institution/financial-reports', {
                        params: { ...params, period: 'month' },
                    });
                    if (active) setFinanceData(data.data);
                } else if (selectedReport.dataKind === 'expenses') {
                    const { data } = await api.get<{ data: FinanceReport }>('/api/institution/expenses/reports', {
                        params: { ...params, period: 'month' },
                    });
                    if (active) setFinanceData(data.data);
                } else {
                    const { data } = await api.get<ReportResponse>(`/api/institution/reports/${selectedReport.dataKind}`, { params });
                    if (active) setReportData(data);
                }
            } catch (reason: unknown) {
                if (active) {
                    setError(getErrorMessage(reason, 'Unable to generate this report.'));
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        void loadReport();

        return () => {
            active = false;
        };
    }, [appliedFilters, dateRange, permissions, selectedReport?.id]);

    function updateFilters(values: Partial<ReportFilters>) {
        setFilters((current) => ({ ...current, ...values, page: values.page ?? 1 }));
    }

    function selectReport(report: ReportDefinition) {
        setSelectedReportId(report.id);
        const nextFilters = {
            ...initialFilters,
            sortBy: defaultSortBy(report.dataKind),
            sortDirection: report.dataKind === 'attendance' ? 'desc' as const : 'asc' as const,
        };
        setFilters(nextFilters);
        setAppliedFilters(nextFilters);
    }

    function generateReport() {
        const nextFilters = { ...filters, page: 1 };
        setFilters(nextFilters);
        setAppliedFilters(nextFilters);
    }

    function changePage(page: number) {
        const nextFilters = { ...filters, page };
        setFilters(nextFilters);
        setAppliedFilters(nextFilters);
    }

    function exportReport() {
        if (!selectedReport) {
            return;
        }

        setExporting(true);
        const params = reportParams(selectedReport.dataKind, appliedFilters, dateRange, false);
        let endpoint: string;

        if (selectedReport.dataKind === 'finance') {
            params.set('report', selectedReport.id === 'outstanding-fees' ? 'outstanding' : 'payments');
            endpoint = '/api/institution/financial-reports/export';
        } else if (selectedReport.dataKind === 'expenses') {
            if (selectedReport.id === 'expenses') params.set('status', 'paid');
            endpoint = '/api/institution/expenses/export';
        } else {
            endpoint = `/api/institution/reports/${selectedReport.dataKind}/export`;
        }

        window.location.assign(`${endpoint}?${params.toString()}`);
        window.setTimeout(() => setExporting(false), 1500);
    }

    const sections = lookups.classes
        .flatMap((schoolClass) => schoolClass.sections)
        .filter((section) => !filters.schoolClassId || String(section.school_class_id) === filters.schoolClassId);
    const terminalOptions = [...new Set(lookups.examinations.map((exam) => exam.exam_type).filter(Boolean))];
    const filteredCategories = availableCategories.map((category) => ({
        ...category,
        reports: category.reports.filter((report) => {
            const query = reportSearch.trim().toLowerCase();

            return !query || `${category.title} ${report.title} ${report.description}`.toLowerCase().includes(query);
        }),
    })).filter((category) => category.reports.length > 0);

    if (!user || !permissions.includes('reports.view')) {
        return (
            <section className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
                <FileBarChart className="mx-auto size-10 text-slate-300" />
                <h1 className="mt-3 text-xl font-semibold text-slate-900">Reports are unavailable</h1>
                <p className="mt-2 text-sm text-slate-500">Your account does not have permission to view school reports.</p>
            </section>
        );
    }

    return (
        <div className="space-y-7 pb-8">
            <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-6 text-white shadow-lg sm:p-8">
                <div className="pointer-events-none absolute -right-12 -top-20 size-72 rounded-full bg-indigo-400/10 blur-3xl" />
                <div className="relative flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
                    <div className="max-w-2xl">
                        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-indigo-100">
                            <ChartNoAxesCombined className="size-3.5" /> School intelligence
                        </div>
                        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">Reports &amp; Analytics</h1>
                        <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">Monitor school performance, academic progress, attendance, and financial activities.</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 xl:min-w-[460px]">
                        <label className="grid gap-1.5 text-xs font-medium text-slate-300">
                            Date range
                            <select
                                aria-label="Analytics date range"
                                value={dateRange.preset}
                                onChange={(event) => {
                                    const preset = event.target.value as DatePreset;
                                    setDateRange(preset === 'custom' ? { ...dateRange, preset } : dateRangeFor(preset));
                                }}
                                className="h-11 rounded-xl border border-white/15 bg-slate-800 px-3 text-sm text-white outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-400/20"
                            >
                                <option value="today">Today</option>
                                <option value="week">This Week</option>
                                <option value="month">This Month</option>
                                <option value="year">This Year</option>
                                <option value="custom">Custom Range</option>
                            </select>
                        </label>
                        <label className="relative grid gap-1.5 text-xs font-medium text-slate-300">
                            Search reports
                            <Search className="pointer-events-none absolute left-3 top-9 size-4 text-slate-400" />
                            <input
                                value={reportSearch}
                                onChange={(event) => setReportSearch(event.target.value)}
                                placeholder="Find a report"
                                className="h-11 rounded-xl border border-white/15 bg-slate-800 pl-9 pr-3 text-sm text-white outline-none placeholder:text-slate-400 focus:border-indigo-300 focus:ring-4 focus:ring-indigo-400/20"
                            />
                        </label>
                        {dateRange.preset === 'custom' && (
                            <>
                                <label className="grid gap-1.5 text-xs font-medium text-slate-300">
                                    From
                                    <input type="date" value={dateRange.from} onChange={(event) => setDateRange({ ...dateRange, from: event.target.value, to: event.target.value > dateRange.to ? event.target.value : dateRange.to })} className="h-11 rounded-xl border border-white/15 bg-slate-800 px-3 text-sm text-white outline-none focus:border-indigo-300" />
                                </label>
                                <label className="grid gap-1.5 text-xs font-medium text-slate-300">
                                    To
                                    <input type="date" min={dateRange.from} value={dateRange.to} onChange={(event) => setDateRange({ ...dateRange, to: event.target.value })} className="h-11 rounded-xl border border-white/15 bg-slate-800 px-3 text-sm text-white outline-none focus:border-indigo-300" />
                                </label>
                            </>
                        )}
                        <div className="flex items-end gap-2 sm:col-span-2 xl:justify-end">
                            <button type="button" onClick={() => window.print()} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-semibold text-white transition hover:bg-white/10 sm:flex-none print:hidden">
                                <Printer className="size-4" /> Print / PDF
                            </button>
                            <button type="button" onClick={exportReport} disabled={!selectedReport || loading || exporting} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none print:hidden">
                                <ArrowDownToLine className="size-4" /> {exporting ? 'Preparing…' : 'Export Excel / CSV'}
                            </button>
                        </div>
                    </div>
                </div>
            </header>

            {analyticsError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{analyticsError}</p>}

            <section aria-labelledby="analytics-title" className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-2">
                    <div>
                        <h2 id="analytics-title" className="text-lg font-semibold text-slate-950">Analytics overview</h2>
                        <p className="mt-1 text-sm text-slate-500">Live figures from your institution&apos;s records · {dateRange.from} to {dateRange.to}</p>
                    </div>
                    {analytics && <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700"><Check className="size-3.5" /> Live database data</span>}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    <MetricCard label="Total Students" value={analytics?.metrics.total_students} loading={analyticsLoading} icon={GraduationCap} tone="bg-blue-50 text-blue-700" />
                    <MetricCard label="Total Teachers" value={analytics?.metrics.total_teachers} loading={analyticsLoading} icon={UsersRound} tone="bg-violet-50 text-violet-700" />
                    <MetricCard label="Average Attendance" value={analytics ? `${analytics.metrics.average_attendance}%` : undefined} loading={analyticsLoading} icon={CalendarCheck} tone="bg-emerald-50 text-emerald-700" />
                    <MetricCard label="Examination Performance" value={analytics ? `${analytics.metrics.examination_performance}%` : undefined} loading={analyticsLoading} icon={BookOpenCheck} tone="bg-indigo-50 text-indigo-700" />
                    {canViewFinance && (
                        <>
                            <MetricCard label="Total Fee Collection" value={analytics ? formatCurrency(analytics.metrics.fee_collection_total ?? 0, analytics.currency) : undefined} loading={analyticsLoading} icon={Receipt} tone="bg-amber-50 text-amber-700" />
                            <MetricCard label="Outstanding Fees" value={analytics ? formatCurrency(analytics.metrics.outstanding_fees ?? 0, analytics.currency) : undefined} loading={analyticsLoading} icon={ClipboardList} tone="bg-rose-50 text-rose-700" />
                        </>
                    )}
                </div>

                {analyticsLoading && !analytics ? (
                    <div className="grid gap-4 xl:grid-cols-2">
                        {[0, 1, 2, 3].map((item) => <div key={item} className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" />)}
                    </div>
                ) : analytics && (
                    <div className="grid gap-4 xl:grid-cols-2">
                        <ChartCard title="Student distribution by class" detail="Current student enrollment by class" empty={analytics.charts.student_distribution_by_class.length === 0}>
                            <BarChart data={analytics.charts.student_distribution_by_class} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}>
                                <CartesianGrid stroke="#e2e8f0" strokeDasharray="4 4" vertical={false} />
                                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                                <Tooltip />
                                <Bar dataKey="total" name="Students" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                            </BarChart>
                        </ChartCard>
                        <ChartCard title="Monthly student attendance trends" detail="Present and late records by month" empty={analytics.charts.monthly_attendance_trends.length === 0}>
                            <AreaChart data={analytics.charts.monthly_attendance_trends} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}>
                                <defs><linearGradient id="attendanceFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#10b981" stopOpacity={0.28} /><stop offset="95%" stopColor="#10b981" stopOpacity={0.02} /></linearGradient></defs>
                                <CartesianGrid stroke="#e2e8f0" strokeDasharray="4 4" vertical={false} />
                                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                                <Tooltip />
                                <Area type="monotone" dataKey="attendance_rate" name="Attendance" unit="%" stroke="#059669" strokeWidth={2.5} fill="url(#attendanceFill)" />
                            </AreaChart>
                        </ChartCard>
                        <ChartCard title="Examination performance by terminal" detail="Published average marks and pass rates" empty={analytics.charts.examination_performance_by_terminal.length === 0}>
                            <BarChart data={analytics.charts.examination_performance_by_terminal} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}>
                                <CartesianGrid stroke="#e2e8f0" strokeDasharray="4 4" vertical={false} />
                                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                                <Tooltip />
                                <Legend />
                                <Bar dataKey="average_percentage" name="Average marks" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                                <Bar dataKey="pass_rate" name="Pass rate" fill="#14b8a6" radius={[6, 6, 0, 0]} />
                            </BarChart>
                        </ChartCard>
                        <ChartCard title="Subject-wise marks performance" detail="Average published result by subject" empty={analytics.charts.subject_wise_performance.length === 0}>
                            <BarChart data={analytics.charts.subject_wise_performance} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                                <CartesianGrid stroke="#e2e8f0" strokeDasharray="4 4" horizontal={false} />
                                <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                                <YAxis dataKey="label" type="category" width={100} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                                <Tooltip />
                                <Bar dataKey="average_percentage" name="Average marks" fill="#7c3aed" radius={[0, 6, 6, 0]} />
                            </BarChart>
                        </ChartCard>
                        {canViewFinance && (
                            <>
                                <ChartCard title="Monthly fee collection trends" detail="Posted payments by month" empty={(analytics.charts.monthly_fee_collection_trends ?? []).length === 0}>
                                    <AreaChart data={analytics.charts.monthly_fee_collection_trends ?? []} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}>
                                        <defs><linearGradient id="feesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f59e0b" stopOpacity={0.26} /><stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} /></linearGradient></defs>
                                        <CartesianGrid stroke="#e2e8f0" strokeDasharray="4 4" vertical={false} />
                                        <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                                        <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                                        <Tooltip />
                                        <Area type="monotone" dataKey="amount" name="Collected" stroke="#d97706" strokeWidth={2.5} fill="url(#feesFill)" />
                                    </AreaChart>
                                </ChartCard>
                                <ChartCard title="Income vs Expenses" detail="Posted income compared with paid expenses" empty={(analytics.charts.income_vs_expenses ?? []).length === 0}>
                                    <LineChart data={analytics.charts.income_vs_expenses ?? []} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}>
                                        <CartesianGrid stroke="#e2e8f0" strokeDasharray="4 4" vertical={false} />
                                        <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                                        <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                                        <Tooltip />
                                        <Legend />
                                        <Line type="monotone" dataKey="income" name="Income" stroke="#059669" strokeWidth={2.5} dot={false} />
                                        <Line type="monotone" dataKey="expenses" name="Expenses" stroke="#e11d48" strokeWidth={2.5} dot={false} />
                                    </LineChart>
                                </ChartCard>
                            </>
                        )}
                    </div>
                )}
            </section>

            <section aria-labelledby="report-library-title" className="space-y-4">
                <div>
                    <h2 id="report-library-title" className="text-lg font-semibold text-slate-950">Report library</h2>
                    <p className="mt-1 text-sm text-slate-500">Choose a report to filter records, preview results, and export.</p>
                </div>
                {filteredCategories.length > 0 ? (
                    <div className="grid gap-4 xl:grid-cols-2 2xl:grid-cols-3">
                        {filteredCategories.map((category) => {
                            const Icon = category.icon;

                            return (
                                <section key={category.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-100 hover:shadow-md">
                                    <div className="flex items-start gap-3">
                                        <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${category.tone}`}><Icon className="size-5" /></span>
                                        <div>
                                            <h3 className="font-semibold text-slate-900">{category.title}</h3>
                                            <p className="mt-1 text-sm leading-5 text-slate-500">{category.description}</p>
                                        </div>
                                    </div>
                                    <div className="mt-4 grid gap-2">
                                        {category.reports.map((report) => {
                                            const active = selectedReport?.id === report.id;

                                            return (
                                                <button
                                                    key={report.id}
                                                    type="button"
                                                    aria-pressed={active}
                                                    onClick={() => selectReport(report)}
                                                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition ${active ? 'border-indigo-200 bg-indigo-50/70 text-indigo-950' : 'border-slate-100 bg-slate-50/60 text-slate-700 hover:border-slate-200 hover:bg-white'}`}
                                                >
                                                    <span>
                                                        <span className="block text-sm font-semibold">{report.title}</span>
                                                        <span className={`mt-0.5 block text-xs leading-5 ${active ? 'text-indigo-700/80' : 'text-slate-500'}`}>{report.description}</span>
                                                    </span>
                                                    {active && <Check className="size-4 shrink-0 text-indigo-700" />}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </section>
                            );
                        })}
                    </div>
                ) : (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">No reports match your search.</div>
                )}
            </section>

            {selectedReport && (
                <section aria-labelledby="report-builder-title" className="space-y-4">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-700">{selectedCategory?.title}</p>
                            <h2 id="report-builder-title" className="mt-1 text-xl font-semibold text-slate-950">{selectedReport.title}</h2>
                            <p className="mt-1 text-sm text-slate-500">Configure filters and generate a live preview for {dateRange.from} through {dateRange.to}.</p>
                        </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 print:hidden">
                            {selectedReport.dataKind === 'students' && (
                                <SearchInput label="Search student records" value={filters.search} onChange={(value) => updateFilters({ search: value })} placeholder="Name, admission or roll no." />
                            )}
                            {selectedReport.dataKind === 'teachers' && (
                                <SearchInput label="Search teachers" value={filters.search} onChange={(value) => updateFilters({ search: value })} placeholder="Name, code or department" />
                            )}
                            {selectedReport.dataKind === 'attendance' && (
                                <SearchInput label="Student filter" value={filters.search} onChange={(value) => updateFilters({ search: value })} placeholder="Name, admission or roll no." />
                            )}
                            {selectedReport.dataKind === 'marks' && (
                                <SearchInput label="Student / subject search" value={filters.search} onChange={(value) => updateFilters({ search: value })} placeholder="Student, subject or exam" />
                            )}
                            {['students', 'attendance', 'marks', 'finance'].includes(selectedReport.dataKind) && (
                                <SelectField label="Class filter" value={filters.schoolClassId} onChange={(value) => updateFilters({ schoolClassId: value, sectionId: '' })}>
                                    <option value="">All classes</option>
                                    {lookups.classes.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name}</option>)}
                                </SelectField>
                            )}
                            {['students', 'attendance', 'marks'].includes(selectedReport.dataKind) && (
                                <SelectField label="Section filter" value={filters.sectionId} onChange={(value) => updateFilters({ sectionId: value })}>
                                    <option value="">All sections</option>
                                    {sections.map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}
                                </SelectField>
                            )}
                            {selectedReport.dataKind === 'marks' && (
                                <>
                                    <SelectField label="Subject filter" value={filters.subjectId} onChange={(value) => updateFilters({ subjectId: value })}>
                                        <option value="">All subjects</option>
                                        {lookups.subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                                    </SelectField>
                                    <SelectField label="Examination terminal" value={filters.terminal} onChange={(value) => updateFilters({ terminal: value, examinationId: '' })}>
                                        <option value="">All terminals</option>
                                        {terminalOptions.map((terminal) => <option key={terminal} value={terminal}>{terminal}</option>)}
                                    </SelectField>
                                    <SelectField label="Examination" value={filters.examinationId} onChange={(value) => updateFilters({ examinationId: value })}>
                                        <option value="">All examinations</option>
                                        {lookups.examinations
                                            .filter((exam) => !filters.terminal || exam.exam_type === filters.terminal)
                                            .map((exam) => <option key={exam.id} value={exam.id}>{exam.name}</option>)}
                                    </SelectField>
                                </>
                            )}
                            {['students', 'teachers', 'attendance'].includes(selectedReport.dataKind) && (
                                <StatusFilter kind={selectedReport.dataKind} value={filters.status} onChange={(value) => updateFilters({ status: value })} />
                            )}
                            {selectedReport.dataKind === 'marks' && permissions.includes('marks.enter') && (
                                <SelectField label="Workflow status" value={filters.status} onChange={(value) => updateFilters({ status: value })}>
                                    <option value="">All statuses</option>
                                    {['draft', 'submitted', 'approved', 'published', 'locked'].map((status) => <option key={status} value={status}>{formatStatus(status)}</option>)}
                                </SelectField>
                            )}
                            {['students', 'teachers', 'attendance', 'marks'].includes(selectedReport.dataKind) && (
                                <>
                                    <SelectField label="Sort by" value={filters.sortBy} onChange={(value) => updateFilters({ sortBy: value })}>
                                        {sortOptions(selectedReport.dataKind).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                                    </SelectField>
                                    <SelectField label="Sort direction" value={filters.sortDirection} onChange={(value) => updateFilters({ sortDirection: value as 'asc' | 'desc' })}>
                                        <option value="asc">Ascending</option>
                                        <option value="desc">Descending</option>
                                    </SelectField>
                                </>
                            )}
                            {dateRange.preset === 'custom' && (
                                <div className="flex items-end text-xs text-slate-500">Date range is set above.</div>
                            )}
                        </div>
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 print:hidden">
                            <p className="text-xs text-slate-500">Dates: {dateRange.from} – {dateRange.to}. Only filters relevant to this report are shown.</p>
                            <button type="button" onClick={generateReport} disabled={loading} className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-700 px-5 text-sm font-semibold text-white transition hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-60">
                                <FileBarChart className="size-4" /> {loading ? 'Generating…' : 'Generate Report'}
                            </button>
                        </div>
                    </div>

                    {lookupError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{lookupError}</p>}
                    {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
                    {loading ? (
                        <div role="status" className="grid gap-3 sm:grid-cols-3">
                            {[0, 1, 2].map((item) => <div key={item} className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />)}
                            <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white sm:col-span-3" />
                        </div>
                    ) : reportData ? (
                        <ReportPreview
                            kind={selectedReport.dataKind as 'students' | 'teachers' | 'attendance' | 'marks'}
                            report={reportData}
                            onPageChange={changePage}
                        />
                    ) : financeData ? (
                        <FinancialPreview report={financeData} reportId={selectedReport.id} kind={selectedReport.dataKind as 'finance' | 'expenses'} />
                    ) : !error ? (
                        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
                            <FileBarChart className="mx-auto size-9 text-slate-300" />
                            <p className="mt-3 text-sm font-medium text-slate-700">No report data found</p>
                            <p className="mt-1 text-xs text-slate-500">Try another date range or adjust the filters.</p>
                        </div>
                    ) : null}
                </section>
            )}
        </div>
    );
}

function MetricCard({
    label,
    value,
    loading,
    icon: Icon,
    tone,
}: {
    label: string;
    value: string | number | undefined;
    loading: boolean;
    icon: typeof GraduationCap;
    tone: string;
}) {
    return (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:p-5">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="text-xs font-medium text-slate-500">{label}</p>
                    {loading && value === undefined
                        ? <div className="mt-3 h-8 w-24 animate-pulse rounded-lg bg-slate-100" />
                        : <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">{value ?? '—'}</p>}
                </div>
                <span className={`flex size-10 items-center justify-center rounded-xl ${tone}`}><Icon className="size-5" /></span>
            </div>
        </div>
    );
}

function ChartCard({ title, detail, empty = false, children }: { title: string; detail: string; empty?: boolean; children: React.ReactNode }) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div>
                <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
                <p className="mt-1 text-xs text-slate-500">{detail}</p>
            </div>
            <div className="mt-4 h-64">
                {empty ? (
                    <div className="flex h-full flex-col items-center justify-center text-center">
                        <ChartNoAxesCombined className="size-8 text-slate-300" />
                        <p className="mt-2 text-sm font-medium text-slate-700">No data for this period</p>
                        <p className="mt-1 text-xs text-slate-500">Charts will appear when records are available.</p>
                    </div>
                ) : (
                    <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>
                )}
            </div>
        </section>
    );
}

function SearchInput({
    label,
    value,
    onChange,
    placeholder,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
}) {
    return (
        <label className="grid gap-1.5 text-xs font-medium text-slate-600">
            {label}
            <span className="relative">
                <Search className="pointer-events-none absolute left-3 top-3 size-4 text-slate-400" />
                <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className={`${fieldClass} pl-9`} />
            </span>
        </label>
    );
}

function SelectField({
    label,
    value,
    onChange,
    children,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    children: React.ReactNode;
}) {
    return (
        <label className="grid gap-1.5 text-xs font-medium text-slate-600">
            {label}
            <span className="relative">
                <select value={value} onChange={(event) => onChange(event.target.value)} className={`${fieldClass} appearance-none pr-9`}>
                    {children}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-3 size-4 text-slate-400" />
            </span>
        </label>
    );
}

function StatusFilter({
    kind,
    value,
    onChange,
}: {
    kind: 'students' | 'teachers' | 'attendance';
    value: string;
    onChange: (value: string) => void;
}) {
    const statuses: Record<typeof kind, string[]> = {
        students: ['active', 'graduated', 'transferred', 'archived'],
        teachers: ['active', 'inactive'],
        attendance: ['present', 'absent', 'late', 'half_day', 'on_leave'],
    };

    return (
        <SelectField label="Status filter" value={value} onChange={onChange}>
            <option value="">All statuses</option>
            {statuses[kind].map((status) => <option key={status} value={status}>{formatStatus(status)}</option>)}
        </SelectField>
    );
}

function ReportPreview({
    kind,
    report,
    onPageChange,
}: {
    kind: 'students' | 'teachers' | 'attendance' | 'marks';
    report: ReportResponse;
    onPageChange: (page: number) => void;
}) {
    const statusCounts = kind === 'marks'
        ? report.summary.workflow_status_counts ?? {}
        : report.summary.status_counts ?? {};
    const columns = tableHeadings(kind);

    return (
        <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <SummaryCard label="Matching records" value={report.summary.total} />
                {Object.entries(statusCounts).slice(0, 3).map(([status, count]) => <SummaryCard key={status} label={formatStatus(status)} value={count} />)}
                {kind === 'attendance' && <SummaryCard label="Attendance rate" value={`${report.summary.attendance_rate ?? 0}%`} />}
            </div>
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
                    <div>
                        <h3 className="font-semibold text-slate-900">Report preview</h3>
                        <p className="mt-1 text-xs text-slate-500">{report.total.toLocaleString()} matching records · Page {report.current_page} of {Math.max(report.last_page, 1)}</p>
                    </div>
                    <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Live preview</span>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-sm">
                        <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            <tr>{columns.map((column) => <th key={column} className="px-4 py-3">{column}</th>)}</tr>
                        </thead>
                        <tbody>
                            {report.data.length > 0 ? report.data.map((row) => (
                                <tr key={row.id} className="border-t border-slate-100 transition hover:bg-slate-50/70">
                                    {recordCells(kind, row).map((cell, index) => <td key={`${row.id}-${index}`} className="whitespace-nowrap px-4 py-3 text-slate-700">{cell}</td>)}
                                </tr>
                            )) : (
                                <tr><td colSpan={columns.length} className="px-4 py-12 text-center text-sm text-slate-500">No records match these filters.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
                {report.last_page > 1 && (
                    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-500 print:hidden">
                        <span>Showing {report.data.length} of {report.total.toLocaleString()} records</span>
                        <div className="flex gap-2">
                            <button type="button" disabled={report.current_page <= 1} onClick={() => onPageChange(report.current_page - 1)} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40">Previous</button>
                            <button type="button" disabled={report.current_page >= report.last_page} onClick={() => onPageChange(report.current_page + 1)} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40">Next</button>
                        </div>
                    </div>
                )}
            </section>
        </div>
    );
}

function FinancialPreview({
    report,
    reportId,
    kind,
}: {
    report: FinanceReport;
    reportId: string;
    kind: 'finance' | 'expenses';
}) {
    const isOutstanding = reportId === 'outstanding-fees';
    const rows = kind === 'finance'
        ? isOutstanding
            ? [{ period: 'Outstanding balance', amount: report.summary?.outstanding_total ?? 0 }]
            : report.trend ?? []
        : report.categories ?? [];

    return (
        <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {kind === 'finance' ? (
                    <>
                        <SummaryCard label="Fee collection" value={formatCurrency(report.summary?.collection_total ?? 0, report.currency)} />
                        <SummaryCard label="Outstanding fees" value={formatCurrency(report.summary?.outstanding_total ?? 0, report.currency)} />
                        <SummaryCard label="Invoices issued" value={report.summary?.invoice_count ?? 0} />
                        <SummaryCard label="Outstanding invoices" value={report.outstanding_count ?? 0} />
                    </>
                ) : (
                    <>
                        <SummaryCard label="Paid expenses" value={formatCurrency(report.paid_total ?? 0, report.currency)} />
                        <SummaryCard label="Posted income" value={formatCurrency(report.income_total ?? 0, report.currency)} />
                        <SummaryCard label="Net" value={formatCurrency(report.net ?? 0, report.currency)} />
                        <SummaryCard label="Pending expenses" value={formatCurrency(report.pending_total ?? 0, report.currency)} />
                    </>
                )}
            </div>
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 px-5 py-4">
                    <h3 className="font-semibold text-slate-900">Report preview</h3>
                    <p className="mt-1 text-xs text-slate-500">{report.from} to {report.to} · {isOutstanding ? 'Outstanding balances' : 'Actual posted financial records'}</p>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[420px] text-left text-sm">
                        <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            <tr><th className="px-5 py-3">{kind === 'finance' ? 'Period' : 'Category'}</th><th className="px-5 py-3 text-right">{kind === 'finance' ? 'Collection' : 'Amount'}</th></tr>
                        </thead>
                        <tbody>
                            {rows.length > 0 ? rows.map((row, index) => (
                                <tr key={'period' in row ? row.period : `${row.name}-${index}`} className="border-t border-slate-100">
                                    <td className="px-5 py-3 text-slate-700">{'period' in row ? row.period : row.name}</td>
                                    <td className="px-5 py-3 text-right font-medium text-slate-900">{formatCurrency('amount' in row ? row.amount : row.amount, report.currency)}</td>
                                </tr>
                            )) : (
                                <tr><td colSpan={2} className="px-5 py-12 text-center text-sm text-slate-500">No financial records match this period.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    );
}

function SummaryCard({ label, value }: { label: string; value: string | number }) {
    return (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
            <p className="mt-2 break-words text-xl font-semibold tracking-tight text-slate-900">{value}</p>
        </div>
    );
}

function tableHeadings(kind: 'students' | 'teachers' | 'attendance' | 'marks'): string[] {
    if (kind === 'students') return ['Admission no.', 'Roll no.', 'Student', 'Class', 'Section', 'Admitted', 'Status'];
    if (kind === 'teachers') return ['Employee code', 'Teacher', 'Email', 'Phone', 'Department', 'Status'];
    if (kind === 'attendance') return ['Date', 'Admission no.', 'Roll no.', 'Student', 'Class', 'Section', 'Status'];

    return ['Terminal', 'Exam', 'Class', 'Section', 'Roll no.', 'Student', 'Subject', 'Obtained', 'Full marks', 'Pass marks', '%', 'Grade', 'Result'];
}

function recordCells(kind: 'students' | 'teachers' | 'attendance' | 'marks', row: ReportRecord): string[] {
    if (kind === 'students') {
        return [
            row.admission_number ?? '—',
            row.roll_number ?? '—',
            `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim() || '—',
            row.school_class?.name ?? '—',
            row.section?.name ?? '—',
            dateLabel(row.admission_date),
            formatStatus(row.status ?? ''),
        ];
    }
    if (kind === 'teachers') {
        return [
            row.employee_code ?? '—',
            `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim() || '—',
            row.email ?? '—',
            row.phone ?? '—',
            row.department ?? '—',
            formatStatus(row.status ?? ''),
        ];
    }
    if (kind === 'attendance') {
        return [
            dateLabel(row.attended_on),
            row.student?.admission_number ?? '—',
            row.student?.roll_number ?? '—',
            `${row.student?.first_name ?? ''} ${row.student?.last_name ?? ''}`.trim() || '—',
            row.student?.school_class?.name ?? '—',
            row.student?.section?.name ?? '—',
            formatStatus(row.status ?? ''),
        ];
    }

    return [
        row.examination?.exam_type ?? '—',
        row.examination?.name ?? '—',
        row.student?.school_class?.name ?? '—',
        row.student?.section?.name ?? '—',
        row.student?.roll_number ?? '—',
        row.student?.name ?? '—',
        row.subject?.name ?? '—',
        String(row.obtained_marks ?? 0),
        String(row.full_marks ?? 0),
        String(row.pass_marks ?? 0),
        `${row.percentage ?? 0}%`,
        row.grade ?? '—',
        row.result ?? '—',
    ];
}

function sortOptions(kind: ReportDataKind): Array<{ value: string; label: string }> {
    if (kind === 'students') {
        return [
            { value: 'admission_number', label: 'Admission number' },
            { value: 'roll_number', label: 'Roll number' },
            { value: 'first_name', label: 'Student name' },
            { value: 'admission_date', label: 'Admission date' },
            { value: 'status', label: 'Status' },
        ];
    }
    if (kind === 'teachers') {
        return [
            { value: 'first_name', label: 'Teacher name' },
            { value: 'employee_code', label: 'Employee code' },
            { value: 'department', label: 'Department' },
            { value: 'status', label: 'Status' },
            { value: 'created_at', label: 'Added date' },
        ];
    }
    if (kind === 'attendance') {
        return [
            { value: 'attended_on', label: 'Attendance date' },
            { value: 'status', label: 'Status' },
            { value: 'created_at', label: 'Created date' },
        ];
    }

    return [
        { value: 'examination_id', label: 'Examination' },
        { value: 'student_id', label: 'Student' },
        { value: 'subject_id', label: 'Subject' },
        { value: 'theory_marks', label: 'Obtained marks' },
        { value: 'workflow_status', label: 'Workflow status' },
        { value: 'created_at', label: 'Date entered' },
    ];
}

function defaultSortBy(kind: ReportDataKind): string {
    if (kind === 'students') return 'admission_number';
    if (kind === 'teachers') return 'first_name';
    if (kind === 'attendance') return 'attended_on';
    if (kind === 'marks') return 'examination_id';

    return 'created_at';
}

function reportParams(kind: ReportDataKind, filters: ReportFilters, range: DateRange, includePage = true): URLSearchParams {
    const params = new URLSearchParams();
    params.set('from', range.from);
    params.set('to', range.to);
    if (filters.search) params.set('search', filters.search);
    if (filters.schoolClassId && ['students', 'attendance', 'marks', 'finance'].includes(kind)) params.set('school_class_id', filters.schoolClassId);
    if (filters.sectionId && ['students', 'attendance', 'marks'].includes(kind)) params.set('section_id', filters.sectionId);
    if (filters.subjectId && kind === 'marks') params.set('subject_id', filters.subjectId);
    if (filters.terminal && kind === 'marks') params.set('terminal', filters.terminal);
    if (filters.examinationId && kind === 'marks') params.set('examination_id', filters.examinationId);
    if (filters.status && ['students', 'teachers', 'attendance', 'marks'].includes(kind)) params.set('status', filters.status);
    if (['students', 'teachers', 'attendance', 'marks'].includes(kind)) {
        params.set('sort_by', filters.sortBy);
        params.set('sort_direction', filters.sortDirection);
        params.set('per_page', '20');
        if (includePage) params.set('page', String(filters.page));
    }

    return params;
}

function dateRangeFor(preset: Exclude<DatePreset, 'custom'>): DateRange {
    const end = new Date();
    let start = new Date(end);

    if (preset === 'today') {
        start = new Date(end);
    } else if (preset === 'week') {
        const weekday = (end.getDay() + 6) % 7;
        start.setDate(end.getDate() - weekday);
    } else if (preset === 'month') {
        start = new Date(end.getFullYear(), end.getMonth(), 1);
    } else {
        start = new Date(end.getFullYear(), 0, 1);
    }

    return { preset, from: localDate(start), to: localDate(end) };
}

function localDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
}

function formatCurrency(value: number, currency = 'NPR'): string {
    return `${currency} ${value.toLocaleString()}`;
}

function dateLabel(value: string | null | undefined): string {
    return value?.split('T')[0] ?? '—';
}

function formatStatus(value: string): string {
    return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}
