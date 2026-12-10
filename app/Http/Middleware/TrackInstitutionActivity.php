<?php

namespace App\Http\Middleware;

use App\Models\Examination;
use App\Models\Expense;
use App\Models\Institution;
use App\Models\Invoice;
use App\Models\Staff;
use App\Models\StaffDocument;
use App\Models\Student;
use App\Models\Teacher;
use App\Models\User;
use App\Services\StaffActivityRecorder;
use Closure;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class TrackInstitutionActivity
{
    public function __construct(private StaffActivityRecorder $activity) {}

    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $action = $this->actionFor($request);
        $response = $next($request);
        $user = $request->user();

        if ($action === null || ! $response->isSuccessful() || ! $user instanceof User || $user->institution_id === null) {
            return $response;
        }

        [$actionName, $subjectType] = $action;
        $subjectId = $this->subjectId($request, $response, $subjectType);
        $fields = array_values(array_filter(
            array_map('strval', $request->keys()),
            static fn (string $key): bool => ! Str::contains(Str::lower($key), [
                'password',
                'token',
                'secret',
                'authorization',
                'cookie',
                'api_key',
            ]),
        ));
        $metadata = [
            'method' => $request->method(),
            'route' => $request->path(),
            'fields' => $fields,
        ];

        if ($request->has('records') && is_array($request->input('records'))) {
            $metadata['affected_count'] = count($request->input('records'));
        }

        $this->activity->record($user, $actionName, $subjectType, $subjectId, $metadata);

        return $response;
    }

    /**
     * @return array{string, class-string<Model>}|null
     */
    private function actionFor(Request $request): ?array
    {
        $path = preg_replace('#^api/institution/#', '', $request->path()) ?? '';
        $method = $request->method();

        if ($method === 'GET' && (
            str_starts_with($path, 'reports/')
            || str_starts_with($path, 'financial-reports')
            || str_starts_with($path, 'expenses/reports')
            || str_starts_with($path, 'expenses/export')
        )) {
            if (str_ends_with($path, '/lookups')) {
                return null;
            }

            return ['report.generated', Institution::class];
        }

        if (in_array($path, ['logo', 'profile'], true)) {
            if ($method === 'POST' || $method === 'DELETE' || $method === 'PATCH') {
                return ['settings.'.($path === 'logo' ? 'logo' : 'profile').'.updated', Institution::class];
            }

            return null;
        }

        if (preg_match('#^examinations/\d+/marks$#', $path) === 1) {
            return ['marks.entered', Examination::class];
        }

        if (preg_match('#^examinations/\d+/(publish|workflow)$#', $path) === 1) {
            return ['examination.workflow_updated', Examination::class];
        }

        $resource = explode('/', $path)[0] ?? '';

        if ($resource === 'users') {
            $action = str_contains($path, '/password')
                ? 'account.password_reset'
                : 'account.'.($method === 'POST' && count(explode('/', $path)) === 1 ? 'created' : $this->verb($method));

            return $this->isWriteMethod($method) ? [$action, User::class] : null;
        }

        if ($resource === 'teachers') {
            return $this->isWriteMethod($method)
                ? ['teacher.'.$this->resourceVerb($path, $resource, $method), Teacher::class]
                : null;
        }

        if ($resource === 'students') {
            return $this->isWriteMethod($method)
                ? ['student.'.$this->resourceVerb($path, $resource, $method), Student::class]
                : null;
        }

        if ($resource === 'attendance') {
            return $this->isWriteMethod($method)
                ? ['student_attendance.updated', Student::class]
                : null;
        }

        if ($resource === 'teacher-attendance' || $resource === 'staff-attendance') {
            return $this->isWriteMethod($method)
                ? [$resource.'.updated', $resource === 'staff-attendance' ? Staff::class : Teacher::class]
                : null;
        }

        if ($resource === 'examinations') {
            return $this->isWriteMethod($method)
                ? ['examination.'.$this->verb($method), Examination::class]
                : null;
        }

        if ($resource === 'staff') {
            if (preg_match('#^staff/\d+/documents$#', $path) === 1 && $method === 'POST') {
                return ['staff.document_uploaded', StaffDocument::class];
            }

            if (preg_match('#^staff/\d+/documents/\d+$#', $path) === 1 && $method === 'DELETE') {
                return ['staff.document_deleted', StaffDocument::class];
            }

            return $this->isWriteMethod($method)
                ? ['staff.'.$this->resourceVerb($path, $resource, $method), Staff::class]
                : null;
        }

        if ($resource === 'expenses') {
            if (preg_match('#^expenses/\d+/(approve|reject)$#', $path, $matches) === 1) {
                $action = $matches[1] === 'approve' ? 'expense.approved' : 'expense.rejected';

                return [$action, Expense::class];
            }

            if (preg_match('#^expenses/\d+/pay$#', $path) === 1) {
                return null;
            }

            if ($path !== 'expenses' && $method === 'POST') {
                return ['expense.updated', Expense::class];
            }

            return $this->isWriteMethod($method)
                ? ['expense.'.$this->verb($method), Expense::class]
                : null;
        }

        if (in_array($resource, ['fee-categories', 'fee-structures', 'fee-plans', 'late-fee-settings', 'payment-methods'], true)) {
            return $this->isWriteMethod($method)
                ? ['finance.'.$this->verb($method), Invoice::class]
                : null;
        }

        return null;
    }

    private function subjectId(Request $request, Response $response, string $subjectType): ?int
    {
        foreach ($request->route()?->parameters() ?? [] as $parameter) {
            if ($parameter instanceof $subjectType) {
                return (int) $parameter->getKey();
            }
        }

        if ($response instanceof JsonResponse) {
            $data = $response->getData(true)['data'] ?? null;

            if (is_array($data) && isset($data['id']) && is_numeric($data['id'])) {
                return (int) $data['id'];
            }
        }

        foreach ($request->route()?->parameters() ?? [] as $parameter) {
            if (is_numeric($parameter)) {
                return (int) $parameter;
            }
        }

        foreach (['student_id', 'teacher_id', 'staff_id', 'invoice_id', 'payment_id'] as $field) {
            if ($request->filled($field) && is_numeric($request->input($field))) {
                return (int) $request->input($field);
            }
        }

        return null;
    }

    private function resourceVerb(string $path, string $resource, string $method): string
    {
        return $method === 'POST' && $path !== $resource
            ? 'updated'
            : $this->verb($method);
    }

    private function isWriteMethod(string $method): bool
    {
        return in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true);
    }

    private function verb(string $method): string
    {
        return match ($method) {
            'POST' => 'created',
            'PUT', 'PATCH' => 'updated',
            'DELETE' => 'deleted',
            default => 'changed',
        };
    }
}
