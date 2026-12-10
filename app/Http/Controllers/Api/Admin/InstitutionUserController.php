<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Institution;
use App\Models\Role;
use App\Models\Staff;
use App\Models\User;
use App\Services\InstitutionContext;
use App\Services\ProvisionInstitutionRoles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class InstitutionUserController extends Controller
{
    /**
     * Roles a platform administrator may assign to an institution account.
     *
     * @var list<string>
     */
    private const ASSIGNABLE_ROLES = [
        'institution-owner',
        'institution-admin',
        'accountant',
        'principal',
        'cashier',
        'teacher',
        'academic-staff',
        'institution-staff',
    ];

    public function index(Request $request): JsonResponse
    {
        $query = User::query()
            ->whereNotNull('institution_id')
            ->with('institution:id,name,institution_code,status');

        if ($request->filled('search')) {
            $search = trim($request->string('search')->toString());
            $query->where(function ($builder) use ($search): void {
                $builder->where('name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('username', 'like', "%{$search}%")
                    ->orWhere('phone', 'like', "%{$search}%");
            });
        }

        if ($request->filled('institution_id')) {
            $query->where('institution_id', $request->integer('institution_id'));
        }

        if ($request->filled('role')) {
            $roleName = $request->string('role')->toString();
            $query->whereExists(function ($builder) use ($roleName): void {
                $builder->select(DB::raw('1'))
                    ->from('model_has_roles')
                    ->join('roles', 'roles.id', '=', 'model_has_roles.role_id')
                    ->whereColumn('model_has_roles.model_id', 'users.id')
                    ->whereColumn('model_has_roles.institution_id', 'users.institution_id')
                    ->whereColumn('roles.institution_id', 'users.institution_id')
                    ->where('model_has_roles.model_type', User::class)
                    ->where('roles.name', $roleName);
            });
        }

        if ($request->filled('status')) {
            $query->where('is_active', $request->boolean('status'));
        }

        $perPage = (int) $request->input('per_page', 20);
        $perPage = in_array($perPage, [10, 20, 50, 100], true) ? $perPage : 20;

        $users = $query->orderBy('name')->paginate($perPage)->withQueryString();
        $this->attachRoles($users->getCollection());

        return response()->json($users);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'username' => ['nullable', 'string', 'max:100', 'unique:users,username'],
            'phone' => ['nullable', 'string', 'max:30'],
            'password' => ['required', 'string', 'min:8'],
            'institution_id' => ['required', 'integer', Rule::exists('institutions', 'id')],
            'role' => ['required', 'string', Rule::in(self::ASSIGNABLE_ROLES)],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $institution = Institution::query()->findOrFail($validated['institution_id']);

        $user = User::query()->create([
            'name' => $validated['name'],
            'email' => strtolower($validated['email']),
            'username' => $validated['username'] ?? $this->username($validated['email']),
            'phone' => $validated['phone'] ?? null,
            'password' => Hash::make($validated['password']),
            'institution_id' => $institution->getKey(),
            'is_active' => $validated['is_active'] ?? true,
        ]);

        $this->assignRole($user, $institution, $validated['role']);

        return response()->json(['data' => $this->payload($user)], 201);
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->getKey())],
            'username' => ['nullable', 'string', 'max:100', Rule::unique('users', 'username')->ignore($user->getKey())],
            'phone' => ['nullable', 'string', 'max:30'],
            'institution_id' => ['required', 'integer', Rule::exists('institutions', 'id')],
            'role' => ['required', 'string', Rule::in(self::ASSIGNABLE_ROLES)],
        ]);

        $institution = Institution::query()->findOrFail($validated['institution_id']);
        $previousInstitutionId = $user->institution_id;
        $roleChanged = $user->institution_id !== $institution->getKey()
            || $this->currentRole($user) !== $validated['role'];

        $user->update([
            'name' => $validated['name'],
            'email' => strtolower($validated['email']),
            'username' => $validated['username'] ?? $user->username,
            'phone' => $validated['phone'] ?? null,
            'institution_id' => $institution->getKey(),
        ]);

        if ($previousInstitutionId !== $institution->getKey()) {
            DB::table('staff')
                ->where('institution_id', $previousInstitutionId)
                ->where('user_id', $user->getKey())
                ->update(['user_id' => null]);
        }

        if ($roleChanged) {
            $this->clearRoles($user, $previousInstitutionId);
            $this->assignRole($user, $institution, $validated['role']);
        }

        $user->unsetRelation('institution');

        return response()->json(['data' => $this->payload($user)]);
    }

    public function updateStatus(Request $request, User $user): JsonResponse
    {
        $validated = $request->validate([
            'is_active' => ['required', 'boolean'],
        ]);

        $actor = $request->user();

        if (! $validated['is_active'] && $actor instanceof User && $actor->is($user)) {
            throw ValidationException::withMessages([
                'is_active' => 'You cannot deactivate your own account.',
            ]);
        }

        $user->update(['is_active' => $validated['is_active']]);

        return response()->json(['data' => $this->payload($user->unsetRelation('institution'))]);
    }

    public function resetPassword(Request $request, User $user): JsonResponse
    {
        $validated = $request->validate([
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $user->update(['password' => Hash::make($validated['password'])]);

        return response()->json(['message' => 'Password reset successfully.']);
    }

    public function storeForInstitution(Request $request, InstitutionContext $context): JsonResponse
    {
        $institution = $context->current();
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'username' => ['nullable', 'string', 'max:100', 'unique:users,username'],
            'phone' => ['nullable', 'string', 'max:30'],
            'password' => ['required', 'string', 'min:8'],
            'role' => ['required', 'string', Rule::in($this->assignableInstitutionRoles($institution->getKey()))],
            'staff_id' => [
                'nullable',
                'integer',
                Rule::exists('staff', 'id')->where('institution_id', $institution->getKey()),
            ],
        ]);

        $user = DB::transaction(function () use ($validated, $institution): User {
            $user = User::query()->create([
                'name' => $validated['name'],
                'email' => strtolower($validated['email']),
                'username' => $validated['username'] ?? $this->username($validated['email']),
                'phone' => $validated['phone'] ?? null,
                'password' => Hash::make($validated['password']),
                'institution_id' => $institution->getKey(),
                'is_active' => true,
            ]);

            $this->assignRole($user, $institution, $validated['role']);
            $this->syncStaffAccount($user, $institution, $validated['staff_id'] ?? null);

            return $user->load('staff.department');
        });

        return response()->json(['data' => $this->payload($user)], 201);
    }

    public function staffOptions(InstitutionContext $context): JsonResponse
    {
        $staff = Staff::query()
            ->where('institution_id', $context->id())
            ->with('department:id,name')
            ->orderBy('first_name')
            ->orderBy('last_name')
            ->get(['id', 'employee_id', 'first_name', 'middle_name', 'last_name', 'department_id']);

        return response()->json([
            'data' => $staff->map(static fn (Staff $record): array => [
                'id' => $record->getKey(),
                'user_id' => $record->user_id,
                'employee_id' => $record->employee_id,
                'name' => trim(implode(' ', array_filter([
                    $record->first_name,
                    $record->middle_name,
                    $record->last_name,
                ]))),
                'department' => $record->department?->name,
            ]),
        ]);
    }

    public function updateForInstitution(Request $request, User $user, InstitutionContext $context): JsonResponse
    {
        $institution = $context->current();
        abort_unless((int) $user->institution_id === $institution->getKey(), 404);
        $this->authorizeInstitutionUserTarget($request, $user);
        $assignableRoles = $this->assignableInstitutionRoles($institution->getKey());
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->getKey())],
            'username' => ['nullable', 'string', 'max:100', Rule::unique('users', 'username')->ignore($user->getKey())],
            'phone' => ['nullable', 'string', 'max:30'],
            'role' => ['required', 'string', Rule::in($assignableRoles)],
            'staff_id' => [
                'sometimes',
                'nullable',
                'integer',
                Rule::exists('staff', 'id')->where('institution_id', $institution->getKey()),
            ],
        ]);
        $roleChanged = $this->currentRole($user) !== $validated['role'];

        DB::transaction(function () use ($user, $validated, $roleChanged, $institution): void {
            $user->update([
                'name' => $validated['name'],
                'email' => strtolower($validated['email']),
                'username' => $validated['username'] ?? $user->username,
                'phone' => $validated['phone'] ?? null,
            ]);

            if ($roleChanged) {
                $this->clearRoles($user);
                $this->assignRole($user, $institution, $validated['role']);
            }

            if (array_key_exists('staff_id', $validated)) {
                $this->syncStaffAccount($user, $institution, $validated['staff_id']);
            }
        });

        return response()->json(['data' => $this->payload($user->unsetRelation('institution')->load('staff.department'))]);
    }

    public function updateStatusForInstitution(Request $request, User $user, InstitutionContext $context): JsonResponse
    {
        $institution = $context->current();
        abort_unless((int) $user->institution_id === $institution->getKey(), 404);
        $this->authorizeInstitutionUserTarget($request, $user);
        $validated = $request->validate(['is_active' => ['required', 'boolean']]);
        $actor = $request->user();

        if (! $validated['is_active'] && $actor instanceof User && $actor->is($user)) {
            throw ValidationException::withMessages([
                'is_active' => 'You cannot deactivate your own account.',
            ]);
        }

        $user->update($validated);

        return response()->json(['data' => $this->payload($user->unsetRelation('institution'))]);
    }

    public function resetPasswordForInstitution(Request $request, User $user, InstitutionContext $context): JsonResponse
    {
        abort_unless((int) $user->institution_id === $context->id(), 404);
        $this->authorizeInstitutionUserTarget($request, $user);
        $validated = $request->validate([
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);
        $user->update(['password' => Hash::make($validated['password'])]);

        return response()->json(['message' => 'Password reset successfully.']);
    }

    private function authorizeInstitutionUserTarget(Request $request, User $user): void
    {
        $actor = $request->user();
        abort_unless($actor instanceof User, 401);

        $user->unsetRelation('roles');

        if (! $actor->hasRole('institution-owner') && $user->hasRole('institution-owner')) {
            abort(403);
        }
    }

    /**
     * @return list<string>
     */
    private function assignableInstitutionRoles(int $institutionId): array
    {
        return Role::query()
            ->where('institution_id', $institutionId)
            ->where('name', '!=', 'institution-owner')
            ->orderBy('name')
            ->pluck('name')
            ->all();
    }

    /**
     * The assignable role catalogue, with the permission set behind each role.
     */
    public function roles(): JsonResponse
    {
        $definitions = app(ProvisionInstitutionRoles::class)->definitions();

        $labels = [
            'institution-owner' => 'Institution Owner',
            'institution-admin' => 'School Admin',
            'accountant' => 'Accountant',
            'principal' => 'Principal',
            'cashier' => 'Cashier',
            'teacher' => 'Teacher',
            'academic-staff' => 'Academic Staff',
            'institution-staff' => 'Staff',
        ];

        $data = collect(self::ASSIGNABLE_ROLES)
            ->map(fn (string $role): array => [
                'name' => $role,
                'label' => $labels[$role] ?? $role,
                'permissions' => $definitions[$role]['permissions'] ?? [],
            ]);

        return response()->json(['data' => $data->values()]);
    }

    private function assignRole(User $user, Institution $institution, string $role): void
    {
        $previousTeamId = getPermissionsTeamId();
        setPermissionsTeamId($institution->getKey());

        try {
            $user->unsetRelation('roles');
            $user->assignRole($role);
        } finally {
            setPermissionsTeamId($previousTeamId);
            $user->unsetRelation('roles');
        }
    }

    private function clearRoles(User $user, ?int $previousInstitutionId = null): void
    {
        $previousTeamId = getPermissionsTeamId();
        $teamIds = array_unique(array_merge(
            $previousInstitutionId !== null ? [$previousInstitutionId] : [],
            $user->institution_id !== null ? [$user->institution_id] : [],
            [0],
        ));

        try {
            foreach ($teamIds as $teamId) {
                setPermissionsTeamId((int) $teamId);
                $user->unsetRelation('roles');
                $user->roles()->detach();
            }
        } finally {
            setPermissionsTeamId($previousTeamId);
            $user->unsetRelation('roles');
        }
    }

    private function currentRole(User $user): ?string
    {
        $previousTeamId = getPermissionsTeamId();
        setPermissionsTeamId($user->institution_id ?? 0);

        try {
            $user->unsetRelation('roles');

            return $user->getRoleNames()->first();
        } finally {
            setPermissionsTeamId($previousTeamId);
            $user->unsetRelation('roles');
        }
    }

    private function payload(User $user): array
    {
        if (! isset($user->role_names)) {
            $this->attachRoles(collect([$user]));
        }

        return [
            'id' => $user->getKey(),
            'name' => $user->name,
            'email' => $user->email,
            'username' => $user->username,
            'phone' => $user->phone,
            'is_active' => $user->is_active,
            'role' => $user->role ?? null,
            'roles' => $user->role_names ?? [],
            'staff_id' => $user->staff?->getKey(),
            'department' => $user->staff?->department?->name,
            'institution' => $user->institution === null ? null : [
                'id' => $user->institution->getKey(),
                'name' => $user->institution->name,
                'institution_code' => $user->institution->institution_code,
            ],
            'created_at' => $user->created_at,
        ];
    }

    private function syncStaffAccount(User $user, Institution $institution, ?int $staffId): void
    {
        $staff = $staffId === null
            ? null
            : Staff::query()
                ->where('institution_id', $institution->getKey())
                ->findOrFail($staffId);

        if ($staff !== null && $staff->user_id !== null && (int) $staff->user_id !== (int) $user->getKey()) {
            throw ValidationException::withMessages([
                'staff_id' => 'This staff profile is already linked to an account.',
            ]);
        }

        $previousStaff = Staff::query()
            ->where('institution_id', $institution->getKey())
            ->where('user_id', $user->getKey());

        if ($staff !== null) {
            $previousStaff->whereKeyNot($staff->getKey());
        }

        $previousStaff->update(['user_id' => null]);

        if ($staff !== null) {
            $staff->update(['user_id' => $user->getKey()]);
        }
    }

    private function username(string $email): string
    {
        $base = Str::slug(Str::before($email, '@'), '_');
        $username = $base !== '' ? $base : 'user';
        $candidate = $username;
        $suffix = 1;

        while (User::query()->where('username', $candidate)->exists()) {
            $candidate = $username.'_'.$suffix;
            $suffix++;
        }

        return $candidate;
    }

    /**
     * Read roles using each user's own institution as the permission team.
     *
     * @param  Collection<int, User>  $users
     */
    private function attachRoles($users): void
    {
        $ids = $users->pluck('id');

        if ($ids->isEmpty()) {
            return;
        }

        $rows = DB::table('model_has_roles')
            ->join('roles', 'roles.id', '=', 'model_has_roles.role_id')
            ->where('model_has_roles.model_type', User::class)
            ->whereIn('model_has_roles.model_id', $ids)
            ->get(['model_has_roles.model_id', 'roles.name']);

        $grouped = $rows->groupBy('model_id')->map(fn ($items) => $items->pluck('name')->values()->all());

        $users->each(function (User $user) use ($grouped): void {
            $names = $grouped->get($user->getKey(), []);
            $user->role_names = $names;
            $user->setAttribute('role', $names[0] ?? null);
            $user->setAttribute('roles', $names);
        });
    }
}
