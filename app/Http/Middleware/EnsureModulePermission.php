<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureModulePermission
{
    public function handle(Request $request, Closure $next, string ...$modules): Response
    {
        $user = $request->user();
        abort_unless($user instanceof User, 403);

        $action = $this->action($request);

        foreach ($modules as $module) {
            if ($user->can("{$module}.{$action}") || $user->can("{$module}.manage")) {
                return $next($request);
            }

            if ($module === 'marks' && $user->can('marks.enter')) {
                return $next($request);
            }

            if ($module === 'finance' && $user->can('finance.collect') && $this->canCollectOrView($request, $action)) {
                return $next($request);
            }
        }

        abort(403);
    }

    private function action(Request $request): string
    {
        if ($request->isMethod('GET') || $request->isMethod('HEAD')) {
            return 'view';
        }

        if ($request->isMethod('PUT') || $request->isMethod('PATCH') || $request->isMethod('DELETE')) {
            return $request->isMethod('DELETE') ? 'delete' : 'edit';
        }

        if ($request->isMethod('POST')) {
            $path = $request->path();

            if (preg_match('/\/\d+$/', $path) === 1
                || preg_match('/\/(?:archive|set-current|cancel|verify|reverse|workflow)$/', $path) === 1) {
                return 'edit';
            }

            return 'create';
        }

        return 'manage';
    }

    private function canCollectOrView(Request $request, string $action): bool
    {
        return $action === 'view'
            || preg_match('/^api\/institution\/outstanding-fees\/\d+\/reminders$/', $request->path()) === 1;
    }
}
