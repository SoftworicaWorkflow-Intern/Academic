<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\StaffActivitySession;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class StaffActivityRecorder
{
    /**
     * @param  list<string>  $roles
     */
    public function login(Request $request, User $user, array $roles): void
    {
        if ($user->institution_id === null) {
            return;
        }

        DB::transaction(function () use ($request, $user, $roles): void {
            $presence = StaffActivitySession::query()->firstOrNew([
                'user_id' => $user->getKey(),
                'session_key_hash' => $this->sessionKeyHash($request, $user),
            ]);

            if (! $presence->exists) {
                $presence->logged_in_at = now();
            }

            $presence->institution_id = $user->institution_id;
            $presence->current_page = null;
            $presence->last_seen_at = now();
            $presence->logged_out_at = null;
            $presence->save();

            $this->record($user, 'auth.login', User::class, $user->getKey(), [
                'roles' => $roles,
            ]);
        });
    }

    public function logout(Request $request, User $user): void
    {
        if ($user->institution_id === null) {
            return;
        }

        DB::transaction(function () use ($request, $user): void {
            StaffActivitySession::query()
                ->where('institution_id', $user->institution_id)
                ->where('user_id', $user->getKey())
                ->where('session_key_hash', $this->sessionKeyHash($request, $user))
                ->whereNull('logged_out_at')
                ->update([
                    'current_page' => null,
                    'last_seen_at' => now(),
                    'logged_out_at' => now(),
                    'updated_at' => now(),
                ]);

            $this->record($user, 'auth.logout', User::class, $user->getKey());
        });
    }

    public function heartbeat(Request $request, User $user, string $page): void
    {
        if ($user->institution_id === null || ! $user->is_active) {
            return;
        }

        $presence = StaffActivitySession::query()->firstOrNew([
            'user_id' => $user->getKey(),
            'session_key_hash' => $this->sessionKeyHash($request, $user),
        ]);

        if (! $presence->exists) {
            $presence->logged_in_at = now();
        }

        $presence->institution_id = $user->institution_id;
        $presence->current_page = $page;
        $presence->last_seen_at = now();
        $presence->logged_out_at = null;
        $presence->save();
    }

    /**
     * @param  array<string, mixed>  $metadata
     */
    public function record(
        User $user,
        string $action,
        ?string $subjectType = null,
        ?int $subjectId = null,
        array $metadata = [],
    ): void {
        if ($user->institution_id === null) {
            return;
        }

        $department = DB::table('staff')
            ->leftJoin('staff_departments', 'staff_departments.id', '=', 'staff.department_id')
            ->where('staff.institution_id', $user->institution_id)
            ->where('staff.user_id', $user->getKey())
            ->first(['staff.department_id', 'staff_departments.name as department_name']);

        AuditLog::query()->create([
            'institution_id' => $user->institution_id,
            'user_id' => $user->getKey(),
            'department_id' => $department?->department_id,
            'department_name' => $department?->department_name,
            'action' => $action,
            'subject_type' => $subjectType,
            'subject_id' => $subjectId,
            'metadata' => $metadata,
        ]);
    }

    private function sessionKeyHash(Request $request, User $user): string
    {
        $accessToken = $user->currentAccessToken();
        $sessionKey = $request->hasSession()
            ? $request->session()->getId()
            : 'token:'.(is_object($accessToken) && method_exists($accessToken, 'getKey')
                ? $accessToken->getKey()
                : $user->getKey());

        return hash('sha256', $sessionKey);
    }
}
