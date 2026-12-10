import { useEffect, useState } from 'react';
import {
    Activity,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    Clock3,
    Download,
    History,
    Search,
    UserCheck,
    UserX,
    Users,
    X,
} from 'lucide-react';
import { api, getErrorMessage } from './api';

interface ActivityStaff {
    id: number;
    name: string;
    email: string;
    role: string | null;
    roles: string[];
    department: { id: number; name: string } | null;
    staff: { id: number; employee_id: string } | null;
    photo_url: string | null;
    is_active: boolean;
    is_online: boolean;
    last_login_at: string | null;
    last_active_at: string | null;
    current_page: string | null;
    current_module: string | null;
}

interface ActivityEntry {
    id: number;
    action: string;
    subject_type: string | null;
    subject_id: number | null;
    department: string | null;
    details: Record<string, unknown>;
    created_at: string;
}

interface Paginated<T> {
    data: T[];
    current_page: number;
    last_page: number;
    total: number;
}

interface StaffActivityPayload extends Paginated<ActivityStaff> {
    summary: {
        total_staff: number;
        online_staff: number;
        offline_staff: number;
        active_today: number;
        recent_logins: Array<{
            user_id: number;
            name: string;
            role: string | null;
            department: string | null;
            logged_in_at: string;
        }>;
    };
    options: {
        roles: string[];
        departments: Array<{ id: number; name: string }>;
    };
}

const fieldClass = 'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15';

function displayDate(value: string | null): string {
    if (!value) {
        return '—';
    }

    return new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
    }).format(new Date(value));
}

function formatRole(role: string | null): string {
    return role ? role.replaceAll('-', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : 'Unassigned';
}

function formatAction(action: string): string {
    return action.replaceAll('.', ' ').replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function StaffActivityPage() {
    const [payload, setPayload] = useState<StaffActivityPayload | null>(null);
    const [filters, setFilters] = useState({
        search: '',
        role: '',
        department_id: '',
        status: '',
        date_from: '',
        date_to: '',
    });
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [page, setPage] = useState(1);
    const [refreshVersion, setRefreshVersion] = useState(0);
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selected, setSelected] = useState<ActivityStaff | null>(null);
    const [history, setHistory] = useState<Paginated<ActivityEntry> | null>(null);
    const [historyPage, setHistoryPage] = useState(1);
    const [historyDate, setHistoryDate] = useState('');
    const [historyLoading, setHistoryLoading] = useState(false);

    useEffect(() => {
        const timer = window.setTimeout(() => setDebouncedSearch(filters.search), 250);
        return () => window.clearTimeout(timer);
    }, [filters.search]);

    useEffect(() => {
        const timer = window.setInterval(() => {
            if (document.visibilityState === 'visible') {
                setRefreshVersion((version) => version + 1);
            }
        }, 45_000);

        return () => window.clearInterval(timer);
    }, []);

    useEffect(() => {
        setPage(1);
    }, [debouncedSearch, filters.role, filters.department_id, filters.status, filters.date_from, filters.date_to]);

    useEffect(() => {
        const controller = new AbortController();
        const params = {
            ...filters,
            search: debouncedSearch,
            page,
            per_page: 20,
        };

        api.get<StaffActivityPayload>('/api/institution/staff-activity', { params, signal: controller.signal })
            .then(({ data }) => {
                setPayload(data);
                setError(null);
            })
            .catch((reason: unknown) => {
                if (!controller.signal.aborted) {
                    setError(getErrorMessage(reason, 'Unable to load staff activity.'));
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            });

        return () => controller.abort();
    }, [debouncedSearch, filters.role, filters.department_id, filters.status, filters.date_from, filters.date_to, page, refreshVersion]);

    useEffect(() => {
        if (selected === null) {
            setHistory(null);
            return;
        }

        const controller = new AbortController();
        setHistoryLoading(true);
        api.get<Paginated<ActivityEntry>>(`/api/institution/staff-activity/${selected.id}/timeline`, {
            params: {
                page: historyPage,
                per_page: 20,
                ...(historyDate ? { date: historyDate } : {}),
            },
            signal: controller.signal,
        })
            .then(({ data }) => {
                setHistory(data);
                setError(null);
            })
            .catch((reason: unknown) => {
                if (!controller.signal.aborted) {
                    setError(getErrorMessage(reason, 'Unable to load this staff member’s activity history.'));
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setHistoryLoading(false);
                }
            });

        return () => controller.abort();
    }, [selected, historyPage, historyDate]);

    async function exportActivity() {
        setExporting(true);
        try {
            const { data } = await api.get<Blob>('/api/institution/staff-activity/export', {
                params: {
                    ...filters,
                    search: debouncedSearch,
                },
                responseType: 'blob',
            });
            const url = URL.createObjectURL(data);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'staff-activity.csv';
            link.click();
            URL.revokeObjectURL(url);
            setError(null);
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to export staff activity.'));
        } finally {
            setExporting(false);
        }
    }

    const summary = payload?.summary;

    return (
        <main className="space-y-5">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="mb-1 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">
                        <Activity className="size-4" aria-hidden="true" />
                        Campus operations
                    </p>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Staff activity</h1>
                    <p className="mt-1 text-sm text-slate-500">See staff presence, sign-ins, and a tenant-scoped activity history.</p>
                </div>
                <button
                    type="button"
                    onClick={exportActivity}
                    disabled={exporting || loading}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    <Download className="size-4" aria-hidden="true" />
                    {exporting ? 'Preparing export…' : 'Export CSV'}
                </button>
            </header>

            {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

            <section aria-label="Staff activity summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <SummaryCard icon={Users} label="Total Staff" value={summary?.total_staff} tone="blue" />
                <SummaryCard icon={UserCheck} label="Online Staff" value={summary?.online_staff} tone="green" />
                <SummaryCard icon={UserX} label="Offline Staff" value={summary?.offline_staff} tone="slate" />
                <SummaryCard icon={Clock3} label="Active Today" value={summary?.active_today} tone="amber" />
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h2 className="font-semibold text-slate-900">Staff accounts</h2>
                        <p className="mt-1 text-xs text-slate-500">Presence expires after two minutes without a heartbeat.</p>
                    </div>
                    <div className="grid w-full gap-2 sm:grid-cols-2 xl:w-auto xl:grid-cols-6">
                        <label className="relative sm:col-span-2 xl:col-span-2">
                            <span className="sr-only">Search staff</span>
                            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                            <input
                                value={filters.search}
                                onChange={(event) => setFilters({ ...filters, search: event.target.value })}
                                placeholder="Search name or email"
                                className={`${fieldClass} pl-9`}
                            />
                        </label>
                        <label>
                            <span className="sr-only">Filter by role</span>
                            <select value={filters.role} onChange={(event) => setFilters({ ...filters, role: event.target.value })} className={fieldClass}>
                                <option value="">All roles</option>
                                {payload?.options.roles.map((role) => <option key={role} value={role}>{formatRole(role)}</option>)}
                            </select>
                        </label>
                        <label>
                            <span className="sr-only">Filter by department</span>
                            <select value={filters.department_id} onChange={(event) => setFilters({ ...filters, department_id: event.target.value })} className={fieldClass}>
                                <option value="">All departments</option>
                                {payload?.options.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
                            </select>
                        </label>
                        <label>
                            <span className="sr-only">Filter by online status</span>
                            <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })} className={fieldClass}>
                                <option value="">Any status</option>
                                <option value="online">Online</option>
                                <option value="offline">Offline</option>
                            </select>
                        </label>
                        <div className="grid grid-cols-2 gap-2 sm:col-span-2 xl:col-span-2">
                            <label>
                                <span className="sr-only">Activity from date</span>
                                <input type="date" aria-label="Activity from date" value={filters.date_from} onChange={(event) => setFilters({ ...filters, date_from: event.target.value })} className={fieldClass} />
                            </label>
                            <label>
                                <span className="sr-only">Activity to date</span>
                                <input type="date" aria-label="Activity to date" value={filters.date_to} onChange={(event) => setFilters({ ...filters, date_to: event.target.value })} className={fieldClass} />
                            </label>
                        </div>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full min-w-[980px] text-left text-sm">
                        <thead className="border-y border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                            <tr>
                                {['Staff member', 'Role / department', 'Status', 'Last login', 'Last active', 'Current page', ''].map((heading, index) => (
                                    <th key={`${heading}-${index}`} className="px-3 py-3 font-semibold">{heading}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {loading && <tr><td colSpan={7} className="px-3 py-10 text-center text-slate-500">Loading staff activity…</td></tr>}
                            {!loading && payload?.data.map((member) => (
                                <tr key={member.id} className="align-top hover:bg-slate-50/70">
                                    <td className="px-3 py-3">
                                        <div className="flex items-center gap-3">
                                            {member.photo_url ? (
                                                <img src={member.photo_url} alt="" className="size-10 rounded-full object-cover" />
                                            ) : (
                                                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-blue-50 text-sm font-semibold text-blue-700">
                                                    {member.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
                                                </span>
                                            )}
                                            <div className="min-w-0">
                                                <p className="truncate font-semibold text-slate-900">{member.name}</p>
                                                <p className="truncate text-xs text-slate-500">{member.email}</p>
                                                {member.staff && <p className="mt-0.5 text-[11px] text-slate-400">{member.staff.employee_id}</p>}
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-3 py-3">
                                        <p className="font-medium text-slate-800">{formatRole(member.role)}</p>
                                        <p className="mt-1 text-xs text-slate-500">{member.department?.name ?? 'No department assigned'}</p>
                                    </td>
                                    <td className="px-3 py-3">
                                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${member.is_online ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                                            <span className={`size-1.5 rounded-full ${member.is_online ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                                            {member.is_online ? 'Online' : member.is_active ? 'Offline' : 'Account disabled'}
                                        </span>
                                    </td>
                                    <td className="px-3 py-3 text-xs text-slate-600">{displayDate(member.last_login_at)}</td>
                                    <td className="px-3 py-3 text-xs text-slate-600">{displayDate(member.last_active_at)}</td>
                                    <td className="px-3 py-3">
                                        {member.is_online ? (
                                            <div>
                                                <p className="font-medium text-slate-700">{member.current_module ?? 'Workspace'}</p>
                                                <p className="mt-1 text-xs text-slate-500">{member.current_page ?? '—'}</p>
                                            </div>
                                        ) : <span className="text-slate-400">—</span>}
                                    </td>
                                    <td className="px-3 py-3">
                                        <button
                                            type="button"
                                            onClick={() => { setSelected(member); setHistoryPage(1); setHistoryDate(''); }}
                                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-white"
                                        >
                                            <History className="size-3.5" aria-hidden="true" />
                                            History
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {!loading && payload?.data.length === 0 && (
                                <tr><td colSpan={7} className="px-3 py-10 text-center text-slate-500">No staff accounts match these filters.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>

                <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-slate-500">
                        {payload ? `Page ${payload.current_page} of ${payload.last_page} · ${payload.total} accounts` : ' '}
                    </p>
                    <div className="flex items-center justify-end gap-2">
                        <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || loading} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 disabled:opacity-40">
                            <ChevronLeft className="size-4" aria-hidden="true" /> Previous
                        </button>
                        <button type="button" onClick={() => setPage((current) => Math.min(payload?.last_page ?? current, current + 1))} disabled={page >= (payload?.last_page ?? 1) || loading} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 disabled:opacity-40">
                            Next <ChevronRight className="size-4" aria-hidden="true" />
                        </button>
                    </div>
                </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="mb-3 flex items-center gap-2">
                    <Clock3 className="size-4 text-blue-700" aria-hidden="true" />
                    <h2 className="font-semibold text-slate-900">Recent logins</h2>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                    {summary?.recent_logins.map((login, index) => (
                        <div key={`${login.user_id}-${login.logged_in_at}-${index}`} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                            <p className="truncate text-sm font-semibold text-slate-800">{login.name}</p>
                            <p className="mt-1 truncate text-xs text-slate-500">{formatRole(login.role)}{login.department ? ` · ${login.department}` : ''}</p>
                            <p className="mt-2 text-[11px] text-slate-400">{displayDate(login.logged_in_at)}</p>
                        </div>
                    ))}
                    {summary?.recent_logins.length === 0 && <p className="text-sm text-slate-500">No sign-ins have been recorded yet.</p>}
                </div>
            </section>

            {selected && (
                <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40" role="presentation" onMouseDown={(event) => {
                    if (event.target === event.currentTarget) {
                        setSelected(null);
                    }
                }}>
                    <section role="dialog" aria-modal="true" aria-labelledby="staff-history-title" className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
                        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">Activity timeline</p>
                                <h2 id="staff-history-title" className="mt-1 text-lg font-semibold text-slate-900">{selected.name}</h2>
                                <p className="mt-1 text-xs text-slate-500">{formatRole(selected.role)} · {selected.department?.name ?? 'No department'}</p>
                            </div>
                            <button type="button" aria-label="Close activity history" onClick={() => setSelected(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                                <X className="size-5" aria-hidden="true" />
                            </button>
                        </header>
                        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3">
                            <CalendarDays className="size-4 text-slate-400" aria-hidden="true" />
                            <label className="flex-1">
                                <span className="sr-only">Filter activity by date</span>
                                <input type="date" value={historyDate} onChange={(event) => { setHistoryDate(event.target.value); setHistoryPage(1); }} className={fieldClass} />
                            </label>
                            {historyDate && <button type="button" onClick={() => setHistoryDate('')} className="text-xs font-semibold text-blue-700 hover:underline">Clear</button>}
                        </div>
                        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                            {historyLoading && <p className="py-8 text-center text-sm text-slate-500">Loading activity history…</p>}
                            {!historyLoading && history?.data.length === 0 && <p className="py-8 text-center text-sm text-slate-500">No activity recorded for this date.</p>}
                            <ol className="space-y-4">
                                {!historyLoading && history?.data.map((entry) => (
                                    <li key={entry.id} className="relative border-l border-slate-200 pb-1 pl-5 last:border-transparent">
                                        <span className="absolute -left-[5px] top-1 size-2.5 rounded-full border-2 border-white bg-blue-600 ring-1 ring-blue-100" />
                                        <p className="text-sm font-semibold text-slate-800">{formatAction(entry.action)}</p>
                                        <p className="mt-1 text-xs leading-5 text-slate-500">
                                            {entry.subject_type ? `${entry.subject_type}${entry.subject_id ? ` #${entry.subject_id}` : ''}` : 'Workspace activity'}
                                            {entry.department ? ` · ${entry.department}` : ''}
                                        </p>
                                        {Array.isArray(entry.details.fields) && entry.details.fields.length > 0 && (
                                            <p className="mt-1 text-xs text-slate-500">Fields: {entry.details.fields.join(', ')}</p>
                                        )}
                                        <time className="mt-2 block text-[11px] text-slate-400">{displayDate(entry.created_at)}</time>
                                    </li>
                                ))}
                            </ol>
                        </div>
                        <footer className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
                            <p className="text-xs text-slate-500">{history ? `${history.total} activity records` : ' '}</p>
                            <div className="flex gap-2">
                                <button type="button" onClick={() => setHistoryPage((current) => Math.max(1, current - 1))} disabled={historyPage <= 1 || historyLoading} className="rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:opacity-40">Previous</button>
                                <button type="button" onClick={() => setHistoryPage((current) => Math.min(history?.last_page ?? current, current + 1))} disabled={historyPage >= (history?.last_page ?? 1) || historyLoading} className="rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:opacity-40">Next</button>
                            </div>
                        </footer>
                    </section>
                </div>
            )}
        </main>
    );
}

function SummaryCard({ icon: Icon, label, value, tone }: {
    icon: typeof Users;
    label: string;
    value?: number;
    tone: 'blue' | 'green' | 'slate' | 'amber';
}) {
    const tones = {
        blue: 'bg-blue-50 text-blue-700',
        green: 'bg-emerald-50 text-emerald-700',
        slate: 'bg-slate-100 text-slate-700',
        amber: 'bg-amber-50 text-amber-700',
    };

    return (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="text-sm text-slate-500">{label}</p>
                    <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{value ?? '—'}</p>
                </div>
                <span className={`grid size-10 place-items-center rounded-xl ${tones[tone]}`}>
                    <Icon className="size-5" aria-hidden="true" />
                </span>
            </div>
        </div>
    );
}
