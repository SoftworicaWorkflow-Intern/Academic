import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, getErrorMessage } from './api';
import { NotePage } from './sidebar';
import { useWorkspaceAuth } from './workspace';

type RoleScope = 'platform' | 'institution';

interface InstitutionOption {
    id: number;
    name: string;
}

interface RolePermission {
    id?: number;
    name: string;
    label?: string;
}

interface PermissionGroup {
    name: string;
    permissions: RolePermission[];
}

interface RoleRecord {
    id: number;
    name: string;
    description: string | null;
    is_active: boolean;
    is_system: boolean;
    created_at: string;
    updated_at: string;
    permissions_count: number;
    assigned_users_count: number;
    institution?: InstitutionOption | null;
}

interface RoleUser {
    id: number;
    name: string;
    email: string;
    is_active: boolean;
    assigned?: boolean;
    current_roles?: string[];
}

interface PageMeta {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
}

interface RoleListResponse {
    data: RoleRecord[];
    meta: PageMeta;
    summary: {
        total_roles: number;
        total_permissions: number;
        total_assigned_users: number;
    };
}

interface RoleDetailsResponse {
    role: RoleRecord & {
        permissions: RolePermission[];
        permission_groups?: PermissionGroup[];
        institution: InstitutionOption | null;
    };
    permission_groups: PermissionGroup[];
    assigned_users: {
        data: RoleUser[];
        current_page: number;
        last_page: number;
        total: number;
    };
    scope: RoleScope;
    institution_id: number | null;
}

const emptySummary = { total_roles: 0, total_permissions: 0, total_assigned_users: 0 };

function scopeQuery(scope: RoleScope, institutionId: number | null, extra: Record<string, string> = {}): string {
    const query = new URLSearchParams({ scope, ...extra });

    if (scope === 'institution' && institutionId !== null) {
        query.set('institution_id', String(institutionId));
    }

    return `?${query.toString()}`;
}

function roleListPath(scope: RoleScope, institutionId: number | null): string {
    return `/admin/roles${scopeQuery(scope, institutionId)}`;
}

function apiScopeQuery(scope: RoleScope, institutionId: number | null, extra: Record<string, string> = {}): string {
    return scopeQuery(scope, institutionId, extra);
}

function roleTitle(name: string): string {
    const knownNames: Record<string, string> = {
        'platform-super-admin': 'Super Admin',
        'platform-admin': 'Admin',
        'it-administrator': 'IT Manager',
        'it-support-staff': 'IT Support Staff',
        'institution-admin': 'Admin',
        'institution-staff': 'Staff',
        'academic-staff': 'Academic Staff',
    };

    return knownNames[name] ?? name.split(/[-_\s]+/).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
}

function formatDate(value: string): string {
    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
    });
}

function StatusBadge({ active }: { active: boolean }) {
    return (
        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
            {active ? 'Active' : 'Inactive'}
        </span>
    );
}

function PageControls({ meta, onChange }: { meta: PageMeta; onChange: (page: number) => void }) {
    if (meta.last_page <= 1) {
        return <p className="text-xs text-slate-500">{meta.total} results</p>;
    }

    return (
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
            <p className="text-xs text-slate-500">Page {meta.current_page} of {meta.last_page} · {meta.total} results</p>
            <div className="flex gap-2">
                <button type="button" disabled={meta.current_page <= 1} onClick={() => onChange(meta.current_page - 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40">Previous</button>
                <button type="button" disabled={meta.current_page >= meta.last_page} onClick={() => onChange(meta.current_page + 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40">Next</button>
            </div>
        </div>
    );
}

function ScopeControls({
    scope,
    institutionId,
    institutions,
    onChange,
}: {
    scope: RoleScope;
    institutionId: number | null;
    institutions: InstitutionOption[];
    onChange: (scope: RoleScope, institutionId: number | null) => void;
}) {
    return (
        <div className="flex flex-col gap-3 sm:flex-row">
            <select
                aria-label="Role scope"
                value={scope}
                onChange={(event) => onChange(event.target.value as RoleScope, null)}
                className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            >
                <option value="platform">Platform roles</option>
                <option value="institution">Institution roles</option>
            </select>
            {scope === 'institution' && (
                <select
                    aria-label="Select institution"
                    value={institutionId ?? ''}
                    onChange={(event) => onChange('institution', event.target.value ? Number(event.target.value) : null)}
                    className="h-10 min-w-56 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                >
                    <option value="">Select an institution</option>
                    {institutions.map((institution) => (
                        <option key={institution.id} value={institution.id}>{institution.name}</option>
                    ))}
                </select>
            )}
        </div>
    );
}

export function RoleManagementPage() {
    const { user } = useWorkspaceAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams, setSearchParams] = useSearchParams();
    const scope: RoleScope = searchParams.get('scope') === 'institution' ? 'institution' : 'platform';
    const parsedInstitutionId = Number(searchParams.get('institution_id'));
    const institutionId = scope === 'institution' && Number.isInteger(parsedInstitutionId) && parsedInstitutionId > 0 ? parsedInstitutionId : null;
    const [institutions, setInstitutions] = useState<InstitutionOption[]>([]);
    const [roles, setRoles] = useState<RoleRecord[]>([]);
    const [summary, setSummary] = useState(emptySummary);
    const [meta, setMeta] = useState<PageMeta>({ current_page: 1, last_page: 1, per_page: 15, total: 0 });
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>((location.state as { message?: string } | null)?.message ?? null);
    const canCreate = user?.permissions.includes('platform.roles.create') ?? false;
    const canEdit = user?.permissions.includes('platform.roles.edit') ?? false;
    const canDelete = user?.permissions.includes('platform.roles.delete') ?? false;

    useEffect(() => {
        api.get<{ data: InstitutionOption[] }>('/api/admin/roles/institutions')
            .then(({ data }) => setInstitutions(data.data))
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load institutions.')));
    }, []);

    useEffect(() => {
        setPage(1);
    }, [scope, institutionId, search]);

    useEffect(() => {
        if (scope === 'institution' && institutionId === null) {
            setRoles([]);
            setSummary(emptySummary);
            setMeta({ current_page: 1, last_page: 1, per_page: 15, total: 0 });
            setLoading(false);

            return;
        }

        setLoading(true);
        setError(null);
        api.get<RoleListResponse>(`/api/admin/roles${apiScopeQuery(scope, institutionId, { search, page: String(page) })}`)
            .then(({ data }) => {
                setRoles(data.data);
                setMeta(data.meta);
                setSummary(data.summary);
            })
            .catch((reason: unknown) => setError(getErrorMessage(reason, 'Unable to load roles.')))
            .finally(() => setLoading(false));
    }, [scope, institutionId, search, page]);

    const changeScope = (nextScope: RoleScope, nextInstitutionId: number | null) => {
        const next = new URLSearchParams({ scope: nextScope });

        if (nextScope === 'institution' && nextInstitutionId !== null) {
            next.set('institution_id', String(nextInstitutionId));
        }

        setSearchParams(next);
    };

    const createRole = () => {
        navigate(`/admin/roles/create${scopeQuery(scope, institutionId)}`);
    };

    const duplicateRole = async (role: RoleRecord) => {
        setNotice(null);
        setError(null);

        try {
            await api.post(`/api/admin/roles/${role.id}/duplicate${apiScopeQuery(scope, institutionId)}`);
            setNotice(`${roleTitle(role.name)} duplicated.`);
            setPage(1);
            const { data } = await api.get<RoleListResponse>(`/api/admin/roles${apiScopeQuery(scope, institutionId, { search, page: '1' })}`);
            setRoles(data.data);
            setMeta(data.meta);
            setSummary(data.summary);
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to duplicate this role.'));
        }
    };

    const deleteRole = async (role: RoleRecord) => {
        if (!window.confirm(`Delete "${roleTitle(role.name)}"? This cannot be undone.`)) {
            return;
        }

        setNotice(null);
        setError(null);

        try {
            await api.delete(`/api/admin/roles/${role.id}${apiScopeQuery(scope, institutionId)}`);
            setNotice(`${roleTitle(role.name)} deleted.`);
            const nextPage = roles.length === 1 && page > 1 ? page - 1 : page;
            setPage(nextPage);
            const { data } = await api.get<RoleListResponse>(`/api/admin/roles${apiScopeQuery(scope, institutionId, { search, page: String(nextPage) })}`);
            setRoles(data.data);
            setMeta(data.meta);
            setSummary(data.summary);
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to delete this role.'));
        }
    };

    return (
        <NotePage title="Roles & Permissions" detail="Manage system roles and control user access.">
            {notice && <p role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
            {error && <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {[
                    ['Total roles', summary.total_roles],
                    ['Total permissions', summary.total_permissions],
                    ['Assigned users', summary.total_assigned_users],
                ].map(([label, value]) => (
                    <div key={label} className="rounded-xl border border-slate-200 bg-white p-4">
                        <p className="text-sm text-slate-500">{label}</p>
                        <p className="mt-1 text-2xl font-semibold text-slate-900">{loading ? '—' : value}</p>
                    </div>
                ))}
            </div>

            <section className="mt-5 overflow-hidden rounded-xl border border-slate-200">
                <div className="flex flex-col gap-4 border-b border-slate-100 bg-slate-50/70 p-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                        <h2 className="font-semibold text-slate-900">System roles</h2>
                        <p className="mt-1 text-sm text-slate-500">Review role access across the platform or within a selected institution.</p>
                    </div>
                    <button
                        type="button"
                        disabled={!canCreate || (scope === 'institution' && institutionId === null)}
                        onClick={createRole}
                        className="h-10 shrink-0 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        Create role
                    </button>
                </div>
                <div className="flex flex-col gap-3 border-b border-slate-100 p-4 xl:flex-row xl:items-center xl:justify-between">
                    <ScopeControls scope={scope} institutionId={institutionId} institutions={institutions} onChange={changeScope} />
                    <input
                        type="search"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search roles by name"
                        aria-label="Search roles by name"
                        className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100 xl:max-w-sm"
                    />
                </div>
                {scope === 'institution' && institutionId === null ? (
                    <p className="py-12 text-center text-sm text-slate-500">Select an institution to view and manage its roles.</p>
                ) : loading ? (
                    <p className="py-12 text-center text-sm text-slate-500">Loading roles…</p>
                ) : roles.length === 0 ? (
                    <div className="px-4 py-12 text-center">
                        <p className="text-sm font-medium text-slate-700">No roles found</p>
                        <p className="mt-1 text-sm text-slate-500">{search ? 'Try another search or clear the filter.' : 'Create a role to define access for this scope.'}</p>
                    </div>
                ) : (
                    <>
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[980px] text-left text-sm">
                                <thead className="bg-white text-xs uppercase tracking-wide text-slate-500">
                                    <tr>
                                        <th className="px-4 py-3 font-medium">Role name</th>
                                        <th className="px-4 py-3 font-medium">Description</th>
                                        <th className="px-4 py-3 font-medium">Assigned users</th>
                                        <th className="px-4 py-3 font-medium">Permissions</th>
                                        <th className="px-4 py-3 font-medium">Status</th>
                                        <th className="px-4 py-3 font-medium">Created date</th>
                                        <th className="px-4 py-3 font-medium">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {roles.map((role) => (
                                        <tr key={role.id} className="border-t border-slate-100 hover:bg-slate-50/70">
                                            <td className="px-4 py-3 font-medium text-slate-900">{roleTitle(role.name)}{role.is_system && <span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">System</span>}</td>
                                            <td className="max-w-xs px-4 py-3 text-slate-600">{role.description || '—'}</td>
                                            <td className="px-4 py-3 text-slate-700">{role.assigned_users_count}</td>
                                            <td className="px-4 py-3 text-slate-700">{role.permissions_count}</td>
                                            <td className="px-4 py-3"><StatusBadge active={role.is_active} /></td>
                                            <td className="px-4 py-3 whitespace-nowrap text-slate-600">{formatDate(role.created_at)}</td>
                                            <td className="px-4 py-3">
                                                <div className="flex items-center gap-3 whitespace-nowrap">
                                                    <Link to={`/admin/roles/${role.id}${scopeQuery(scope, institutionId)}`} className="font-medium text-blue-700 hover:text-blue-900">View</Link>
                                                    {canEdit && <Link to={`/admin/roles/${role.id}/edit${scopeQuery(scope, institutionId)}`} className="font-medium text-slate-700 hover:text-slate-900">Edit</Link>}
                                                    {canCreate && <button type="button" onClick={() => void duplicateRole(role)} className="font-medium text-slate-700 hover:text-slate-900">Duplicate</button>}
                                                    {canDelete && <button type="button" disabled={role.is_system} onClick={() => void deleteRole(role)} className="font-medium text-rose-700 hover:text-rose-900 disabled:cursor-not-allowed disabled:opacity-40" title={role.is_system ? 'System roles are protected' : undefined}>Delete</button>}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <PageControls meta={meta} onChange={setPage} />
                    </>
                )}
            </section>
        </NotePage>
    );
}

export function RoleFormPage() {
    const navigate = useNavigate();
    const { role: roleParam } = useParams();
    const [searchParams] = useSearchParams();
    const scope: RoleScope = searchParams.get('scope') === 'institution' ? 'institution' : 'platform';
    const parsedInstitutionId = Number(searchParams.get('institution_id'));
    const institutionId = scope === 'institution' && Number.isInteger(parsedInstitutionId) && parsedInstitutionId > 0 ? parsedInstitutionId : null;
    const roleId = roleParam ? Number(roleParam) : null;
    const isEditing = roleId !== null && Number.isInteger(roleId);
    const requiredPermission = scope === 'platform' ? 'platform.access' : 'institution.access';
    const [roleName, setRoleName] = useState('');
    const [description, setDescription] = useState('');
    const [isActive, setIsActive] = useState(true);
    const [groups, setGroups] = useState<PermissionGroup[]>([]);
    const [selectedPermissions, setSelectedPermissions] = useState<string[]>([requiredPermission]);
    const [isSystem, setIsSystem] = useState(false);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (scope === 'institution' && institutionId === null) {
            setError('Select an institution from the roles list before creating or editing an institution role.');
            setLoading(false);

            return;
        }

        let cancelled = false;
        setLoading(true);
        setError(null);
        const permissionsRequest = api.get<{ data: PermissionGroup[] }>(`/api/admin/roles/permissions${apiScopeQuery(scope, institutionId)}`);
        const roleRequest = isEditing
            ? api.get<{ data: RoleDetailsResponse }>(`/api/admin/roles/${roleId}${apiScopeQuery(scope, institutionId)}`)
            : Promise.resolve(null);

        Promise.all([permissionsRequest, roleRequest])
            .then(([permissionResponse, roleResponse]) => {
                if (cancelled) {
                    return;
                }

                setGroups(permissionResponse.data.data);

                if (roleResponse) {
                    const role = roleResponse.data.data.role;
                    setRoleName(role.name);
                    setDescription(role.description ?? '');
                    setIsActive(role.is_active);
                    setIsSystem(role.is_system);
                    setSelectedPermissions(role.permissions.map((permission) => permission.name));
                } else {
                    setSelectedPermissions([requiredPermission]);
                }
            })
            .catch((reason: unknown) => {
                if (!cancelled) {
                    setError(getErrorMessage(reason, 'Unable to load the role form.'));
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [roleId, isEditing, scope, institutionId, requiredPermission]);

    const allPermissionNames = useMemo(() => groups.flatMap((group) => group.permissions.map((permission) => permission.name)), [groups]);
    const selectedCount = selectedPermissions.length;
    const listPath = roleListPath(scope, institutionId);

    const togglePermission = (name: string, checked: boolean) => {
        if (name === requiredPermission && !checked) {
            return;
        }

        setSelectedPermissions((current) => checked
            ? Array.from(new Set([...current, name]))
            : current.filter((permission) => permission !== name));
    };

    const toggleGroup = (group: PermissionGroup, checked: boolean) => {
        const names = group.permissions.map((permission) => permission.name);
        setSelectedPermissions((current) => {
            const withoutGroup = current.filter((permission) => !names.includes(permission));

            return checked ? Array.from(new Set([...withoutGroup, ...names, requiredPermission])) : Array.from(new Set([...withoutGroup, requiredPermission]));
        });
    };

    const saveRole = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSaving(true);
        setError(null);
        const payload = {
            scope,
            institution_id: institutionId,
            name: roleName.trim(),
            description: description.trim() || null,
            is_active: isActive,
            permissions: Array.from(new Set([...selectedPermissions, requiredPermission])),
        };

        try {
            if (isEditing) {
                await api.put(`/api/admin/roles/${roleId}${apiScopeQuery(scope, institutionId)}`, payload);
            } else {
                await api.post('/api/admin/roles', payload);
            }

            navigate(listPath, { state: { message: isEditing ? 'Role updated successfully.' : 'Role created successfully.' } });
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to save this role.'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <NotePage title={isEditing ? 'Edit role' : 'Create role'} detail="Set role details and choose the permissions this role can use.">
            {error && <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
            {scope === 'institution' && institutionId === null ? (
                <Link to="/admin/roles" className="mt-5 inline-flex font-medium text-blue-700 hover:text-blue-900">Back to roles</Link>
            ) : loading ? (
                <p className="py-12 text-center text-sm text-slate-500">Loading role details…</p>
            ) : (
                <form onSubmit={saveRole} className="mt-5 space-y-5">
                    <section className="rounded-xl border border-slate-200 p-5">
                        <h2 className="font-semibold text-slate-900">Basic information</h2>
                        <div className="mt-4 grid gap-4 md:grid-cols-2">
                            <label className="block text-sm font-medium text-slate-700">
                                Role name
                                <input
                                    required
                                    maxLength={100}
                                    value={roleName}
                                    readOnly={isSystem}
                                    onChange={(event) => setRoleName(event.target.value)}
                                    className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100 read-only:bg-slate-50"
                                />
                            </label>
                            <label className="block text-sm font-medium text-slate-700">
                                Description
                                <input
                                    maxLength={500}
                                    value={description}
                                    onChange={(event) => setDescription(event.target.value)}
                                    placeholder="Describe this role's responsibilities"
                                    className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                                />
                            </label>
                            <label className="flex items-center gap-2 text-sm text-slate-700 md:col-span-2">
                                <input type="checkbox" checked={isActive} disabled={roleName === 'platform-super-admin'} onChange={(event) => setIsActive(event.target.checked)} className="size-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500 disabled:opacity-50" />
                                Active role
                                {roleName === 'platform-super-admin' && <span className="text-xs text-slate-500">Super Admin must remain active.</span>}
                            </label>
                        </div>
                    </section>

                    <section className="overflow-hidden rounded-xl border border-slate-200">
                        <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 p-5 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <h2 className="font-semibold text-slate-900">Permissions assignment</h2>
                                <p className="mt-1 text-sm text-slate-500">{selectedCount} selected permission{selectedCount === 1 ? '' : 's'}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedPermissions(Array.from(new Set([...allPermissionNames, requiredPermission])))}
                                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                            >
                                Select all permissions
                            </button>
                        </div>
                        <div className="divide-y divide-slate-100">
                            {groups.map((group) => {
                                const names = group.permissions.map((permission) => permission.name);
                                const selectedInGroup = names.filter((name) => selectedPermissions.includes(name)).length;

                                return (
                                    <details key={group.name} className="group">
                                        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50">
                                            <span className="font-medium text-slate-800">{group.name}</span>
                                            <span className="flex items-center gap-3">
                                                <span className="text-xs text-slate-500">{selectedInGroup}/{names.length} selected</span>
                                                <input
                                                    type="checkbox"
                                                    aria-label={`Select all ${group.name} permissions`}
                                                    checked={names.length > 0 && selectedInGroup === names.length}
                                                    onClick={(event) => event.stopPropagation()}
                                                    onChange={(event) => toggleGroup(group, event.target.checked)}
                                                    className="size-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
                                                />
                                            </span>
                                        </summary>
                                        <div className="grid gap-3 border-t border-slate-100 bg-slate-50/40 px-5 py-4 sm:grid-cols-2 lg:grid-cols-3">
                                            {group.permissions.map((permission) => (
                                                <label key={permission.name} className="flex items-center gap-2 text-sm text-slate-700">
                                                    <input
                                                        type="checkbox"
                                                        checked={selectedPermissions.includes(permission.name)}
                                                        disabled={permission.name === requiredPermission || (roleName === 'platform-super-admin' && permission.name.startsWith('platform.roles.'))}
                                                        onChange={(event) => togglePermission(permission.name, event.target.checked)}
                                                        className="size-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500 disabled:opacity-50"
                                                    />
                                                    <span>{permission.label ?? permission.name}</span>
                                                </label>
                                            ))}
                                        </div>
                                    </details>
                                );
                            })}
                        </div>
                    </section>

                    <div className="flex flex-wrap justify-end gap-3">
                        <Link to={listPath} className="inline-flex h-10 items-center rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</Link>
                        <button type="submit" disabled={saving || !roleName.trim()} className="h-10 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
                            {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Create role'}
                        </button>
                    </div>
                </form>
            )}
        </NotePage>
    );
}

export function RoleDetailsPage() {
    const { user } = useWorkspaceAuth();
    const { role: roleParam } = useParams();
    const [searchParams] = useSearchParams();
    const scope: RoleScope = searchParams.get('scope') === 'institution' ? 'institution' : 'platform';
    const parsedInstitutionId = Number(searchParams.get('institution_id'));
    const institutionId = scope === 'institution' && Number.isInteger(parsedInstitutionId) && parsedInstitutionId > 0 ? parsedInstitutionId : null;
    const roleId = Number(roleParam);
    const [details, setDetails] = useState<RoleDetailsResponse | null>(null);
    const [users, setUsers] = useState<RoleUser[]>([]);
    const [usersMeta, setUsersMeta] = useState<PageMeta>({ current_page: 1, last_page: 1, per_page: 15, total: 0 });
    const [usersPage, setUsersPage] = useState(1);
    const [usersSearch, setUsersSearch] = useState('');
    const [loading, setLoading] = useState(true);
    const [savingUserId, setSavingUserId] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [reload, setReload] = useState(0);
    const listPath = roleListPath(scope, institutionId);
    const canEdit = user?.permissions.includes('platform.roles.edit') ?? false;

    useEffect(() => {
        if (!Number.isInteger(roleId) || roleId <= 0 || (scope === 'institution' && institutionId === null)) {
            setError('The selected role or institution is invalid.');
            setLoading(false);

            return;
        }

        let cancelled = false;
        setLoading(true);
        setError(null);
        const detailsRequest = api.get<{ data: RoleDetailsResponse }>(`/api/admin/roles/${roleId}${apiScopeQuery(scope, institutionId, { users_page: String(usersPage) })}`);
        const usersRequest = api.get<{ data: RoleUser[]; meta: PageMeta }>(`/api/admin/roles/${roleId}/users${apiScopeQuery(scope, institutionId, { search: usersSearch, page: String(usersPage) })}`);

        Promise.all([detailsRequest, usersRequest])
            .then(([detailsResponse, usersResponse]) => {
                if (cancelled) {
                    return;
                }

                setDetails(detailsResponse.data.data);
                setUsers(usersResponse.data.data);
                setUsersMeta(usersResponse.data.meta);
            })
            .catch((reason: unknown) => {
                if (!cancelled) {
                    setError(getErrorMessage(reason, 'Unable to load role details.'));
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [roleId, scope, institutionId, usersPage, usersSearch, reload]);

    const changeAssignment = async (user: RoleUser, assign: boolean) => {
        if (!details) {
            return;
        }

        setSavingUserId(user.id);
        setError(null);
        setNotice(null);

        try {
            if (assign) {
                await api.post(`/api/admin/roles/${roleId}/users${apiScopeQuery(scope, institutionId)}`, { user_id: user.id });
                setNotice(`${user.name} was assigned to ${roleTitle(details.role.name)}. Other roles in this scope were replaced.`);
            } else {
                await api.delete(`/api/admin/roles/${roleId}/users/${user.id}${apiScopeQuery(scope, institutionId)}`);
                setNotice(`${user.name} was removed from ${roleTitle(details.role.name)}.`);
            }

            setReload((current) => current + 1);
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to update this user assignment.'));
        } finally {
            setSavingUserId(null);
        }
    };

    return (
        <NotePage title={details ? roleTitle(details.role.name) : 'Role details'} detail="Review role access and manage the users assigned to it.">
            {notice && <p role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
            {error && <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
            {loading ? (
                <p className="py-12 text-center text-sm text-slate-500">Loading role details…</p>
            ) : details ? (
                <div className="mt-5 space-y-5">
                    <section className="rounded-xl border border-slate-200 p-5">
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <h2 className="text-lg font-semibold text-slate-900">{roleTitle(details.role.name)}</h2>
                                    <StatusBadge active={details.role.is_active} />
                                    {details.role.is_system && <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">Protected system role</span>}
                                </div>
                                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">{details.role.description || 'No description provided.'}</p>
                                {details.role.institution && <p className="mt-2 text-sm text-slate-500">Institution: {details.role.institution.name}</p>}
                            </div>
                            <div className="flex shrink-0 gap-2">
                                <Link to={listPath} className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">Back</Link>
                                {canEdit && <Link to={`/admin/roles/${roleId}/edit${scopeQuery(scope, institutionId)}`} className="inline-flex h-9 items-center rounded-lg bg-blue-700 px-3 text-sm font-semibold text-white hover:bg-blue-800">Edit role</Link>}
                            </div>
                        </div>
                        <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
                            <div><dt className="text-xs text-slate-500">Assigned users</dt><dd className="mt-1 font-semibold text-slate-900">{details.role.assigned_users_count}</dd></div>
                            <div><dt className="text-xs text-slate-500">Permissions</dt><dd className="mt-1 font-semibold text-slate-900">{details.role.permissions_count}</dd></div>
                            <div><dt className="text-xs text-slate-500">Created</dt><dd className="mt-1 text-sm text-slate-800">{formatDate(details.role.created_at)}</dd></div>
                            <div><dt className="text-xs text-slate-500">Last updated</dt><dd className="mt-1 text-sm text-slate-800">{formatDate(details.role.updated_at)}</dd></div>
                        </dl>
                    </section>

                    <section className="rounded-xl border border-slate-200 p-5">
                        <div className="flex items-center justify-between gap-3">
                            <div>
                                <h2 className="font-semibold text-slate-900">Permissions by module</h2>
                                <p className="mt-1 text-sm text-slate-500">Only permissions assigned to this role are listed.</p>
                            </div>
                            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{details.role.permissions_count} total</span>
                        </div>
                        {details.permission_groups.length > 0 ? (
                            <div className="mt-4 grid gap-3 md:grid-cols-2">
                                {details.permission_groups.map((group) => (
                                    <div key={group.name} className="rounded-lg border border-slate-100 p-4">
                                        <h3 className="text-sm font-semibold text-slate-800">{group.name}</h3>
                                        <div className="mt-3 flex flex-wrap gap-2">
                                            {group.permissions.map((permission) => (
                                                <span key={permission.name} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{permission.label ?? permission.name}</span>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="mt-4 text-sm text-slate-500">No permissions are assigned.</p>
                        )}
                    </section>

                    <section className="overflow-hidden rounded-xl border border-slate-200">
                        <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 p-5 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <h2 className="font-semibold text-slate-900">Assigned users</h2>
                                <p className="mt-1 text-sm text-slate-500">Assigning a user replaces their other roles in this scope.</p>
                            </div>
                            <input
                                type="search"
                                value={usersSearch}
                                onChange={(event) => { setUsersPage(1); setUsersSearch(event.target.value); }}
                                placeholder="Search users by name or email"
                                aria-label="Search users by name or email"
                                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100 sm:max-w-xs"
                            />
                        </div>
                        {users.length === 0 ? (
                            <p className="px-5 py-8 text-center text-sm text-slate-500">{usersSearch ? 'No users match this search.' : 'No users are available in this scope.'}</p>
                        ) : (
                            <div className="divide-y divide-slate-100">
                                {users.map((user) => (
                                    <div key={user.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                                        <div>
                                            <p className="font-medium text-slate-800">{user.name}</p>
                                            <p className="mt-0.5 text-sm text-slate-500">{user.email}</p>
                                            {user.current_roles && user.current_roles.length > 0 && <p className="mt-1 text-xs text-slate-500">Current role: {user.current_roles.map(roleTitle).join(', ')}</p>}
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <StatusBadge active={user.is_active} />
                                            {canEdit && <button
                                                type="button"
                                                disabled={!user.is_active || savingUserId !== null || !details.role.is_active}
                                                onClick={() => void changeAssignment(user, !user.assigned)}
                                                className={`h-9 rounded-lg border px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40 ${user.assigned ? 'border-rose-200 text-rose-700 hover:bg-rose-50' : 'border-blue-200 text-blue-700 hover:bg-blue-50'}`}
                                            >
                                                {savingUserId === user.id ? 'Saving…' : user.assigned ? 'Remove' : user.current_roles?.length ? 'Reassign' : 'Assign'}
                                            </button>}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                        <PageControls meta={usersMeta} onChange={setUsersPage} />
                    </section>
                </div>
            ) : null}
        </NotePage>
    );
}
