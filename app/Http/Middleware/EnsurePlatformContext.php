<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsurePlatformContext
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        abort_unless($user instanceof User && $user->is_active && $user->institution_id === null, 403);

        $previousTeamId = getPermissionsTeamId();
        setPermissionsTeamId((int) config('permission.platform_team_id'));
        $user->unsetRelation('roles');

        try {
            abort_unless($user->can('platform.access'), 403);
            $requiredPagePermission = $this->requiredPagePermission($request);

            if ($requiredPagePermission !== null) {
                abort_unless($user->can($requiredPagePermission), 403);
            }

            return $next($request);
        } finally {
            setPermissionsTeamId($previousTeamId);
            $user->unsetRelation('roles');
        }
    }

    private function requiredPagePermission(Request $request): ?string
    {
        if ($request->is('api/*') || ! $request->isMethod('GET')) {
            return null;
        }

        $path = trim($request->path(), '/');

        if ($path === 'admin/roles/create') {
            return 'platform.roles.create';
        }

        if (preg_match('/^admin\/roles\/\d+\/edit$/', $path) === 1) {
            return 'platform.roles.edit';
        }

        if ($path === 'admin/roles' || preg_match('/^admin\/roles\/\d+$/', $path) === 1) {
            return 'platform.roles.view';
        }

        return match (true) {
            $path === 'admin', $path === 'admin/dashboard' => 'platform.dashboard.view',
            $path === 'admin/institutions/create' => 'platform.institutions.create',
            str_starts_with($path, 'admin/institutions') => 'platform.institutions.view',
            str_starts_with($path, 'admin/modules') => 'platform.modules.view',
            str_starts_with($path, 'admin/users') => 'platform.users.view',
            str_starts_with($path, 'admin/subscriptions') => 'platform.subscriptions.view',
            str_starts_with($path, 'admin/support') => 'platform.support.view',
            str_starts_with($path, 'admin/reports') => 'platform.reports.view',
            str_starts_with($path, 'admin/activity-logs') => 'platform.activity.view',
            str_starts_with($path, 'admin/settings'),
            str_starts_with($path, 'admin/profile'),
            str_starts_with($path, 'admin/maintenance') => 'platform.configuration.view',
            default => null,
        };
    }
}
