<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Staff;
use App\Models\StaffActivitySession;
use App\Models\StaffDepartment;
use App\Models\User;
use App\Services\InstitutionContext;
use App\Services\StaffActivityRecorder;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class StaffActivityController extends Controller
{
    private const ONLINE_TIMEOUT_SECONDS = 120;

    public function index(Request $request, InstitutionContext $context): JsonResponse
    {
        $filters = $this->validatedFilters($request, $context->id());
        $institutionId = $context->id();
        $users = $this->staffUsersQuery($institutionId, $filters)
            ->with(['staff.department:id,name'])
            ->orderBy('name')
            ->orderBy('id')
            ->paginate($filters['per_page'] ?? 20)
            ->withQueryString();
        $users->setCollection(collect($this->formatUsers($users->getCollection(), $institutionId)));

        return response()->json([
            'data' => $users->items(),
            'current_page' => $users->currentPage(),
            'last_page' => $users->lastPage(),
            'per_page' => $users->perPage(),
            'total' => $users->total(),
            'summary' => $this->summary($institutionId),
            'options' => [
                'roles' => DB::table('roles')
                    ->where('institution_id', $institutionId)
                    ->where('name', '!=', 'student')
                    ->orderBy('name')
                    ->pluck('name'),
                'departments' => StaffDepartment::query()
                    ->where('is_active', true)
                    ->orderBy('name')
                    ->get(['id', 'name']),
            ],
        ]);
    }

    public function heartbeat(Request $request, InstitutionContext $context, StaffActivityRecorder $activity): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['required', 'string', 'max:180', 'regex:~^/(?!/)[A-Za-z0-9_/-]*$~'],
        ]);
        $user = $request->user();

        abort_unless($user instanceof User && $user->institution_id === $context->id(), 403);

        $activity->heartbeat($request, $user, $validated['page']);

        return response()->json(['message' => 'Presence updated.']);
    }

    public function timeline(Request $request, User $user, InstitutionContext $context): JsonResponse
    {
        $this->authorizeTarget($user, $context->id());
        $filters = $request->validate([
            'date' => ['nullable', 'date'],
            'date_from' => ['nullable', 'date'],
            'date_to' => ['nullable', 'date', 'after_or_equal:date_from'],
            'per_page' => ['nullable', Rule::in([10, 20, 50])],
        ]);

        $activity = AuditLog::query()
            ->where('institution_id', $context->id())
            ->where('user_id', $user->getKey())
            ->when($filters['date'] ?? null, fn (Builder $query, string $date) => $query->whereDate('created_at', $date))
            ->when($filters['date_from'] ?? null, fn (Builder $query, string $date) => $query->whereDate('created_at', '>=', $date))
            ->when($filters['date_to'] ?? null, fn (Builder $query, string $date) => $query->whereDate('created_at', '<=', $date))
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 20)
            ->withQueryString();

        $activity->getCollection()->transform(static fn (AuditLog $log): array => [
            'id' => $log->getKey(),
            'action' => $log->action,
            'subject_type' => $log->subject_type ? class_basename($log->subject_type) : null,
            'subject_id' => $log->subject_id,
            'department' => $log->department_name,
            'details' => $log->metadata ?? [],
            'created_at' => $log->created_at,
        ]);

        return response()->json($activity);
    }

    public function photo(User $user, InstitutionContext $context): StreamedResponse
    {
        $this->authorizeTarget($user, $context->id());
        $staff = Staff::query()->where('user_id', $user->getKey())->first();

        abort_unless($staff?->photo_path && Storage::disk('local')->exists($staff->photo_path), 404);

        return Storage::disk('local')->response($staff->photo_path);
    }

    public function export(Request $request, InstitutionContext $context): StreamedResponse
    {
        $institutionId = $context->id();
        $filters = $this->validatedFilters($request, $institutionId);
        $query = $this->staffUsersQuery($institutionId, $filters)
            ->with(['staff.department:id,name'])
            ->orderBy('users.id');

        return response()->streamDownload(function () use ($query, $institutionId): void {
            $output = fopen('php://output', 'wb');
            fputcsv($output, ['Name', 'Email', 'Role', 'Department', 'Status', 'Last login', 'Last active', 'Current page']);

            $query->chunkById(200, function (Collection $users) use ($output, $institutionId): void {
                foreach ($this->formatUsers($users, $institutionId) as $user) {
                    fputcsv($output, array_map($this->safeCsvValue(...), [
                        $user['name'],
                        $user['email'],
                        $user['role'],
                        $user['department']['name'] ?? '',
                        $user['is_online'] ? 'Online' : 'Offline',
                        $user['last_login_at'] ?? '',
                        $user['last_active_at'] ?? '',
                        $user['current_page'] ?? '',
                    ]));
                }
            }, 'users.id');

            fclose($output);
        }, 'staff-activity.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<User>
     */
    private function staffUsersQuery(int $institutionId, array $filters): Builder
    {
        $onlineCutoff = now()->subSeconds(self::ONLINE_TIMEOUT_SECONDS);
        $query = User::query()
            ->where('users.institution_id', $institutionId)
            ->whereNotExists(function (QueryBuilder $query) use ($institutionId): void {
                $query->selectRaw('1')
                    ->from('model_has_roles')
                    ->join('roles', 'roles.id', '=', 'model_has_roles.role_id')
                    ->whereColumn('model_has_roles.model_id', 'users.id')
                    ->whereColumn('model_has_roles.institution_id', 'users.institution_id')
                    ->where('model_has_roles.model_type', User::class)
                    ->where('model_has_roles.institution_id', $institutionId)
                    ->whereColumn('roles.institution_id', 'users.institution_id')
                    ->where('roles.name', 'student');
            })
            ->when($filters['search'] ?? null, function (Builder $query, string $search): void {
                $query->where(function (Builder $query) use ($search): void {
                    $query->where('users.name', 'like', '%'.$search.'%')
                        ->orWhere('users.email', 'like', '%'.$search.'%')
                        ->orWhere('users.username', 'like', '%'.$search.'%')
                        ->orWhereHas('staff', function (Builder $staffQuery) use ($search): void {
                            $staffQuery->where('first_name', 'like', '%'.$search.'%')
                                ->orWhere('last_name', 'like', '%'.$search.'%')
                                ->orWhere('employee_id', 'like', '%'.$search.'%');
                        });
                });
            })
            ->when($filters['role'] ?? null, function (Builder $query, string $role) use ($institutionId): void {
                $query->whereExists(function (QueryBuilder $query) use ($institutionId, $role): void {
                    $query->selectRaw('1')
                        ->from('model_has_roles')
                        ->join('roles', 'roles.id', '=', 'model_has_roles.role_id')
                        ->whereColumn('model_has_roles.model_id', 'users.id')
                        ->where('model_has_roles.model_type', User::class)
                        ->where('model_has_roles.institution_id', $institutionId)
                        ->where('roles.institution_id', $institutionId)
                        ->where('roles.name', $role);
                });
            })
            ->when($filters['department_id'] ?? null, fn (Builder $query, int $departmentId) => $query->whereHas(
                'staff',
                fn (Builder $staffQuery) => $staffQuery->where('department_id', $departmentId),
            ))
            ->when($filters['date_from'] ?? null, fn (Builder $query, string $date) => $query->whereHas(
                'activityLogs',
                fn (Builder $logs) => $logs->whereDate('created_at', '>=', $date),
            ))
            ->when($filters['date_to'] ?? null, fn (Builder $query, string $date) => $query->whereHas(
                'activityLogs',
                fn (Builder $logs) => $logs->whereDate('created_at', '<=', $date),
            ));

        if (($filters['status'] ?? null) === 'online') {
            $query->where('users.is_active', true)
                ->whereExists(fn (QueryBuilder $presence) => $this->onlinePresenceQuery($presence, $onlineCutoff));
        } elseif (($filters['status'] ?? null) === 'offline') {
            $query->where(function (Builder $query) use ($onlineCutoff): void {
                $query->where('users.is_active', false)
                    ->orWhereNotExists(fn (QueryBuilder $presence) => $this->onlinePresenceQuery($presence, $onlineCutoff));
            });
        }

        return $query;
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    private function validatedFilters(Request $request, int $institutionId): array
    {
        return $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'role' => [
                'nullable',
                'string',
                'max:100',
                Rule::exists('roles', 'name')->where('institution_id', $institutionId),
            ],
            'department_id' => [
                'nullable',
                'integer',
                Rule::exists('staff_departments', 'id')->where('institution_id', $institutionId),
            ],
            'status' => ['nullable', Rule::in(['online', 'offline'])],
            'date_from' => ['nullable', 'date'],
            'date_to' => ['nullable', 'date', 'after_or_equal:date_from'],
            'per_page' => ['nullable', Rule::in([10, 20, 50, 100])],
        ]);
    }

    private function summary(int $institutionId): array
    {
        $total = $this->staffUsersQuery($institutionId, [])->count();
        $today = now()->startOfDay();
        $onlineCount = $this->staffUsersQuery($institutionId, ['status' => 'online'])->count();
        $activeToday = $this->staffUsersQuery($institutionId, [])
            ->where(function (Builder $query) use ($institutionId, $today): void {
                $query->whereExists(function (QueryBuilder $logs) use ($institutionId, $today): void {
                    $logs->selectRaw('1')
                        ->from('audit_logs')
                        ->whereColumn('audit_logs.user_id', 'users.id')
                        ->where('audit_logs.institution_id', $institutionId)
                        ->where('audit_logs.created_at', '>=', $today);
                })->orWhereExists(function (QueryBuilder $sessions) use ($institutionId, $today): void {
                    $sessions->selectRaw('1')
                        ->from('staff_activity_sessions')
                        ->whereColumn('staff_activity_sessions.user_id', 'users.id')
                        ->where('staff_activity_sessions.institution_id', $institutionId)
                        ->where('staff_activity_sessions.last_seen_at', '>=', $today);
                });
            })
            ->count();
        $recentSessions = StaffActivitySession::query()
            ->with(['user.staff.department'])
            ->whereHas('user', function (Builder $query) use ($institutionId): void {
                $query->where('institution_id', $institutionId)
                    ->whereNotExists(function (QueryBuilder $roles): void {
                        $roles->selectRaw('1')
                            ->from('model_has_roles')
                            ->join('roles', 'roles.id', '=', 'model_has_roles.role_id')
                            ->whereColumn('model_has_roles.model_id', 'users.id')
                            ->whereColumn('model_has_roles.institution_id', 'users.institution_id')
                            ->where('model_has_roles.model_type', User::class)
                            ->whereColumn('roles.institution_id', 'users.institution_id')
                            ->where('roles.name', 'student');
                    });
            })
            ->where('institution_id', $institutionId)
            ->whereNotNull('user_id')
            ->orderByDesc('logged_in_at')
            ->orderByDesc('id')
            ->limit(5)
            ->get();
        $rolesByUser = $this->rolesForUsers($recentSessions->pluck('user_id')->all(), $institutionId);

        return [
            'total_staff' => $total,
            'online_staff' => $onlineCount,
            'offline_staff' => max(0, $total - $onlineCount),
            'active_today' => $activeToday,
            'recent_logins' => $recentSessions->map(static function (StaffActivitySession $session) use ($rolesByUser): array {
                $user = $session->user;

                return [
                    'user_id' => $session->user_id,
                    'name' => $user?->name ?? 'Former account',
                    'role' => $user === null ? null : ($rolesByUser[$user->getKey()][0] ?? null),
                    'department' => $user?->staff?->department?->name,
                    'logged_in_at' => $session->logged_in_at,
                ];
            })->values(),
        ];
    }

    /**
     * @param  Collection<int, User>  $users
     * @return list<array<string, mixed>>
     */
    private function formatUsers(Collection $users, int $institutionId): array
    {
        if ($users->isEmpty()) {
            return [];
        }

        $userIds = $users->modelKeys();
        $rolesByUser = $this->rolesForUsers($userIds, $institutionId);
        $cutoff = now()->subSeconds(self::ONLINE_TIMEOUT_SECONDS);
        $onlineSessions = StaffActivitySession::query()
            ->where('institution_id', $institutionId)
            ->whereIn('user_id', $userIds)
            ->whereNull('logged_out_at')
            ->where('last_seen_at', '>=', $cutoff)
            ->orderByDesc('last_seen_at')
            ->get()
            ->unique('user_id')
            ->keyBy('user_id');
        $lastLogins = DB::table('staff_activity_sessions')
            ->where('institution_id', $institutionId)
            ->whereIn('user_id', $userIds)
            ->selectRaw('user_id, MAX(logged_in_at) as last_login_at')
            ->groupBy('user_id')
            ->get()
            ->keyBy('user_id');
        $lastActivities = DB::table('audit_logs')
            ->where('institution_id', $institutionId)
            ->whereIn('user_id', $userIds)
            ->selectRaw('user_id, MAX(created_at) as last_activity_at')
            ->groupBy('user_id')
            ->get()
            ->keyBy('user_id');

        return $users->map(function (User $user) use ($rolesByUser, $onlineSessions, $lastLogins, $lastActivities): array {
            $session = $user->is_active ? $onlineSessions->get($user->getKey()) : null;
            $lastSeen = $session?->last_seen_at;
            $lastActivity = $lastActivities->get($user->getKey())?->last_activity_at;
            $lastActiveAt = $lastSeen;

            if ($lastActivity !== null) {
                $activityAt = Carbon::parse($lastActivity);
                if ($lastActiveAt === null || $activityAt->greaterThan($lastActiveAt)) {
                    $lastActiveAt = $activityAt;
                }
            }

            $staff = $user->staff;

            return [
                'id' => $user->getKey(),
                'name' => $staff === null
                    ? $user->name
                    : trim(implode(' ', array_filter([$staff->first_name, $staff->middle_name, $staff->last_name]))),
                'email' => $user->email,
                'role' => $rolesByUser[$user->getKey()][0] ?? null,
                'roles' => $rolesByUser[$user->getKey()] ?? [],
                'department' => $staff?->department === null ? null : [
                    'id' => $staff->department->getKey(),
                    'name' => $staff->department->name,
                ],
                'staff' => $staff === null ? null : [
                    'id' => $staff->getKey(),
                    'employee_id' => $staff->employee_id,
                ],
                'photo_url' => $staff?->photo_path
                    ? url('/api/institution/staff-activity/'.$user->getKey().'/photo')
                    : null,
                'is_active' => $user->is_active,
                'is_online' => $session !== null,
                'last_login_at' => $lastLogins->get($user->getKey())?->last_login_at,
                'last_active_at' => $lastActiveAt,
                'current_page' => $session?->current_page,
                'current_module' => $session === null ? null : $this->moduleLabel($session->current_page),
            ];
        })->values()->all();
    }

    /**
     * @param  list<int>  $userIds
     * @return array<int, list<string>>
     */
    private function rolesForUsers(array $userIds, int $institutionId): array
    {
        if ($userIds === []) {
            return [];
        }

        return DB::table('model_has_roles')
            ->join('roles', 'roles.id', '=', 'model_has_roles.role_id')
            ->where('model_has_roles.model_type', User::class)
            ->where('model_has_roles.institution_id', $institutionId)
            ->where('roles.institution_id', $institutionId)
            ->whereIn('model_has_roles.model_id', $userIds)
            ->orderBy('roles.name')
            ->get(['model_has_roles.model_id', 'roles.name'])
            ->groupBy('model_id')
            ->map(static fn (Collection $roles): array => $roles->pluck('name')->values()->all())
            ->all();
    }

    private function onlinePresenceQuery(QueryBuilder $query, Carbon $cutoff): QueryBuilder
    {
        return $query->selectRaw('1')
            ->from('staff_activity_sessions')
            ->whereColumn('staff_activity_sessions.user_id', 'users.id')
            ->whereColumn('staff_activity_sessions.institution_id', 'users.institution_id')
            ->whereNull('staff_activity_sessions.logged_out_at')
            ->where('staff_activity_sessions.last_seen_at', '>=', $cutoff);
    }

    private function authorizeTarget(User $user, int $institutionId): void
    {
        abort_unless((int) $user->institution_id === $institutionId, 404);
    }

    private function moduleLabel(?string $page): ?string
    {
        $section = trim(explode('/', trim((string) $page, '/'))[0] ?? '');

        if ($section === '') {
            return 'Dashboard';
        }

        return match ($section) {
            'accountant' => 'Finance',
            'teacher' => 'Teaching',
            'admin' => 'Administration',
            'students' => 'Students',
            'teachers' => 'Teachers',
            'staff' => 'Staff',
            'attendance' => 'Attendance',
            'marks' => 'Marks',
            'examinations' => 'Examinations',
            'reports' => 'Reports',
            'settings' => 'Settings',
            'users' => 'User management',
            default => Str::of($section)->replace('-', ' ')->title()->toString(),
        };
    }

    private function safeCsvValue(mixed $value): string
    {
        $value = (string) $value;

        return preg_match('/^[\s]*[=+\-@]/', $value) === 1 ? "'".$value : $value;
    }
}
