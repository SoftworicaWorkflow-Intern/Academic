<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Models\Institution;
use App\Models\User;
use App\Services\StaffActivityRecorder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;

class AuthController extends Controller
{
    public function login(LoginRequest $request, StaffActivityRecorder $activity): JsonResponse
    {
        $validated = $request->validated();
        $login = trim($validated['login']);
        $field = filter_var($login, FILTER_VALIDATE_EMAIL) ? 'email' : 'username';
        $identifier = $field === 'email' ? Str::lower($login) : $login;

        if (! Auth::guard('web')->attempt([
            $field => $identifier,
            'password' => $validated['password'],
            'is_active' => true,
        ], $request->boolean('remember'))) {
            return response()->json([
                'message' => 'The provided credentials are incorrect.',
                'errors' => ['login' => ['The provided credentials are incorrect.']],
            ], 422);
        }

        $request->session()->regenerate();
        $user = Auth::guard('web')->user();

        if (! $user instanceof User) {
            Auth::guard('web')->logout();

            return response()->json(['message' => 'Unable to authenticate this account.'], 401);
        }

        $identity = $this->identity($user);

        if ($identity['redirect_to'] === null) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();

            return response()->json([
                'message' => 'This account does not have access to an application workspace.',
            ], 403);
        }

        $activity->login($request, $user, $identity['roles']);

        return response()->json(['user' => $identity]);
    }

    public function user(Request $request): JsonResponse
    {
        $user = $request->user();

        abort_unless($user instanceof User, 401);

        $identity = $this->identity($user);

        abort_if($identity['redirect_to'] === null, 403);

        return response()->json(['user' => $identity]);
    }

    public function logout(Request $request, StaffActivityRecorder $activity): JsonResponse
    {
        $user = $request->user();

        if ($user instanceof User) {
            $activity->logout($request, $user);
        }

        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        Auth::forgetGuards();

        return response()->json(['message' => 'Signed out successfully.']);
    }

    /**
     * @return array{
     *     id: int,
     *     name: string,
     *     email: string,
     *     roles: list<string>,
     *     permissions: list<string>,
     *     audience: 'platform'|'institution'|null,
     *     redirect_to: string|null,
     *     institution: array{id: int, name: string, institution_code: string, type: string, logo_url: string|null}|null
     * }
     */
    private function identity(User $user): array
    {
        $institution = $user->institution;
        $previousTeamId = getPermissionsTeamId();

        $teamId = $user->institution_id ?? (int) config('permission.platform_team_id');
        setPermissionsTeamId($teamId);
        $user->unsetRelation('roles');
        $user->unsetRelation('permissions');

        try {
            $roles = $user->getRoleNames()->all();
            $permissions = $user->getAllPermissions()
                ->pluck('name')
                ->unique()
                ->sort()
                ->values()
                ->all();
        } finally {
            setPermissionsTeamId($previousTeamId);
            $user->unsetRelation('roles');
            $user->unsetRelation('permissions');
        }

        $isPlatformUser = $user->is_active
            && $user->institution_id === null
            && in_array('platform.access', $permissions, true);
        $isInstitutionUser = $user->is_active
            && $institution !== null
            && $institution->status === 'active'
            && in_array('institution.access', $permissions, true);
        $audience = $isPlatformUser === $isInstitutionUser
            ? null
            : ($isPlatformUser ? 'platform' : 'institution');

        return [
            'id' => $user->getKey(),
            'name' => $user->name,
            'email' => $user->email,
            'roles' => $roles,
            'permissions' => $permissions,
            'audience' => $audience,
            'redirect_to' => $this->redirectFor($audience, $roles),
            'institution' => $institution === null ? null : [
                'id' => $institution->getKey(),
                'name' => $institution->name,
                'institution_code' => $institution->institution_code,
                'type' => $institution->type,
                'logo_url' => $this->institutionLogoUrl($institution),
                'registration_number' => $institution->registration_number,
                'email' => $institution->email,
                'phone' => $institution->phone,
                'address' => $institution->address,
                'city' => $institution->city,
            ],
        ];
    }

    private function institutionLogoUrl(Institution $institution): ?string
    {
        return $institution->logo_path
            ? url('/api/institution/logo').'?v='.$institution->updated_at?->timestamp
            : null;
    }

    /**
     * @param  list<string>  $roles
     */
    private function redirectFor(?string $audience, array $roles): ?string
    {
        if ($audience === 'platform') {
            return '/admin/dashboard';
        }

        if ($audience !== 'institution') {
            return null;
        }

        $has = fn (string $role): bool => in_array($role, $roles, true);

        if ($has('institution-owner') || $has('institution-admin') || $has('academic-staff') || $has('institution-staff') || $has('principal')) {
            return '/dashboard';
        }

        if ($has('accountant') || $has('cashier')) {
            return '/accountant/dashboard';
        }

        if ($has('teacher')) {
            return '/teacher/dashboard';
        }

        return '/dashboard';
    }
}
