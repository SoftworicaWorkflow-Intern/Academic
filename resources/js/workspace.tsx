import { type ComponentType, type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Bar,
    BarChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import {
    BookOpen,
    BookOpenCheck,
    Building2,
    ArrowRight,
    Award,
    BriefcaseBusiness,
    CalendarCheck,
    CalendarDays,
    ChartNoAxesCombined,
    ClipboardList,
    Download,
    Edit2,
    Eye,
    EyeOff,
    FileText,
    Filter as FilterIcon,
    GraduationCap,
    ImagePlus,
    KeyRound,
    LayoutDashboard,
    Mail,
    MapPin,
    MoreHorizontal,
    PanelLeftClose,
    PanelLeftOpen,
    Phone,
    Receipt,
    Search,
    Settings,
    ShieldCheck,
    Pencil,
    Trash2,
    Upload,
    UserCheck,
    UserPlus,
    UserRound,
    Users,
    Wallet,
    X,
} from 'lucide-react';
import { AppSidebar, InstitutionSidebar, visibleGroups, visibleItems, type NavGroup, type NavItem } from './sidebar';
import { Link, Outlet, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, getErrorMessage, getWorkspaceUser, type AuthUser, type PlatformDashboard } from './api';
import { TopNavbar } from './top-navbar';
import { SchoolBrandingPage } from './school-branding-page';
export { StudentsPage } from './students-page';

interface AuthApi {
    user: AuthUser | null;
    setUser: (user: AuthUser | null) => void;
}

export function useWorkspaceAuth(): AuthApi {
    const holder = (window as Window & { __campusAuth?: AuthApi }).__campusAuth;

    if (!holder) {
        throw new Error('Auth is unavailable.');
    }

    return holder;
}

export function publishAuth(value: AuthApi): void {
    (window as Window & { __campusAuth?: AuthApi }).__campusAuth = value;
}

const platformNav: NavGroup[] = [
    { label: 'Dashboard', icon: LayoutDashboard, items: [{ label: 'Dashboard', to: '/admin/dashboard', permission: 'platform.dashboard.view' }] },
    { label: 'Institution Management', icon: Building2, items: [
        { label: 'Institutions', to: '/admin/institutions', permission: 'platform.institutions.view' },
        { label: 'Add Institution', to: '/admin/institutions/create', permission: 'platform.institutions.create' },
        { label: 'Institution Users', to: '/admin/users', permission: 'platform.users.view' },
        { label: 'Institution Categories', to: '/admin/institution-categories', permission: 'platform.institutions.view' },
    ] },
    { label: 'Subscription Management', icon: Wallet, items: [
        { label: 'Plans', to: '/admin/plans', permission: 'platform.configuration.view' },
        { label: 'Subscriptions', to: '/admin/subscriptions', permission: 'platform.subscriptions.view' },
        { label: 'Expiring Subscriptions', to: '/admin/subscriptions/expiring', permission: 'platform.subscriptions.view' },
    ] },
    { label: 'System Management', icon: Settings, items: [
        { label: 'Module Management', to: '/admin/modules', permission: 'platform.modules.view' },
        { label: 'Roles & Permissions', to: '/admin/roles', permission: 'platform.roles.view' },
        { label: 'Support & Requests', to: '/admin/support', permission: 'platform.support.view' },
    ] },
    { label: 'Reports & Monitoring', icon: Receipt, items: [
        { label: 'Reports & Analytics', to: '/admin/reports', permission: 'platform.reports.view' },
        { label: 'Activity Logs', to: '/admin/activity-logs', permission: 'platform.activity.view' },
    ] },
    { label: 'Configuration', icon: ShieldCheck, items: [
        { label: 'System Settings', to: '/admin/settings', permission: 'platform.configuration.view' },
        { label: 'Backup & Maintenance', to: '/admin/maintenance', permission: 'platform.configuration.view' },
    ] },
];

const institutionNav: NavItem[] = [
    { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
    { label: 'Teacher', to: '/teachers', icon: UserRound, any: ['teachers.view', 'teachers.manage'] },
    { label: 'Student', to: '/students', icon: GraduationCap, any: ['students.view', 'students.manage'] },
    { label: 'Marks', to: '/marks', icon: ClipboardList, any: ['marks.view', 'marks.enter', 'marks.manage'] },
    { label: 'Fee', to: '/fee-structures', icon: Wallet, any: ['finance.view', 'finance.manage', 'finance.collect'] },
    { label: 'Student Attendance', to: '/attendance/students', icon: CalendarCheck, any: ['attendance.view', 'attendance.manage'] },
    {
        label: 'Exam',
        to: '/examinations',
        icon: BookOpenCheck,
        any: ['academics.manage', 'marks.manage'],
        children: ['First Terminal', 'Second Terminal', 'Third Terminal', 'Final Terminal'].map((terminal) => ({
            label: terminal,
            to: `/examinations?exam_type=${encodeURIComponent(terminal)}`,
            icon: BookOpen,
            any: ['academics.manage', 'marks.manage'],
        })),
    },
    { label: 'Report', to: '/reports', icon: ChartNoAxesCombined, permission: 'reports.view' },
    {
        label: 'Settings',
        to: '/settings?tab=password',
        icon: Settings,
        permission: 'institution.settings.manage',
        children: [
            { label: 'Change Password', to: '/settings?tab=password', icon: KeyRound, permission: 'institution.settings.manage' },
            { label: 'Change School Logo', to: '/settings?tab=logo', icon: ImagePlus, permission: 'institution.settings.manage' },
        ],
    },
];

export function PlatformApp() {
    const { user } = useWorkspaceAuth();
    const navigation = visibleGroups(platformNav, user?.permissions ?? [], user?.roles ?? []);

    return (
        <Shell audience="platform" navigation={navigation}>
            <Outlet />
        </Shell>
    );
}

export function InstitutionApp() {
    const { user } = useWorkspaceAuth();
    const navigation = visibleItems(institutionNav, user?.permissions ?? [], user?.roles ?? []);

    return (
        <Shell audience="institution" navigation={[]} institutionNavigation={navigation}>
            <InstitutionPageAccess>
                <Outlet />
            </InstitutionPageAccess>
        </Shell>
    );
}

function InstitutionPageAccess({ children }: { children: ReactNode }) {
    const location = useLocation();
    const user = getWorkspaceUser();
    const path = location.pathname;
    const permissions = user?.permissions ?? [];
    const hasAny = (required: string[]) => required.some((permission) => permissions.includes(permission));
    let allowed = true;

    if (path.startsWith('/students')) {
        allowed = hasAny(['students.view', 'students.manage']);
    } else if (path.startsWith('/teachers')) {
        allowed = hasAny(['teachers.view', 'teachers.manage']);
    } else if (path.startsWith('/staff-activity')) {
        allowed = permissions.includes('staff.activity.view');
    } else if (path.startsWith('/staff')) {
        allowed = hasAny(['staff.view', 'staff.manage']);
    } else if (['/academics', '/academic-sessions', '/classes', '/sections', '/subjects', '/timetable'].some((route) => path.startsWith(route))) {
        allowed = permissions.includes('academics.manage');
    } else if (path.startsWith('/marks')) {
        allowed = hasAny(['marks.view', 'marks.enter']);
    } else if (path.startsWith('/examinations')) {
        allowed = hasAny(['academics.manage', 'marks.manage']);
    } else if (path.startsWith('/attendance/teachers')) {
        allowed = permissions.includes('attendance.manage');
    } else if (path.startsWith('/attendance')) {
        allowed = hasAny(['attendance.view', 'attendance.manage']);
    } else if (['/fee-structures', '/invoices', '/payments', '/fee-collection', '/outstanding-fees', '/fee-categories', '/fee-plans', '/payment-methods', '/scholarships', '/expenses', '/financial-reports', '/accounting', '/finance', '/ledger'].some((route) => path.startsWith(route))) {
        allowed = hasAny(['finance.view', 'finance.manage', 'finance.collect']);
    } else if (path.startsWith('/accountant')) {
        allowed = hasAny(['finance.view', 'finance.manage', 'finance.collect']);
    } else if (path.startsWith('/teacher')) {
        allowed = permissions.includes('marks.enter');
    } else if (path.startsWith('/users')) {
        allowed = hasAny(['institution.users.view', 'institution.users.manage']);
    } else if (path.startsWith('/roles')) {
        allowed = hasAny(['institution.roles.view', 'institution.roles.manage']);
    } else if (['/settings', '/profile'].some((route) => path.startsWith(route))) {
        allowed = permissions.includes('institution.settings.manage');
    } else if (path.startsWith('/notices') || path.startsWith('/documents')) {
        allowed = permissions.includes('notices.manage');
    } else if (path.startsWith('/reports')) {
        allowed = permissions.includes('reports.view');
    }

    if (!allowed) {
        return (
            <section role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
                You do not have permission to access this section.
            </section>
        );
    }

    return children;
}

function Shell({
    audience,
    navigation,
    institutionNavigation = [],
    navigationError,
    children,
}: {
    audience: 'platform' | 'institution';
    navigation: NavGroup[];
    institutionNavigation?: NavItem[];
    navigationError?: string | null;
    children: ReactNode;
}) {
    const { user, setUser } = useWorkspaceAuth();
    const navigate = useNavigate();
    const [open, setOpen] = useState(false);
    const [collapsed, setCollapsed] = useState(() => localStorage.getItem('campus-sidebar-collapsed') === 'true');
    const [isDesktop, setIsDesktop] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
    const [query, setQuery] = useState('');
    const location = useLocation();
    const sidebarCollapsed = audience === 'institution' ? collapsed && isDesktop : collapsed;

    useEffect(() => {
        localStorage.setItem('campus-sidebar-collapsed', String(collapsed));
    }, [collapsed]);

    useEffect(() => {
        const mediaQuery = window.matchMedia('(min-width: 1024px)');
        const updateViewport = () => setIsDesktop(mediaQuery.matches);

        updateViewport();
        mediaQuery.addEventListener('change', updateViewport);

        return () => mediaQuery.removeEventListener('change', updateViewport);
    }, []);

    async function logout() {
        await api.post('/api/logout');
        setUser(null);
        navigate('/', { replace: true });
    }

    const filtered = navigation
        .map((group) => ({
            ...group,
            items: group.items
                .map((item) => ({
                    ...item,
                    children: item.children?.filter((child) => `${group.label} ${item.label} ${child.label}`.toLowerCase().includes(query.toLowerCase())),
                }))
                .filter((item) => `${group.label} ${item.label}`.toLowerCase().includes(query.toLowerCase()) || item.children?.length),
        }))
        .filter((group) => group.items.length > 0);
    const normalizedQuery = query.trim().toLowerCase();
    const filteredInstitutionNavigation = institutionNavigation
        .map((item) => {
            const parentMatches = item.label.toLowerCase().includes(normalizedQuery);

            return {
                ...item,
                children: item.children?.filter((child) => !normalizedQuery || parentMatches || child.label.toLowerCase().includes(normalizedQuery)),
            };
        })
        .filter((item) => !normalizedQuery
            || item.label.toLowerCase().includes(normalizedQuery)
            || item.children?.length);
    const pageLinks: Array<{ label: string; to: string; group?: string }> = audience === 'institution'
        ? institutionNavigation.flatMap((item) => [
            { label: item.label, to: item.to },
            ...(item.children ?? []).map((child) => ({ label: child.label, to: child.to })),
        ])
        : navigation.flatMap((group) => group.items.flatMap((item) => [
            { label: item.label, to: item.to, group: group.label },
            ...(item.children ?? []).map((child) => ({ label: child.label, to: child.to, group: group.label })),
        ]));
    const currentItem = pageLinks.find((item) => item.to.split('?')[0] === location.pathname
        && (!item.to.includes('?') || new URLSearchParams(item.to.split('?')[1]).toString() === new URLSearchParams(location.search).toString()));

    return (
        <div className={`flex min-h-screen flex-col bg-[#f4f6f8] text-slate-900 lg:grid lg:grid-rows-[minmax(0,1fr)] ${audience === 'institution' ? 'lg:transition-[grid-template-columns] lg:duration-300 lg:ease-in-out' : ''} ${collapsed ? 'lg:grid-cols-[76px_minmax(0,1fr)]' : 'lg:grid-cols-[272px_minmax(0,1fr)]'}`}>
            {open && <button className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden" aria-label="Close navigation" onClick={() => setOpen(false)} />}
            <aside className={`fixed inset-y-0 left-0 z-40 flex w-[272px] flex-col border-r border-slate-200 bg-[#f7f8fa] transition-transform lg:sticky lg:top-0 lg:h-screen lg:w-auto lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
                <div className="flex h-16 shrink-0 items-center gap-3 border-b border-slate-200 px-4">
                    <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-blue-700 text-white">
                        {audience === 'institution' && user?.institution?.logo_url
                            ? <img src={user.institution.logo_url} alt={`${user.institution.name} logo`} className="size-full object-contain" />
                            : <GraduationCap className="size-4" />}
                    </span>
                    {!sidebarCollapsed && (
                        <div className="min-w-0">
                            <p className="text-sm font-semibold">Campus OS</p>
                            <p className="truncate text-[11px] text-slate-500">{audience === 'platform' ? 'IT management' : user?.institution?.name}</p>
                        </div>
                    )}
                    <button className="ml-auto hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:inline-flex" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed((value) => !value)}>
                        {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
                    </button>
                    <button className="ml-auto lg:hidden" aria-label="Close navigation" onClick={() => setOpen(false)}><X className="size-4" /></button>
                </div>
                {!sidebarCollapsed && <div className="shrink-0 px-3 py-3">
                    <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-400" />
                        <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label={audience === 'institution' ? 'Search school navigation' : 'Search platform navigation'} placeholder={audience === 'institution' ? 'Search navigation' : 'Find a section'} className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-blue-500" />
                    </div>
                </div>}
                {audience === 'institution'
                    ? <InstitutionSidebar items={filteredInstitutionNavigation} collapsed={sidebarCollapsed} onNavigate={() => setOpen(false)} />
                    : <AppSidebar groups={filtered} collapsed={collapsed} onNavigate={() => setOpen(false)} />}
            </aside>
            <div className="flex min-h-screen min-w-0 flex-1 flex-col">
                <TopNavbar user={user} onOpenMenu={() => setOpen(true)} onLogout={logout} />
                <motion.main initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="mx-auto w-full min-w-0 max-w-6xl px-4 py-6 sm:px-6">
                    <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-2 text-xs text-slate-500">
                        <Link to={audience === 'platform' ? '/admin/dashboard' : '/dashboard'} className="hover:text-blue-700">{audience === 'platform' ? 'Overview' : 'Dashboard'}</Link>
                        {currentItem && !(audience === 'institution' && currentItem.to === '/dashboard') && (
                            <>
                                <span aria-hidden="true">/</span>
                                {audience === 'platform' && currentItem.group && <><span>{currentItem.group}</span><span aria-hidden="true">/</span></>}
                                <span className="font-medium text-slate-700">{currentItem.label}</span>
                            </>
                        )}
                    </nav>
                    {navigationError && <p role="status" className="mb-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{navigationError}</p>}
                    {children}
                </motion.main>
            </div>
        </div>
    );
}

function PageTitle({ title, detail }: { title: string; detail: string }) {
    return (
        <div className="mb-6">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            <p className="mt-1 text-sm text-slate-500">{detail}</p>
        </div>
    );
}

function Panel({ children }: { children: ReactNode }) {
    return <div className="rounded-2xl border border-slate-200 bg-white p-5">{children}</div>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
    return (
        <label className="block text-sm">
            <span className="mb-1.5 block font-medium text-slate-700">{label}</span>
            {children}
        </label>
    );
}

const inputClass = 'h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100';

export function PlatformHome() {
    const [dashboard, setDashboard] = useState<PlatformDashboard | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        api.get<{ data: PlatformDashboard }>('/api/admin/dashboard')
            .then(({ data }) => setDashboard(data.data))
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load platform metrics.')));
    }, []);

    if (error) {
        return <Panel><p className="text-sm text-rose-700">{error}</p></Panel>;
    }

    const chart = dashboard ? [
        { name: 'Schools', value: dashboard.schools_total },
        { name: 'Colleges', value: dashboard.colleges_total },
        { name: 'Active', value: dashboard.institutions_active },
        { name: 'Other', value: dashboard.institutions_inactive },
    ] : [];

    return (
        <>
            <PageTitle title="Platform overview" detail="Live institution and subscription totals." />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Metric label="Institutions" value={dashboard?.institutions_total} />
                <Metric label="Active" value={dashboard?.institutions_active} />
                <Metric label="Users" value={dashboard?.users_total} />
                <Metric label="MRR (NPR)" value={dashboard?.monthly_recurring_revenue} />
            </div>
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
                <Panel>
                    <h2 className="mb-4 text-sm font-semibold">Institution mix</h2>
                    <div className="h-56">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={chart}>
                                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                                <Tooltip />
                                <Bar dataKey="value" fill="#1d4ed8" radius={6} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </Panel>
                <Panel>
                    <h2 className="mb-3 text-sm font-semibold">Recent institutions</h2>
                    <ul className="divide-y divide-slate-100">
                        {(dashboard?.recent_institutions ?? []).map((institution) => (
                            <li key={institution.id} className="flex items-center justify-between py-3 text-sm">
                                <Link to={`/admin/institutions/${institution.id}`} className="font-medium text-blue-800">{institution.name}</Link>
                                <span className="text-slate-500">{institution.institution_code}</span>
                            </li>
                        ))}
                        {dashboard && dashboard.recent_institutions.length === 0 && <li className="py-3 text-sm text-slate-500">No institutions yet.</li>}
                    </ul>
                </Panel>
            </div>
        </>
    );
}

export function PlatformReportsPage() {
    const [dashboard, setDashboard] = useState<PlatformDashboard | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        api.get<{ data: PlatformDashboard }>('/api/admin/dashboard')
            .then(({ data }) => setDashboard(data.data))
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load platform reports.')));
    }, []);

    if (error) {
        return <Panel><p role="alert" className="text-sm text-rose-700">{error}</p></Panel>;
    }

    if (!dashboard) {
        return <Panel><p className="text-sm text-slate-500">Loading platform reports…</p></Panel>;
    }

    const otherInstitutions = Math.max(0, dashboard.institutions_total - dashboard.schools_total - dashboard.colleges_total);
    const inactiveUsers = Math.max(0, dashboard.users_total - dashboard.users_active);

    return (
        <>
            <PageTitle title="Platform reports" detail="Current operational snapshot of institutions, user accounts, and subscriptions." />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Metric label="Institutions" value={dashboard.institutions_total} />
                <Metric label="Active users" value={dashboard.users_active} />
                <Metric label="Active subscriptions" value={dashboard.subscriptions_active} />
                <Metric label="MRR (NPR)" value={dashboard.monthly_recurring_revenue} />
            </div>

            <div className="mt-6 grid gap-4 lg:grid-cols-2">
                <Panel>
                    <h2 className="font-semibold text-slate-900">Institution profile</h2>
                    <p className="mt-1 text-sm text-slate-500">Distribution by institution type and current status.</p>
                    <div className="mt-5 grid gap-6 sm:grid-cols-2">
                        <div>
                            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">By type</h3>
                            <ReportBreakdown
                                total={dashboard.institutions_total}
                                rows={[
                                    { label: 'Schools', value: dashboard.schools_total },
                                    { label: 'Colleges', value: dashboard.colleges_total },
                                    { label: 'Other', value: otherInstitutions },
                                ]}
                            />
                        </div>
                        <div>
                            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">By status</h3>
                            <ReportBreakdown
                                total={dashboard.institutions_total}
                                rows={[
                                    { label: 'Active', value: dashboard.institutions_active },
                                    { label: 'Inactive or suspended', value: dashboard.institutions_inactive },
                                ]}
                            />
                        </div>
                    </div>
                </Panel>

                <Panel>
                    <h2 className="font-semibold text-slate-900">Account and subscription health</h2>
                    <p className="mt-1 text-sm text-slate-500">Current totals from active platform records.</p>
                    <div className="mt-4 divide-y divide-slate-100">
                        <ReportRow label="Total user accounts" value={dashboard.users_total} />
                        <ReportRow label="Inactive user accounts" value={inactiveUsers} />
                        <ReportRow label="Active subscriptions at the 30-day expiry cutoff" value={dashboard.subscriptions_expiring} />
                        <ReportRow label="Monthly recurring revenue" value={`NPR ${dashboard.monthly_recurring_revenue.toLocaleString()}`} />
                    </div>
                </Panel>

                <Panel>
                    <h2 className="font-semibold text-slate-900">Recently added institutions</h2>
                    <p className="mt-1 text-sm text-slate-500">Latest five institution records.</p>
                    <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="text-xs text-slate-500">
                                <tr>
                                    <th className="py-2 pr-3 font-medium">Institution</th>
                                    <th className="py-2 pr-3 font-medium">Type</th>
                                    <th className="py-2 font-medium">Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {dashboard.recent_institutions.map((institution) => (
                                    <tr key={institution.id} className="border-t border-slate-100">
                                        <td className="py-3 pr-3">
                                            <Link to={`/admin/institutions/${institution.id}`} className="font-medium text-blue-800 hover:text-blue-900">{institution.name}</Link>
                                            <span className="block text-xs text-slate-500">{institution.institution_code}</span>
                                        </td>
                                        <td className="py-3 pr-3 capitalize text-slate-600">{institution.type}</td>
                                        <td className="py-3 capitalize text-slate-600">{institution.status}</td>
                                    </tr>
                                ))}
                                {dashboard.recent_institutions.length === 0 && (
                                    <tr><td colSpan={3} className="py-4 text-slate-500">No institutions yet.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </Panel>

                <Panel>
                    <h2 className="font-semibold text-slate-900">Report scope</h2>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                        These are current platform totals, not historical trends. The expiry count follows the dashboard filter: active subscriptions with an expiry date on or before 30 days from today.
                    </p>
                    <Link to="/admin/activity-logs" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-blue-700 hover:text-blue-800">
                        Review activity logs <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                </Panel>
            </div>
        </>
    );
}

function ReportBreakdown({ rows, total }: { rows: Array<{ label: string; value: number }>; total: number }) {
    return (
        <div className="space-y-3">
            {rows.map((row) => {
                const percentage = total > 0 ? Math.min(100, (row.value / total) * 100) : 0;

                return (
                    <div key={row.label}>
                        <div className="mb-1 flex justify-between gap-2 text-sm">
                            <span className="text-slate-600">{row.label}</span>
                            <span className="font-medium text-slate-800">{row.value.toLocaleString()}</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-blue-600" style={{ width: `${percentage}%` }} />
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function ReportRow({ label, value }: { label: string; value: number | string }) {
    return (
        <div className="flex items-center justify-between gap-3 py-3 text-sm">
            <span className="text-slate-600">{label}</span>
            <span className="font-semibold text-slate-900">{typeof value === 'number' ? value.toLocaleString() : value}</span>
        </div>
    );
}

function Metric({ label, value }: { label: string; value?: number }) {
    return (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-2 text-2xl font-semibold">{value === undefined ? '—' : value.toLocaleString()}</p>
        </div>
    );
}

interface InstitutionRow {
    id: number;
    name: string;
    institution_code: string;
    type: string;
    status: string;
    email?: string | null;
    users_count?: number;
}

export function InstitutionList() {
    const [rows, setRows] = useState<InstitutionRow[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [open, setOpen] = useState(false);

    function load() {
        api.get<{ data: InstitutionRow[] }>('/api/admin/institutions')
            .then(({ data }) => setRows(data.data))
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load institutions.')));
    }

    useEffect(() => {
        load();
    }, []);

    return (
        <>
            <div className="mb-6 flex items-center justify-between gap-4">
                <PageTitle title="Institutions" detail="Each institution keeps its own academic and finance records." />
                <button type="button" onClick={() => setOpen(true)} className="h-12 shrink-0 rounded-xl bg-blue-700 px-6 text-base font-semibold text-white hover:bg-blue-800">Add institution</button>
            </div>
            {error && <p className="text-sm text-rose-700">{error}</p>}
            <Panel>
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="text-slate-500"><tr><th className="py-2">Name</th><th>Code</th><th>Type</th><th>Status</th><th>Users</th></tr></thead>
                        <tbody>
                            {rows.map((row) => (
                                <tr key={row.id} className="border-t border-slate-100">
                                    <td className="py-3"><Link className="font-medium text-blue-800" to={`/admin/institutions/${row.id}`}>{row.name}</Link></td>
                                    <td>{row.institution_code}</td>
                                    <td className="capitalize">{row.type}</td>
                                    <td className="capitalize">{row.status}</td>
                                    <td>{row.users_count ?? 0}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </Panel>
            {open && <InstitutionForm onClose={() => setOpen(false)} onCreated={() => { setOpen(false); load(); }} />}
        </>
    );
}

interface Plan {
    id: number;
    name: string;
    price_monthly: number;
    currency: string;
    modules: string[];
}

interface AdminSubscription {
    id: number;
    starts_on: string;
    expires_on: string;
    status: string;
    price_monthly: number;
    plan: { id: number; name: string } | null;
    institution: { id: number; name: string } | null;
}

interface AdminSubscriptionPage {
    data: AdminSubscription[];
    current_page: number;
    last_page: number;
    total: number;
}

export function InstitutionCreate() {
    const navigate = useNavigate();
    const returnToInstitutions = () => navigate('/admin/institutions');

    return <InstitutionForm onClose={returnToInstitutions} onCreated={returnToInstitutions} />;
}

function InstitutionForm({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
    const [plans, setPlans] = useState<Plan[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        api.get<{ data: Plan[] }>('/api/admin/plans').then(({ data }) => setPlans(data.data));
    }, []);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSubmitting(true);
        setError(null);
        const form = new FormData(event.currentTarget);
        const payload = Object.fromEntries(form.entries());

        try {
            await api.post('/api/admin/institutions', {
                ...payload,
                subscription_plan_id: Number(payload.subscription_plan_id),
            });
            onCreated();
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to create the institution.'));
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:items-center">
            <form onSubmit={submit} className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                    <div>
                        <h2 className="text-lg font-semibold text-slate-900">Add institution</h2>
                        <p className="text-sm text-slate-500">Creates the campus, its administrator, subscription, and ledger accounts.</p>
                    </div>
                    <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close"><X className="size-5" /></button>
                </div>
                <div className="grid max-h-[70vh] gap-4 overflow-y-auto px-5 py-4 md:grid-cols-2">
                    {error && <p className="text-sm text-rose-700 md:col-span-2">{error}</p>}
                    <Field label="Institution name"><input name="name" required className={inputClass} /></Field>
                    <Field label="Type">
                        <select name="type" className={inputClass} defaultValue="school">
                            <option value="school">School</option>
                            <option value="college">College</option>
                            <option value="university">University</option>
                        </select>
                    </Field>
                    <Field label="Email"><input name="email" type="email" className={inputClass} /></Field>
                    <Field label="Phone"><input name="phone" className={inputClass} /></Field>
                    <Field label="Province"><input name="province" className={inputClass} /></Field>
                    <Field label="District"><input name="district" className={inputClass} /></Field>
                    <Field label="Address"><input name="address" className={inputClass} /></Field>
                    <Field label="Administrator name"><input name="admin_name" required className={inputClass} /></Field>
                    <Field label="Administrator email"><input name="admin_email" type="email" required className={inputClass} /></Field>
                    <Field label="Temporary password"><input name="admin_password" type="password" minLength={8} required className={inputClass} /></Field>
                    <Field label="Plan">
                        <select name="subscription_plan_id" required className={inputClass} defaultValue={plans[0]?.id}>
                            {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} · NPR {plan.price_monthly.toLocaleString()}</option>)}
                        </select>
                    </Field>
                    <Field label="Starts"><input name="starts_on" type="date" required className={inputClass} /></Field>
                    <Field label="Expires"><input name="expires_on" type="date" required className={inputClass} /></Field>
                </div>
                <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
                    <button type="button" onClick={onClose} className="h-11 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700">Cancel</button>
                    <button disabled={submitting} className="h-11 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white disabled:opacity-60">{submitting ? 'Creating…' : 'Create institution'}</button>
                </div>
            </form>
        </div>
    );
}

export function InstitutionDetail() {
    const { id } = useParams();
    const [institution, setInstitution] = useState<InstitutionRow & { modules?: Array<{ module: string }> } | null>(null);
    const [message, setMessage] = useState<string | null>(null);

    useEffect(() => {
        api.get<{ data: InstitutionRow }>(`/api/admin/institutions/${id}`).then(({ data }) => setInstitution(data.data));
    }, [id]);

    async function setStatus(status: string) {
        await api.patch(`/api/admin/institutions/${id}/status`, { status });
        setMessage(`Status updated to ${status}.`);
        setInstitution((current) => current ? { ...current, status } : current);
    }

    if (!institution) {
        return <p className="text-sm text-slate-500">Loading institution…</p>;
    }

    return (
        <>
            <PageTitle title={institution.name} detail={`${institution.institution_code} · ${institution.type}`} />
            {message && <p className="mb-4 text-sm text-emerald-700">{message}</p>}
            <Panel>
                <p className="text-sm capitalize text-slate-600">Status: {institution.status}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                    {['active', 'inactive', 'suspended'].map((status) => (
                        <button key={status} onClick={() => setStatus(status)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm capitalize hover:bg-slate-50">{status}</button>
                    ))}
                </div>
            </Panel>
        </>
    );
}

export function PlansPage() {
    const [plans, setPlans] = useState<Plan[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        api.get<{ data: Plan[] }>('/api/admin/plans')
            .then(({ data }) => setPlans(data.data))
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load subscription plans.')))
            .finally(() => setLoading(false));
    }, []);

    const moduleCount = new Set(plans.flatMap((plan) => plan.modules)).size;
    const prices = plans.map((plan) => plan.price_monthly);
    const currencies = new Set(plans.map((plan) => plan.currency));
    const priceRange = plans.length === 0
        ? '—'
        : currencies.size > 1
            ? 'Multiple currencies'
            : `${plans[0].currency} ${Math.min(...prices).toLocaleString()} – ${Math.max(...prices).toLocaleString()}`;

    return (
        <>
            <PageTitle title="Subscription plans" detail="Compare the plans currently available for new institution subscriptions." />
            {error && <Panel><p role="alert" className="text-sm text-rose-700">{error}</p></Panel>}
            {!error && loading && <Panel><p className="text-sm text-slate-500">Loading available plans…</p></Panel>}
            {!error && !loading && plans.length === 0 && (
                <Panel><p className="text-sm text-slate-600">No active subscription plans are available.</p></Panel>
            )}
            {!error && !loading && plans.length > 0 && (
                <>
                    <div className="mb-5 grid gap-3 sm:grid-cols-3">
                        {[
                            ['Available plans', plans.length.toLocaleString()],
                            ['Included modules', moduleCount.toLocaleString()],
                            ['Monthly price range', priceRange],
                        ].map(([label, value]) => (
                            <div key={label} className="rounded-xl border border-slate-200 bg-white p-4">
                                <p className="text-sm text-slate-500">{label}</p>
                                <p className="mt-1 text-xl font-semibold text-slate-900">{value}</p>
                            </div>
                        ))}
                    </div>

                    <div className="grid gap-4 lg:grid-cols-2">
                        {plans.map((plan) => (
                            <Panel key={plan.id}>
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <h2 className="text-base font-semibold text-slate-900">{plan.name}</h2>
                                        <p className="mt-1 text-sm text-slate-500">Currently available</p>
                                    </div>
                                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">Active</span>
                                </div>
                                <p className="mt-5">
                                    <span className="text-3xl font-semibold tracking-tight text-slate-900">{plan.currency} {plan.price_monthly.toLocaleString()}</span>
                                    <span className="ml-2 text-sm text-slate-500">per month</span>
                                </p>
                                <div className="mt-5 border-t border-slate-100 pt-4">
                                    <h3 className="text-sm font-semibold text-slate-800">Included modules <span className="font-normal text-slate-500">({plan.modules.length})</span></h3>
                                    {plan.modules.length > 0 ? (
                                        <div className="mt-3 flex flex-wrap gap-2">
                                            {plan.modules.map((module) => (
                                                <span key={module} className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium capitalize text-blue-700">
                                                    {module.replaceAll('-', ' ').replaceAll('_', ' ')}
                                                </span>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="mt-2 text-sm text-slate-500">No modules are assigned to this plan.</p>
                                    )}
                                </div>
                            </Panel>
                        ))}
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
                        <p className="text-sm text-slate-600">Assign a plan when setting up an institution, or review existing subscriptions.</p>
                        <div className="flex flex-wrap gap-2">
                            <Link to="/admin/institutions/create" className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800">Add institution</Link>
                            <Link to="/admin/subscriptions" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">View subscriptions</Link>
                        </div>
                    </div>
                </>
            )}
        </>
    );
}

export function SubscriptionsPage({ expiringOnly = false }: { expiringOnly?: boolean }) {
    const [pageData, setPageData] = useState<AdminSubscriptionPage | null>(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'other'>('all');
    const [expiryFilter, setExpiryFilter] = useState<'all' | 'past_due' | 'upcoming'>('all');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let active = true;

        setLoading(true);
        setError(null);
        api.get<AdminSubscriptionPage>('/api/admin/subscriptions', {
            params: expiringOnly ? { page: currentPage, expiring: 1 } : { page: currentPage },
        })
            .then(({ data }) => {
                if (active) {
                    setPageData(data);
                }
            })
            .catch((reason: unknown) => {
                if (active) {
                    setError(getErrorMessage(reason, 'Unable to load subscriptions.'));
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
    }, [currentPage, expiringOnly]);

    const rows = pageData?.data ?? [];
    const activeCount = rows.filter((row) => row.status === 'active').length;
    const pastDueCount = rows.filter((row) => getDaysUntilExpiry(row.expires_on) < 0).length;
    const upcomingCount = rows.filter((row) => {
        const daysUntilExpiry = getDaysUntilExpiry(row.expires_on);

        return daysUntilExpiry >= 0 && daysUntilExpiry <= 30;
    }).length;
    const filteredRows = rows.filter((row) => {
        const searchableText = `${row.institution?.name ?? ''} ${row.plan?.name ?? ''} ${row.status} ${row.starts_on} ${row.expires_on}`.toLowerCase();
        const matchesSearch = searchableText.includes(search.toLowerCase());
        const daysUntilExpiry = getDaysUntilExpiry(row.expires_on);
        const matchesFilter = expiringOnly
            ? expiryFilter === 'all'
                || (expiryFilter === 'past_due' ? daysUntilExpiry < 0 : daysUntilExpiry >= 0 && daysUntilExpiry <= 30)
            : statusFilter === 'all' || (statusFilter === 'active' ? row.status === 'active' : row.status !== 'active');

        return matchesSearch && matchesFilter;
    });

    return (
        <>
            <PageTitle
                title={expiringOnly ? 'Expiring subscriptions' : 'Subscriptions'}
                detail={expiringOnly
                    ? 'Active subscriptions at or before the 30-day expiry cutoff; past-due records are included.'
                    : 'Review institution plans, monthly prices, and subscription terms.'}
            />
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-500">
                    {expiringOnly ? 'Search and expiry filters apply to the current page.' : 'Amounts are shown in NPR. Search and status filters apply to the current page.'}
                </p>
                <Link
                    to={expiringOnly ? '/admin/subscriptions' : '/admin/subscriptions/expiring'}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                    {expiringOnly ? 'All subscriptions' : 'Expiring subscriptions'}
                </Link>
            </div>

            {error && <Panel><p role="alert" className="text-sm text-rose-700">{error}</p></Panel>}
            {!error && loading && !pageData && <Panel><p className="text-sm text-slate-500">Loading subscriptions…</p></Panel>}
            {!error && pageData && (
                <>
                    <div className="mb-5 grid gap-3 sm:grid-cols-3">
                        {(expiringOnly
                            ? [['Matching subscriptions', pageData.total], ['Past due on this page', pastDueCount], ['Due within 30 days on this page', upcomingCount]]
                            : [['Total subscriptions', pageData.total], ['Records on this page', rows.length], ['Active on this page', activeCount]]
                        ).map(([label, value]) => (
                            <div key={label} className="rounded-xl border border-slate-200 bg-white p-4">
                                <p className="text-sm text-slate-500">{label}</p>
                                <p className="mt-1 text-xl font-semibold text-slate-900">{loading ? '—' : value}</p>
                            </div>
                        ))}
                    </div>

                    <Panel>
                        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <h2 className="font-semibold text-slate-900">{expiringOnly ? 'Subscriptions approaching or past expiry' : 'Institution subscriptions'}</h2>
                                <p className="mt-1 text-sm text-slate-500">Page {pageData.current_page} of {pageData.last_page}</p>
                            </div>
                            <div className="flex flex-col gap-2 sm:flex-row">
                                <input
                                    aria-label={expiringOnly ? 'Search expiring subscriptions' : 'Search subscriptions'}
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                    placeholder="Search institution or plan"
                                    className="h-10 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                                />
                                <select
                                    aria-label={expiringOnly ? 'Filter subscriptions by expiry' : 'Filter subscriptions by status'}
                                    value={expiringOnly ? expiryFilter : statusFilter}
                                    onChange={(event) => {
                                        if (expiringOnly) {
                                            setExpiryFilter(event.target.value as 'all' | 'past_due' | 'upcoming');
                                        } else {
                                            setStatusFilter(event.target.value as 'all' | 'active' | 'other');
                                        }
                                    }}
                                    className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                                >
                                    {expiringOnly ? (
                                        <>
                                            <option value="all">All expiry dates</option>
                                            <option value="past_due">Past due</option>
                                            <option value="upcoming">Due within 30 days</option>
                                        </>
                                    ) : (
                                        <>
                                            <option value="all">All statuses</option>
                                            <option value="active">Active</option>
                                            <option value="other">Other statuses</option>
                                        </>
                                    )}
                                </select>
                            </div>
                        </div>

                        {filteredRows.length === 0 ? (
                            <p className="py-8 text-center text-sm text-slate-500">
                                {rows.length === 0
                                    ? expiringOnly ? 'No active subscriptions are past due or due within the next 30 days.' : 'No subscriptions have been created.'
                                    : 'No subscriptions match these filters on this page.'}
                            </p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="text-slate-500">
                                        <tr>
                                            <th className="py-3 pr-4 font-medium">Institution</th>
                                            <th className="py-3 pr-4 font-medium">Plan</th>
                                            <th className="py-3 pr-4 font-medium">Monthly price</th>
                                            <th className="py-3 pr-4 font-medium">Status</th>
                                            <th className="py-3 pr-4 font-medium">Starts</th>
                                            <th className="py-3 font-medium">{expiringOnly ? 'Expiry details' : 'Expires'}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredRows.map((subscription) => {
                                            const daysUntilExpiry = getDaysUntilExpiry(subscription.expires_on);

                                            return (
                                            <tr key={subscription.id} className="border-t border-slate-100">
                                                <td className="py-3 pr-4 font-medium text-slate-800">
                                                    {subscription.institution ? (
                                                        <Link to={`/admin/institutions/${subscription.institution.id}`} className="text-blue-800 hover:text-blue-900">
                                                            {subscription.institution.name}
                                                        </Link>
                                                    ) : 'Unknown institution'}
                                                </td>
                                                <td className="py-3 pr-4 text-slate-600">{subscription.plan?.name ?? 'Unknown plan'}</td>
                                                <td className="py-3 pr-4 whitespace-nowrap text-slate-700">NPR {subscription.price_monthly.toLocaleString()}</td>
                                                <td className="py-3 pr-4">
                                                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${subscription.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                                                        {subscription.status.replaceAll('_', ' ')}
                                                    </span>
                                                </td>
                                                <td className="py-3 pr-4 whitespace-nowrap text-slate-600">{new Date(subscription.starts_on).toLocaleDateString()}</td>
                                                <td className="py-3 whitespace-nowrap">
                                                    <span className="text-slate-700">{new Date(subscription.expires_on).toLocaleDateString()}</span>
                                                    <span className={`mt-0.5 block text-xs ${daysUntilExpiry < 0 ? 'text-rose-700' : daysUntilExpiry <= 30 ? 'text-amber-700' : 'text-slate-500'}`}>
                                                        {getExpiryLabel(daysUntilExpiry)}
                                                    </span>
                                                </td>
                                            </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        {pageData.last_page > 1 && (
                            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
                                <p className="text-sm text-slate-500">Showing {rows.length} of {pageData.total} subscriptions</p>
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        disabled={currentPage <= 1 || loading}
                                        onClick={() => setCurrentPage((page) => page - 1)}
                                        className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
                                    >
                                        Previous
                                    </button>
                                    <button
                                        type="button"
                                        disabled={currentPage >= pageData.last_page || loading}
                                        onClick={() => setCurrentPage((page) => page + 1)}
                                        className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
                                    >
                                        Next
                                    </button>
                                </div>
                            </div>
                        )}
                    </Panel>
                </>
            )}
        </>
    );
}

function getDaysUntilExpiry(expiresOn: string): number {
    const [year, month, day] = expiresOn.slice(0, 10).split('-').map(Number);
    const expiryDate = Date.UTC(year, month - 1, day);
    const today = new Date();
    const todayDate = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());

    return Math.round((expiryDate - todayDate) / 86_400_000);
}

function getExpiryLabel(daysUntilExpiry: number): string {
    if (daysUntilExpiry < 0) {
        const daysOverdue = Math.abs(daysUntilExpiry);

        return `${daysOverdue} day${daysOverdue === 1 ? '' : 's'} overdue`;
    }

    if (daysUntilExpiry === 0) {
        return 'Due today';
    }

    return `Due in ${daysUntilExpiry} day${daysUntilExpiry === 1 ? '' : 's'}`;
}

export { InstitutionHome } from './dashboard';

interface StudentRow {
    id: number;
    admission_number: string;
    first_name: string;
    last_name: string;
    status: string;
    school_class?: { name: string } | null;
}

function TeacherDetail({
    icon: Icon,
    label,
    value,
}: {
    icon: ComponentType<{ className?: string }>;
    label: string;
    value?: string | null;
}) {
    return (
        <div className="flex items-start gap-3">
            <Icon className="mt-0.5 size-4 shrink-0 text-slate-400" />
            <div>
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-0.5 text-sm text-slate-800">{value || '-'}</p>
            </div>
        </div>
    );
}

export function TeachersPage() {
    type TeacherRow = {
        id: number;
        employee_code: string;
        first_name: string;
        last_name: string;
        gender?: string | null;
        date_of_birth?: string | null;
        email?: string | null;
        phone?: string | null;
        address?: string | null;
        department?: string | null;
        qualification?: string | null;
        specialization?: string | null;
        joining_date?: string | null;
        employment_type?: string | null;
        salary?: number | null;
        status: string;
        created_at?: string;
        class_subjects?: Array<{
            school_class_id: number;
            subject_id: number;
            applicable_section_ids?: number[] | null;
            subject?: { id: number; name: string } | null;
            school_class?: { id: number; name: string } | null;
        }>;
    };
    type TeacherOption = { id: number; name: string; sections?: Array<{ id: number; name: string }>; };
    type TeacherAssignment = { school_class_id: string; section_ids: string[]; subject_ids: string[] };

    const [page, setPage] = useState<{ data: TeacherRow[]; current_page: number; last_page: number; per_page: number; total: number; summary?: { total: number; active: number; inactive: number; new_this_month: number } } | null>(null);
    const [classes, setClasses] = useState<TeacherOption[]>([]);
    const [subjects, setSubjects] = useState<TeacherOption[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [toast, setToast] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const [debounced, setDebounced] = useState('');
    const [filters, setFilters] = useState({ subject_id: '', school_class_id: '', status: '' });
    const [sort, setSort] = useState('name');
    const [direction, setDirection] = useState('asc');
    const [perPage, setPerPage] = useState(10);
    const [current, setCurrent] = useState(1);
    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState<TeacherRow | null>(null);
    const [viewing, setViewing] = useState<TeacherRow | null>(null);
    const [deleting, setDeleting] = useState<TeacherRow | null>(null);
    const [actionMenu, setActionMenu] = useState<number | null>(null);
    const [photo, setPhoto] = useState<File | null>(null);
    const [saving, setSaving] = useState(false);
    const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
    const [form, setForm] = useState({
        employee_code: '', first_name: '', last_name: '', gender: '', date_of_birth: '',
        email: '', phone: '', address: '', department: '', qualification: '',
        specialization: '', joining_date: '', employment_type: '', salary: '', status: 'active',
    });
    const permissions = getWorkspaceUser()?.permissions ?? [];
    const canManage = permissions.includes('teachers.manage');
    const canCreate = permissions.includes('teachers.create') || canManage;
    const canEdit = permissions.includes('teachers.edit') || canManage;
    const canDelete = permissions.includes('teachers.delete') || canManage;
    const canViewSalary = permissions.includes('staff.salary.view') || permissions.includes('finance.manage');

    useEffect(() => {
        const timer = window.setTimeout(() => setDebounced(search), 300);
        return () => window.clearTimeout(timer);
    }, [search]);
    useEffect(() => setCurrent(1), [debounced, filters, sort, direction, perPage]);

    function load() {
        setLoading(true);
        api.get(`/api/institution/teachers`, { params: { search: debounced, page: current, per_page: perPage, ...filters, sort, direction } })
            .then(({ data }) => setPage(data))
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load teachers.')))
            .finally(() => setLoading(false));
    }

    useEffect(() => {
        load();
    }, [debounced, filters, sort, direction, perPage, current, toast]);
    useEffect(() => {
        Promise.all([
            api.get<{ data: TeacherOption[] }>('/api/institution/classes'),
            api.get<{ data: TeacherOption[] }>('/api/institution/subjects'),
        ]).then(([classResult, subjectResult]) => {
            setClasses(classResult.data.data ?? []);
            setSubjects(subjectResult.data.data ?? []);
        }).catch(() => undefined);
    }, []);

    function resetFilters() {
        setSearch('');
        setDebounced('');
        setFilters({ subject_id: '', school_class_id: '', status: '' });
        setSort('name');
        setDirection('asc');
    }

    function openCreate() {
        setEditing(null);
        setPhoto(null);
        setAssignments([]);
        setForm({ employee_code: '', first_name: '', last_name: '', gender: '', date_of_birth: '', email: '', phone: '', address: '', department: '', qualification: '', specialization: '', joining_date: '', employment_type: '', salary: '', status: 'active' });
        setOpen(true);
    }

    function openEdit(teacher: TeacherRow) {
        setEditing(teacher);
        setPhoto(null);
        const grouped = new Map<string, TeacherAssignment>();
        (teacher.class_subjects ?? []).forEach((assignment) => {
            const classId = String(assignment.school_class_id);
            const subjectId = String(assignment.subject_id);
            const current = grouped.get(classId) ?? { school_class_id: classId, section_ids: [], subject_ids: [] };
            if (assignment.applicable_section_ids?.length) {
                current.section_ids = Array.from(new Set([...current.section_ids, ...assignment.applicable_section_ids.map(String)]));
            }
            current.subject_ids = Array.from(new Set([...current.subject_ids, subjectId]));
            grouped.set(classId, current);
        });
        setAssignments(Array.from(grouped.values()));
        setForm({
            employee_code: teacher.employee_code ?? '',
            first_name: teacher.first_name ?? '',
            last_name: teacher.last_name ?? '',
            gender: teacher.gender ?? '',
            date_of_birth: teacher.date_of_birth?.slice(0, 10) ?? '',
            email: teacher.email ?? '',
            phone: teacher.phone ?? '',
            address: teacher.address ?? '',
            department: teacher.department ?? '',
            qualification: teacher.qualification ?? '',
            specialization: teacher.specialization ?? '',
            joining_date: teacher.joining_date?.slice(0, 10) ?? '',
            employment_type: teacher.employment_type ?? '',
            salary: teacher.salary?.toString() ?? '',
            status: teacher.status ?? 'active',
        });
        setOpen(true);
    }

    async function viewTeacher(teacher: TeacherRow) {
        try {
            const { data } = await api.get<{ data: TeacherRow }>(`/api/institution/teachers/${teacher.id}`);
            setViewing(data.data);
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to load teacher details.'));
        }
    }

    async function submitTeacher(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSaving(true);
        setError(null);
        try {
            const body = new FormData();
            Object.entries(form).forEach(([key, value]) => {
                if (value !== '' && (key !== 'salary' || canViewSalary)) body.append(key, value);
            });
            body.append('assignments', JSON.stringify(assignments.map((assignment) => ({
                school_class_id: Number(assignment.school_class_id),
                section_ids: assignment.section_ids.map(Number),
                subject_ids: assignment.subject_ids.map(Number),
            })).filter((assignment) => Number.isFinite(assignment.school_class_id))));
            if (photo) body.append('photo', photo);
            if (editing) {
                await api.post(`/api/institution/teachers/${editing.id}`, body);
                setToast('Teacher updated successfully.');
            } else {
                await api.post('/api/institution/teachers', body);
                setToast('Teacher added successfully.');
            }
            setOpen(false);
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to save the teacher.'));
        } finally {
            setSaving(false);
        }
    }

    async function deleteTeacher() {
        if (!deleting) return;
        try {
            await api.delete(`/api/institution/teachers/${deleting.id}`);
            setDeleting(null);
            setToast('Teacher deleted successfully.');
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to delete the teacher.'));
        }
    }

    const summary = page?.summary ?? { total: 0, active: 0, inactive: 0, new_this_month: 0 };

    return (
        <div className="space-y-5">

            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div><h1 className="text-2xl font-semibold tracking-tight text-slate-900">Teacher Management</h1><p className="mt-1 text-sm text-slate-500">Manage teacher profiles, employment details, and academic assignments.</p></div>
                {canCreate && <button type="button" onClick={openCreate} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800"><UserPlus className="size-4" />Add Teacher</button>}
            </div>
            {toast && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{toast}<button type="button" onClick={() => setToast(null)} className="float-right"><X className="size-4" /></button></div>}
            {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                    { label: 'Total Teachers', value: summary.total, icon: Users, tone: 'bg-indigo-50 text-indigo-700', accent: 'bg-indigo-600' },
                    { label: 'Active Teachers', value: summary.active, icon: UserCheck, tone: 'bg-emerald-50 text-emerald-700', accent: 'bg-emerald-500' },
                    { label: 'Inactive Teachers', value: summary.inactive, icon: BriefcaseBusiness, tone: 'bg-slate-100 text-slate-700', accent: 'bg-slate-500' },
                    { label: 'New This Month', value: summary.new_this_month, icon: UserPlus, tone: 'bg-sky-50 text-sky-700', accent: 'bg-sky-500' },
                ].map((card) => {
                    const Icon = card.icon;
                    return <div key={card.label} className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className={`absolute inset-y-0 left-0 w-1 ${card.accent}`} /><div className="flex items-center justify-between"><div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{card.label}</p><p className="mt-2 text-2xl font-semibold text-slate-900">{card.value}</p></div><div className={`flex size-11 items-center justify-center rounded-xl ${card.tone}`}><Icon className="size-5" /></div></div></div>;
                })}
            </div>

            <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-[minmax(220px,1fr)_180px_180px_180px_auto]">
                    <label className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or phone" className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15" /></label>
                    <select value={filters.subject_id} onChange={(event) => setFilters({ ...filters, subject_id: event.target.value })} className="h-10 rounded-lg border border-slate-200 px-3 text-sm"><option value="">All subjects</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select>
                    <select value={filters.school_class_id} onChange={(event) => setFilters({ ...filters, school_class_id: event.target.value })} className="h-10 rounded-lg border border-slate-200 px-3 text-sm"><option value="">All classes</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
                    <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })} className="h-10 rounded-lg border border-slate-200 px-3 text-sm"><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
                    <button type="button" onClick={resetFilters} className="h-10 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-600 hover:bg-slate-50">Clear all</button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><div className="flex items-center gap-2 text-sm text-slate-600"><FilterIcon className="size-4" /><span>{page?.total ?? 0} teachers</span></div><div className="flex items-center gap-2"><select value={sort} onChange={(event) => setSort(event.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 text-sm"><option value="name">Sort: Name</option><option value="joining_date">Sort: Joining date</option></select><select value={direction} onChange={(event) => setDirection(event.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 text-sm"><option value="asc">Ascending</option><option value="desc">Descending</option></select><select value={perPage} onChange={(event) => setPerPage(Number(event.target.value))} className="h-9 rounded-lg border border-slate-200 px-2 text-sm"><option value={10}>10 / page</option><option value={25}>25 / page</option><option value={50}>50 / page</option><option value={100}>100 / page</option></select></div></div>
                <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left"><thead className="border-y border-slate-100 bg-slate-50/70 text-xs font-semibold uppercase tracking-wide text-slate-500"><tr>{['Profile','Contact','Gender','Qualification','Assigned Subjects','Assigned Classes','Status','Actions'].map((heading)=><th key={heading} className="px-4 py-3">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">
                    {loading ? Array.from({ length: 5 }).map((_, index)=><tr key={index}><td colSpan={8} className="px-4 py-4"><div className="h-10 animate-pulse rounded-lg bg-slate-100" /></td></tr>) : (page?.data ?? []).map((teacher)=>{
                        const assignments = teacher.class_subjects ?? [];
                        const subjectNames = Array.from(new Set(assignments.map((item)=>item.subject?.name).filter(Boolean)));
                        const classNames = Array.from(new Set(assignments.map((item)=>item.school_class?.name).filter(Boolean)));
                        return (
                            <tr key={teacher.id} className="transition hover:bg-slate-50/70">
                                <td className="px-4 py-3"><div className="flex items-center gap-3"><div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">{teacher.first_name[0]}{teacher.last_name[0]}</div><div><p className="font-semibold text-slate-900">{teacher.first_name} {teacher.last_name}</p><p className="text-xs text-slate-500">{teacher.department || 'No department'}</p></div></div></td>
                                <td className="px-4 py-3"><p className="text-sm text-slate-700">{teacher.phone || '-'}</p><p className="mt-0.5 max-w-[180px] truncate text-xs text-slate-500">{teacher.email || '-'}</p></td>
                                <td className="px-4 py-3 text-sm text-slate-600">{teacher.gender ? teacher.gender.replace(/\b\w/g,(c)=>c.toUpperCase()) : '-'}</td>
                                <td className="px-4 py-3 text-sm text-slate-600">{teacher.qualification || '-'}</td>
                                <td className="px-4 py-3 text-sm text-slate-600">{subjectNames.length ? subjectNames.join(', ') : '-'}</td>
                                <td className="px-4 py-3 text-sm text-slate-600">{classNames.length ? classNames.join(', ') : '-'}</td>
                                <td className="px-4 py-3"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${teacher.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>{teacher.status === 'active' ? 'Active' : 'Inactive'}</span></td>
                                <td className="relative px-4 py-3">
                                    <div className="flex justify-end">
                                        <button
                                            type="button"
                                            onClick={() => setActionMenu(actionMenu === teacher.id ? null : teacher.id)}
                                            aria-label={`Actions for ${teacher.first_name} ${teacher.last_name}`}
                                            aria-expanded={actionMenu === teacher.id}
                                            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                                        >
                                            <MoreHorizontal className="size-5" />
                                        </button>
                                    </div>
                                    {actionMenu === teacher.id && (
                                        <div className="absolute right-4 top-[calc(100%-8px)] z-20 w-36 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
                                            <button type="button" onClick={() => { setActionMenu(null); void viewTeacher(teacher); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"><Eye className="size-4" />View</button>
                                            {canEdit && <button type="button" onClick={() => { setActionMenu(null); openEdit(teacher); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700"><Pencil className="size-4" />Edit</button>}
                                            {canDelete && <button type="button" onClick={() => { setActionMenu(null); setDeleting(teacher); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50"><Trash2 className="size-4" />Delete</button>}
                                        </div>
                                    )}
                                </td>
                            </tr>
                        );
                    })}
                    {!loading && (page?.data.length ?? 0) === 0 && <tr><td colSpan={8} className="px-4 py-16 text-center"><Users className="mx-auto size-8 text-slate-300" /><p className="mt-2 font-medium text-slate-700">No teachers found</p><p className="mt-1 text-sm text-slate-500">Try changing your search or filters.</p></td></tr>}
                </tbody></table></div>
                <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-600"><span>Page {page?.current_page ?? 1} of {page?.last_page ?? 1}</span><div className="flex gap-2"><button type="button" disabled={(page?.current_page ?? 1)<=1} onClick={()=>setCurrent((value)=>value-1)} className="h-9 rounded-lg border border-slate-200 px-3 disabled:opacity-40">Previous</button><button type="button" disabled={(page?.current_page ?? 1)>= (page?.last_page ?? 1)} onClick={()=>setCurrent((value)=>value+1)} className="h-9 rounded-lg border border-slate-200 px-3 disabled:opacity-40">Next</button></div></div>
            </section>

            <AnimatePresence>
                {open && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
                        <motion.div initial={{ opacity: 0, y: 12, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-2xl bg-white shadow-2xl">
                            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4"><div><h2 className="text-lg font-semibold text-slate-900">{editing ? 'Edit Teacher' : 'Add Teacher'}</h2><p className="text-sm text-slate-500">Complete the teacher profile.</p></div><button type="button" onClick={() => setOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X className="size-5" /></button></div>
                            <form id="teacher-form" onSubmit={submitTeacher} className="min-h-0 flex-1 overflow-y-auto p-6">
                                <div className="grid gap-5">
                                    <section className="rounded-xl border border-slate-200 p-5"><h3 className="mb-4 text-sm font-semibold text-slate-900">Personal Information</h3><div className="grid gap-4 md:grid-cols-3">
                                        <label className="md:col-span-3 flex items-center gap-4"><span className="flex size-16 items-center justify-center rounded-full bg-indigo-100 text-lg font-semibold text-indigo-700">{photo ? 'Photo' : `${form.first_name[0] || 'T'}${form.last_name[0] || ''}`}</span><span><input type="file" accept="image/*" onChange={(event) => setPhoto(event.target.files?.[0] ?? null)} className="block text-sm text-slate-600" /><span className="mt-1 block text-xs text-slate-400">JPG or PNG, up to 2 MB</span></span></label>
                                        <label><span className="mb-1 block text-xs font-medium text-slate-600">First Name *</span><input required value={form.first_name} onChange={(event)=>setForm({...form,first_name:event.target.value})} className={inputClass} /></label>
                                        <label><span className="mb-1 block text-xs font-medium text-slate-600">Last Name *</span><input required value={form.last_name} onChange={(event)=>setForm({...form,last_name:event.target.value})} className={inputClass} /></label>
                                        <label><span className="mb-1 block text-xs font-medium text-slate-600">Gender</span><select value={form.gender} onChange={(event)=>setForm({...form,gender:event.target.value})} className={inputClass}><option value="">Select</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select></label>
                                        <label><span className="mb-1 block text-xs font-medium text-slate-600">Date of Birth</span><input type="date" value={form.date_of_birth} onChange={(event)=>setForm({...form,date_of_birth:event.target.value})} className={inputClass} /></label>
                                        <label><span className="mb-1 block text-xs font-medium text-slate-600">Phone Number</span><input value={form.phone} onChange={(event)=>setForm({...form,phone:event.target.value})} className={inputClass} /></label>
                                        <label><span className="mb-1 block text-xs font-medium text-slate-600">Email</span><input type="email" value={form.email} onChange={(event)=>setForm({...form,email:event.target.value})} className={inputClass} /></label>
                                        <label className="md:col-span-3"><span className="mb-1 block text-xs font-medium text-slate-600">Address</span><textarea rows={2} value={form.address} onChange={(event)=>setForm({...form,address:event.target.value})} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15" /></label>
                                    </div></section>
                                    <section className="rounded-xl border border-slate-200 p-5"><h3 className="mb-4 text-sm font-semibold text-slate-900">Professional Information</h3><div className="grid gap-4 md:grid-cols-3">
                                        <label><span className="mb-1 block text-xs font-medium text-slate-600">Qualification</span><input value={form.qualification} onChange={(event)=>setForm({...form,qualification:event.target.value})} className={inputClass} /></label>
                                        <label><span className="mb-1 block text-xs font-medium text-slate-600">Specialization</span><input value={form.specialization} onChange={(event)=>setForm({...form,specialization:event.target.value})} className={inputClass} /></label>
                                        <label><span className="mb-1 block text-xs font-medium text-slate-600">Department</span><input value={form.department} onChange={(event)=>setForm({...form,department:event.target.value})} className={inputClass} /></label>
                                        <label><span className="mb-1 block text-xs font-medium text-slate-600">Joining Date</span><input type="date" value={form.joining_date} onChange={(event)=>setForm({...form,joining_date:event.target.value})} className={inputClass} /></label>
                                        <label><span className="mb-1 block text-xs font-medium text-slate-600">Employment Type</span><select value={form.employment_type} onChange={(event)=>setForm({...form,employment_type:event.target.value})} className={inputClass}><option value="">Select</option><option value="full_time">Full Time</option><option value="part_time">Part Time</option><option value="contract">Contract</option><option value="temporary">Temporary</option></select></label>
                                        {canViewSalary && <label><span className="mb-1 block text-xs font-medium text-slate-600">Salary</span><input type="number" min="0" value={form.salary} onChange={(event)=>setForm({...form,salary:event.target.value})} className={inputClass} /></label>}
                                        <label><span className="mb-1 block text-xs font-medium text-slate-600">Employment Status</span><select value={form.status} onChange={(event)=>setForm({...form,status:event.target.value})} className={inputClass}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
                                    </div></section>
                                    <section className="rounded-xl border border-slate-200 p-5">
                                        <div className="mb-4 flex items-center justify-between gap-3">
                                            <div>
                                                <h3 className="text-sm font-semibold text-slate-900">Academic Assignment</h3>
                                                <p className="mt-1 text-xs text-slate-500">Assign this teacher to classes and subjects.</p>
                                            </div>
                                            <button type="button" onClick={() => setAssignments((current) => [...current, { school_class_id: '', section_ids: [], subject_ids: [] }])} className="h-9 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 transition hover:bg-blue-100">+ Add Assignment</button>
                                        </div>
                                        {assignments.length === 0 ? (
                                            <p className="rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-500">No academic assignments added.</p>
                                        ) : (
                                            <div className="space-y-3">
                                                {assignments.map((assignment, index) => {
                                                    const selectedClass = classes.find((item) => String(item.id) === assignment.school_class_id);
                                                    return (
                                                        <div key={index} className="rounded-xl border border-slate-200 p-4">
                                                            <div className="grid gap-4 md:grid-cols-[220px_1fr]">
                                                                <label>
                                                                    <span className="mb-1 block text-xs font-medium text-slate-600">Class</span>
                                                                    <select value={assignment.school_class_id} onChange={(event) => setAssignments((current) => current.map((item, itemIndex) => itemIndex === index ? { school_class_id: event.target.value, section_ids: [], subject_ids: [] } : item))} className={inputClass}>
                                                                        <option value="">Select class</option>
                                                                        {classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                                                                    </select>
                                                                </label>
                                                                <div>
                                                                    <span className="mb-1 block text-xs font-medium text-slate-600">Sections</span>
                                                                    {selectedClass?.sections?.length ? (
                                                                        <div className="flex flex-wrap gap-2">
                                                                            {selectedClass.sections.map((section) => {
                                                                                const checked = assignment.section_ids.includes(String(section.id));
                                                                                return (
                                                                                    <label key={section.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs ${checked ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600'}`}>
                                                                                        <input type="checkbox" checked={checked} onChange={(event) => setAssignments((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, section_ids: event.target.checked ? [...item.section_ids, String(section.id)] : item.section_ids.filter((id) => id !== String(section.id)) } : item))} className="accent-blue-700" />
                                                                                        {section.name}
                                                                                    </label>
                                                                                );
                                                                            })}
                                                                        </div>
                                                                    ) : <p className="py-2 text-xs text-slate-400">Select a class to view sections.</p>}
                                                                </div>
                                                            </div>
                                                            <div className="mt-4">
                                                                <span className="mb-1 block text-xs font-medium text-slate-600">Subjects</span>
                                                                <div className="flex flex-wrap gap-2">
                                                                    {subjects.map((subject) => {
                                                                        const checked = assignment.subject_ids.includes(String(subject.id));
                                                                        return (
                                                                            <label key={subject.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs ${checked ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600'}`}>
                                                                                <input type="checkbox" checked={checked} onChange={(event) => setAssignments((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, subject_ids: event.target.checked ? [...item.subject_ids, String(subject.id)] : item.subject_ids.filter((id) => id !== String(subject.id)) } : item))} className="accent-blue-700" />
                                                                                {subject.name}
                                                                            </label>
                                                                        );
                                                                    })}
                                                                </div>
                                                            </div>
                                                            <div className="mt-3 flex justify-end">
                                                                <button type="button" onClick={() => setAssignments((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="text-xs font-medium text-rose-600 hover:text-rose-700">Remove assignment</button>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </section>
                                </div>
                            </form>
                            <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4"><button type="button" onClick={() => setOpen(false)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-700">Cancel</button><button type="submit" form="teacher-form" disabled={saving} className="h-10 rounded-lg bg-blue-700 px-5 text-sm font-semibold text-white disabled:opacity-60">{saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Teacher'}</button></div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {viewing && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewing(null); }}>
                    <motion.div initial={{ y: 12, scale: .98 }} animate={{ y: 0, scale: 1 }} className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl"><div className="flex items-start justify-between border-b border-slate-100 p-6"><div className="flex items-center gap-4"><div className="flex size-16 items-center justify-center rounded-full bg-indigo-100 text-xl font-semibold text-indigo-700">{viewing.first_name[0]}{viewing.last_name[0]}</div><div><h2 className="text-xl font-semibold text-slate-900">{viewing.first_name} {viewing.last_name}</h2>                    <p className="mt-1 text-sm text-slate-500">{viewing.department || 'No department'}</p></div></div><button type="button" onClick={() => setViewing(null)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X className="size-5" /></button></div><div className="grid max-h-[70vh] gap-5 overflow-y-auto p-6 md:grid-cols-2"><div className="space-y-3 rounded-xl border border-slate-200 p-4"><h3 className="font-semibold text-slate-900">Personal Details</h3><TeacherDetail icon={Phone} label="Phone" value={viewing.phone} /><TeacherDetail icon={Mail} label="Email" value={viewing.email} /><TeacherDetail icon={MapPin} label="Address" value={viewing.address} /><TeacherDetail icon={CalendarDays} label="Date of Birth" value={viewing.date_of_birth?.slice(0,10)} /><TeacherDetail icon={UserRound} label="Gender" value={viewing.gender} /></div><div className="space-y-3 rounded-xl border border-slate-200 p-4"><h3 className="font-semibold text-slate-900">Employment</h3><TeacherDetail icon={Award} label="Qualification" value={viewing.qualification} /><TeacherDetail icon={BriefcaseBusiness} label="Specialization" value={viewing.specialization} /><TeacherDetail icon={CalendarDays} label="Joining Date" value={viewing.joining_date?.slice(0,10)} /><TeacherDetail icon={Users} label="Employment Type" value={viewing.employment_type?.replace('_',' ')} /><TeacherDetail icon={UserCheck} label="Status" value={viewing.status === 'active' ? 'Active' : 'Inactive'} /></div><div className="md:col-span-2 rounded-xl border border-slate-200 p-4"><h3 className="mb-3 font-semibold text-slate-900">Academic Assignment</h3><div className="grid gap-3 sm:grid-cols-2"><div><p className="text-xs font-medium text-slate-500">Classes</p><p className="mt-1 text-sm text-slate-800">{Array.from(new Set((viewing.class_subjects ?? []).map((item)=>item.school_class?.name).filter(Boolean))).join(', ') || '-'}</p></div><div><p className="text-xs font-medium text-slate-500">Subjects</p><p className="mt-1 text-sm text-slate-800">{Array.from(new Set((viewing.class_subjects ?? []).map((item)=>item.subject?.name).filter(Boolean))).join(', ') || '-'}</p></div></div></div></div></motion.div>
                </motion.div>
            )}

            {deleting && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"><div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"><div className="flex size-11 items-center justify-center rounded-full bg-rose-50 text-rose-700"><Trash2 className="size-5" /></div><h2 className="mt-4 text-lg font-semibold text-slate-900">Delete teacher?</h2><p className="mt-2 text-sm text-slate-600">Remove {deleting.first_name} {deleting.last_name} from the teacher directory?</p><div className="mt-6 flex justify-end gap-2"><button type="button" onClick={()=>setDeleting(null)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-700">Cancel</button><button type="button" onClick={deleteTeacher} className="h-10 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white">Delete</button></div></div></motion.div>}
        </div>
    );
}

export function AcademicsPage() {
    const [classes, setClasses] = useState<Array<{ id: number; name: string }>>([]);
    const [subjects, setSubjects] = useState<Array<{ id: number; name: string; code: string }>>([]);
    const [sessions, setSessions] = useState<Array<{ id: number; name: string; is_current: boolean }>>([]);

    function load() {
        api.get<{ data: Array<{ id: number; name: string }> }>('/api/institution/classes').then(({ data }) => setClasses(data.data));
        api.get<{ data: Array<{ id: number; name: string; code: string }> }>('/api/institution/subjects').then(({ data }) => setSubjects(data.data));
        api.get<{ data: Array<{ id: number; name: string; is_current: boolean }> }>('/api/institution/sessions').then(({ data }) => setSessions(data.data));
    }

    useEffect(() => {
        load();
    }, []);

    async function addClass(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        await api.post('/api/institution/classes', Object.fromEntries(new FormData(form).entries()));
        form.reset();
        load();
    }

    async function addSubject(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        await api.post('/api/institution/subjects', Object.fromEntries(new FormData(form).entries()));
        form.reset();
        load();
    }

    async function addSession(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        const payload = Object.fromEntries(new FormData(form).entries());
        await api.post('/api/institution/sessions', { ...payload, is_current: true });
        form.reset();
        load();
    }

    return (
        <>
            <PageTitle title="Academics" detail="Sessions, classes, and subjects for this campus." />
            <div className="grid gap-4 lg:grid-cols-3">
                <Panel>
                    <h2 className="mb-3 font-semibold">Session</h2>
                    <form onSubmit={addSession} className="space-y-2">
                        <input name="name" required placeholder="2082" className={inputClass} />
                        <input name="starts_on" type="date" required className={inputClass} />
                        <input name="ends_on" type="date" required className={inputClass} />
                        <button className="h-10 rounded-xl bg-blue-700 px-4 text-sm text-white">Save session</button>
                    </form>
                    <ul className="mt-3 text-sm text-slate-600">{sessions.map((session) => <li key={session.id}>{session.name}{session.is_current ? ' · current' : ''}</li>)}</ul>
                </Panel>
                <Panel>
                    <h2 className="mb-3 font-semibold">Class</h2>
                    <form onSubmit={addClass} className="space-y-2">
                        <input name="name" required placeholder="Grade 8" className={inputClass} />
                        <input name="section" placeholder="Section A" className={inputClass} />
                        <input name="code" placeholder="Class code" className={inputClass} />
                        <button className="h-10 rounded-xl bg-blue-700 px-4 text-sm text-white">Save class</button>
                    </form>
                    <ul className="mt-3 text-sm text-slate-600">{classes.map((item) => <li key={item.id}>{item.name}</li>)}</ul>
                </Panel>
                <Panel>
                    <h2 className="mb-3 font-semibold">Subject</h2>
                    <form onSubmit={addSubject} className="space-y-2">
                        <input name="name" required placeholder="Mathematics" className={inputClass} />
                        <input name="code" required placeholder="MATH" className={inputClass} />
                        <button className="h-10 rounded-xl bg-blue-700 px-4 text-sm text-white">Save subject</button>
                    </form>
                    <ul className="mt-3 text-sm text-slate-600">{subjects.map((subject) => <li key={subject.id}>{subject.name} · {subject.code}</li>)}</ul>
                </Panel>
            </div>
        </>
    );
}

interface AttendanceRow {
    id: number;
    student_id: number;
    attended_on: string;
    status: string;
    student?: {
        first_name: string;
        last_name: string;
        admission_number: string;
        school_class?: { name: string } | null;
        section?: { name: string } | null;
    } | null;
}

interface AttendanceClassSummary {
    id: number;
    name: string;
    students_total: number;
    marked_total: number;
    present: number;
    absent: number;
    late: number;
    unmarked: number;
}

type AttendanceStatus = 'present' | 'absent' | 'late';

interface AttendanceRosterStudent {
    id: number;
    first_name: string;
    last_name: string;
    admission_number: string;
    attendance_status: AttendanceStatus | null;
}

interface AttendanceClassOption {
    id: number;
    name: string;
    sections: Array<{ id: number; name: string }>;
}

const attendanceStatusOptions: Array<{ value: AttendanceStatus; label: string; selectedClass: string }> = [
    { value: 'present', label: 'Present', selectedClass: 'bg-emerald-600 text-white shadow-sm' },
    { value: 'absent', label: 'Absent', selectedClass: 'bg-rose-600 text-white shadow-sm' },
    { value: 'late', label: 'Late', selectedClass: 'bg-amber-500 text-white shadow-sm' },
];

export function AttendancePage() {
    const [records, setRecords] = useState<AttendanceRow[]>([]);
    const [classSummaries, setClassSummaries] = useState<AttendanceClassSummary[]>([]);
    const [classOptions, setClassOptions] = useState<AttendanceClassOption[]>([]);
    const [roster, setRoster] = useState<AttendanceRosterStudent[]>([]);
    const [attendanceStatuses, setAttendanceStatuses] = useState<Record<number, AttendanceStatus>>({});
    const [selectedClassId, setSelectedClassId] = useState('');
    const [selectedSectionId, setSelectedSectionId] = useState('');
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [isRosterLoading, setIsRosterLoading] = useState(false);
    const [isSavingAttendance, setIsSavingAttendance] = useState(false);
    const attendanceRequestId = useRef(0);
    const canManageAttendance = getWorkspaceUser()?.permissions.includes('attendance.manage') ?? false;
    const [attendanceDate, setAttendanceDate] = useState(() => {
        const now = new Date();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');

        return `${now.getFullYear()}-${month}-${day}`;
    });

    function loadRecords() {
        const requestId = ++attendanceRequestId.current;
        setError(null);
        setRoster([]);
        setAttendanceStatuses({});
        setIsRosterLoading(selectedClassId !== '');

        api.get<{
            data: AttendanceRow[];
            class_summaries: AttendanceClassSummary[];
            class_options: AttendanceClassOption[];
            roster: AttendanceRosterStudent[];
        }>('/api/institution/attendance', {
            params: {
                date: attendanceDate,
                school_class_id: selectedClassId || undefined,
                section_id: selectedSectionId || undefined,
            },
        })
            .then(({ data }) => {
                if (attendanceRequestId.current !== requestId) {
                    return;
                }

                setRecords(data.data ?? []);
                setClassSummaries(data.class_summaries ?? []);
                setClassOptions(data.class_options ?? []);
                const nextRoster = data.roster ?? [];
                const nextStatuses: Record<number, AttendanceStatus> = {};
                nextRoster.forEach((student) => {
                    nextStatuses[student.id] = student.attendance_status ?? 'present';
                });
                setRoster(nextRoster);
                setAttendanceStatuses(nextStatuses);
            })
            .catch((reason: unknown) => {
                if (attendanceRequestId.current === requestId) {
                    setError(getErrorMessage(reason, 'Unable to load attendance.'));
                }
            })
            .finally(() => {
                if (attendanceRequestId.current === requestId) {
                    setIsRosterLoading(false);
                }
            });
    }

    useEffect(() => {
        loadRecords();
    }, [attendanceDate, selectedClassId, selectedSectionId]);

    async function submitBulkAttendance(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError(null);
        setMessage(null);
        if (!selectedClassId || roster.length === 0) {
            setError('Select a class with active students before saving attendance.');
            return;
        }

        setIsSavingAttendance(true);
        try {
            await api.post('/api/institution/attendance/bulk', {
                school_class_id: Number(selectedClassId),
                section_id: selectedSectionId ? Number(selectedSectionId) : null,
                attended_on: attendanceDate,
                records: roster.map((student) => ({
                    student_id: student.id,
                    status: attendanceStatuses[student.id] ?? 'present',
                })),
            });
            setMessage(`Attendance saved for ${roster.length} students.`);
            loadRecords();
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to save attendance.'));
        } finally {
            setIsSavingAttendance(false);
        }
    }

    function setAllStudentsPresent() {
        const allPresent: Record<number, AttendanceStatus> = {};
        roster.forEach((student) => {
            allPresent[student.id] = 'present';
        });
        setAttendanceStatuses(allPresent);
    }

    const statusTotals = roster.reduce<Record<AttendanceStatus, number>>((totals, student) => {
        totals[attendanceStatuses[student.id] ?? 'present'] += 1;

        return totals;
    }, { present: 0, absent: 0, late: 0 });

    const sortedRecords = [...records].sort((first, second) => {
        const firstClass = first.student?.school_class?.name ?? 'Unassigned class';
        const secondClass = second.student?.school_class?.name ?? 'Unassigned class';
        const classOrder = firstClass.localeCompare(secondClass);

        if (classOrder !== 0) {
            return classOrder;
        }

        const firstSection = first.student?.section?.name ?? '';
        const secondSection = second.student?.section?.name ?? '';
        const sectionOrder = firstSection.localeCompare(secondSection);

        if (sectionOrder !== 0) {
            return sectionOrder;
        }

        return `${first.student?.first_name ?? ''} ${first.student?.last_name ?? ''}`
            .localeCompare(`${second.student?.first_name ?? ''} ${second.student?.last_name ?? ''}`);
    });

    return (
        <>
            <PageTitle title="Student attendance" detail="Choose a class and mark the whole roster for the selected date." />
            {message && <p className="mb-3 text-sm text-emerald-700">{message}</p>}
            {error && <p className="mb-3 text-sm text-rose-700">{error}</p>}
            <div className="mb-3 grid gap-3 sm:grid-cols-3">
                <label className="text-sm font-medium text-slate-700">
                    Attendance date
                    <input
                        type="date"
                        value={attendanceDate}
                        onChange={(event) => {
                            if (event.target.value) {
                                setAttendanceDate(event.target.value);
                            }
                        }}
                        className={`${inputClass} mt-1`}
                    />
                </label>
                <label className="text-sm font-medium text-slate-700">
                    Class
                    <select
                        value={selectedClassId}
                        onChange={(event) => {
                            setSelectedClassId(event.target.value);
                            setSelectedSectionId('');
                        }}
                        className={`${inputClass} mt-1`}
                    >
                        <option value="">All classes</option>
                        {classOptions.map((schoolClass) => (
                            <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name}</option>
                        ))}
                    </select>
                </label>
                <label className="text-sm font-medium text-slate-700">
                    Section
                    <select
                        value={selectedSectionId}
                        onChange={(event) => setSelectedSectionId(event.target.value)}
                        disabled={!selectedClassId}
                        className={`${inputClass} mt-1 disabled:cursor-not-allowed disabled:bg-slate-100`}
                    >
                        <option value="">All sections</option>
                        {classOptions
                            .find((schoolClass) => String(schoolClass.id) === selectedClassId)
                            ?.sections.map((section) => (
                                <option key={section.id} value={section.id}>{section.name}</option>
                            ))}
                    </select>
                </label>
            </div>
            {canManageAttendance && <Panel>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h2 className="font-semibold text-slate-900">Mark class attendance</h2>
                    </div>
                    {roster.length > 0 && (
                        <button
                            type="button"
                            onClick={setAllStudentsPresent}
                            disabled={isRosterLoading || isSavingAttendance}
                            className="h-10 shrink-0 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                        >
                            Mark all present
                        </button>
                    )}
                </div>
                {!selectedClassId && <p className="mt-4 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-800">Choose a class above to load its student roster.</p>}
                {selectedClassId && isRosterLoading && <p className="mt-4 text-sm text-slate-500">Loading students…</p>}
                {selectedClassId && !isRosterLoading && roster.length === 0 && <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">No active students are assigned to this class and section.</p>}
                {roster.length > 0 && !isRosterLoading && (
                    <form onSubmit={submitBulkAttendance} className="mt-4">
                        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium">
                            <span className="text-emerald-700">Present {statusTotals.present}</span>
                            <span className="text-rose-700">Absent {statusTotals.absent}</span>
                            <span className="text-amber-700">Late {statusTotals.late}</span>
                        </div>
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <table className="w-full min-w-[560px] text-left text-sm">
                                <thead className="bg-slate-50 text-slate-500">
                                    <tr>
                                        <th className="px-4 py-3 font-medium">Student</th>
                                        <th className="px-4 py-3 font-medium">Admission number</th>
                                        <th className="px-4 py-3 text-right font-medium">Attendance</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {roster.map((student) => (
                                        <tr key={student.id} className="border-t border-slate-100">
                                            <td className="px-4 py-3 font-medium text-slate-900">{student.first_name} {student.last_name}</td>
                                            <td className="px-4 py-3 text-slate-600">{student.admission_number}</td>
                                            <td className="px-4 py-3 text-right">
                                                <div className="ml-auto inline-flex rounded-lg bg-slate-100 p-1" role="group" aria-label={`${student.first_name} ${student.last_name} attendance status`}>
                                                    {attendanceStatusOptions.map((option) => {
                                                        const isSelected = attendanceStatuses[student.id] === option.value;

                                                        return (
                                                            <button
                                                                key={option.value}
                                                                type="button"
                                                                aria-pressed={isSelected}
                                                                disabled={isSavingAttendance}
                                                                onClick={() => setAttendanceStatuses((current) => ({ ...current, [student.id]: option.value }))}
                                                                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${isSelected ? option.selectedClass : 'text-slate-600 hover:bg-white'}`}
                                                            >
                                                                {option.label}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <div className="mt-4 flex justify-end">
                            <button
                                type="submit"
                                disabled={isSavingAttendance || isRosterLoading}
                                className="h-11 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {isSavingAttendance ? 'Saving…' : `Save attendance for ${roster.length} students`}
                            </button>
                        </div>
                    </form>
                )}
            </Panel>}
            <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                <h2 className="px-4 pt-4 text-base font-semibold text-slate-900">Class-wise attendance</h2>
                <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-slate-500">
                        <tr>
                            {['Class', 'Students', 'Present', 'Absent', 'Late', 'Not marked'].map((heading) => <th key={heading} className="px-4 py-3 font-medium">{heading}</th>)}
                        </tr>
                    </thead>
                    <tbody>
                        {classSummaries.map((summary) => (
                            <tr key={summary.id} className="border-t border-slate-100">
                                <td className="px-4 py-3 font-medium text-slate-900">{summary.name}</td>
                                <td className="px-4 py-3">{summary.students_total}</td>
                                <td className="px-4 py-3">{summary.present}</td>
                                <td className="px-4 py-3">{summary.absent}</td>
                                <td className="px-4 py-3">{summary.late}</td>
                                <td className="px-4 py-3">{summary.unmarked}</td>
                            </tr>
                        ))}
                        {classSummaries.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No classes found.</td></tr>}
                    </tbody>
                </table>
            </div>
            <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-slate-500">
                        <tr>
                            {['Class', 'Section', 'Student', 'Admission number', 'Date', 'Status'].map((heading) => <th key={heading} className="px-4 py-3 font-medium">{heading}</th>)}
                        </tr>
                    </thead>
                    <tbody>
                        {sortedRecords.map((record) => (
                            <tr key={record.id} className="border-t border-slate-100">
                                <td className="px-4 py-3">{record.student?.school_class?.name ?? '—'}</td>
                                <td className="px-4 py-3">{record.student?.section?.name ?? '—'}</td>
                                <td className="px-4 py-3">{record.student ? `${record.student.first_name} ${record.student.last_name}` : '—'}</td>
                                <td className="px-4 py-3">{record.student?.admission_number ?? '—'}</td>
                                <td className="px-4 py-3">{record.attended_on?.slice(0, 10)}</td>
                                <td className="px-4 py-3 capitalize">{record.status}</td>
                            </tr>
                        ))}
                        {records.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No attendance saved yet.</td></tr>}
                    </tbody>
                </table>
            </div>
        </>
    );
}

interface InvoiceRow {
    id: number;
    number: string;
    amount: number;
    paid_amount: number;
    status: string;
    student?: { first_name: string; last_name: string };
}

export function InvoicesPage() {
    const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
    const [students, setStudents] = useState<StudentRow[]>([]);
    const [feeStructures, setFeeStructures] = useState<Array<{ id: number; name: string; amount: number; due_day: number | null; due_date: string | null }>>([]);
    const [selectedStructureId, setSelectedStructureId] = useState<string>('');
    const [amount, setAmount] = useState<string>('');
    const [description, setDescription] = useState<string>('');
    const [issuedOn, setIssuedOn] = useState<string>(() => new Date().toISOString().slice(0, 10));
    const [dueOn, setDueOn] = useState<string>(() => {
        const d = new Date();
        d.setDate(d.getDate() + 15);
        return d.toISOString().slice(0, 10);
    });
    const [error, setError] = useState<string | null>(null);

    function load() {
        api.get<{ data: InvoiceRow[] }>('/api/institution/invoices').then(({ data }) => setInvoices(data.data));
        api.get<{ data: StudentRow[] }>('/api/institution/students').then(({ data }) => setStudents(data.data));
        api.get<{ data: Array<{ id: number; name: string; amount: number; due_day: number | null; due_date: string | null }> }>('/api/institution/fee-structures?per_page=100')
            .then(({ data }) => setFeeStructures(data.data ?? []))
            .catch(() => {});
    }

    useEffect(() => {
        load();
    }, []);

    function handleStructureChange(id: string) {
        setSelectedStructureId(id);
        const match = feeStructures.find((s) => String(s.id) === id);
        if (match) {
            setAmount(String(match.amount));
            setDescription(match.name);
            if (match.due_date) {
                setDueOn(match.due_date.slice(0, 10));
            } else if (match.due_day) {
                const now = new Date();
                const d = new Date(now.getFullYear(), now.getMonth(), match.due_day);
                if (d < now) {
                    d.setMonth(d.getMonth() + 1);
                }
                setDueOn(d.toISOString().slice(0, 10));
            }
        }
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        const payload = Object.fromEntries(new FormData(form).entries());
        try {
            await api.post('/api/institution/invoices', {
                ...payload,
                student_id: Number(payload.student_id),
                fee_structure_id: selectedStructureId ? Number(selectedStructureId) : null,
                description: description || null,
                amount: Number(amount || payload.amount),
                issued_on: issuedOn,
                due_on: dueOn,
            });
            form.reset();
            setSelectedStructureId('');
            setAmount('');
            setDescription('');
            load();
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to issue the invoice.'));
        }
    }

    return (
        <>
            <PageTitle title="Invoices" detail="Issuing an invoice posts a receivable and fee income. Amounts are in NPR." />
            {error && <p className="mb-3 text-sm text-rose-700">{error}</p>}
            <Panel>
                <form onSubmit={submit} className="space-y-3">
                    <div className="grid gap-3 md:grid-cols-3">
                        <select
                            value={selectedStructureId}
                            onChange={(e) => handleStructureChange(e.target.value)}
                            className={inputClass}
                        >
                            <option value="">Apply Fee Structure (Optional)</option>
                            {feeStructures.map((structure) => (
                                <option key={structure.id} value={structure.id}>
                                    {structure.name} (NPR {structure.amount.toLocaleString()})
                                </option>
                            ))}
                        </select>

                        <select name="student_id" required className={inputClass}>
                            <option value="">Select Student *</option>
                            {students.map((student) => (
                                <option key={student.id} value={student.id}>
                                    {student.first_name} {student.last_name} ({student.admission_number})
                                </option>
                            ))}
                        </select>

                        <input
                            name="amount"
                            type="number"
                            min={1}
                            required
                            placeholder="Amount (NPR) *"
                            value={amount}
                            onChange={(e) => setAmount(e.target.value)}
                            className={inputClass}
                        />
                    </div>

                    <div className="grid gap-3 md:grid-cols-4">
                        <input
                            name="description"
                            type="text"
                            placeholder="Bill description / items note"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            className={`md:col-span-2 ${inputClass}`}
                        />
                        <input
                            name="issued_on"
                            type="date"
                            required
                            value={issuedOn}
                            onChange={(e) => setIssuedOn(e.target.value)}
                            className={inputClass}
                        />
                        <input
                            name="due_on"
                            type="date"
                            required
                            value={dueOn}
                            onChange={(e) => setDueOn(e.target.value)}
                            className={inputClass}
                        />
                    </div>

                    <div className="flex justify-end pt-1">
                        <button className="h-11 rounded-xl bg-blue-700 px-6 text-sm font-semibold text-white hover:bg-blue-800">
                            Issue invoice
                        </button>
                    </div>
                </form>
            </Panel>
            <ul className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-5">
                {invoices.map((invoice: any) => (
                    <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                        <div>
                            <span className="font-semibold text-slate-800">{invoice.number}</span>
                            <span className="ml-2 text-slate-600">· {invoice.student?.first_name} {invoice.student?.last_name}</span>
                            {invoice.fee_structure?.name && (
                                <span className="ml-2 inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                                    {invoice.fee_structure.name}
                                </span>
                            )}
                        </div>
                        <span className="text-slate-500">NPR {invoice.amount.toLocaleString()} · paid {invoice.paid_amount.toLocaleString()} · <span className={`font-medium ${invoice.status === 'paid' ? 'text-emerald-700' : 'text-amber-700'}`}>{invoice.status}</span></span>
                    </li>
                ))}
            </ul>
        </>
    );
}

export function PaymentsPage() {
    const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
    const [paymentMethods, setPaymentMethods] = useState<Array<{ id: number; name: string; code: string; enabled: boolean; instructions?: string }>>([]);
    const [selectedMethod, setSelectedMethod] = useState<string>('cash');
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    function loadInvoices() {
        api.get<{ data: InvoiceRow[] }>('/api/institution/invoices').then(({ data }) => setInvoices(data.data.filter((invoice) => invoice.status !== 'paid')));
        api.get<{ data: Array<{ id: number; name: string; code: string; enabled: boolean; instructions?: string }> }>('/api/institution/payment-methods')
            .then(({ data }) => {
                const methods = (data.data ?? []).filter((m) => m.enabled);
                setPaymentMethods(methods);
                if (methods.length > 0 && !methods.some((m) => m.code === selectedMethod)) {
                    setSelectedMethod(methods[0].code);
                }
            })
            .catch(() => {});
    }

    useEffect(() => {
        loadInvoices();
    }, []);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
        try {
            await api.post(`/api/institution/invoices/${payload.invoice_id}/payments`, {
                amount: Number(payload.amount),
                paid_on: payload.paid_on,
                method: payload.method,
            });
            setMessage('Receipt posted. Cash/Bank increased and the receivable decreased.');
            setError(null);
            loadInvoices();
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to collect this payment.'));
        }
    }

    const currentMethodInfo = paymentMethods.find((m) => m.code === selectedMethod);

    return (
        <>
            <PageTitle title="Fee collection" detail="Partial payments are allowed. Supports Cash, Bank, eSewa, Khalti, and digital methods." />
            {message && <p className="mb-3 text-sm text-emerald-700">{message}</p>}
            {error && <p className="mb-3 text-sm text-rose-700">{error}</p>}
            <Panel>
                <form onSubmit={submit} className="space-y-3">
                    <div className="grid gap-3 md:grid-cols-4">
                        <select name="invoice_id" required className={inputClass}>
                            <option value="">Select open invoice *</option>
                            {invoices.map((invoice) => (
                                <option key={invoice.id} value={invoice.id}>
                                    {invoice.number} · due NPR {(invoice.amount - invoice.paid_amount).toLocaleString()}
                                </option>
                            ))}
                        </select>
                        <input name="amount" type="number" min={1} required placeholder="Amount (NPR) *" className={inputClass} />
                        <input name="paid_on" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className={inputClass} />
                        <select
                            name="method"
                            className={inputClass}
                            value={selectedMethod}
                            onChange={(e) => setSelectedMethod(e.target.value)}
                        >
                            {paymentMethods.length > 0 ? (
                                paymentMethods.map((m) => (
                                    <option key={m.id} value={m.code}>
                                        {m.name}
                                    </option>
                                ))
                            ) : (
                                <>
                                    <option value="cash">Cash</option>
                                    <option value="bank">Bank Transfer</option>
                                    <option value="esewa">eSewa</option>
                                    <option value="khalti">Khalti</option>
                                    <option value="online">Online / Card</option>
                                </>
                            )}
                        </select>
                    </div>

                    {currentMethodInfo?.instructions && (
                        <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                            <span className="font-semibold text-slate-700">Payment Instruction: </span>
                            {currentMethodInfo.instructions}
                        </div>
                    )}

                    <div className="flex justify-end pt-1">
                        <button className="h-11 rounded-xl bg-blue-700 px-6 text-sm font-semibold text-white hover:bg-blue-800">
                            Collect payment
                        </button>
                    </div>
                </form>
            </Panel>
        </>
    );
}

export function DocumentsPage() {
    const categories = [
        ['policy', 'Policies'],
        ['academic', 'Academic resources'],
        ['forms', 'Forms & templates'],
        ['circular', 'Circulars'],
        ['other', 'Other'],
    ] as const;
    const [documents, setDocuments] = useState<Array<{
        id: number;
        title: string;
        category: string;
        description: string | null;
        original_name: string;
        mime_type: string | null;
        file_size: number;
        created_at: string;
    }>>([]);
    const [search, setSearch] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [page, setPage] = useState(1);
    const [lastPage, setLastPage] = useState(1);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [viewing, setViewing] = useState<(typeof documents)[number] | null>(null);
    const [editing, setEditing] = useState<(typeof documents)[number] | null>(null);

    async function loadDocuments(): Promise<void> {
        setLoading(true);
        setError(null);
        try {
            const { data } = await api.get<{ data: typeof documents; last_page: number; total: number }>('/api/institution/documents', {
                params: { search: search || undefined, category: categoryFilter || undefined, page },
            });
            setDocuments(data.data);
            setLastPage(data.last_page);
            setTotal(data.total);
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to load institution documents.'));
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        void loadDocuments();
    }, [search, categoryFilter, page]);

    async function uploadDocument(event: FormEvent<HTMLFormElement>): Promise<void> {
        event.preventDefault();
        const form = event.currentTarget;
        setSubmitting(true);
        setError(null);
        setMessage(null);
        try {
            await api.post('/api/institution/documents', new FormData(form));
            form.reset();
            setMessage('Document uploaded.');
            if (page !== 1) {
                setPage(1);
            } else {
                await loadDocuments();
            }
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to upload the document.'));
        } finally {
            setSubmitting(false);
        }
    }

    async function updateDocument(event: FormEvent<HTMLFormElement>): Promise<void> {
        event.preventDefault();
        if (!editing) {
            return;
        }
        const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
        setSubmitting(true);
        setError(null);
        try {
            await api.patch(`/api/institution/documents/${editing.id}`, payload);
            setEditing(null);
            setMessage('Document details updated.');
            await loadDocuments();
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to update document details.'));
        } finally {
            setSubmitting(false);
        }
    }

    async function deleteDocument(document: (typeof documents)[number]): Promise<void> {
        if (!window.confirm(`Delete "${document.title}"? This also removes the uploaded file.`)) {
            return;
        }
        setError(null);
        setMessage(null);
        try {
            await api.delete(`/api/institution/documents/${document.id}`);
            setMessage('Document deleted.');
            if (documents.length === 1 && page > 1) {
                setPage(page - 1);
            } else {
                await loadDocuments();
            }
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to delete the document.'));
        }
    }

    return (
        <div className="space-y-5">
            <PageTitle title="Institution documents" detail="A shared library for policies, academic resources, forms, and circulars. Staff personal documents remain in Staff Management." />
            {message && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}
            {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
            <div className="grid gap-5 xl:grid-cols-[0.85fr_1.15fr]">
                <Panel>
                    <div className="mb-5 flex items-center gap-3">
                        <span className="flex size-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Upload className="size-5" /></span>
                        <div>
                            <h2 className="font-semibold text-slate-900">Add a document</h2>
                            <p className="text-sm text-slate-500">PDF, Office files, or images up to 10 MB.</p>
                        </div>
                    </div>
                    <form onSubmit={uploadDocument} className="space-y-3">
                        <label className="block text-sm">
                            <span className="mb-1.5 block font-medium text-slate-700">Title</span>
                            <input name="title" required maxLength={200} className={inputClass} />
                        </label>
                        <label className="block text-sm">
                            <span className="mb-1.5 block font-medium text-slate-700">Category</span>
                            <select name="category" required className={inputClass}>
                                {categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                            </select>
                        </label>
                        <label className="block text-sm">
                            <span className="mb-1.5 block font-medium text-slate-700">Description <span className="font-normal text-slate-400">(optional)</span></span>
                            <textarea name="description" maxLength={2000} rows={3} className="w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
                        </label>
                        <label className="block text-sm">
                            <span className="mb-1.5 block font-medium text-slate-700">File</span>
                            <input
                                name="file"
                                type="file"
                                required
                                accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png"
                                className="block w-full rounded-xl border border-slate-200 p-2 text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700"
                            />
                        </label>
                        <button disabled={submitting} className="h-11 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60">
                            {submitting ? 'Uploading…' : 'Upload document'}
                        </button>
                    </form>
                </Panel>
                <Panel>
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="font-semibold text-slate-900">Library</h2>
                            <p className="mt-1 text-sm text-slate-500">{total} document{total === 1 ? '' : 's'}</p>
                        </div>
                        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                            <label className="relative block w-full sm:w-64">
                                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                                <input aria-label="Search documents" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search documents" className={`${inputClass} pl-9`} />
                            </label>
                            <select aria-label="Filter by document category" value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setPage(1); }} className={inputClass}>
                                <option value="">All categories</option>
                                {categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                            </select>
                        </div>
                    </div>
                    {loading ? (
                        <p className="py-8 text-center text-sm text-slate-500">Loading documents…</p>
                    ) : documents.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center">
                            <FileText className="mx-auto size-8 text-slate-300" />
                            <p className="mt-3 text-sm font-medium text-slate-700">{search ? 'No matching documents' : 'No documents yet'}</p>
                            <p className="mt-1 text-sm text-slate-500">Upload an institution resource to get started.</p>
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {documents.map((document) => (
                                <article key={document.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="flex min-w-0 items-start gap-3">
                                        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><FileText className="size-4" /></span>
                                        <div className="min-w-0">
                                            <h3 className="truncate text-sm font-semibold text-slate-800">{document.title}</h3>
                                            <p className="mt-1 truncate text-xs text-slate-500">{document.original_name} · {formatDocumentSize(document.file_size)}</p>
                                            <span className="mt-2 inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium capitalize text-slate-600">{categories.find(([value]) => value === document.category)?.[1] ?? document.category}</span>
                                        </div>
                                    </div>
                                    <div className="flex shrink-0 flex-wrap gap-1 sm:justify-end">
                                        <button type="button" onClick={() => setViewing(document)} aria-label={`View ${document.title}`} title="View details" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"><Eye className="size-4" /></button>
                                        <button type="button" onClick={() => setEditing(document)} aria-label={`Edit ${document.title}`} title="Edit details" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-blue-700"><Pencil className="size-4" /></button>
                                        <a href={`/api/institution/documents/${document.id}/download`} aria-label={`Download ${document.title}`} title="Download file" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-blue-700"><Download className="size-4" /></a>
                                        <button type="button" onClick={() => void deleteDocument(document)} aria-label={`Delete ${document.title}`} title="Delete document" className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="size-4" /></button>
                                    </div>
                                </article>
                            ))}
                        </div>
                    )}
                    {!loading && lastPage > 1 && (
                        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
                            <button type="button" disabled={page === 1} onClick={() => setPage((current) => current - 1)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-50">Previous</button>
                            <span className="text-sm text-slate-500">Page {page} of {lastPage}</span>
                            <button type="button" disabled={page === lastPage} onClick={() => setPage((current) => current + 1)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-50">Next</button>
                        </div>
                    )}
                </Panel>
            </div>
            {viewing && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
                    <section role="dialog" aria-modal="true" aria-labelledby="document-view-title" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <h2 id="document-view-title" className="text-lg font-semibold text-slate-900">{viewing.title}</h2>
                                <p className="mt-1 text-sm capitalize text-slate-500">{categories.find(([value]) => value === viewing.category)?.[1] ?? viewing.category}</p>
                            </div>
                            <button type="button" onClick={() => setViewing(null)} aria-label="Close document details" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="size-4" /></button>
                        </div>
                        {viewing.mime_type && ['image/jpeg', 'image/png'].includes(viewing.mime_type) && (
                            <img
                                src={`/api/institution/documents/${viewing.id}/preview`}
                                alt={viewing.title}
                                className="mt-5 max-h-80 w-full rounded-xl bg-slate-50 object-contain"
                            />
                        )}
                        <dl className="mt-5 space-y-3 text-sm">
                            <div><dt className="font-medium text-slate-500">File</dt><dd className="mt-1 text-slate-800">{viewing.original_name} · {formatDocumentSize(viewing.file_size)}</dd></div>
                            <div><dt className="font-medium text-slate-500">Uploaded</dt><dd className="mt-1 text-slate-800">{new Date(viewing.created_at).toLocaleDateString()}</dd></div>
                            <div><dt className="font-medium text-slate-500">Description</dt><dd className="mt-1 whitespace-pre-wrap text-slate-700">{viewing.description || 'No description provided.'}</dd></div>
                        </dl>
                        <a href={`/api/institution/documents/${viewing.id}/download`} className="mt-6 inline-flex h-10 items-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800"><Download className="size-4" /> Download file</a>
                    </section>
                </div>
            )}
            {editing && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
                    <section role="dialog" aria-modal="true" aria-labelledby="document-edit-title" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
                        <div className="mb-5 flex items-start justify-between gap-4">
                            <div>
                                <h2 id="document-edit-title" className="text-lg font-semibold text-slate-900">Edit document details</h2>
                                <p className="mt-1 text-sm text-slate-500">{editing.original_name}</p>
                            </div>
                            <button type="button" onClick={() => setEditing(null)} aria-label="Close edit document" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="size-4" /></button>
                        </div>
                        <form onSubmit={updateDocument} className="space-y-3">
                            <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Title</span><input name="title" required maxLength={200} defaultValue={editing.title} className={inputClass} /></label>
                            <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Category</span><select name="category" required defaultValue={editing.category} className={inputClass}>{categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                            <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Description</span><textarea name="description" maxLength={2000} rows={3} defaultValue={editing.description ?? ''} className="w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100" /></label>
                            <div className="flex justify-end gap-2 pt-2">
                                <button type="button" onClick={() => setEditing(null)} className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
                                <button disabled={submitting} className="h-10 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white disabled:opacity-60">{submitting ? 'Saving…' : 'Save changes'}</button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </div>
    );
}

function formatDocumentSize(size: number): string {
    if (size < 1024) {
        return `${size} B`;
    }
    if (size < 1024 * 1024) {
        return `${(size / 1024).toFixed(1)} KB`;
    }

    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function NoticesPage() {
    type Notice = { id: number; title: string; body: string; published_at: string };
    const [notices, setNotices] = useState<Notice[]>([]);
    const [editing, setEditing] = useState<Notice | null>(null);
    const [viewing, setViewing] = useState<Notice | null>(null);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);

    async function load(): Promise<void> {
        setLoading(true);
        setError(null);
        try {
            const { data } = await api.get<{ data: Notice[] }>('/api/institution/notices');
            setNotices(data.data);
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to load notices.'));
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        void load();
    }, []);

    async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
        event.preventDefault();
        const form = event.currentTarget;
        const payload = Object.fromEntries(new FormData(form).entries());
        setSubmitting(true);
        setError(null);
        setMessage(null);
        try {
            if (editing) {
                await api.patch(`/api/institution/notices/${editing.id}`, payload);
                setMessage('Notice updated.');
                setEditing(null);
            } else {
                await api.post('/api/institution/notices', payload);
                setMessage('Notice published.');
            }
            form.reset();
            await load();
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to save the notice.'));
        } finally {
            setSubmitting(false);
        }
    }

    async function deleteNotice(notice: Notice): Promise<void> {
        if (!window.confirm(`Delete "${notice.title}"?`)) {
            return;
        }
        setError(null);
        setMessage(null);
        try {
            await api.delete(`/api/institution/notices/${notice.id}`);
            setMessage('Notice deleted.');
            if (editing?.id === notice.id) {
                setEditing(null);
            }
            if (viewing?.id === notice.id) {
                setViewing(null);
            }
            await load();
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to delete the notice.'));
        }
    }

    return (
        <div className="space-y-5">
            <PageTitle title="Notices" detail="Publish and manage announcements for your institution." />
            {message && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}
            {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
            <Panel>
                <div className="mb-4">
                    <h2 className="font-semibold text-slate-900">{editing ? 'Edit notice' : 'Publish a notice'}</h2>
                    <p className="mt-1 text-sm text-slate-500">{editing ? 'Update the announcement details.' : 'Share an important update with your institution.'}</p>
                </div>
                <form key={editing?.id ?? 'new-notice'} onSubmit={submit} className="grid gap-3">
                    <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Title</span><input name="title" required maxLength={200} defaultValue={editing?.title ?? ''} className={inputClass} /></label>
                    <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Message</span><textarea name="body" required maxLength={5000} defaultValue={editing?.body ?? ''} className="min-h-28 w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100" /></label>
                    <div className="flex gap-2">
                        <button disabled={submitting} className="h-11 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">{submitting ? 'Saving…' : editing ? 'Save changes' : 'Publish notice'}</button>
                        {editing && <button type="button" onClick={() => setEditing(null)} className="h-11 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>}
                    </div>
                </form>
            </Panel>
            <section className="space-y-3">
                <div>
                    <h2 className="font-semibold text-slate-900">Published notices</h2>
                    <p className="mt-1 text-sm text-slate-500">{notices.length} notice{notices.length === 1 ? '' : 's'}</p>
                </div>
                {loading ? <p className="py-6 text-center text-sm text-slate-500">Loading notices…</p> : notices.length === 0 ? (
                    <Panel><p className="text-sm text-slate-500">No notices have been published yet.</p></Panel>
                ) : notices.map((notice) => (
                    <Panel key={notice.id}>
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0">
                                <h3 className="font-semibold text-slate-900">{notice.title}</h3>
                                <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{notice.body}</p>
                                <p className="mt-3 text-xs text-slate-400">Published {new Date(notice.published_at).toLocaleDateString()}</p>
                            </div>
                            <div className="flex shrink-0 gap-1">
                                <button type="button" onClick={() => setViewing(notice)} aria-label={`View ${notice.title}`} title="View notice" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"><Eye className="size-4" /></button>
                                <button type="button" onClick={() => setEditing(notice)} aria-label={`Edit ${notice.title}`} title="Edit notice" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-blue-700"><Pencil className="size-4" /></button>
                                <button type="button" onClick={() => void deleteNotice(notice)} aria-label={`Delete ${notice.title}`} title="Delete notice" className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="size-4" /></button>
                            </div>
                        </div>
                    </Panel>
                ))}
            </section>
            {viewing && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
                    <section role="dialog" aria-modal="true" aria-labelledby="notice-view-title" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
                        <div className="flex items-start justify-between gap-4">
                            <div><h2 id="notice-view-title" className="text-lg font-semibold text-slate-900">{viewing.title}</h2><p className="mt-1 text-xs text-slate-500">Published {new Date(viewing.published_at).toLocaleString()}</p></div>
                            <button type="button" onClick={() => setViewing(null)} aria-label="Close notice" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="size-4" /></button>
                        </div>
                        <p className="mt-5 whitespace-pre-wrap text-sm leading-6 text-slate-700">{viewing.body}</p>
                    </section>
                </div>
            )}
        </div>
    );
}

export function BillSettingsPage() {
    const [categories, setCategories] = useState<Array<{ id: number; name: string; kind: string; default_amount: number }>>([]);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    function load() {
        api.get<{ data: Array<{ id: number; name: string; kind: string; default_amount: number }> }>('/api/institution/fee-categories')
            .then(({ data }) => setCategories(data.data))
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load fee categories.')));
    }

    useEffect(() => {
        load();
    }, []);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        const payload = Object.fromEntries(new FormData(form).entries());
        try {
            await api.post('/api/institution/fee-categories', {
                ...payload,
                default_amount: Number(payload.default_amount),
                fine_amount: Number(payload.fine_amount || 0),
                due_day: payload.due_day ? Number(payload.due_day) : null,
            });
            form.reset();
            setMessage('Fee category saved.');
            load();
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to save the fee category.'));
        }
    }

    async function savePlan(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
        try {
            await api.post('/api/institution/fee-plans', {
                ...payload,
                amount: Number(payload.amount),
                due_day: payload.due_day ? Number(payload.due_day) : null,
            });
            setMessage('Class and session fee structure saved.');
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to save the fee structure.'));
        }
    }

    async function saveScholarship(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
        await api.post('/api/institution/scholarships', { ...payload, value: Number(payload.value) });
        setMessage('Discount saved.');
    }

    return (
        <>
            <PageTitle title="Bill settings" detail="Fee categories, fines, due dates, and class or session structures. Amounts are NPR." />
            {message && <p className="mb-3 text-sm text-emerald-700">{message}</p>}
            {error && <p className="mb-3 text-sm text-rose-700">{error}</p>}
            <div className="grid gap-4 lg:grid-cols-2">
                <Panel>
                    <h2 className="mb-3 font-semibold">Fee category</h2>
                    <form onSubmit={submit} className="grid gap-2">
                        <input name="name" required placeholder="Monthly tuition" className={inputClass} />
                        <input name="code" required placeholder="tuition" className={inputClass} />
                        <select name="kind" className={inputClass} defaultValue="tuition">
                            {['admission', 'tuition', 'examination', 'transport', 'hostel', 'library', 'laboratory', 'fine', 'other'].map((kind) => <option key={kind} value={kind}>{kind}</option>)}
                        </select>
                        <select name="billing_type" className={inputClass} defaultValue="recurring">
                            <option value="recurring">Recurring</option>
                            <option value="one_time">One time</option>
                        </select>
                        <input name="default_amount" type="number" min={0} required placeholder="Amount" className={inputClass} />
                        <input name="fine_amount" type="number" min={0} placeholder="Late fine" className={inputClass} />
                        <input name="due_day" type="number" min={1} max={28} placeholder="Due day of month" className={inputClass} />
                        <button className="h-11 rounded-xl bg-blue-700 text-sm font-semibold text-white">Save category</button>
                    </form>
                    <ul className="mt-3 text-sm text-slate-600">{categories.map((category) => <li key={category.id}>{category.name} · {category.kind} · NPR {category.default_amount}</li>)}</ul>
                </Panel>
                <div className="space-y-4">
                    <Panel>
                        <h2 className="mb-3 font-semibold">Class and session structure</h2>
                        <form onSubmit={savePlan} className="grid gap-2">
                            <input name="name" required placeholder="Grade 8 tuition" className={inputClass} />
                            <input name="amount" type="number" min={1} required className={inputClass} />
                            <select name="billing_type" className={inputClass}><option value="recurring">Recurring</option><option value="one_time">One time</option></select>
                            <input name="due_day" type="number" min={1} max={28} placeholder="Due day" className={inputClass} />
                            <button className="h-11 rounded-xl bg-blue-700 text-sm font-semibold text-white">Save structure</button>
                        </form>
                    </Panel>
                    <Panel>
                        <h2 className="mb-3 font-semibold">Discount or scholarship</h2>
                        <form onSubmit={saveScholarship} className="grid gap-2">
                            <input name="name" required placeholder="Merit scholarship" className={inputClass} />
                            <select name="discount_type" className={inputClass}><option value="percent">Percent</option><option value="fixed">Fixed NPR</option></select>
                            <input name="value" type="number" min={1} required className={inputClass} />
                            <button className="h-11 rounded-xl bg-blue-700 text-sm font-semibold text-white">Save discount</button>
                        </form>
                    </Panel>
                </div>
            </div>
        </>
    );
}

export function AccountantPage() {
    const [data, setData] = useState<Record<string, number | null> | null>(null);
    const [rows, setRows] = useState<Array<{ id: number; receipt_number: string; amount: number; status: string }>>([]);
    const [error, setError] = useState<string | null>(null);
    const { user } = useWorkspaceAuth();

    useEffect(() => {
        api.get<{ data: Record<string, number | null> & { recent_payments: Array<{ id: number; receipt_number: string; amount: number; status: string }> } }>('/api/institution/accountant/dashboard')
            .then(({ data: body }) => {
                setRows(body.data.recent_payments);
                setData(body.data);
            })
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load the accountant dashboard.')));
    }, []);

    const chart = data ? [
        { name: 'Today', value: Number(data.collection_today ?? 0) },
        { name: 'Month', value: Number(data.collection_month ?? 0) },
        { name: 'Outstanding', value: Number(data.outstanding ?? 0) },
    ] : [];

    return (
        <>
            <PageTitle title="Accountant" detail="Collections and balances for this institution, in NPR." />
            {error && <p className="mb-4 text-sm text-rose-700">{error}</p>}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Metric label="Today" value={data ? Number(data.collection_today) : undefined} />
                <Metric label="This month" value={data ? Number(data.collection_month) : undefined} />
                <Metric label="Cash" value={data ? Number(data.cash_balance) : undefined} />
                <Metric label="Bank" value={data ? Number(data.bank_balance) : undefined} />
            </div>
            <div className="mt-4 h-56 rounded-2xl border border-slate-200 bg-white p-4">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chart}><XAxis dataKey="name" /><YAxis /><Tooltip /><Bar dataKey="value" fill="#1d4ed8" radius={6} /></BarChart>
                </ResponsiveContainer>
            </div>
            <ul className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-5">
                {rows.map((row) => <li key={row.id} className="flex justify-between py-3 text-sm"><span>{row.receipt_number}</span><span>NPR {row.amount.toLocaleString()} · {row.status}</span></li>)}
            </ul>
            {user?.permissions.includes('finance.manage') && <p className="mt-3 text-sm text-slate-500">Expenses recorded: NPR {Number(data?.expense_total ?? 0).toLocaleString()}</p>}
        </>
    );
}

export function MarksPage() {
    const [classes, setClasses] = useState<Array<{ id: number; name: string }>>([]);
    const [subjects, setSubjects] = useState<Array<{ id: number; name: string }>>([]);
    const [students, setStudents] = useState<StudentRow[]>([]);
    const [exams, setExams] = useState<Array<{ id: number; name: string }>>([]);
    const [sheet, setSheet] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        api.get<{ data: Array<{ id: number; name: string }> }>('/api/institution/classes').then(({ data }) => setClasses(data.data)).catch(() => undefined);
        api.get<{ data: Array<{ id: number; name: string }> }>('/api/institution/subjects').then(({ data }) => setSubjects(data.data)).catch(() => undefined);
        api.get<{ data: StudentRow[] }>('/api/institution/students').then(({ data }) => setStudents(data.data)).catch(() => undefined);
        api.get<{ data: Array<{ id: number; name: string }> }>('/api/institution/examinations').then(({ data }) => setExams(data.data)).catch((reason: unknown) => setError(getErrorMessage(reason, 'Marks are not available for this account.')));
    }, []);

    async function createExam(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
        const { data } = await api.post<{ data: { id: number; name: string } }>('/api/institution/examinations', { ...payload, school_class_id: Number(payload.school_class_id) });
        setExams((current) => [data.data, ...current]);
    }

    async function saveMarks(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
        try {
            const { data } = await api.post<{ data: { result: { total: number; percentage: number; grade: string; passed: boolean } } }>(`/api/institution/examinations/${payload.examination_id}/marks`, {
                student_id: Number(payload.student_id),
                subject_id: Number(payload.subject_id),
                theory_marks: Number(payload.theory_marks),
                practical_marks: Number(payload.practical_marks || 0),
            });
            setSheet(`${data.data.result.grade} · ${data.data.result.percentage}% · total ${data.data.result.total}`);
            setError(null);
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to save marks.'));
        }
    }

    return (
        <>
            <PageTitle title="Marks" detail="Theory and practical marks are checked against the class subject full marks." />
            {error && <p className="mb-3 text-sm text-rose-700">{error}</p>}
            {sheet && <p className="mb-3 text-sm text-emerald-700">{sheet}</p>}
            <div className="grid gap-4 lg:grid-cols-2">
                <Panel>
                    <h2 className="mb-3 font-semibold">Examination</h2>
                    <form onSubmit={createExam} className="grid gap-2">
                        <input name="name" required placeholder="First terminal" className={inputClass} />
                        <select name="exam_type" className={inputClass}><option value="terminal">Terminal</option><option value="midterm">Midterm</option><option value="final">Final</option><option value="practical">Practical</option></select>
                        <select name="school_class_id" required className={inputClass}>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
                        <button className="h-11 rounded-xl bg-blue-700 text-sm font-semibold text-white">Create examination</button>
                    </form>
                </Panel>
                <Panel>
                    <h2 className="mb-3 font-semibold">Enter marks</h2>
                    <form onSubmit={saveMarks} className="grid gap-2">
                        <select name="examination_id" required className={inputClass}>{exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.name}</option>)}</select>
                        <select name="student_id" required className={inputClass}>{students.map((student) => <option key={student.id} value={student.id}>{student.first_name} {student.last_name}</option>)}</select>
                        <select name="subject_id" required className={inputClass}>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select>
                        <input name="theory_marks" type="number" min={0} required placeholder="Theory" className={inputClass} />
                        <input name="practical_marks" type="number" min={0} placeholder="Practical" className={inputClass} />
                        <button className="h-11 rounded-xl bg-blue-700 text-sm font-semibold text-white">Save marks</button>
                    </form>
                </Panel>
            </div>
        </>
    );
}

interface TeacherAttendanceRow {
    id: number;
    attended_on: string;
    status: string;
    check_in: string | null;
    check_out: string | null;
    notes: string | null;
    teacher?: { id: number; employee_code: string; first_name: string; last_name: string; department: string | null } | null;
    marked_by?: { id: number; name: string } | null;
}

interface TeacherAttendanceSummary {
    date: string;
    total: number;
    present: number;
    absent: number;
    late: number;
    half_day: number;
    on_leave: number;
    not_marked: number;
}

interface TeacherRecord {
    id: number;
    employee_code: string;
    first_name: string;
    last_name: string;
    department: string | null;
}

interface TeacherAttendanceStats {
    summary: {
        total_days: number;
        total_records: number;
        present: number;
        absent: number;
        late: number;
        half_day: number;
        on_leave: number;
        attendance_rate: number;
    };
    monthly: Array<{
        label: string;
        total: number;
        present: number;
        absent: number;
        late: number;
        half_day: number;
        on_leave: number;
        rate: number;
    }>;
}

function formatStatus(status: string): string {
    return status.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function statusBadge(status: string) {
    const styles: Record<string, string> = {
        present: 'bg-emerald-50 text-emerald-700',
        absent: 'bg-rose-50 text-rose-700',
        late: 'bg-amber-50 text-amber-700',
        half_day: 'bg-blue-50 text-blue-700',
        on_leave: 'bg-violet-50 text-violet-700',
    };
    return <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${styles[status] ?? 'bg-slate-100 text-slate-700'}`}>{formatStatus(status)}</span>;
}

export function TeacherAttendancePage() {
    const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
    const [records, setRecords] = useState<TeacherAttendanceRow[]>([]);
    const [summary, setSummary] = useState<TeacherAttendanceSummary | null>(null);
    const [stats, setStats] = useState<TeacherAttendanceStats | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [date, setDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
    const [search, setSearch] = useState('');
    const [debounced, setDebounced] = useState('');
    const [filters, setFilters] = useState({ department: '', status: '', from: '', to: '' });
    const [perPage, setPerPage] = useState(30);
    const [current, setCurrent] = useState(1);
    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState<TeacherAttendanceRow | null>(null);
    const [view, setView] = useState<'mark' | 'history' | 'stats'>('mark');
    const [bulkMode, setBulkMode] = useState(false);
    const [selectedTeachers, setSelectedTeachers] = useState<Set<number>>(new Set());
    const [bulkStatus, setBulkStatus] = useState<'present' | 'absent' | 'late' | 'half_day' | 'on_leave'>('present');
    const [toast, setToast] = useState<string | null>(null);
    const control = 'h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100';

    useEffect(() => { const timer = window.setTimeout(() => setDebounced(search), 300); return () => window.clearTimeout(timer); }, [search]);
    useEffect(() => { setCurrent(1); }, [debounced, filters, date, perPage]);

    function loadTeachers() {
        api.get<{ data: TeacherRecord[] }>('/api/institution/teachers?per_page=200')
            .then(({ data }) => setTeachers(data.data ?? []))
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load teachers.')));
    }

    function loadSummary() {
        api.get<{ data: TeacherAttendanceSummary }>(`/api/institution/teacher-attendance/summary?date=${date}`)
            .then(({ data }) => setSummary(data.data))
            .catch(() => undefined);
    }

    function loadRecords() {
        api.get<{ data: TeacherAttendanceRow[]; current_page: number; last_page: number; total: number }>(
            '/api/institution/teacher-attendance',
            { params: { date, search: debounced, ...filters, per_page: perPage, page: current } }
        )
            .then(({ data }) => {
                setRecords(data.data ?? []);
                setCurrent(data.current_page);
            })
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load attendance records.')));
    }

    function loadStats() {
        api.get<{ data: TeacherAttendanceStats }>('/api/institution/teacher-attendance/statistics')
            .then(({ data }) => setStats(data.data))
            .catch(() => undefined);
    }

    useEffect(() => {
        loadTeachers();
        loadSummary();
        loadRecords();
        loadStats();
    }, [debounced, filters, date, perPage, current, toast]);

    async function submitBulkAttendance() {
        if (selectedTeachers.size === 0) return;
        setError(null);
        try {
            const records = Array.from(selectedTeachers).map((teacher_id) => ({
                teacher_id,
                status: bulkStatus,
            }));
            await api.post('/api/institution/teacher-attendance/bulk', { attended_on: date, records });
            setToast(`Bulk attendance saved for ${selectedTeachers.size} teachers.`);
            setSelectedTeachers(new Set());
            setBulkMode(false);
            loadSummary();
            loadRecords();
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to save bulk attendance.'));
        }
    }

    async function deleteAttendance(id: number) {
        if (!window.confirm('Delete this attendance record?')) return;
        setError(null);
        try {
            await api.delete(`/api/institution/teacher-attendance/${id}`);
            setToast('Attendance record deleted.');
            loadSummary();
            loadRecords();
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to delete attendance.'));
        }
    }

    function handleTeacherSelect(teacherId: number) {
        setSelectedTeachers((prev) => {
            const next = new Set(prev);
            if (next.has(teacherId)) next.delete(teacherId);
            else next.add(teacherId);
            return next;
        });
    }

    function handleSelectAll() {
        if (selectedTeachers.size === records.length) {
            setSelectedTeachers(new Set());
        } else {
            setSelectedTeachers(new Set(records.map((r) => r.teacher?.id).filter(Boolean) as number[]));
        }
    }

    function exportCSV() {
        const headers = ['Date', 'Teacher', 'Department', 'Status', 'Check In', 'Check Out', 'Notes', 'Marked By'];
        const rows = records.map((r) => [
            r.attended_on?.slice(0, 10) ?? '',
            r.teacher ? `${r.teacher.first_name} ${r.teacher.last_name}` : '',
            r.teacher?.department ?? '',
            formatStatus(r.status),
            r.check_in ?? '',
            r.check_out ?? '',
            r.notes ?? '',
            r.marked_by?.name ?? '',
        ]);
        const csv = [headers.join(','), ...rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `teacher-attendance-${date}.csv`;
        link.click();
        setToast('CSV exported successfully.');
    }

    const resetFilters = () => { setSearch(''); setFilters({ department: '', status: '', from: '', to: '' }); };

    const departments = [...new Set(teachers.map((t) => t.department).filter(Boolean))] as string[];

    return (
        <div>
            {toast && <p className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{toast}</p>}
            {error && <p className="mb-4 text-sm text-rose-700">{error}</p>}

            <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Teacher Attendance</h1>
                    <p className="mt-1 text-sm text-slate-500">Mark and manage daily teacher attendance records.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => { setView('mark'); setBulkMode(false); }} className={`h-11 rounded-xl px-4 text-sm font-medium transition ${view === 'mark' ? 'bg-blue-700 text-white' : 'border border-slate-200 text-slate-700 hover:bg-slate-50'}`}>Mark Attendance</button>
                    <button type="button" onClick={() => { setView('history'); setBulkMode(false); }} className={`h-11 rounded-xl px-4 text-sm font-medium transition ${view === 'history' ? 'bg-blue-700 text-white' : 'border border-slate-200 text-slate-700 hover:bg-slate-50'}`}>History</button>
                    <button type="button" onClick={() => { setView('stats'); setBulkMode(false); }} className={`h-11 rounded-xl px-4 text-sm font-medium transition ${view === 'stats' ? 'bg-blue-700 text-white' : 'border border-slate-200 text-slate-700 hover:bg-slate-50'}`}>Statistics</button>
                </div>
            </div>

            {view === 'mark' && (
                <>
                    <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
                        <SummaryCard label="Total Teachers" value={summary?.total ?? 0} tone="text-blue-700 bg-blue-50" />
                        <SummaryCard label="Present" value={summary?.present ?? 0} tone="text-emerald-700 bg-emerald-50" />
                        <SummaryCard label="Absent" value={summary?.absent ?? 0} tone="text-rose-700 bg-rose-50" />
                        <SummaryCard label="Late" value={summary?.late ?? 0} tone="text-amber-700 bg-amber-50" />
                        <SummaryCard label="Half Day" value={summary?.half_day ?? 0} tone="text-blue-700 bg-blue-50" />
                        <SummaryCard label="On Leave" value={summary?.on_leave ?? 0} tone="text-violet-700 bg-violet-50" />
                    </div>

                    <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            <Filter label="Date" wide>
                                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={control} />
                            </Filter>
                            <Filter label="Search">
                                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Teacher name or ID" className={control} />
                            </Filter>
                            <Filter label="Department">
                                <select value={filters.department} onChange={(e) => setFilters({ ...filters, department: e.target.value })} className={control}>
                                    <option value="">All departments</option>
                                    {departments.map((d) => <option key={d} value={d}>{d}</option>)}
                                </select>
                            </Filter>
                            <Filter label="Status">
                                <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className={control}>
                                    <option value="">All statuses</option>
                                    <option value="present">Present</option>
                                    <option value="absent">Absent</option>
                                    <option value="late">Late</option>
                                    <option value="half_day">Half Day</option>
                                    <option value="on_leave">On Leave</option>
                                </select>
                            </Filter>
                        </div>
                        <div className="mt-3 flex flex-wrap justify-end gap-2">
                            <button type="button" onClick={resetFilters} className="h-9 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-600 hover:bg-slate-50">Reset filters</button>
                            <button type="button" onClick={() => setBulkMode(!bulkMode)} className={`h-9 rounded-lg px-3 text-sm font-medium ${bulkMode ? 'bg-blue-700 text-white' : 'border border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
                                {bulkMode ? 'Exit Bulk Mode' : 'Bulk Mode'}
                            </button>
                            {bulkMode && selectedTeachers.size > 0 && (
                                <div className="flex items-center gap-2">
                                    <span className="text-sm text-slate-600">Status:</span>
                                    <select value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value as typeof bulkStatus)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm">
                                        <option value="present">Present</option>
                                        <option value="absent">Absent</option>
                                        <option value="late">Late</option>
                                        <option value="half_day">Half Day</option>
                                        <option value="on_leave">On Leave</option>
                                    </select>
                                    <button type="button" onClick={submitBulkAttendance} className="h-9 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white">Apply to {selectedTeachers.size}</button>
                                </div>
                            )}
                        </div>
                    </div>

                    {records.length === 0 && !bulkMode && (
                        <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-8 text-center">
                            <CalendarCheck className="mx-auto mb-3 size-12 text-slate-300" />
                            <p className="text-lg font-medium text-slate-900">No attendance marked for {new Date(date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
                            <p className="mt-1 text-sm text-slate-500">Click the button below to start marking teacher attendance.</p>
                            <button type="button" onClick={() => { setOpen(true); setEditing(null); }} className="mt-4 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800">
                                <CalendarCheck className="size-4" /> Mark Attendance
                            </button>
                        </div>
                    )}

                    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                        <table className="w-full min-w-[900px] text-left text-sm">
                            <thead className="sticky top-0 bg-slate-50 text-xs tracking-wide text-slate-500 uppercase">
                                <tr>
                                    {bulkMode && <th className="px-4 py-3 font-medium w-10"><input type="checkbox" checked={selectedTeachers.size === records.length && records.length > 0} onChange={handleSelectAll} className="size-4 rounded border-slate-300 text-blue-700" /></th>}
                                    {['Teacher', 'Department', 'Status', 'Check In', 'Check Out', 'Notes', 'Marked By', ''].map((h) => <th key={h || 'actions'} className="px-4 py-3 font-medium">{h}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {records.map((record) => (
                                    <tr key={record.id} className="border-t border-slate-100 hover:bg-slate-50/80">
                                        {bulkMode && <td className="px-4 py-3"><input type="checkbox" checked={selectedTeachers.has(record.teacher?.id ?? 0)} onChange={() => handleTeacherSelect(record.teacher?.id ?? 0)} className="size-4 rounded border-slate-300 text-blue-700" /></td>}
                                        <td className="px-4 py-3">
                                            <div className="flex items-center gap-3">
                                                <div className="flex size-9 items-center justify-center rounded-full bg-violet-100 text-xs font-medium text-violet-700">
                                                    {record.teacher?.first_name?.slice(0, 1) ?? 'T'}{record.teacher?.last_name?.slice(0, 1) ?? ''}
                                                </div>
                                                <div>
                                                    <p className="font-medium text-slate-900">{record.teacher ? `${record.teacher.first_name} ${record.teacher.last_name}` : '—'}</p>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-slate-700">{record.teacher?.department ?? '—'}</td>
                                        <td className="px-4 py-3">{statusBadge(record.status)}</td>
                                        <td className="px-4 py-3 text-slate-700">{record.check_in ?? '—'}</td>
                                        <td className="px-4 py-3 text-slate-700">{record.check_out ?? '—'}</td>
                                        <td className="px-4 py-3 text-slate-700 max-w-xs truncate">{record.notes ?? '—'}</td>
                                        <td className="px-4 py-3 text-slate-700 text-xs">{record.marked_by?.name ?? '—'}</td>
                                        <td className="px-4 py-3">
                                            <div className="flex items-center gap-1">
                                                <button type="button" onClick={() => { setEditing(record); setOpen(true); }} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Edit"><Edit2 className="size-4" /></button>
                                                <button type="button" onClick={() => deleteAttendance(record.id)} className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-700" aria-label="Delete"><Trash2 className="size-4" /></button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {records.length === 0 && !bulkMode && (
                                    <tr><td colSpan={bulkMode ? 10 : 9} className="px-4 py-12 text-center text-sm text-slate-500">No attendance records for this date.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    {records.length > 0 && (
                        <div className="mt-4 flex flex-col gap-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
                            <p>Showing {records.length} records for {new Date(date).toLocaleDateString()}</p>
                            <div className="flex flex-wrap items-center gap-2">
                                <select value={perPage} onChange={(e) => setPerPage(Number(e.target.value))} className="h-9 rounded-lg border border-slate-200 px-2">
                                    {[10, 25, 50, 100].map((size) => <option key={size} value={size}>{size} / page</option>)}
                                </select>
                                <button type="button" onClick={exportCSV} className="h-9 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5">
                                    <Download className="size-3.5" /> Export CSV
                                </button>
                            </div>
                        </div>
                    )}

                    <AnimatePresence>
                        {open && <TeacherAttendanceForm
                            teachers={teachers}
                            date={date}
                            record={editing}
                            onClose={() => { setOpen(false); setEditing(null); }}
                            onSaved={(msg) => { setToast(msg); loadSummary(); loadRecords(); }}
                        />}
                    </AnimatePresence>
                </>
            )}

            {view === 'history' && (
                <>
                    <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                            <Filter label="From" wide>
                                <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className={control} />
                            </Filter>
                            <Filter label="To">
                                <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} className={control} />
                            </Filter>
                            <Filter label="Search">
                                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Teacher name or ID" className={control} />
                            </Filter>
                            <Filter label="Department">
                                <select value={filters.department} onChange={(e) => setFilters({ ...filters, department: e.target.value })} className={control}>
                                    <option value="">All departments</option>
                                    {departments.map((d) => <option key={d} value={d}>{d}</option>)}
                                </select>
                            </Filter>
                            <Filter label="Status">
                                <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className={control}>
                                    <option value="">All statuses</option>
                                    <option value="present">Present</option>
                                    <option value="absent">Absent</option>
                                    <option value="late">Late</option>
                                    <option value="half_day">Half Day</option>
                                    <option value="on_leave">On Leave</option>
                                </select>
                            </Filter>
                        </div>
                        <div className="mt-3 flex justify-end">
                            <button type="button" onClick={resetFilters} className="h-9 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-600 hover:bg-slate-50">Reset filters</button>
                        </div>
                    </div>

                    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                        <table className="w-full min-w-[900px] text-left text-sm">
                            <thead className="sticky top-0 bg-slate-50 text-xs tracking-wide text-slate-500 uppercase">
                                <tr>
                                    {['Date', 'Teacher', 'Department', 'Status', 'Check In', 'Check Out', 'Notes', 'Marked By'].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {records.map((record) => (
                                    <tr key={record.id} className="border-t border-slate-100 hover:bg-slate-50/80">
                                        <td className="px-4 py-3 text-slate-700">{record.attended_on?.slice(0, 10)}</td>
                                        <td className="px-4 py-3 font-medium text-slate-900">{record.teacher ? `${record.teacher.first_name} ${record.teacher.last_name}` : '—'}</td>
                                        <td className="px-4 py-3 text-slate-700">{record.teacher?.department ?? '—'}</td>
                                        <td className="px-4 py-3">{statusBadge(record.status)}</td>
                                        <td className="px-4 py-3 text-slate-700">{record.check_in ?? '—'}</td>
                                        <td className="px-4 py-3 text-slate-700">{record.check_out ?? '—'}</td>
                                        <td className="px-4 py-3 text-slate-700 max-w-xs truncate">{record.notes ?? '—'}</td>
                                        <td className="px-4 py-3 text-slate-700 text-xs">{record.marked_by?.name ?? '—'}</td>
                                    </tr>
                                ))}
                                {records.length === 0 && <tr><td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-500">No attendance records found.</td></tr>}
                            </tbody>
                        </table>
                    </div>

                    {records.length > 0 && (
                        <div className="mt-4 flex flex-col gap-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
                            <p>Showing {records.length} records</p>
                            <div className="flex flex-wrap items-center gap-2">
                                <select value={perPage} onChange={(e) => setPerPage(Number(e.target.value))} className="h-9 rounded-lg border border-slate-200 px-2">
                                    {[10, 25, 50, 100].map((size) => <option key={size} value={size}>{size} / page</option>)}
                                </select>
                                <button type="button" onClick={exportCSV} className="h-9 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5">
                                    <Download className="size-3.5" /> Export CSV
                                </button>
                            </div>
                        </div>
                    )}
                </>
            )}

            {view === 'stats' && (
                <>
                    <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                            <Filter label="Period">
                                <select value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className={control}>
                                    <option value="">Custom</option>
                                    <option value="daily">Daily</option>
                                    <option value="weekly">Weekly</option>
                                    <option value="monthly">Monthly</option>
                                    <option value="yearly">Yearly</option>
                                </select>
                            </Filter>
                        </div>
                    </div>

                    {stats && (
                        <>
                            <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                                <SummaryCard label="Total Days" value={stats.summary.total_days} tone="text-blue-700 bg-blue-50" />
                                <SummaryCard label="Total Records" value={stats.summary.total_records} tone="text-slate-700 bg-slate-100" />
                                <SummaryCard label="Attendance Rate" value={`${stats.summary.attendance_rate}%`} tone="text-emerald-700 bg-emerald-50" />
                                <SummaryCard label="Present" value={stats.summary.present} tone="text-emerald-700 bg-emerald-50" />
                            </div>

                            <div className="mb-5 grid gap-4 lg:grid-cols-2">
                                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                                    <h3 className="mb-4 text-sm font-semibold text-slate-900">Monthly Attendance Trend</h3>
                                    <div className="h-48">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart data={stats.monthly} layout="vertical">
                                                <XAxis type="number" tick={{ fontSize: 11 }} />
                                                <YAxis dataKey="label" type="category" width={80} tick={{ fontSize: 11 }} />
                                                <Tooltip />
                                                <Bar dataKey="present" fill="#10b981" name="Present" radius={[0, 4, 4, 0]} />
                                                <Bar dataKey="absent" fill="#ef4444" name="Absent" radius={[0, 4, 4, 0]} />
                                                <Bar dataKey="late" fill="#f59e0b" name="Late" radius={[0, 4, 4, 0]} />
                                                <Bar dataKey="half_day" fill="#3b82f6" name="Half Day" radius={[0, 4, 4, 0]} />
                                                <Bar dataKey="on_leave" fill="#8b5cf6" name="On Leave" radius={[0, 4, 4, 0]} />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                </div>

                                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                                    <h3 className="mb-4 text-sm font-semibold text-slate-900">Attendance Rate Trend</h3>
                                    <div className="h-48">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart data={stats.monthly} layout="vertical">
                                                <XAxis type="number" tick={{ fontSize: 11 }} />
                                                <YAxis dataKey="label" type="category" width={80} tick={{ fontSize: 11 }} />
                                                <Tooltip />
                                                <Bar dataKey="rate" fill="#6366f1" name="Rate %" radius={[0, 4, 4, 0]} />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                </div>
                            </div>

                            <div className="rounded-2xl border border-slate-200 bg-white p-5">
                                <h3 className="mb-4 text-sm font-semibold text-slate-900">Monthly Breakdown</h3>
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[700px] text-left text-sm">
                                        <thead className="bg-slate-50 text-xs tracking-wide text-slate-500 uppercase">
                                            <tr>
                                                {['Month', 'Total Days', 'Present', 'Absent', 'Late', 'Half Day', 'On Leave', 'Rate'].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {stats.monthly.map((m, i) => (
                                                <tr key={i} className="border-t border-slate-100 hover:bg-slate-50/80">
                                                    <td className="px-4 py-3 font-medium text-slate-900">{m.label}</td>
                                                    <td className="px-4 py-3 text-slate-700">{m.total}</td>
                                                    <td className="px-4 py-3 text-emerald-700 font-medium">{m.present}</td>
                                                    <td className="px-4 py-3 text-rose-700">{m.absent}</td>
                                                    <td className="px-4 py-3 text-amber-700">{m.late}</td>
                                                    <td className="px-4 py-3 text-blue-700">{m.half_day}</td>
                                                    <td className="px-4 py-3 text-violet-700">{m.on_leave}</td>
                                                    <td className="px-4 py-3 font-semibold text-slate-900">{m.rate}%</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </>
                    )}

                    {!stats && <p className="text-center text-slate-500 py-8">Loading statistics…</p>}
                </>
            )}
        </div>
    );
}

function SummaryCard({ label, value, tone }: { label: string; value: number | string; tone: string }) {
    return (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
                <div>
                    <p className="text-sm text-slate-500">{label}</p>
                    <p className="mt-1 text-2xl font-semibold text-slate-900">{value}</p>
                </div>
                <span className={`rounded-xl p-2.5 ${tone}`}><CalendarCheck className="size-5" /></span>
            </div>
        </div>
    );
}

function Filter({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
    return (
        <label className={`block ${wide ? 'sm:col-span-2' : ''}`}>
            <span className="mb-1.5 block text-xs font-medium text-slate-500">{label}</span>
            {children}
        </label>
    );
}

function TeacherAttendanceForm({ teachers, date, record, onClose, onSaved }: {
    teachers: TeacherRecord[];
    date: string;
    record: TeacherAttendanceRow | null;
    onClose: () => void;
    onSaved: (message: string) => void;
}) {
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSaving(true);
        setError(null);
        setFieldErrors({});
        const form = event.currentTarget;
        const body = new FormData(form);

        try {
            if (record) {
                await api.patch(`/api/institution/teacher-attendance/${record.id}`, Object.fromEntries(body.entries()));
                onSaved('Attendance updated.');
            } else {
                await api.post('/api/institution/teacher-attendance', { ...Object.fromEntries(body.entries()), teacher_id: Number(body.get('teacher_id')), attended_on: date });
                onSaved('Attendance saved.');
            }
            onClose();
        } catch (reason: unknown) {
            if (reason && typeof reason === 'object' && 'isAxiosError' in reason) {
                const axiosError = reason as { response?: { data?: { errors?: Record<string, string[]> } } };
                const errors = axiosError.response?.data?.errors ?? {};
                const mapped: Record<string, string> = {};
                Object.entries(errors).forEach(([k, v]) => { mapped[k] = v[0]; });
                setFieldErrors(mapped);
            }
            setError(getErrorMessage(reason, 'Unable to save attendance.'));
            setSaving(false);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/45 p-4 sm:p-8">
            <div className="my-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
                <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
                    <div>
                        <h2 className="text-lg font-semibold text-slate-900">{record ? 'Edit Attendance' : 'Mark Attendance'}</h2>
                        <p className="mt-0.5 text-sm text-slate-500">{record ? `For ${record.teacher?.first_name} ${record.teacher?.last_name}` : `Date: ${new Date(date).toLocaleDateString()}`}</p>
                    </div>
                    <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="size-4" /></button>
                </div>
                <form onSubmit={submit} className="p-6 space-y-4">
                    {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
                    <div>
                        <label className="block text-xs font-medium text-slate-500">Teacher <span className="text-rose-500">*</span></label>
                        <select name="teacher_id" required defaultValue={record?.teacher?.id ?? ''} disabled={!!record} className={`mt-1 h-10 w-full rounded-lg border px-3 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 ${record ? 'bg-slate-50' : ''}`}>
                            <option value="">Select teacher</option>
                            {teachers.map((t) => <option key={t.id} value={t.id}>{t.first_name} {t.last_name}{t.department ? ` · ${t.department}` : ''}</option>)}
                        </select>
                        {fieldErrors.teacher_id && <p className="mt-1 text-xs text-rose-600">{fieldErrors.teacher_id}</p>}
                    </div>
                    <div>
                        <label className="block text-xs font-medium text-slate-500">Status <span className="text-rose-500">*</span></label>
                        <select name="status" required defaultValue={record?.status ?? 'present'} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15">
                            <option value="present">Present</option>
                            <option value="absent">Absent</option>
                            <option value="late">Late</option>
                            <option value="half_day">Half Day</option>
                            <option value="on_leave">On Leave</option>
                        </select>
                        {fieldErrors.status && <p className="mt-1 text-xs text-rose-600">{fieldErrors.status}</p>}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                            <label className="block text-xs font-medium text-slate-500">Check In</label>
                            <input name="check_in" type="time" defaultValue={record?.check_in?.slice(0, 5) ?? ''} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15" />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-500">Check Out</label>
                            <input name="check_out" type="time" defaultValue={record?.check_out?.slice(0, 5) ?? ''} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15" />
                        </div>
                    </div>
                    <div>
                        <label className="block text-xs font-medium text-slate-500">Notes</label>
                        <textarea name="notes" defaultValue={record?.notes ?? ''} rows={3} className="mt-1 min-h-24 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15" />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <button type="button" onClick={onClose} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
                        <button disabled={saving} className="h-10 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">{saving ? 'Saving…' : record ? 'Update' : 'Save'}</button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export function SettingsPage() {
    const { user, setUser } = useWorkspaceAuth();
    const [searchParams] = useSearchParams();
    const canManageProfile = user?.permissions.includes('institution.users.manage') ?? false;
    const requestedTab = searchParams.get('tab');
    const activeTab = requestedTab === 'logo'
        ? 'logo'
        : requestedTab === 'password'
            ? 'password'
            : canManageProfile ? 'profile' : 'password';
    const [profile, setProfile] = useState<Record<string, string>>({});
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const isInstitutionUser = Boolean(user?.institution);

    useEffect(() => {
        if (!isInstitutionUser || !canManageProfile) {
            return;
        }

        api.get<{ data: Record<string, string | null> }>('/api/institution/profile')
            .then(({ data }) => {
                const values = Object.fromEntries(Object.entries(data.data)
                    .filter(([key]) => key !== 'logo_url')
                    .map(([key, value]) => [key, value ?? '']));
                setProfile(values);
            })
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load the school profile.')));
    }, [isInstitutionUser, canManageProfile]);

    if (isInstitutionUser && activeTab === 'logo' && user) {
        return <SchoolBrandingPage user={user} setUser={setUser} />;
    }

    async function saveProfile(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setMessage(null);
        setError(null);
        const values = Object.fromEntries(new FormData(event.currentTarget).entries());

        try {
            const { data } = await api.patch<{ data: Record<string, string | null> }>('/api/institution/profile', values);
            const updatedProfile = Object.fromEntries(Object.entries(data.data)
                .filter(([key]) => key !== 'logo_url')
                .map(([key, value]) => [key, value ?? '']));
            setProfile(updatedProfile);
            if (user?.institution && typeof data.data.name === 'string') {
                setUser({ ...user, institution: { ...user.institution, name: data.data.name } });
            }
            setMessage('School profile saved.');
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to save the school profile.'));
        }
    }

    if (isInstitutionUser) {
        return (
            <div className={activeTab === 'password' ? 'space-y-5' : 'space-y-4'}>
                {activeTab === 'password' ? (
                    <div>
                        <div className="flex items-center gap-3">
                            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-indigo-100 bg-indigo-50 text-indigo-700">
                                <ShieldCheck className="size-5" />
                            </div>
                            <div>
                                <h1 className="text-[26px] font-semibold tracking-tight text-slate-950">Security &amp; Password</h1>
                                <p className="mt-1 text-sm text-slate-500">Manage your password and protect your school account.</p>
                            </div>
                        </div>
                    </div>
                ) : (
                    <PageTitle title="School profile" detail="Manage institution details and account settings." />
                )}
                {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
                {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
                {activeTab === 'password' ? (
                    <PasswordForm />
                ) : (
                    <Panel>
                        <form onSubmit={saveProfile} className="grid gap-3 md:grid-cols-2">
                            {[
                                ['name', 'School name'],
                                ['registration_number', 'Registration number'],
                                ['email', 'Email'],
                                ['phone', 'Phone'],
                                ['website', 'Website'],
                                ['principal_name', 'Principal name'],
                                ['province', 'Province'],
                                ['district', 'District'],
                                ['municipality', 'Municipality'],
                                ['city', 'City'],
                                ['country', 'Country'],
                                ['ward', 'Ward'],
                                ['address', 'Address'],
                            ].map(([name, label]) => (
                                <label key={name} className="grid gap-1 text-sm font-medium text-slate-700">
                                    {label}
                                    {name === 'address'
                                        ? <textarea name={name} value={profile[name] ?? ''} onChange={(event) => setProfile({ ...profile, [name]: event.target.value })} className="min-h-20 rounded-xl border border-slate-200 p-3" />
                                        : <input name={name} type={name === 'email' ? 'email' : 'text'} value={profile[name] ?? ''} onChange={(event) => setProfile({ ...profile, [name]: event.target.value })} className={inputClass} />}
                                </label>
                            ))}
                            <div className="md:col-span-2">
                                <button className="h-11 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white">Save school profile</button>
                            </div>
                        </form>
                    </Panel>
                )}
            </div>
        );
    }

    return (
        <div className="space-y-5">
                <div>
                <div className="flex items-center gap-3">
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-indigo-100 bg-indigo-50 text-indigo-700">
                        <ShieldCheck className="size-5" />
                    </div>
                    <div>
                        <h1 className="text-[26px] font-semibold tracking-tight text-slate-950">Security &amp; Password</h1>
                        <p className="mt-1 text-sm text-slate-500">Manage your password and protect your school account.</p>
                    </div>
                </div>
            </div>
            <Panel>
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-base font-semibold text-indigo-700">
                            {user?.name?.slice(0, 1).toUpperCase() ?? '?'}
                        </div>
                        <div>
                            <p className="font-semibold text-slate-900">{user?.name}</p>
                            <p className="text-sm text-slate-500">{user?.email}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-slate-600">
                        <ShieldCheck className="size-4 text-indigo-700" />
                        {user?.roles.map((role) => role.replaceAll('-', ' ')).join(', ') || 'Account'}
                    </div>
                </div>
            </Panel>
            <PasswordForm />
        </div>
    );
}

export { ReportsPage } from './reports-page';

interface InstitutionManagedUser {
    id: number;
    name: string;
    email: string;
    username: string | null;
    phone: string | null;
    is_active: boolean;
    role: string | null;
    staff: {
        id: number;
        employee_id: string;
        department: string | null;
    } | null;
}

interface StaffAccountOption {
    id: number;
    user_id: number | null;
    employee_id: string;
    name: string;
    department: string | null;
}

interface InstitutionRole {
    id: number;
    name: string;
    permissions: Array<{ id: number; name: string }>;
}

export function InstitutionUsersPage() {
    const canManageUsers = getWorkspaceUser()?.permissions.includes('institution.users.manage') ?? false;
    const [users, setUsers] = useState<InstitutionManagedUser[]>([]);
    const [roles, setRoles] = useState<InstitutionRole[]>([]);
    const [roleSelections, setRoleSelections] = useState<Record<number, string>>({});
    const [staffProfiles, setStaffProfiles] = useState<StaffAccountOption[]>([]);
    const [staffSelections, setStaffSelections] = useState<Record<number, string>>({});
    const [resettingUser, setResettingUser] = useState<number | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    async function load() {
        setLoading(true);
        try {
            const [usersResponse, rolesResponse] = await Promise.all([
                api.get<{ data: InstitutionManagedUser[] }>('/api/institution/users'),
                api.get<{ data: InstitutionRole[] }>('/api/institution/roles'),
            ]);
            const staffResponse = canManageUsers
                ? await api.get<{ data: StaffAccountOption[] }>('/api/institution/users/staff-options')
                : null;
            setUsers(usersResponse.data.data);
            setRoles(rolesResponse.data.data);
            setStaffProfiles(staffResponse?.data.data ?? []);
            setRoleSelections(Object.fromEntries(usersResponse.data.data.map((user) => [user.id, user.role ?? ''])));
            setStaffSelections(Object.fromEntries(usersResponse.data.data.map((user) => [user.id, user.staff ? String(user.staff.id) : ''])));
            setError(null);
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to load institution users and roles.'));
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        load();
    }, []);

    async function addUser(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        const payload = Object.fromEntries(new FormData(form).entries());

        try {
            await api.post('/api/institution/users', payload);
            form.reset();
            setMessage('User created.');
            setError(null);
            await load();
        } catch (reason: unknown) {
            setMessage(null);
            setError(getErrorMessage(reason, 'Unable to create the user.'));
        }
    }

    async function saveAccountAssignment(user: InstitutionManagedUser) {
        const role = roleSelections[user.id];
        const staffId = staffSelections[user.id] ?? '';
        if (!role || (role === user.role && staffId === String(user.staff?.id ?? ''))) {
            return;
        }

        try {
            await api.patch(`/api/institution/users/${user.id}`, {
                name: user.name,
                email: user.email,
                username: user.username,
                phone: user.phone,
                role,
                staff_id: staffId === '' ? null : Number(staffId),
            });
            setMessage(`Account assignment updated for ${user.name}.`);
            setError(null);
            await load();
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to update the user role.'));
        }
    }

    async function toggleStatus(user: InstitutionManagedUser) {
        if (!window.confirm(`${user.is_active ? 'Deactivate' : 'Activate'} ${user.name}?`)) {
            return;
        }

        try {
            await api.patch(`/api/institution/users/${user.id}/status`, { is_active: !user.is_active });
            setMessage(`Account ${user.is_active ? 'deactivated' : 'activated'}.`);
            setError(null);
            await load();
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to update the account status.'));
        }
    }

    async function resetPassword(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (resettingUser === null) {
            return;
        }
        const payload = Object.fromEntries(new FormData(event.currentTarget).entries());

        try {
            await api.post(`/api/institution/users/${resettingUser}/password`, payload);
            setMessage('Password reset.');
            setError(null);
            setResettingUser(null);
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to reset the password.'));
        }
    }

    return (
        <div className="space-y-4">
            <PageTitle title="User management" detail="Create institution accounts, assign roles, and manage account access." />
            {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            {canManageUsers && <Panel>
                <h2 className="mb-3 font-semibold">Add user</h2>
                <form onSubmit={addUser} className="grid gap-3 md:grid-cols-3">
                    <input name="name" required placeholder="Full name" className={inputClass} />
                    <input name="email" type="email" required placeholder="Email" className={inputClass} />
                    <input name="phone" placeholder="Phone" className={inputClass} />
                    <input name="password" type="password" required minLength={8} placeholder="Temporary password" className={inputClass} />
                    <select name="role" required defaultValue="accountant" disabled={loading} className={inputClass}>
                        {roles.filter((role) => role.name !== 'institution-owner').map((role) => <option key={role.id} value={role.name}>{formatStatus(role.name)}</option>)}
                    </select>
                    <select name="staff_id" defaultValue="" disabled={loading} className={inputClass}>
                        <option value="">No staff profile linked</option>
                        {staffProfiles.filter((staff) => staff.user_id === null).map((staff) => <option key={staff.id} value={staff.id}>{staff.name}{staff.department ? ` · ${staff.department}` : ''}</option>)}
                    </select>
                    <button disabled={loading} className="h-11 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white disabled:opacity-60">Create user</button>
                </form>
            </Panel>}
            <Panel>
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="text-slate-500">
                            <tr>{['Name', 'Email', 'Username', 'Role', 'Department / staff profile', 'Status', 'Actions'].map((heading) => <th key={heading} className="px-3 py-2 font-medium">{heading}</th>)}</tr>
                        </thead>
                        <tbody>
                            {loading && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-500">Loading user accounts…</td></tr>}
                            {!loading && users.map((user) => (
                                <tr key={user.id} className="border-t border-slate-100">
                                    <td className="px-3 py-3 font-medium">{user.name}</td>
                                    <td className="px-3 py-3">{user.email}</td>
                                    <td className="px-3 py-3">{user.username ?? '—'}</td>
                                    <td className="px-3 py-3">
                                        {!canManageUsers || user.role === 'institution-owner' ? formatStatus(user.role ?? 'Unassigned') : (
                                            <div className="flex gap-2">
                                                <select value={roleSelections[user.id] ?? ''} onChange={(event) => setRoleSelections({ ...roleSelections, [user.id]: event.target.value })} className="h-9 rounded-lg border border-slate-200 px-2">
                                                    {roles.filter((role) => role.name !== 'institution-owner').map((role) => <option key={role.id} value={role.name}>{formatStatus(role.name)}</option>)}
                                                </select>
                                                <button type="button" onClick={() => saveAccountAssignment(user)} className="rounded-lg border border-slate-200 px-2 text-xs hover:bg-slate-50">Save</button>
                                            </div>
                                        )}
                                    </td>
                                    <td className="px-3 py-3">
                                        {!canManageUsers || user.role === 'institution-owner' ? (user.staff?.department ?? '—') : (
                                            <div className="flex gap-2">
                                                <select
                                                    aria-label={`Staff profile for ${user.name}`}
                                                    value={staffSelections[user.id] ?? ''}
                                                    onChange={(event) => setStaffSelections({ ...staffSelections, [user.id]: event.target.value })}
                                                    className="h-9 min-w-40 rounded-lg border border-slate-200 px-2"
                                                >
                                                    <option value="">No profile linked</option>
                                                    {staffProfiles.filter((staff) => staff.user_id === null || staff.user_id === user.id).map((staff) => <option key={staff.id} value={staff.id}>{staff.name}{staff.department ? ` · ${staff.department}` : ''}</option>)}
                                                </select>
                                                <button type="button" onClick={() => saveAccountAssignment(user)} className="rounded-lg border border-slate-200 px-2 text-xs hover:bg-slate-50">Save</button>
                                            </div>
                                        )}
                                    </td>
                                    <td className="px-3 py-3">{user.is_active ? 'Active' : 'Inactive'}</td>
                                    <td className="px-3 py-3">
                                        <div className="flex flex-wrap gap-2">
                                            {canManageUsers && user.role !== 'institution-owner' && <>
                                                <button type="button" onClick={() => toggleStatus(user)} className="rounded-lg border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50">{user.is_active ? 'Deactivate' : 'Activate'}</button>
                                                <button type="button" onClick={() => setResettingUser(user.id)} className="rounded-lg border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50">Reset password</button>
                                            </>}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {!loading && users.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-500">No user accounts found.</td></tr>}
                        </tbody>
                    </table>
                </div>
            </Panel>
            {roles.length > 0 && <Panel>
                <h2 className="mb-3 font-semibold">Role permissions</h2>
                <div className="grid gap-3 md:grid-cols-2">
                    {roles.map((role) => (
                        <details key={role.id} className="rounded-xl border border-slate-200 p-3">
                            <summary className="cursor-pointer text-sm font-medium">{formatStatus(role.name)}</summary>
                            <p className="mt-2 text-xs leading-5 text-slate-600">{role.permissions.map((permission) => permission.name).join(' · ') || 'No permissions assigned.'}</p>
                        </details>
                    ))}
                </div>
            </Panel>}
            {canManageUsers && resettingUser !== null && <Panel>
                <h2 className="mb-3 font-semibold">Reset password</h2>
                <form onSubmit={resetPassword} className="grid max-w-lg gap-3 sm:grid-cols-2">
                    <input name="password" type="password" required minLength={8} placeholder="New password" className={inputClass} />
                    <input name="password_confirmation" type="password" required minLength={8} placeholder="Confirm password" className={inputClass} />
                    <div className="flex gap-2">
                        <button className="h-10 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white">Reset password</button>
                        <button type="button" onClick={() => setResettingUser(null)} className="h-10 rounded-xl border border-slate-200 px-4 text-sm">Cancel</button>
                    </div>
                </form>
            </Panel>}
        </div>
    );
}

function PasswordForm() {
    const [current, setCurrent] = useState('');
    const [next, setNext] = useState('');
    const [confirm, setConfirm] = useState('');
    const [showCurrent, setShowCurrent] = useState(false);
    const [showNext, setShowNext] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const requirements = [
        { label: 'At least 8 characters', met: next.length >= 8 },
        { label: 'At least one uppercase letter', met: /[A-Z]/.test(next) },
        { label: 'At least one lowercase letter', met: /[a-z]/.test(next) },
        { label: 'At least one number', met: /[0-9]/.test(next) },
        { label: 'At least one special character', met: /[^A-Za-z0-9]/.test(next) },
    ];
    const strengthScore = requirements.filter((r) => r.met).length;
    const strengthLabel = strengthScore <= 2 ? 'Weak' : strengthScore <= 4 ? 'Medium' : 'Strong';
    const strengthColor = strengthScore <= 2 ? 'bg-rose-500' : strengthScore <= 4 ? 'bg-amber-500' : 'bg-emerald-500';
    const matches = next.length > 0 && next === confirm;
    const mismatch = confirm.length > 0 && next !== confirm;
    const sameAsCurrent = current.length > 0 && next.length > 0 && current === next;

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setMessage(null);
        setError(null);
        if (!requirements.every((r) => r.met)) {
            setError('New password does not meet all requirements.');
            return;
        }
        if (next !== confirm) {
            setError('Passwords do not match.');
            return;
        }
        if (sameAsCurrent) {
            setError('New password must be different from current password.');
            return;
        }
        setSubmitting(true);
        try {
            const { data } = await api.put<{ message: string }>('/api/password', {
                current_password: current,
                password: next,
                password_confirmation: confirm,
            });
            setMessage(data.message);
            setCurrent('');
            setNext('');
            setConfirm('');
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to change the password.'));
        } finally {
            setSubmitting(false);
        }
    }

    function cancel() {
        setCurrent('');
        setNext('');
        setConfirm('');
        setMessage(null);
        setError(null);
    }

    return (
        <div className="mx-auto grid w-full max-w-[1120px] gap-5 lg:grid-cols-[minmax(0,1.48fr)_minmax(280px,.72fr)]">
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_12px_32px_rgba(15,23,42,.06)] sm:p-6">
                <div className="mb-5">
                    <h2 className="text-lg font-semibold text-slate-950">Change password</h2>
                    <p className="mt-1 text-sm text-slate-500">Enter your current password and choose a secure new one.</p>
                </div>

                {message && (
                    <p role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 px-3.5 py-3 text-sm font-medium text-emerald-800">
                        <span className="flex size-5 items-center justify-center rounded-full bg-emerald-600 text-xs text-white">✓</span>
                        {message}
                    </p>
                )}
                {error && (
                    <p role="alert" className="mb-4 rounded-xl border border-rose-100 bg-rose-50 px-3.5 py-3 text-sm font-medium text-rose-800">
                        {error}
                    </p>
                )}

                <form onSubmit={submit} className="space-y-4">
                    <label className="block text-sm">
                        <span className="mb-1.5 block font-medium text-slate-700">Current Password</span>
                        <span className="relative block">
                            <input
                                type={showCurrent ? 'text' : 'password'}
                                value={current}
                                onChange={(e) => setCurrent(e.target.value)}
                                autoComplete="current-password"
                                required
                                placeholder="Enter current password"
                                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 pr-12 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                            />
                            <button type="button" aria-label={showCurrent ? 'Hide current password' : 'Show current password'} onClick={() => setShowCurrent((v) => !v)} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-slate-400 transition hover:text-slate-700">
                                {showCurrent ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                            </button>
                        </span>
                    </label>

                    <label className="block text-sm">
                        <span className="mb-1.5 block font-medium text-slate-700">New Password</span>
                        <span className="relative block">
                            <input
                                type={showNext ? 'text' : 'password'}
                                value={next}
                                onChange={(e) => setNext(e.target.value)}
                                autoComplete="new-password"
                                required
                                minLength={8}
                                placeholder="Create a strong password"
                                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 pr-12 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                            />
                            <button type="button" aria-label={showNext ? 'Hide new password' : 'Show new password'} onClick={() => setShowNext((v) => !v)} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-slate-400 transition hover:text-slate-700">
                                {showNext ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                            </button>
                        </span>
                        <div className="mt-2.5 flex items-center gap-3">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                                <div className={`h-full ${strengthColor} transition-all duration-300`} style={{ width: `${next ? (strengthScore / 5) * 100 : 0}%` }} />
                            </div>
                            <span className="w-16 text-right text-xs font-semibold text-slate-500">{next ? strengthLabel : 'Not set'}</span>
                        </div>
                        {sameAsCurrent && <p className="mt-1.5 text-xs font-medium text-rose-600">New password must be different from current password.</p>}
                    </label>

                    <label className="block text-sm">
                        <span className="mb-1.5 block font-medium text-slate-700">Confirm New Password</span>
                        <span className="relative block">
                            <input
                                type={showConfirm ? 'text' : 'password'}
                                value={confirm}
                                onChange={(e) => setConfirm(e.target.value)}
                                autoComplete="new-password"
                                required
                                placeholder="Re-enter new password"
                                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 pr-12 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                            />
                            <button type="button" aria-label={showConfirm ? 'Hide confirmed password' : 'Show confirmed password'} onClick={() => setShowConfirm((v) => !v)} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-slate-400 transition hover:text-slate-700">
                                {showConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                            </button>
                        </span>
                        {mismatch && <p className="mt-1.5 text-xs font-medium text-rose-600">Passwords do not match.</p>}
                        {matches && <p className="mt-1.5 text-xs font-medium text-emerald-700">Passwords match.</p>}
                    </label>

                    <div className="flex flex-wrap gap-2.5 pt-2">
                        <button
                            type="submit"
                            disabled={submitting}
                            className="h-11 rounded-xl bg-indigo-700 px-5 text-sm font-semibold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {submitting ? 'Updating...' : 'Update Password'}
                        </button>
                        <button
                            type="button"
                            onClick={cancel}
                            className="h-11 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                        >
                            Cancel
                        </button>
                    </div>
                </form>
            </section>

            <aside className="overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-950 text-white shadow-[0_12px_32px_rgba(15,23,42,.10)]">
                <div className="relative px-5 pb-5 pt-6">
                    <div className="pointer-events-none absolute right-[-30px] top-[-45px] size-36 rounded-full bg-indigo-500/10" />
                    <div className="relative">
                        <div className="mb-5 flex size-16 items-center justify-center rounded-2xl border border-white/10 bg-white/10 shadow-inner">
                            <ShieldCheck className="size-8 text-indigo-300" />
                        </div>
                        <h2 className="text-xl font-semibold tracking-tight">Protect Your Account</h2>
                        <p className="mt-2 text-sm leading-6 text-slate-300">Use a strong, unique password to keep academic and account information secure.</p>
                    </div>
                </div>

                <div className="border-t border-white/10 px-5 py-5">
                    <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Password requirements</p>
                    <ul className="space-y-2.5">
                        {requirements.map((requirement) => (
                            <li key={requirement.label} className={`flex items-center gap-2.5 text-sm ${requirement.met ? 'text-emerald-300' : 'text-slate-300'}`}>
                                <span className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${requirement.met ? 'border-emerald-400/60 bg-emerald-400/15' : 'border-slate-600 bg-slate-900'}`}>
                                    {requirement.met ? <span className="text-xs font-bold">✓</span> : <span className="size-1.5 rounded-full bg-slate-500" />}
                                </span>
                                {requirement.label}
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="border-t border-white/10 px-5 py-5">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Security tip</p>
                    <p className="mt-2 text-sm leading-6 text-slate-300">Do not reuse passwords across different accounts. Always log out on shared devices.</p>
                </div>
            </aside>
        </div>
    );
}

function PasswordField({
    name,
    label,
    autoComplete,
    minLength,
}: {
    name: string;
    label: string;
    autoComplete: string;
    minLength?: number;
}) {
    const [visible, setVisible] = useState(false);

    return (
        <label className="block text-sm">
            <span className="mb-1.5 block font-medium text-slate-700">{label}</span>
            <span className="relative block">
                <input
                    name={name}
                    type={visible ? 'text' : 'password'}
                    autoComplete={autoComplete}
                    required
                    minLength={minLength}
                    className={`${inputClass} pr-12`}
                />
                <button
                    type="button"
                    aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
                    aria-pressed={visible}
                    onClick={() => setVisible((current) => !current)}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-slate-400 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-blue-700"
                >
                    {visible ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                </button>
            </span>
        </label>
    );
}
