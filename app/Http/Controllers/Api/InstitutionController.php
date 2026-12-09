<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Institution;
use App\Models\InstitutionCategory;
use App\Models\InstitutionModule;
use App\Models\Staff;
use App\Models\Student;
use App\Models\Subscription;
use App\Models\SubscriptionPlan;
use App\Models\Teacher;
use App\Models\User;
use App\Services\CreateInstitution;
use App\Services\InstitutionContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class InstitutionController extends Controller
{
    /**
     * Sortable columns accepted by the institution directory.
     *
     * @var list<string>
     */
    private const SORTABLE = ['name', 'institution_code', 'status', 'created_at'];

    public function platformUsers(Request $request): JsonResponse
    {
        $query = User::query()->with('institution:id,name,institution_code');

        if ($request->filled('search')) {
            $search = trim($request->string('search')->toString());
            $query->where(function ($builder) use ($search): void {
                $builder->where('name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('username', 'like', "%{$search}%");
            });
        }

        if ($request->filled('institution_id')) {
            $query->where('institution_id', $request->integer('institution_id'));
        }

        if ($request->boolean('platform_only')) {
            $query->whereNull('institution_id');
        }

        if ($request->filled('status')) {
            $query->where('is_active', $request->boolean('status'));
        }

        if ($request->filled('role')) {
            $roleName = $request->string('role')->toString();
            $query->whereExists(function ($builder) use ($roleName): void {
                $builder->select(DB::raw('1'))
                    ->from('model_has_roles')
                    ->join('roles', 'roles.id', '=', 'model_has_roles.role_id')
                    ->whereColumn('model_has_roles.model_id', 'users.id')
                    ->where('model_has_roles.model_type', User::class)
                    ->where('roles.name', $roleName);
            });
        }

        $users = $query->latest()->paginate(20)->withQueryString();
        $this->attachRoles($users->getCollection());

        return response()->json($users);
    }

    public function categories(Request $request): JsonResponse
    {
        $query = InstitutionCategory::query()->withCount('institutions')->orderBy('name');

        if ($request->filled('search')) {
            $query->where('name', 'like', '%'.trim($request->string('search')->toString()).'%');
        }

        return response()->json(['data' => $query->get()]);
    }

    public function storeCategory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100', Rule::unique('institution_categories', 'name')],
            'description' => ['nullable', 'string', 'max:500'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $category = InstitutionCategory::query()->create([
            'name' => $validated['name'],
            'slug' => $this->uniqueSlug($validated['name']),
            'description' => $validated['description'] ?? null,
            'is_active' => $validated['is_active'] ?? true,
        ]);

        return response()->json(['data' => $category->loadCount('institutions')], 201);
    }

    public function updateCategory(Request $request, InstitutionCategory $category): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100', Rule::unique('institution_categories', 'name')->ignore($category->getKey())],
            'description' => ['nullable', 'string', 'max:500'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $category->update([
            'name' => $validated['name'],
            'description' => $validated['description'] ?? $category->description,
            'is_active' => $validated['is_active'] ?? $category->is_active,
        ]);

        return response()->json(['data' => $category->loadCount('institutions')]);
    }

    /**
     * Delete a category, optionally moving its institutions to another category first.
     * Categories that still own institutions are refused so no institution is orphaned.
     */
    public function destroyCategory(Request $request, InstitutionCategory $category): JsonResponse
    {
        $institutions = $category->institutions();

        if ($institutions->exists()) {
            $validated = $request->validate([
                'reassign_to' => ['required', 'integer', Rule::exists('institution_categories', 'id')->whereNot('id', $category->getKey())],
            ]);

            $target = InstitutionCategory::query()->findOrFail($validated['reassign_to']);

            DB::transaction(function () use ($institutions, $target, $category): void {
                $institutions->update([
                    'institution_category_id' => $target->getKey(),
                    'type' => $target->slug,
                ]);
                $category->delete();
            });

            return response()->json([
                'message' => "Category deleted. Its institutions now belong to {$target->name}.",
            ]);
        }

        $category->delete();

        return response()->json(['message' => 'Category deleted.']);
    }

    public function subscriptions(Request $request): JsonResponse
    {
        $query = Subscription::query()->withoutGlobalScope('institution')->with(['plan:id,name', 'institution:id,name']);

        if ($request->boolean('expiring')) {
            $query->where('status', 'active')->whereDate('expires_on', '<=', now()->addDays(30));
        }

        return response()->json($query->latest()->paginate(20));
    }

    public function modules(): JsonResponse
    {
        $rows = InstitutionModule::query()
            ->withoutGlobalScope('institution')
            ->with('institution:id,name')
            ->orderBy('module')
            ->get();

        return response()->json(['data' => $rows]);
    }

    public function updateModule(Request $request, int $module): JsonResponse
    {
        $moduleAssignment = InstitutionModule::query()
            ->withoutGlobalScope('institution')
            ->findOrFail($module);

        $validated = $request->validate([
            'module' => [
                'required',
                'string',
                Rule::in(['students', 'teachers', 'academics', 'attendance', 'examinations', 'finance', 'notices']),
                Rule::unique('institution_modules', 'module')
                    ->where('institution_id', $moduleAssignment->institution_id)
                    ->ignore($moduleAssignment->getKey()),
            ],
            'enabled' => ['required', 'boolean'],
        ]);

        $moduleAssignment->update($validated);
        $actor = $request->user();

        AuditLog::query()->create([
            'institution_id' => $moduleAssignment->institution_id,
            'user_id' => $actor instanceof User ? $actor->getKey() : null,
            'action' => 'institution.module.updated',
            'subject_type' => InstitutionModule::class,
            'subject_id' => $moduleAssignment->getKey(),
            'metadata' => $validated,
        ]);

        return response()->json(['data' => $moduleAssignment->load('institution:id,name')]);
    }

    public function activity(): JsonResponse
    {
        $rows = AuditLog::query()->with('user:id,name')->latest()->limit(50)->get();

        return response()->json(['data' => $rows]);
    }

    public function plans(): JsonResponse
    {
        return response()->json([
            'data' => SubscriptionPlan::query()->where('is_active', true)->orderBy('price_monthly')->get(),
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $query = Institution::query()
            ->with(['category:id,name,slug', 'subscriptions.plan:id,name,price_monthly,currency'])
            ->withCount('users');

        if ($request->filled('search')) {
            $search = trim($request->string('search')->toString());
            $query->where(function ($builder) use ($search): void {
                $builder->where('name', 'like', "%{$search}%")
                    ->orWhere('institution_code', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('registration_number', 'like', "%{$search}%");
            });
        }

        if ($request->filled('status')) {
            $query->where('status', $request->string('status')->toString());
        }

        if ($request->filled('category')) {
            $query->where('institution_category_id', $request->integer('category'));
        }

        $sort = $request->input('sort');
        $sort = in_array($sort, self::SORTABLE, true) ? $sort : 'created_at';
        $direction = $request->input('direction') === 'asc' ? 'asc' : 'desc';
        $query->orderBy($sort, $direction);

        $perPage = (int) $request->input('per_page', 15);
        $perPage = in_array($perPage, [10, 25, 50, 100], true) ? $perPage : 15;

        $institutions = $query->paginate($perPage)->withQueryString();
        $this->decorate($institutions->getCollection());

        return response()->json($institutions);
    }

    public function store(Request $request, CreateInstitution $createInstitution): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'institution_category_id' => ['nullable', 'integer', Rule::exists('institution_categories', 'id')],
            'type' => ['required_without:institution_category_id', 'nullable', 'string', 'max:50'],
            'registration_number' => ['nullable', 'string', 'max:100'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:30'],
            'website' => ['nullable', 'string', 'max:255'],
            'principal_name' => ['nullable', 'string', 'max:255'],
            'province' => ['nullable', 'string', 'max:100'],
            'district' => ['nullable', 'string', 'max:100'],
            'municipality' => ['nullable', 'string', 'max:100'],
            'city' => ['nullable', 'string', 'max:100'],
            'country' => ['nullable', 'string', 'max:100'],
            'ward' => ['nullable', 'string', 'max:20'],
            'address' => ['nullable', 'string', 'max:500'],
            'logo' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp,svg', 'max:2048'],
            'admin_name' => ['required', 'string', 'max:255'],
            'admin_email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'admin_password' => ['required', 'string', 'min:8'],
            'subscription_plan_id' => ['required', 'exists:subscription_plans,id'],
            'starts_on' => ['required', 'date'],
            'expires_on' => ['required', 'date', 'after:starts_on'],
            'modules' => ['nullable', 'array'],
            'modules.*' => ['string', Rule::in(['students', 'teachers', 'academics', 'attendance', 'examinations', 'finance', 'notices'])],
            'status' => ['nullable', Rule::in(['active', 'inactive', 'suspended'])],
        ]);

        [$categoryId, $type] = $this->resolveCategory($validated);
        $validated['institution_category_id'] = $categoryId;
        $validated['type'] = $type;

        $actor = $request->user();
        $institution = $createInstitution->handle($validated, $actor instanceof User ? $actor : null);

        if ($request->hasFile('logo')) {
            $institution->update(['logo_path' => $this->storeLogo($institution, $request->file('logo'))]);
        }

        $institution->load(['category:id,name,slug', 'subscriptions.plan']);

        return response()->json(['data' => $institution], 201);
    }

    public function show(Institution $institution): JsonResponse
    {
        $institution->load([
            'category:id,name,slug,description',
            'subscriptions.plan',
            'modules',
            'settings',
            'users:id,name,email,phone,username,institution_id,is_active,created_at',
        ]);

        $institution->loadCount('users');
        $institution->students_count = Student::query()->where('institution_id', $institution->getKey())->count();
        $institution->teachers_count = Teacher::query()->where('institution_id', $institution->getKey())->count();
        $institution->staff_count = Staff::query()->where('institution_id', $institution->getKey())->count();
        $institution->active_users_count = $institution->users->where('is_active', true)->count();

        $this->decorate(collect([$institution]));

        return response()->json(['data' => $institution]);
    }

    public function update(Request $request, Institution $institution): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'institution_category_id' => ['nullable', 'integer', Rule::exists('institution_categories', 'id')],
            'type' => ['required_without:institution_category_id', 'nullable', 'string', 'max:50'],
            'registration_number' => ['nullable', 'string', 'max:100'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:30'],
            'website' => ['nullable', 'string', 'max:255'],
            'principal_name' => ['nullable', 'string', 'max:255'],
            'province' => ['nullable', 'string', 'max:100'],
            'district' => ['nullable', 'string', 'max:100'],
            'municipality' => ['nullable', 'string', 'max:100'],
            'city' => ['nullable', 'string', 'max:100'],
            'country' => ['nullable', 'string', 'max:100'],
            'ward' => ['nullable', 'string', 'max:20'],
            'address' => ['nullable', 'string', 'max:500'],
            'status' => ['nullable', Rule::in(['active', 'inactive', 'suspended'])],
            'subscription_plan_id' => ['nullable', 'exists:subscription_plans,id'],
            'starts_on' => ['nullable', 'date'],
            'expires_on' => ['nullable', 'date', 'after:starts_on'],
        ]);

        [$categoryId, $type] = $this->resolveCategory($validated);
        $validated['institution_category_id'] = $categoryId;
        $validated['type'] = $type;

        $subscriptionFields = ['subscription_plan_id', 'starts_on', 'expires_on'];
        $subscriptionData = array_intersect_key($validated, array_flip($subscriptionFields));
        $validated = array_diff_key($validated, array_flip($subscriptionFields));

        $institution->update($validated);

        if (isset($subscriptionData['subscription_plan_id'])) {
            $this->updateSubscription($institution, $subscriptionData);
        }

        $actor = $request->user();
        AuditLog::query()->create([
            'institution_id' => $institution->getKey(),
            'user_id' => $actor instanceof User ? $actor->getKey() : null,
            'action' => 'institution.updated',
            'subject_type' => Institution::class,
            'subject_id' => $institution->getKey(),
            'metadata' => ['fields' => array_keys($validated)],
        ]);

        return response()->json([
            'data' => $institution->fresh(['category:id,name,slug', 'subscriptions.plan']),
        ]);
    }

    public function uploadLogo(Request $request, Institution $institution): JsonResponse
    {
        $validated = $request->validate([
            'logo' => ['required', 'image', 'mimes:jpg,jpeg,png,webp,svg', 'max:2048'],
        ]);

        $institution->update(['logo_path' => $this->storeLogo($institution, $validated['logo'])]);

        return response()->json([
            'data' => $institution->only(['id', 'logo_path']) + ['logo_url' => $institution->logo_url],
        ]);
    }

    public function profile(InstitutionContext $institutionContext): JsonResponse
    {
        $institution = $institutionContext->current();

        return response()->json([
            'data' => $institution->only([
                'id',
                'name',
                'institution_code',
                'registration_number',
                'email',
                'phone',
                'website',
                'principal_name',
                'province',
                'district',
                'municipality',
                'city',
                'country',
                'ward',
                'address',
                'currency',
            ]) + ['logo_url' => $this->institutionLogoUrl($institution)],
        ]);
    }

    public function updateProfile(Request $request, InstitutionContext $institutionContext): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'registration_number' => ['sometimes', 'nullable', 'string', 'max:100'],
            'email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:30'],
            'website' => ['sometimes', 'nullable', 'string', 'max:255'],
            'principal_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'province' => ['sometimes', 'nullable', 'string', 'max:100'],
            'district' => ['sometimes', 'nullable', 'string', 'max:100'],
            'municipality' => ['sometimes', 'nullable', 'string', 'max:100'],
            'city' => ['sometimes', 'nullable', 'string', 'max:100'],
            'country' => ['sometimes', 'nullable', 'string', 'max:100'],
            'ward' => ['sometimes', 'nullable', 'string', 'max:20'],
            'address' => ['sometimes', 'nullable', 'string', 'max:500'],
        ]);
        $institution = $institutionContext->current();
        $institution->update($validated);

        $actor = $request->user();
        AuditLog::query()->create([
            'institution_id' => $institution->getKey(),
            'user_id' => $actor instanceof User ? $actor->getKey() : null,
            'action' => 'institution.profile.updated',
            'subject_type' => Institution::class,
            'subject_id' => $institution->getKey(),
            'metadata' => ['fields' => array_keys($validated)],
        ]);

        return $this->profile($institutionContext);
    }

    public function uploadInstitutionLogo(Request $request, InstitutionContext $institutionContext): JsonResponse
    {
        $validated = $request->validate([
            'logo' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ]);
        $institution = $institutionContext->current();
        $institution->update(['logo_path' => $this->storeLogo($institution, $validated['logo'])]);

        return response()->json([
            'data' => $this->logoMetadataForInstitution($institution),
        ]);
    }

    public function institutionLogoMetadata(InstitutionContext $institutionContext): JsonResponse
    {
        return response()->json([
            'data' => $this->logoMetadataForInstitution($institutionContext->current()),
        ]);
    }

    public function removeInstitutionLogo(InstitutionContext $institutionContext): JsonResponse
    {
        $institution = $institutionContext->current();
        $path = $institution->logo_path;

        if ($path !== null && Storage::disk('local')->exists($path) && ! Storage::disk('local')->delete($path)) {
            throw new \RuntimeException('Unable to remove the school logo from storage.');
        }

        $institution->update(['logo_path' => null]);

        return response()->json([
            'data' => $this->logoMetadataForInstitution($institution),
        ]);
    }

    public function institutionLogo(InstitutionContext $institutionContext): mixed
    {
        $institution = $institutionContext->current();
        abort_unless($institution->logo_path && Storage::disk('local')->exists($institution->logo_path), 404);

        return Storage::disk('local')->response($institution->logo_path);
    }

    /**
     * @return array{logo_url: string|null, file_size_bytes: int|null, last_updated: string|null}
     */
    private function logoMetadataForInstitution(Institution $institution): array
    {
        $path = $institution->logo_path;

        if ($path === null || ! Storage::disk('local')->exists($path)) {
            return [
                'logo_url' => null,
                'file_size_bytes' => null,
                'last_updated' => null,
            ];
        }

        $disk = Storage::disk('local');

        return [
            'logo_url' => $this->institutionLogoUrl($institution),
            'file_size_bytes' => $disk->size($path),
            'last_updated' => now()->setTimestamp($disk->lastModified($path))->toIso8601String(),
        ];
    }

    private function institutionLogoUrl(Institution $institution): ?string
    {
        return $institution->logo_path
            ? url('/api/institution/logo').'?v='.$institution->updated_at?->timestamp
            : null;
    }

    public function logo(Institution $institution): mixed
    {
        abort_unless($institution->logo_path && Storage::disk('local')->exists($institution->logo_path), 404);

        return Storage::disk('local')->response($institution->logo_path);
    }

    public function updateStatus(Request $request, Institution $institution): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', Rule::in(['active', 'inactive', 'suspended'])],
        ]);

        $institution->update(['status' => $validated['status']]);
        $actor = $request->user();

        AuditLog::query()->create([
            'institution_id' => $institution->getKey(),
            'user_id' => $actor instanceof User ? $actor->getKey() : null,
            'action' => 'institution.status',
            'subject_type' => Institution::class,
            'subject_id' => $institution->getKey(),
            'metadata' => ['status' => $validated['status']],
        ]);

        return response()->json(['data' => $institution]);
    }

    /**
     * Resolve the category foreign key and the legacy `type` slug so both stay in sync.
     *
     * @param  array<string, mixed>  $validated
     * @return array{0: int|null, 1: string}
     */
    private function resolveCategory(array $validated): array
    {
        if (! empty($validated['institution_category_id'])) {
            $category = InstitutionCategory::query()->findOrFail($validated['institution_category_id']);

            return [(int) $category->getKey(), $category->slug];
        }

        $type = Str::slug((string) ($validated['type'] ?? 'school'));
        $category = InstitutionCategory::query()->where('slug', $type)->first();

        return [$category?->getKey(), $type];
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function updateSubscription(Institution $institution, array $data): void
    {
        $subscription = $institution->subscriptions()->latest('id')->first();

        if ($subscription === null) {
            return;
        }

        $payload = [];

        if (isset($data['subscription_plan_id'])) {
            $plan = SubscriptionPlan::query()->findOrFail($data['subscription_plan_id']);
            $payload['subscription_plan_id'] = $plan->getKey();
            $payload['price_monthly'] = $plan->price_monthly;
        }

        if (isset($data['starts_on'])) {
            $payload['starts_on'] = $data['starts_on'];
        }

        if (isset($data['expires_on'])) {
            $payload['expires_on'] = $data['expires_on'];
        }

        if ($payload !== []) {
            $subscription->update($payload);
        }
    }

    /**
     * Store an uploaded logo on the local disk (no public symlink required).
     */
    private function storeLogo(Institution $institution, mixed $file): string
    {
        $existing = $institution->logo_path;

        $path = $file->store('institutions/'.$institution->getKey(), 'local');

        if ($existing !== null && Storage::disk('local')->exists($existing)) {
            Storage::disk('local')->delete($existing);
        }

        return $path;
    }

    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name);
        $slug = $base;
        $suffix = 1;

        while (InstitutionCategory::query()->where('slug', $slug)->exists()) {
            $slug = $base.'-'.$suffix;
            $suffix++;
        }

        return $slug;
    }

    /**
     * Append computed fields the directory and profile pages display.
     *
     * @param  Collection<int, Institution>  $institutions
     */
    private function decorate($institutions): void
    {
        $institutions->each(function (Institution $institution): void {
            $institution->logo_url = $institution->logo_path
                ? url('/api/admin/institutions/'.$institution->getKey().'/logo')
                : null;

            $subscription = $institution->subscriptions
                ->sortByDesc('expires_on')
                ->first();

            $institution->subscription = $subscription === null ? null : [
                'plan' => $subscription->plan?->name,
                'expires_on' => optional($subscription->expires_on)->toDateString(),
                'status' => $subscription->status,
                'starts_on' => optional($subscription->starts_on)->toDateString(),
            ];
        });
    }

    /**
     * Read each user's role for its own institution — the platform team id would
     * otherwise hide every tenant role from this cross-institution listing.
     *
     * @param  Collection<int, User>  $users
     */
    private function attachRoles($users): void
    {
        $ids = $users->pluck('id');

        if ($ids->isEmpty()) {
            return;
        }

        $roles = DB::table('model_has_roles')
            ->join('roles', 'roles.id', '=', 'model_has_roles.role_id')
            ->where('model_has_roles.model_type', User::class)
            ->whereIn('model_has_roles.model_id', $ids)
            ->get(['model_has_roles.model_id', 'roles.name']);

        $grouped = $roles->groupBy('model_id')->map(fn ($rows) => $rows->pluck('name')->values()->all());

        $users->each(function (User $user) use ($grouped): void {
            $user->role_names = $grouped->get($user->getKey(), []);
            $user->role = $grouped->get($user->getKey(), [])[0] ?? null;
        });
    }
}
