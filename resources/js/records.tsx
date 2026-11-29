import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, getErrorMessage } from './api';
import { NotePage } from './sidebar';

export function RecordPage({ title, detail, url }: { title: string; detail: string; url: string }) {
    const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        api.get<{ data: Array<Record<string, unknown>> }>(url)
            .then(({ data }) => setRows(data.data))
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load this list.')));
    }, [url]);

    return (
        <NotePage title={title} detail={detail}>
            {error && <p className="mt-4 text-sm text-rose-700">{error}</p>}
            <ul className="mt-5 divide-y divide-slate-100">
                {rows.map((row, index) => (
                    <li key={String(row.id ?? index)} className="py-3 text-sm text-slate-700">
                        {summarize(row)}
                    </li>
                ))}
                {rows.length === 0 && !error && <li className="py-3 text-sm text-slate-500">No records yet.</li>}
            </ul>
        </NotePage>
    );
}

interface InstitutionModuleRecord {
    id: number;
    module: string;
    enabled: boolean;
    institution: { id: number; name: string } | null;
}

const availableModules = ['students', 'teachers', 'academics', 'attendance', 'examinations', 'finance', 'notices'];

export function ModuleManagementPage() {
    const [rows, setRows] = useState<InstitutionModuleRecord[]>([]);
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState<'all' | 'enabled' | 'disabled'>('all');
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [editingRow, setEditingRow] = useState<InstitutionModuleRecord | null>(null);
    const [editForm, setEditForm] = useState({ module: '', enabled: true });
    const [savingRowId, setSavingRowId] = useState<number | null>(null);

    useEffect(() => {
        api.get<{ data: InstitutionModuleRecord[] }>('/api/admin/modules')
            .then(({ data }) => setRows(data.data))
            .catch((reason: unknown) => setLoadError(getErrorMessage(reason, 'Unable to load module assignments.')))
            .finally(() => setLoading(false));
    }, []);

    const saveModule = async (row: InstitutionModuleRecord, module: string, enabled: boolean) => {
        setActionError(null);
        setSavingRowId(row.id);

        try {
            const { data } = await api.patch<{ data: InstitutionModuleRecord }>(`/api/admin/modules/${row.id}`, { module, enabled });
            setRows((currentRows) => currentRows.map((currentRow) => currentRow.id === row.id ? data.data : currentRow));
            setEditingRow(null);
        } catch (reason: unknown) {
            setActionError(getErrorMessage(reason, 'Unable to update this module assignment.'));
        } finally {
            setSavingRowId(null);
        }
    };

    const filteredRows = rows.filter((row) => {
        const matchesSearch = `${row.institution?.name ?? ''} ${row.module}`.toLowerCase().includes(search.toLowerCase());
        const matchesStatus = status === 'all' || (status === 'enabled' ? row.enabled : !row.enabled);

        return matchesSearch && matchesStatus;
    });
    const enabledCount = rows.filter((row) => row.enabled).length;
    const institutionCount = new Set(rows.map((row) => row.institution?.id).filter((id): id is number => id !== undefined)).size;

    return (
        <NotePage title="Module management" detail="Review which product modules are enabled for each institution.">
            {loadError && <p role="alert" className="mt-5 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{loadError}</p>}
            {!loadError && (
                <>
                    {actionError && !editingRow && <p role="alert" className="mt-5 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{actionError}</p>}
                    <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        {[
                            ['Institutions', institutionCount],
                            ['Module assignments', rows.length],
                            ['Enabled', enabledCount],
                            ['Disabled', rows.length - enabledCount],
                        ].map(([label, value]) => (
                            <div key={label} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                                <p className="text-sm text-slate-500">{label}</p>
                                <p className="mt-1 text-2xl font-semibold text-slate-900">{loading ? '—' : value}</p>
                            </div>
                        ))}
                    </div>
                    <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
                        <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <h2 className="font-semibold text-slate-900">Institution modules</h2>
                                <p className="mt-1 text-sm text-slate-500">Edit an assignment or enable and disable modules directly from this list.</p>
                            </div>
                            <div className="flex flex-col gap-2 sm:flex-row">
                                <input
                                    aria-label="Search institution modules"
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                    placeholder="Search institution or module"
                                    className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                                />
                                <select
                                    aria-label="Filter modules by status"
                                    value={status}
                                    onChange={(event) => setStatus(event.target.value as 'all' | 'enabled' | 'disabled')}
                                    className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                                >
                                    <option value="all">All statuses</option>
                                    <option value="enabled">Enabled</option>
                                    <option value="disabled">Disabled</option>
                                </select>
                            </div>
                        </div>
                        {loading ? (
                            <p className="py-10 text-center text-sm text-slate-500">Loading module assignments…</p>
                        ) : filteredRows.length === 0 ? (
                            <p className="py-10 text-center text-sm text-slate-500">
                                {rows.length === 0 ? 'No module assignments found.' : 'No modules match these filters.'}
                            </p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="text-slate-500">
                                        <tr>
                                            <th className="px-4 py-3 font-medium">Institution</th>
                                            <th className="px-4 py-3 font-medium">Module</th>
                                            <th className="px-4 py-3 font-medium">Status</th>
                                            <th className="px-4 py-3 font-medium">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredRows.map((row) => (
                                            <tr key={row.id} className="border-t border-slate-100">
                                                <td className="px-4 py-3 font-medium text-slate-800">{row.institution?.name ?? 'Unknown institution'}</td>
                                                <td className="px-4 py-3 capitalize text-slate-600">{row.module.replaceAll('-', ' ').replaceAll('_', ' ')}</td>
                                                <td className="px-4 py-3">
                                                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${row.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                                                        {row.enabled ? 'Enabled' : 'Disabled'}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="flex items-center gap-3">
                                                        <button
                                                            type="button"
                                                            disabled={savingRowId !== null}
                                                            onClick={() => {
                                                                setEditingRow(row);
                                                                setEditForm({ module: row.module, enabled: row.enabled });
                                                                setActionError(null);
                                                            }}
                                                            className="font-medium text-blue-700 hover:text-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
                                                        >
                                                            Edit
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={savingRowId !== null}
                                                            onClick={() => void saveModule(row, row.module, !row.enabled)}
                                                            className="font-medium text-slate-700 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                                                        >
                                                            {savingRowId === row.id ? 'Saving…' : row.enabled ? 'Disable' : 'Enable'}
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                    {editingRow && (
                        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onClick={() => savingRowId === null && setEditingRow(null)}>
                            <section
                                role="dialog"
                                aria-modal="true"
                                aria-labelledby="edit-module-title"
                                className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
                                onClick={(event) => event.stopPropagation()}
                            >
                                <h2 id="edit-module-title" className="text-lg font-semibold text-slate-900">Edit module assignment</h2>
                                <p className="mt-1 text-sm text-slate-500">{editingRow.institution?.name ?? 'Unknown institution'}</p>
                                {actionError && <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{actionError}</p>}
                                <label className="mt-5 block text-sm font-medium text-slate-700" htmlFor="edit-module-name">Module</label>
                                <select
                                    id="edit-module-name"
                                    value={editForm.module}
                                    onChange={(event) => setEditForm((current) => ({ ...current, module: event.target.value }))}
                                    className="mt-2 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                                >
                                    {availableModules.map((module) => (
                                        <option key={module} value={module}>{module.replaceAll('-', ' ').replaceAll('_', ' ')}</option>
                                    ))}
                                </select>
                                <label className="mt-4 flex items-center gap-2 text-sm text-slate-700">
                                    <input
                                        type="checkbox"
                                        checked={editForm.enabled}
                                        onChange={(event) => setEditForm((current) => ({ ...current, enabled: event.target.checked }))}
                                        className="size-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
                                    />
                                    Module enabled
                                </label>
                                <div className="mt-6 flex justify-end gap-3">
                                    <button
                                        type="button"
                                        disabled={savingRowId !== null}
                                        onClick={() => setEditingRow(null)}
                                        className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-700 disabled:opacity-50"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        disabled={savingRowId !== null}
                                        onClick={() => void saveModule(editingRow, editForm.module, editForm.enabled)}
                                        className="h-10 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        {savingRowId === editingRow.id ? 'Saving…' : 'Save changes'}
                                    </button>
                                </div>
                            </section>
                        </div>
                    )}
                </>
            )}
        </NotePage>
    );
}

export function SupportCenterPage() {
    const resources = [
        { title: 'Institution users', detail: 'Review user accounts across institutions.', to: '/admin/users' },
        { title: 'Module assignments', detail: 'Check enabled modules for each institution.', to: '/admin/modules' },
        { title: 'Subscriptions', detail: 'Review institution plans and subscription status.', to: '/admin/subscriptions' },
        { title: 'Activity logs', detail: 'Inspect recent platform and institution activity.', to: '/admin/activity-logs' },
    ];

    return (
        <NotePage title="Support & requests" detail="Guidance for preparing support requests and quick access to platform troubleshooting tools.">
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <h2 className="font-semibold text-amber-950">Ticketing is not configured</h2>
                <p className="mt-1 text-sm leading-6 text-amber-900">
                    This workspace does not have a support inbox or request-submission form. Contact your organization’s designated IT support channel to raise an issue; this page does not create or track tickets.
                </p>
            </div>

            <div className="mt-5 grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
                <section className="rounded-xl border border-slate-200 p-5">
                    <h2 className="font-semibold text-slate-900">What to include in a request</h2>
                    <ul className="mt-3 space-y-3 text-sm leading-6 text-slate-600">
                        <li><span className="font-medium text-slate-800">Institution and account:</span> identify the affected institution and user role.</li>
                        <li><span className="font-medium text-slate-800">Issue details:</span> describe what you expected, what happened, and the steps to reproduce it.</li>
                        <li><span className="font-medium text-slate-800">Timing and evidence:</span> include when it occurred and any visible error or reference ID.</li>
                    </ul>
                    <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                        Never include passwords, authentication codes, or unnecessary student, staff, or financial information in a support request.
                    </p>
                </section>

                <section className="rounded-xl border border-slate-200 p-5">
                    <h2 className="font-semibold text-slate-900">Admin troubleshooting</h2>
                    <p className="mt-1 text-sm leading-6 text-slate-500">Open the relevant workspace area to check current configuration or recent activity.</p>
                    <div className="mt-3 divide-y divide-slate-100">
                        {resources.map((resource) => (
                            <Link key={resource.to} to={resource.to} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                                <span>
                                    <span className="block text-sm font-medium text-slate-800">{resource.title}</span>
                                    <span className="mt-0.5 block text-xs text-slate-500">{resource.detail}</span>
                                </span>
                                <ArrowRight className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
                            </Link>
                        ))}
                    </div>
                </section>
            </div>
        </NotePage>
    );
}

interface ActivityLogRecord {
    id: number;
    institution_id: number | null;
    user_id: number | null;
    action: string;
    subject_type: string | null;
    subject_id: number | null;
    created_at: string;
    user: { id: number; name: string } | null;
}

export function ActivityLogsPage() {
    const [rows, setRows] = useState<ActivityLogRecord[]>([]);
    const [search, setSearch] = useState('');
    const [scope, setScope] = useState<'all' | 'platform' | 'institution'>('all');
    const [refreshKey, setRefreshKey] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let active = true;

        setLoading(true);
        setError(null);
        api.get<{ data: ActivityLogRecord[] }>('/api/admin/activity-logs')
            .then(({ data }) => {
                if (active) {
                    setRows(data.data);
                }
            })
            .catch((reason: unknown) => {
                if (active) {
                    setError(getErrorMessage(reason, 'Unable to load activity logs.'));
                }
            })
            .finally(() => {
                if (active) {
                    setLoading(false);
                }
            });

        return () => {
            active = false;
        };
    }, [refreshKey]);

    const platformCount = rows.filter((row) => row.institution_id === null).length;
    const institutionCount = rows.length - platformCount;
    const filteredRows = rows.filter((row) => {
        const eventDetails = [
            row.action,
            row.user?.name ?? 'System',
            row.institution_id === null ? 'Platform-wide' : `Institution ${row.institution_id}`,
            row.subject_type ?? '',
            row.subject_id?.toString() ?? '',
        ].join(' ').toLowerCase();
        const matchesScope = scope === 'all' || (scope === 'platform' ? row.institution_id === null : row.institution_id !== null);

        return matchesScope && eventDetails.includes(search.toLowerCase());
    });

    return (
        <NotePage title="Activity logs" detail="Review the 50 most recent platform and institution audit events.">
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {[
                    ['Events loaded', rows.length],
                    ['Platform-wide', platformCount],
                    ['Institution events', institutionCount],
                ].map(([label, value]) => (
                    <div key={label} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                        <p className="text-sm text-slate-500">{label}</p>
                        <p className="mt-1 text-2xl font-semibold text-slate-900">{loading ? '—' : value}</p>
                    </div>
                ))}
            </div>

            {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

            <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
                <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="font-semibold text-slate-900">Recent events</h2>
                        <p className="mt-1 text-sm text-slate-500">Search and filter the latest audit entries.</p>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                            aria-label="Search activity logs"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Search events, users, or records"
                            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        />
                        <select
                            aria-label="Filter activity logs by scope"
                            value={scope}
                            onChange={(event) => setScope(event.target.value as 'all' | 'platform' | 'institution')}
                            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        >
                            <option value="all">All scopes</option>
                            <option value="platform">Platform-wide</option>
                            <option value="institution">Institution</option>
                        </select>
                        <button
                            type="button"
                            onClick={() => setRefreshKey((key) => key + 1)}
                            disabled={loading}
                            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                            {loading ? 'Loading…' : 'Refresh'}
                        </button>
                    </div>
                </div>
                {loading && rows.length === 0 ? (
                    <p className="py-10 text-center text-sm text-slate-500">Loading activity logs…</p>
                ) : error && rows.length === 0 ? (
                    <p className="py-10 text-center text-sm text-slate-500">Activity entries could not be loaded.</p>
                ) : filteredRows.length === 0 ? (
                    <p className="py-10 text-center text-sm text-slate-500">
                        {rows.length === 0 ? 'No activity has been recorded yet.' : 'No events match these filters.'}
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="text-slate-500">
                                <tr>
                                    <th className="px-4 py-3 font-medium">Event</th>
                                    <th className="px-4 py-3 font-medium">Actor</th>
                                    <th className="px-4 py-3 font-medium">Scope</th>
                                    <th className="px-4 py-3 font-medium">Record</th>
                                    <th className="px-4 py-3 font-medium">Time</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredRows.map((row) => (
                                    <tr key={row.id} className="border-t border-slate-100">
                                        <td className="px-4 py-3 font-medium capitalize text-slate-800">{row.action.split('.').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' · ')}</td>
                                        <td className="px-4 py-3 text-slate-600">{row.user?.name ?? 'System'}</td>
                                        <td className="px-4 py-3 text-slate-600">{row.institution_id === null ? 'Platform-wide' : `Institution #${row.institution_id}`}</td>
                                        <td className="px-4 py-3 text-slate-600">{formatActivitySubject(row.subject_type, row.subject_id)}</td>
                                        <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                                            <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleString()}</time>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </NotePage>
    );
}

export function MaintenancePage() {
    const resources = [
        { title: 'Activity logs', detail: 'Review recent changes after a maintenance window.', to: '/admin/activity-logs' },
        { title: 'Platform reports', detail: 'Check institution, account, and subscription totals.', to: '/admin/reports' },
        { title: 'Support & requests', detail: 'Review guidance for reporting an operational issue.', to: '/admin/support' },
    ];
    const checklist = [
        'Confirm a recent database and uploaded-files backup, and verify that it can be restored.',
        'Notify affected institutions and schedule the work during an agreed maintenance window.',
        'After the change, verify sign-in and the main institution workflows, then review activity logs for unexpected events.',
    ];

    return (
        <NotePage title="Backup & maintenance" detail="Operational readiness and a practical checklist for planned platform changes.">
            <div className="mt-5 grid gap-4 md:grid-cols-3">
                <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">Not configured</span>
                    <h2 className="mt-3 font-semibold text-amber-950">Automated backups</h2>
                    <p className="mt-1 text-sm leading-6 text-amber-900">No backup schedule is configured in this environment. Use the infrastructure-approved backup and restore process before maintenance.</p>
                </section>
                <section className="rounded-xl border border-slate-200 p-4">
                    <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">Deployment-managed</span>
                    <h2 className="mt-3 font-semibold text-slate-900">Database schema</h2>
                    <p className="mt-1 text-sm leading-6 text-slate-600">Schema changes are tracked with Laravel migrations and should be applied through the project’s deployment process.</p>
                </section>
                <section className="rounded-xl border border-slate-200 p-4">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">Not available here</span>
                    <h2 className="mt-3 font-semibold text-slate-900">Maintenance scheduler</h2>
                    <p className="mt-1 text-sm leading-6 text-slate-600">This workspace has no in-app maintenance-window scheduler or backup controls.</p>
                </section>
            </div>

            <div className="mt-5 grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
                <section className="rounded-xl border border-slate-200 p-5">
                    <h2 className="font-semibold text-slate-900">Maintenance checklist</h2>
                    <ol className="mt-3 space-y-3">
                        {checklist.map((item, index) => (
                            <li key={item} className="flex gap-3 text-sm leading-6 text-slate-600">
                                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">{index + 1}</span>
                                <span>{item}</span>
                            </li>
                        ))}
                    </ol>
                    <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                        This page provides guidance only. It does not run backups, change application availability, or execute database migrations.
                    </p>
                </section>

                <section className="rounded-xl border border-slate-200 p-5">
                    <h2 className="font-semibold text-slate-900">Operational resources</h2>
                    <div className="mt-3 divide-y divide-slate-100">
                        {resources.map((resource) => (
                            <Link key={resource.to} to={resource.to} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                                <span>
                                    <span className="block text-sm font-medium text-slate-800">{resource.title}</span>
                                    <span className="mt-0.5 block text-xs text-slate-500">{resource.detail}</span>
                                </span>
                                <ArrowRight className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
                            </Link>
                        ))}
                    </div>
                </section>
            </div>
        </NotePage>
    );
}

function formatActivitySubject(subjectType: string | null, subjectId: number | null): string {
    const name = subjectType?.split('\\').pop() ?? 'Record';

    return subjectId === null ? name : `${name} #${subjectId}`;
}

function summarize(row: Record<string, unknown>): string {
    const student = row.student as { first_name?: string; last_name?: string } | undefined;
    const studentName = student ? `${student.first_name ?? ''} ${student.last_name ?? ''}`.trim() : undefined;
    const name = studentName || row.name || row.attended_on || row.action || row.module || row.type || row.receipt_number || row.number;
    const extra = row.email ?? row.status ?? row.total ?? row.expires_on ?? row.description;

    return [name, extra].filter((value) => value !== undefined && value !== null).map(String).join(' · ');
}

interface InstitutionUser {
    id: number;
    name: string;
    email: string;
    username: string;
}

export function InstitutionUsersPage() {
    const [rows, setRows] = useState<InstitutionUser[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        api.get<{ data: InstitutionUser[] }>('/api/institution/users')
            .then(({ data }) => setRows(data.data))
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load users.')))
            .finally(() => setLoading(false));
    }, []);

    return (
        <NotePage title="User management" detail="Accounts with access to this institution.">
            {error && <p className="mt-5 text-sm text-rose-700">{error}</p>}
            {!error && (
                <div className="mt-5 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="border-b border-slate-200 text-slate-500">
                            <tr>
                                <th className="py-3 pr-4 font-medium">Name</th>
                                <th className="py-3 pr-4 font-medium">Username</th>
                                <th className="py-3 font-medium">Email</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row) => (
                                <tr key={row.id} className="border-b border-slate-100 last:border-b-0">
                                    <td className="py-3 pr-4 font-medium text-slate-800">{row.name}</td>
                                    <td className="py-3 pr-4 text-slate-600">{row.username}</td>
                                    <td className="py-3 text-slate-600">{row.email}</td>
                                </tr>
                            ))}
                            {!loading && rows.length === 0 && (
                                <tr>
                                    <td colSpan={3} className="py-4 text-slate-500">No users yet.</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            )}
        </NotePage>
    );
}

interface InstitutionRole {
    id: number;
    name: string;
    permissions: Array<{ id: number; name: string }>;
}

function formatPermissionName(name: string): string {
    return name
        .split('.')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1).replaceAll('-', ' '))
        .join(' - ');
}

export function InstitutionRolesPage() {
    const [rows, setRows] = useState<InstitutionRole[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        api.get<{ data: InstitutionRole[] }>('/api/institution/roles')
            .then(({ data }) => setRows(data.data))
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load roles.')))
            .finally(() => setLoading(false));
    }, []);

    const permissionCount = new Set(rows.flatMap((row) => row.permissions.map((permission) => permission.name))).size;
    const rolesWithPermissions = rows.filter((row) => row.permissions.length > 0).length;

    return (
        <NotePage title="Roles and permissions" detail="Responsibilities and access assigned to institution staff.">
            {error && <p className="mt-5 text-sm text-rose-700">{error}</p>}
            {!error && (
                <>
                    <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50 p-4">
                        <h2 className="font-semibold text-blue-950">Access overview</h2>
                        <p className="mt-1 text-sm leading-6 text-blue-900">
                            Permission badges show the access currently assigned to each role in this institution. Names use the area.action format, such as finance.manage.
                        </p>
                    </div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-3">
                        {[
                            ['Roles', rows.length],
                            ['Permission types', permissionCount],
                            ['Roles with permissions', rolesWithPermissions],
                        ].map(([label, value]) => (
                            <div key={label} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                                <p className="text-sm text-slate-500">{label}</p>
                                <p className="mt-1 text-2xl font-semibold text-slate-900">{loading ? '—' : value}</p>
                            </div>
                        ))}
                    </div>
                    {loading ? (
                        <p className="mt-5 rounded-xl border border-slate-200 py-10 text-center text-sm text-slate-500">Loading roles and permissions…</p>
                    ) : (
                        <div className="mt-5 overflow-x-auto">
                            <table className="w-full text-left align-top text-sm">
                                <thead className="border-b border-slate-200 text-slate-500">
                                    <tr>
                                        <th className="w-64 py-3 pr-6 font-medium">Role</th>
                                        <th className="py-3 font-medium">Permissions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((row) => (
                                        <tr key={row.id} className="border-b border-slate-100 last:border-b-0">
                                            <td className="py-4 pr-6 font-medium text-slate-800">
                                                {row.name.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ')}
                                            </td>
                                            <td className="py-4">
                                                {row.permissions.length > 0 ? (
                                                    <div className="flex flex-wrap gap-2">
                                                        {row.permissions.map((permission) => (
                                                            <span
                                                                key={permission.id}
                                                                className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
                                                            >
                                                                {formatPermissionName(permission.name)}
                                                            </span>
                                                        ))}
                                                    </div>
                                                ) : (
                                                    <span className="text-slate-500">No permissions</span>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                    {rows.length === 0 && (
                                        <tr>
                                            <td colSpan={2} className="py-4 text-slate-500">No roles configured.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </>
            )}
        </NotePage>
    );
}

export function PendingPage({ title, detail }: { title: string; detail: string }) {
    return <NotePage title={title} detail={detail} />;
}
