import { useEffect, useState, type ReactNode } from 'react';
import { Building2, CreditCard, ScrollText, UserPlus, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, getErrorMessage } from './api';
import { useWorkspaceAuth } from './workspace';

interface DashboardData {
    institutions_total: number;
    institutions_active: number;
    institutions_inactive: number;
    institutions_suspended: number;
    institutions_pending: number;
    institution_users_total: number;
    institution_users_active: number;
    users_total: number;
    users_active: number;
    subscriptions_active: number;
    subscriptions_expired: number;
    subscriptions_expiring: number;
    subscriptions_pending: number;
    plans_total: number;
    support_requests: number;
    role_counts: { administrators: number; accountants: number; teachers: number; staff: number };
    charts: {
        institution_growth: Array<{ label: string; value: number }>;
        category_distribution: Array<{ label: string; value: number }>;
        status_distribution: Array<{ label: string; value: number }>;
        institution_users: Array<{ label: string; value: number }>;
    };
    recent_institutions: Array<{ id: number; name: string; institution_code: string; category: string | null; plan: string | null; status: string; logo_url: string | null; created_at: string | null }>;
    recent_users: Array<{ id: number; name: string; email: string; institution: string | null; created_at: string | null }>;
    recent_subscriptions: Array<{ id: number; institution: string | null; plan: string | null; status: string; expires_on: string | null }>;
    activity: Array<{ id: number; action: string; user: string | null; created_at: string | null }>;
    renewals: Array<{ institution: string | null; expires_on: string | null }>;
}

const colors = ['#1d4ed8', '#0f766e', '#b45309', '#be123c', '#4338ca'];

export function PlatformDashboardPage() {
    const { user } = useWorkspaceAuth();
    const [data, setData] = useState<DashboardData | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const today = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date());

    useEffect(() => {
        setLoading(true);
        api.get<{ data: DashboardData }>('/api/admin/dashboard', { params: { from: from || undefined, to: to || undefined } })
            .then(({ data: payload }) => { setData(payload.data); setError(null); })
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load the platform dashboard.')))
            .finally(() => setLoading(false));
    }, [from, to]);

    const cards = data ? [
        ['Total institutions', data.institutions_total],
        ['Active institutions', data.institutions_active],
        ['Inactive institutions', data.institutions_inactive],
        ['Suspended institutions', data.institutions_suspended],
        ['Institution users', data.institution_users_total],
        ['Active subscriptions', data.subscriptions_active],
        ['Expired subscriptions', data.subscriptions_expired],
        ['Pending approvals', data.institutions_pending],
    ] : [];

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:flex-row lg:items-end lg:justify-between">
                <div>
                    <p className="text-sm text-slate-500">{today}</p>
                    <h1 className="mt-1 text-2xl font-semibold text-slate-900">Welcome, {user?.name ?? 'IT Administrator'}</h1>
                    <p className="mt-1 max-w-2xl text-sm text-slate-500">This is the central view of every school on the platform. Institution records stay separate, and only platform administrators can see these totals.</p>
                </div>
                <div className="flex flex-wrap items-end justify-end gap-2 lg:ml-10">
                    <label className="text-xs text-slate-500">From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="mt-1 block h-10 rounded-lg border border-slate-200 px-3 text-sm text-slate-800" /></label>
                    <label className="text-xs text-slate-500">To<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="mt-1 block h-10 rounded-lg border border-slate-200 px-3 text-sm text-slate-800" /></label>
                </div>
            </div>
            {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
            {loading && <p className="text-sm text-slate-500">Loading platform records…</p>}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {cards.map(([label, value]) => (
                    <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                        <p className="text-sm text-slate-500">{label}</p>
                        <p className="mt-2 text-2xl font-semibold text-slate-900">{Number(value).toLocaleString()}</p>
                    </div>
                ))}
            </div>
            <div className="flex flex-wrap gap-2">
                <Shortcut to="/admin/institutions" icon={Building2} label="Add institution" />
                <Shortcut to="/admin/institutions" icon={Building2} label="View institutions" />
                <Shortcut to="/admin/users" icon={UserPlus} label="Institution users" />
                <Shortcut to="/admin/institution-categories" icon={ScrollText} label="Categories" />
                <Shortcut to="/admin/plans" icon={CreditCard} label="Subscription plans" />
                <Shortcut to="/admin/activity-logs" icon={Users} label="Activity logs" />
            </div>
            {data && (
                <>
                    <div className="grid gap-4 xl:grid-cols-2">
                        <ChartCard title="Monthly registrations" detail="Institutions created in each month.">
                            <ResponsiveContainer width="100%" height="100%"><BarChart data={data.charts.institution_growth}><CartesianGrid stroke="#e2e8f0" vertical={false} /><XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip /><Bar dataKey="value" fill="#1d4ed8" radius={6} /></BarChart></ResponsiveContainer>
                        </ChartCard>
                        <ChartCard title="Active, inactive, and suspended" detail="Current institution status.">
                            <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={data.charts.status_distribution} dataKey="value" nameKey="label" innerRadius={48} outerRadius={78}>{data.charts.status_distribution.map((item, index) => <Cell key={item.label} fill={colors[index % colors.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer>
                        </ChartCard>
                        <ChartCard title="Categories" detail="School, college, university, and other categories.">
                            {data.charts.category_distribution.length === 0 ? <Empty label="No institutions are assigned to a category." /> : <ResponsiveContainer width="100%" height="100%"><BarChart data={data.charts.category_distribution}><XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="value" fill="#0f766e" radius={6} /></BarChart></ResponsiveContainer>}
                        </ChartCard>
                        <ChartCard title="Users by institution" detail="The eight institutions with the most sign-in accounts.">
                            {data.charts.institution_users.length === 0 ? <Empty label="No institution users yet." /> : <ResponsiveContainer width="100%" height="100%"><BarChart data={data.charts.institution_users} layout="vertical" margin={{ left: 24 }}><XAxis type="number" allowDecimals={false} /><YAxis type="category" dataKey="label" width={110} tick={{ fontSize: 11 }} /><Tooltip /><Bar dataKey="value" fill="#4338ca" radius={6} /></BarChart></ResponsiveContainer>}
                        </ChartCard>
                    </div>
                    <section className="grid gap-4 lg:grid-cols-3">
                        <Info title="Subscriptions" rows={[
                            ['Plans', data.plans_total],
                            ['Active', data.subscriptions_active],
                            ['Expired', data.subscriptions_expired],
                            ['Renewals in 30 days', data.subscriptions_expiring],
                            ['Pending payment status', data.subscriptions_pending],
                        ]} links={[['/admin/plans', 'Plans'], ['/admin/subscriptions', 'Subscriptions']]} />
                        <Info title="Users" rows={[
                            ['All platform and school users', data.users_total],
                            ['Active users', data.users_active],
                            ['Institution administrators', data.role_counts.administrators],
                            ['Accountants', data.role_counts.accountants],
                            ['Teachers', data.role_counts.teachers],
                            ['Staff accounts', data.role_counts.staff],
                        ]} />
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                            <h2 className="font-semibold text-slate-900">Needs attention</h2>
                            <ul className="mt-3 space-y-2 text-sm text-slate-600">
                                <li>{data.institutions_pending} institutions are waiting for approval.</li>
                                <li>{data.subscriptions_expiring} subscriptions expire within 30 days.</li>
                                <li>{data.subscriptions_expired} subscriptions are expired.</li>
                                <li>{data.support_requests} support requests. Support tickets are not stored yet.</li>
                            </ul>
                            <div className="mt-3 space-y-1 text-sm">{data.renewals.length === 0 ? <p className="text-slate-500">No upcoming renewals.</p> : data.renewals.map((item) => <p key={`${item.institution}-${item.expires_on}`}>{item.institution} · {item.expires_on}</p>)}</div>
                        </div>
                    </section>
                    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                        <div className="flex items-center justify-between px-4 py-3"><h2 className="font-semibold text-slate-900">Recent institution registrations</h2><Link to="/admin/institutions" className="text-sm font-medium text-blue-700">Manage</Link></div>
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-left text-sm">
                                <thead className="bg-slate-50 text-slate-500"><tr><th className="px-4 py-2 font-medium">Institution</th><th className="px-4 py-2 font-medium">Code</th><th className="px-4 py-2 font-medium">Category</th><th className="px-4 py-2 font-medium">Registered</th><th className="px-4 py-2 font-medium">Plan</th><th className="px-4 py-2 font-medium">Status</th><th className="px-4 py-2 text-right font-medium">Action</th></tr></thead>
                                <tbody>
                                    {data.recent_institutions.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">No institutions in this date range.</td></tr>}
                                    {data.recent_institutions.map((institution) => (
                                        <tr key={institution.id} className="border-t border-slate-100">
                                            <td className="px-4 py-3"><div className="flex items-center gap-2">{institution.logo_url ? <img alt="" src={institution.logo_url} className="size-8 rounded-full object-cover" /> : <span className="flex size-8 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-800">{institution.name.slice(0, 1)}</span>}<span className="font-medium text-slate-900">{institution.name}</span></div></td>
                                            <td className="px-4 py-3">{institution.institution_code}</td>
                                            <td className="px-4 py-3">{institution.category ?? '—'}</td>
                                            <td className="px-4 py-3">{institution.created_at}</td>
                                            <td className="px-4 py-3">{institution.plan ?? '—'}</td>
                                            <td className="px-4 py-3 capitalize">{institution.status}</td>
                                            <td className="px-4 py-3 text-right"><Link to={`/admin/institutions/${institution.id}`} className="font-medium text-blue-700">View</Link></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                    <div className="grid gap-4 lg:grid-cols-3">
                        <List title="Recent users" empty="No institution users yet." rows={data.recent_users.map((item) => `${item.name} · ${item.institution ?? 'No institution'}`)} />
                        <List title="Recent subscriptions" empty="No subscriptions yet." rows={data.recent_subscriptions.map((item) => `${item.institution ?? 'Institution'} · ${item.plan ?? 'Plan'} · ${item.status}`)} />
                        <List title="Recent activity" empty="No audit events in this range." rows={data.activity.map((item) => `${item.action}${item.user ? ` · ${item.user}` : ''}`)} />
                    </div>
                </>
            )}
        </div>
    );
}

function Shortcut({ to, icon: Icon, label }: { to: string; icon: typeof Building2; label: string }) {
    return <Link to={to} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"><Icon className="size-4 text-blue-700" />{label}</Link>;
}

function ChartCard({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
    return <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="font-semibold text-slate-900">{title}</h2><p className="text-xs text-slate-500">{detail}</p><div className="mt-3 h-56">{children}</div></section>;
}

function Empty({ label }: { label: string }) {
    return <p className="flex h-full items-center text-sm text-slate-500">{label}</p>;
}

function Info({ title, rows, links = [] }: { title: string; rows: Array<[string, number]>; links?: Array<[string, string]> }) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="font-semibold text-slate-900">{title}</h2>
            <dl className="mt-3 space-y-2 text-sm">{rows.map(([label, value]) => <div key={label} className="flex justify-between gap-3"><dt className="text-slate-500">{label}</dt><dd className="font-medium text-slate-900">{value.toLocaleString()}</dd></div>)}</dl>
            <div className="mt-3 flex gap-3 text-sm">{links.map(([to, label]) => <Link key={to} to={to} className="font-medium text-blue-700">{label}</Link>)}</div>
        </section>
    );
}

function List({ title, rows, empty }: { title: string; rows: string[]; empty: string }) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="font-semibold text-slate-900">{title}</h2>
            {rows.length === 0 ? <p className="mt-3 text-sm text-slate-500">{empty}</p> : <ul className="mt-3 space-y-2 text-sm text-slate-700">{rows.map((row) => <li key={row}>{row}</li>)}</ul>}
        </section>
    );
}
