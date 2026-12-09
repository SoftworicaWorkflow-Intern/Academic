<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Institution;
use App\Models\Role;
use App\Models\User;
use App\Services\ProvisionInstitutionRoles;
use App\Services\RolePermissionCatalog;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class RoleManagementController extends Controller
{
    public function institutions(): JsonResponse
    {
        return response()->json([
            'data' => Institution::query()->orderBy('name')->get(['id', 'name']),
        ]);
    }

    public function permissions(Request $request, RolePermissionCatalog $catalog): JsonResponse
    {
        $scope = $request->validate([
            'scope' => ['required', Rule::in(['platform', 'institution'])],
        ])['scope'];

        return response()->json(['data' => $catalog->groups($scope)]);
    }

    public function index(Request $request): JsonResponse
    {
        $scope = $this->scopeData($request);
        $perPage = $request->integer('per_page', 15);

        if (! in_array($perPage, [10, 15, 25, 50], true)) {
            $perPage = 15;
        }

        return $this->withTeam($scope['team_id'], function () use ($request, $scope, $perPage): JsonResponse {
            $query = $this->rolesQuery($scope['team_id'])
                ->withCount('permissions')
                ->addSelect([
                    'assigned_users_count' => DB::table('model_has_roles')
                        ->selectRaw('count(*)')
                        ->join('users', 'users.id', '=', 'model_has_roles.model_id')
                        ->whereColumn('model_has_roles.role_id', 'roles.id')
                        ->where('model_has_roles.institution_id', $scope['team_id'])
                        ->where('model_has_roles.model_type', User::class)
                        ->when(
                            $scope['team_id'] === (int) config('permission.platform_team_id'),
                            fn ($assignments) => $assignments->whereNull('users.institution_id'),
                            fn ($assignments) => $assignments->where('users.institution_id', $scope['team_id']),
                        ),
                ])
                ->when($request->filled('search'), function (Builder $roles) use ($request): void {
                    $search = '%'.$request->string('search')->toString().'%';
                    $roles->where(function (Builder $filtered) use ($search): void {
                        $filtered->where('name', 'like', $search)
                            ->orWhere('description', 'like', $search);
                    });
                })
                ->orderBy('name')
                ->orderBy('id');

            $roles = $query->paginate($perPage)->withQueryString();
            $roleIds = $this->rolesQuery($scope['team_id'])->pluck('id');

            return response()->json([
                'data' => $roles->items(),
                'meta' => [
                    'current_page' => $roles->currentPage(),
                    'last_page' => $roles->lastPage(),
                    'per_page' => $roles->perPage(),
                    'total' => $roles->total(),
                ],
                'summary' => [
                    'total_roles' => $roles->total(),
                    'total_permissions' => DB::table('role_has_permissions')->whereIn('role_id', $roleIds)->distinct()->count('permission_id'),
                    'total_assigned_users' => DB::table('model_has_roles')
                        ->whereIn('role_id', $roleIds)
                        ->where('institution_id', $scope['team_id'])
                        ->where('model_type', User::class)
                        ->distinct()
                        ->count('model_id'),
                ],
            ]);
        });
    }

    public function store(Request $request, RolePermissionCatalog $catalog): JsonResponse
    {
        $scope = $this->scopeData($request, true);
        $validated = $this->validateRoleData($request, $scope, $catalog);
        $this->ensureAccessPermission($scope['scope'], $validated['permissions']);

        $role = $this->withTeam($scope['team_id'], function () use ($validated, $scope, $request): Role {
            return DB::transaction(function () use ($validated, $scope, $request): Role {
                $role = Role::query()->create([
                    'institution_id' => $scope['team_id'],
                    'name' => $validated['name'],
                    'guard_name' => 'web',
                    'description' => $validated['description'] ?? null,
                    'is_active' => $validated['is_active'],
                    'is_system' => false,
                ]);
                $role->syncPermissions($validated['permissions']);
                $this->audit($request, $role, 'role.created', $scope['institution_id'], [
                    'name' => $role->name,
                    'permissions' => $validated['permissions'],
                ]);

                return $role;
            });
        });

        return response()->json(['data' => $role->load('permissions:id,name')], 201);
    }

    public function show(Request $request, int $role, RolePermissionCatalog $catalog): JsonResponse
    {
        $scope = $this->scopeData($request);

        return $this->withTeam($scope['team_id'], function () use ($role, $scope, $catalog): JsonResponse {
            $roleRecord = $this->findRole($role, $scope['team_id']);
            $permissions = $roleRecord->permissions()->orderBy('name')->get(['permissions.id', 'permissions.name']);
            $permissionNames = $permissions->pluck('name')->all();
            $groups = collect($catalog->groups($scope['scope']))
                ->map(fn (array $group): array => [
                    'name' => $group['name'],
                    'permissions' => array_values(array_filter(
                        $group['permissions'],
                        fn (array $permission): bool => in_array($permission['name'], $permissionNames, true),
                    )),
                ])
                ->filter(fn (array $group): bool => $group['permissions'] !== [])
                ->values();
            $assignedUsers = $this->assignedUsersQuery($roleRecord, $scope['team_id'])
                ->orderBy('name')
                ->paginate(10, ['users.id', 'users.name', 'users.email', 'users.is_active'], 'users_page');

            return response()->json([
                'data' => [
                    'role' => [
                        'id' => $roleRecord->id,
                        'name' => $roleRecord->name,
                        'description' => $roleRecord->description,
                        'is_active' => $roleRecord->is_active,
                        'is_system' => $roleRecord->is_system,
                        'created_at' => $roleRecord->created_at,
                        'updated_at' => $roleRecord->updated_at,
                        'permissions' => $permissions,
                        'permissions_count' => $permissions->count(),
                        'assigned_users_count' => $this->assignedUsersQuery($roleRecord, $scope['team_id'])->count(),
                        'institution' => $scope['institution_id'] === null
                            ? null
                            : Institution::query()->find($scope['institution_id'], ['id', 'name']),
                    ],
                    'permission_groups' => $groups,
                    'assigned_users' => $assignedUsers,
                    'scope' => $scope['scope'],
                    'institution_id' => $scope['institution_id'],
                ],
            ]);
        });
    }

    public function update(Request $request, int $role, RolePermissionCatalog $catalog, ProvisionInstitutionRoles $provision): JsonResponse
    {
        $scope = $this->scopeData($request, true);

        return $this->withTeam($scope['team_id'], function () use ($request, $role, $scope, $catalog, $provision): JsonResponse {
            $roleRecord = $this->findRole($role, $scope['team_id']);
            $validated = $this->validateRoleData($request, $scope, $catalog, $roleRecord);
            $this->ensureAccessPermission($scope['scope'], $validated['permissions']);

            if ($roleRecord->is_system && $validated['name'] !== $roleRecord->name) {
                throw ValidationException::withMessages([
                    'name' => 'System role names cannot be changed.',
                ]);
            }

            if ($roleRecord->is_system && $roleRecord->name === 'principal') {
                $expectedPermissions = $provision->definitions()['principal']['permissions'];
                $requestedPermissions = $validated['permissions'];
                sort($expectedPermissions);
                sort($requestedPermissions);

                if ($requestedPermissions !== $expectedPermissions) {
                    throw ValidationException::withMessages([
                        'permissions' => 'The Principal role must retain its view-only access to teacher, student, marks, and attendance records.',
                    ]);
                }
            }

            if ($roleRecord->name === 'platform-super-admin') {
                $requiredPermissions = ['platform.access', 'platform.roles.view', 'platform.roles.create', 'platform.roles.edit', 'platform.roles.delete'];

                if (! $validated['is_active'] || array_diff($requiredPermissions, $validated['permissions']) !== []) {
                    throw ValidationException::withMessages([
                        'permissions' => 'The Super Admin role must remain active with platform and role-management access.',
                    ]);
                }
            }

            DB::transaction(function () use ($roleRecord, $validated, $request, $scope): void {
                $roleRecord->update([
                    'name' => $validated['name'],
                    'description' => $validated['description'] ?? null,
                    'is_active' => $validated['is_active'],
                ]);
                $roleRecord->syncPermissions($validated['permissions']);
                $this->audit($request, $roleRecord, 'role.updated', $scope['institution_id'], [
                    'name' => $roleRecord->name,
                    'is_active' => $roleRecord->is_active,
                    'permissions' => $validated['permissions'],
                ]);
            });

            return response()->json(['data' => $roleRecord->fresh()->load('permissions:id,name')]);
        });
    }

    public function duplicate(Request $request, int $role): JsonResponse
    {
        $scope = $this->scopeData($request);

        return $this->withTeam($scope['team_id'], function () use ($request, $role, $scope): JsonResponse {
            $source = $this->findRole($role, $scope['team_id']);
            $baseName = Str::limit($source->name, 85, '');
            $name = $baseName.' Copy';
            $suffix = 2;

            while ($this->rolesQuery($scope['team_id'])->where('name', $name)->exists()) {
                $name = $baseName.' Copy '.$suffix;
                $suffix++;
            }

            $newRole = DB::transaction(function () use ($source, $name, $request, $scope): Role {
                $newRole = Role::query()->create([
                    'institution_id' => $scope['team_id'],
                    'name' => $name,
                    'guard_name' => 'web',
                    'description' => $source->description === null ? null : 'Copy of '.$source->description,
                    'is_active' => $source->is_active,
                    'is_system' => false,
                ]);
                $newRole->syncPermissions($source->permissions()->pluck('permissions.name')->all());
                $this->audit($request, $newRole, 'role.duplicated', $scope['institution_id'], [
                    'source_role_id' => $source->id,
                    'name' => $newRole->name,
                ]);

                return $newRole;
            });

            return response()->json(['data' => $newRole->load('permissions:id,name')], 201);
        });
    }

    public function destroy(Request $request, int $role): JsonResponse
    {
        $scope = $this->scopeData($request);

        return $this->withTeam($scope['team_id'], function () use ($request, $role, $scope): JsonResponse {
            $roleRecord = $this->findRole($role, $scope['team_id']);

            if ($roleRecord->is_system) {
                throw ValidationException::withMessages([
                    'role' => 'Protected system roles cannot be deleted.',
                ]);
            }

            if ($this->assignedUsersQuery($roleRecord, $scope['team_id'])->exists()) {
                throw ValidationException::withMessages([
                    'role' => 'Reassign or remove the users from this role before deleting it.',
                ]);
            }

            DB::transaction(function () use ($request, $roleRecord, $scope): void {
                $this->audit($request, $roleRecord, 'role.deleted', $scope['institution_id'], [
                    'name' => $roleRecord->name,
                ]);
                $roleRecord->delete();
            });

            return response()->json(['message' => 'Role deleted successfully.']);
        });
    }

    public function users(Request $request, int $role): JsonResponse
    {
        $scope = $this->scopeData($request);

        return $this->withTeam($scope['team_id'], function () use ($request, $role, $scope): JsonResponse {
            $roleRecord = $this->findRole($role, $scope['team_id']);
            $users = User::query()
                ->where(function (Builder $query) use ($scope): void {
                    if ($scope['team_id'] === (int) config('permission.platform_team_id')) {
                        $query->whereNull('institution_id');
                    } else {
                        $query->where('institution_id', $scope['team_id']);
                    }
                })
                ->with('roles:id,name')
                ->when($request->filled('search'), function (Builder $query) use ($request): void {
                    $search = '%'.$request->string('search')->toString().'%';
                    $query->where(function (Builder $filtered) use ($search): void {
                        $filtered->where('name', 'like', $search)
                            ->orWhere('email', 'like', $search);
                    });
                })
                ->orderBy('name')
                ->paginate(15);

            return response()->json([
                'data' => $users->getCollection()->map(fn (User $user): array => [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                    'is_active' => $user->is_active,
                    'assigned' => $user->roles->contains('id', $roleRecord->id),
                    'current_roles' => $user->roles->pluck('name')->all(),
                ])->values(),
                'meta' => [
                    'current_page' => $users->currentPage(),
                    'last_page' => $users->lastPage(),
                    'per_page' => $users->perPage(),
                    'total' => $users->total(),
                ],
            ]);
        });
    }

    public function assignUser(Request $request, int $role): JsonResponse
    {
        $scope = $this->scopeData($request);
        $validated = $request->validate([
            'user_id' => ['required', 'integer', 'exists:users,id'],
        ]);

        return $this->withTeam($scope['team_id'], function () use ($request, $role, $scope, $validated): JsonResponse {
            $roleRecord = $this->findRole($role, $scope['team_id']);

            if (! $roleRecord->is_active) {
                throw ValidationException::withMessages([
                    'role' => 'Activate this role before assigning users.',
                ]);
            }

            $user = $this->findScopedUser($validated['user_id'], $scope['team_id']);
            $currentAdministratorRoles = $user->roles()
                ->where('roles.institution_id', $scope['team_id'])
                ->whereIn('roles.name', ['platform-super-admin', 'platform-admin', 'institution-admin'])
                ->get();

            foreach ($currentAdministratorRoles as $currentAdministratorRole) {
                if ($currentAdministratorRole->is($roleRecord)) {
                    continue;
                }

                $this->protectLastAdministrator($user, $currentAdministratorRole, $scope['team_id']);
            }

            DB::transaction(function () use ($user, $roleRecord, $request, $scope): void {
                $user->syncRoles($roleRecord);
                $this->audit($request, $roleRecord, 'role.user_assigned', $scope['institution_id'], [
                    'user_id' => $user->id,
                ]);
            });

            return response()->json(['data' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'is_active' => $user->is_active,
            ]]);
        });
    }

    public function removeUser(Request $request, int $role, int $user): JsonResponse
    {
        $scope = $this->scopeData($request);

        return $this->withTeam($scope['team_id'], function () use ($request, $role, $user, $scope): JsonResponse {
            $roleRecord = $this->findRole($role, $scope['team_id']);
            $userRecord = $this->findScopedUser($user, $scope['team_id']);
            abort_unless($this->assignedUsersQuery($roleRecord, $scope['team_id'])->whereKey($userRecord->getKey())->exists(), 404);
            $this->protectLastAdministrator($userRecord, $roleRecord, $scope['team_id']);

            DB::transaction(function () use ($userRecord, $roleRecord, $request, $scope): void {
                $userRecord->removeRole($roleRecord);
                $this->audit($request, $roleRecord, 'role.user_removed', $scope['institution_id'], [
                    'user_id' => $userRecord->id,
                ]);
            });

            return response()->json(['message' => 'User removed from role.']);
        });
    }

    /**
     * @return array{scope: string, team_id: int, institution_id: int|null}
     */
    private function scopeData(Request $request, bool $required = false): array
    {
        $validated = $request->validate([
            'scope' => [$required ? 'required' : 'sometimes', Rule::in(['platform', 'institution'])],
            'institution_id' => ['nullable', 'integer', Rule::exists('institutions', 'id')],
        ]);
        $scope = $validated['scope'] ?? 'platform';
        $institutionId = $validated['institution_id'] ?? null;

        if ($scope === 'institution' && $institutionId === null) {
            throw ValidationException::withMessages([
                'institution_id' => 'Select an institution to manage its roles.',
            ]);
        }

        if ($scope === 'platform' && $institutionId !== null) {
            throw ValidationException::withMessages([
                'institution_id' => 'Platform roles cannot be assigned to an institution.',
            ]);
        }

        return [
            'scope' => $scope,
            'team_id' => $scope === 'platform' ? (int) config('permission.platform_team_id') : (int) $institutionId,
            'institution_id' => $scope === 'institution' ? (int) $institutionId : null,
        ];
    }

    /**
     * @param  array{scope: string, team_id: int, institution_id: int|null}  $scope
     * @return array{name: string, description: string|null, is_active: bool, permissions: list<string>}
     */
    private function validateRoleData(Request $request, array $scope, RolePermissionCatalog $catalog, ?Role $role = null): array
    {
        $uniqueName = Rule::unique('roles', 'name')
            ->where('guard_name', 'web')
            ->where('institution_id', $scope['team_id']);

        if ($role !== null) {
            $uniqueName->ignore($role->id);
        }

        return $request->validate([
            'name' => ['required', 'string', 'max:100', $uniqueName],
            'description' => ['nullable', 'string', 'max:500'],
            'is_active' => ['required', 'boolean'],
            'permissions' => ['required', 'array', 'max:100'],
            'permissions.*' => ['required', 'string', 'distinct', Rule::in($catalog->permissionNames($scope['scope']))],
        ]);
    }

    /**
     * @param  list<string>  $permissions
     */
    private function ensureAccessPermission(string $scope, array $permissions): void
    {
        $requiredPermission = $scope === 'platform' ? 'platform.access' : 'institution.access';

        if (! in_array($requiredPermission, $permissions, true)) {
            throw ValidationException::withMessages([
                'permissions' => 'Every role must retain access to its workspace.',
            ]);
        }
    }

    private function rolesQuery(int $teamId): Builder
    {
        return Role::query()
            ->withoutGlobalScope('active')
            ->where('guard_name', 'web')
            ->where('institution_id', $teamId);
    }

    private function findRole(int $roleId, int $teamId): Role
    {
        return $this->rolesQuery($teamId)->findOrFail($roleId);
    }

    private function assignedUsersQuery(Role $role, int $teamId): Builder
    {
        $query = $role->users()->getQuery();

        return $teamId === (int) config('permission.platform_team_id')
            ? $query->whereNull('users.institution_id')
            : $query->where('users.institution_id', $teamId);
    }

    private function findScopedUser(int $userId, int $teamId): User
    {
        $query = User::query()->whereKey($userId);

        if ($teamId === (int) config('permission.platform_team_id')) {
            $query->whereNull('institution_id');
        } else {
            $query->where('institution_id', $teamId);
        }

        return $query->firstOrFail();
    }

    private function protectLastAdministrator(User $user, Role $role, int $teamId): void
    {
        if (! in_array($role->name, ['platform-super-admin', 'platform-admin', 'institution-admin'], true)
            || ! $user->is_active
            || ! $this->assignedUsersQuery($role, $teamId)->whereKey($user->getKey())->exists()) {
            return;
        }

        $activeAdministrators = $this->assignedUsersQuery($role, $teamId)
            ->where('users.is_active', true)
            ->count();

        if ($activeAdministrators <= 1) {
            throw ValidationException::withMessages([
                'user_id' => 'The last active administrator cannot be removed or reassigned.',
            ]);
        }
    }

    private function audit(Request $request, Role $role, string $action, ?int $institutionId, array $metadata): void
    {
        AuditLog::query()->create([
            'institution_id' => $institutionId,
            'user_id' => $request->user()?->getKey(),
            'action' => $action,
            'subject_type' => Role::class,
            'subject_id' => $role->getKey(),
            'metadata' => $metadata,
        ]);
    }

    private function withTeam(int $teamId, Closure $callback): mixed
    {
        $previousTeamId = getPermissionsTeamId();
        setPermissionsTeamId($teamId);

        try {
            return $callback();
        } finally {
            setPermissionsTeamId($previousTeamId);
        }
    }
}
