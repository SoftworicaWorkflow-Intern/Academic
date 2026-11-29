<?php

namespace Tests\Feature;

use App\Models\Institution;
use App\Models\InstitutionCategory;
use App\Models\SubscriptionPlan;
use App\Models\User;
use App\Services\ProvisionInstitutionRoles;
use Database\Seeders\InstitutionCategorySeeder;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InstitutionManagementTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);
        $this->seed(InstitutionCategorySeeder::class);
        $this->withoutHeader('Origin');
    }

    public function test_institution_directory_searches_filters_and_sorts(): void
    {
        $school = InstitutionCategory::query()->where('slug', 'school')->firstOrFail();
        $college = InstitutionCategory::query()->where('slug', 'college')->firstOrFail();

        Institution::query()->create([
            'name' => 'Lakeside School',
            'institution_code' => 'INS-AAAAAA',
            'type' => 'school',
            'institution_category_id' => $school->id,
            'status' => 'active',
        ]);
        Institution::query()->create([
            'name' => 'Hilltop College',
            'institution_code' => 'INS-BBBBBB',
            'type' => 'college',
            'institution_category_id' => $college->id,
            'status' => 'suspended',
        ]);

        Sanctum::actingAs($this->platformUser());

        $search = $this->getJson('/api/admin/institutions?search=Lakeside')->assertOk();
        $this->assertSame('Lakeside School', $search->json('data.0.name'));
        $this->assertSame(1, $search->json('total'));

        $filtered = $this->getJson('/api/admin/institutions?status=suspended')->assertOk();
        $this->assertSame('Hilltop College', $filtered->json('data.0.name'));

        $byCategory = $this->getJson('/api/admin/institutions?category='.$school->id)->assertOk();
        $this->assertSame(1, $byCategory->json('total'));

        $sorted = $this->getJson('/api/admin/institutions?sort=name&direction=asc')->assertOk();
        $this->assertSame(['Hilltop College', 'Lakeside School'], [
            $sorted->json('data.0.name'),
            $sorted->json('data.1.name'),
        ]);

        $paged = $this->getJson('/api/admin/institutions?per_page=10')->assertOk();
        $paged->assertJsonStructure(['data', 'current_page', 'last_page', 'total']);
    }

    public function test_platform_admin_creates_institution_with_category_and_owner(): void
    {
        $plan = $this->plan();
        $category = InstitutionCategory::query()->where('slug', 'technical-institute')->firstOrFail();
        $actor = $this->platformUser();

        Sanctum::actingAs($actor);

        $response = $this->postJson('/api/admin/institutions', [
            'name' => 'Kathmandu Polytechnic',
            'institution_category_id' => $category->id,
            'registration_number' => 'REG-2026-42',
            'email' => 'info@polytechnic.test',
            'phone' => '014000000',
            'website' => 'https://polytechnic.test',
            'principal_name' => 'Dr. Prakash Sharma',
            'city' => 'Kathmandu',
            'country' => 'Nepal',
            'address' => 'Patan Dhoka, Lalitpur',
            'admin_name' => 'Owner Account',
            'admin_email' => 'owner@polytechnic.test',
            'admin_password' => 'secret123',
            'subscription_plan_id' => $plan->id,
            'starts_on' => '2026-01-01',
            'expires_on' => '2026-12-31',
            'status' => 'active',
        ])->assertCreated();

        $this->assertSame('technical-institute', $response->json('data.type'));
        $this->assertSame($category->id, $response->json('data.institution_category_id'));
        $this->assertNotEmpty($response->json('data.institution_code'));

        $institutionId = $response->json('data.id');

        $this->assertDatabaseHas('institutions', [
            'id' => $institutionId,
            'principal_name' => 'Dr. Prakash Sharma',
            'city' => 'Kathmandu',
            'country' => 'Nepal',
        ]);

        $this->assertDatabaseHas('users', [
            'email' => 'owner@polytechnic.test',
            'institution_id' => $institutionId,
            'is_active' => true,
        ]);

        $owner = User::query()->where('email', 'owner@polytechnic.test')->firstOrFail();
        setPermissionsTeamId($institutionId);
        $this->assertTrue($owner->hasRole('institution-owner'));
        setPermissionsTeamId(null);

        $this->assertDatabaseHas('ledger_accounts', ['institution_id' => $institutionId, 'code' => '1000']);
    }

    public function test_institution_codes_are_unique(): void
    {
        Sanctum::actingAs($this->platformUser());
        $plan = $this->plan();
        $payload = $this->validCreatePayload($plan);

        $first = $this->postJson('/api/admin/institutions', $payload)->assertCreated();
        $second = $this->postJson('/api/admin/institutions', array_merge($payload, ['admin_email' => 'other@x.test']))->assertCreated();

        $this->assertNotSame($first->json('data.institution_code'), $second->json('data.institution_code'));
    }

    public function test_institution_details_can_be_updated(): void
    {
        $institution = $this->institution('Editable Campus');
        $category = InstitutionCategory::query()->where('slug', 'university')->firstOrFail();

        Sanctum::actingAs($this->platformUser());

        $this->putJson('/api/admin/institutions/'.$institution->id, [
            'name' => 'Renamed Campus',
            'institution_category_id' => $category->id,
            'email' => 'new@example.test',
            'phone' => '015000000',
            'principal_name' => 'Meera Karki',
            'city' => 'Pokhara',
            'country' => 'Nepal',
            'address' => 'Lakeside, Kaski',
        ])
            ->assertOk()
            ->assertJsonPath('data.name', 'Renamed Campus')
            ->assertJsonPath('data.institution_category_id', $category->id)
            ->assertJsonPath('data.type', 'university')
            ->assertJsonPath('data.principal_name', 'Meera Karki');

        $this->assertDatabaseHas('institutions', [
            'id' => $institution->id,
            'city' => 'Pokhara',
            'type' => 'university',
        ]);
    }

    public function test_institution_status_can_be_changed_to_suspended_and_back(): void
    {
        $institution = $this->institution('Status Campus');
        Sanctum::actingAs($this->platformUser());

        $this->patchJson('/api/admin/institutions/'.$institution->id.'/status', ['status' => 'suspended'])
            ->assertOk()
            ->assertJsonPath('data.status', 'suspended');

        $this->patchJson('/api/admin/institutions/'.$institution->id.'/status', ['status' => 'active'])
            ->assertOk()
            ->assertJsonPath('data.status', 'active');
    }

    public function test_institution_profile_returns_counts_and_subscription(): void
    {
        $institution = $this->institution('Profile Campus');
        Sanctum::actingAs($this->platformUser());

        $response = $this->getJson('/api/admin/institutions/'.$institution->id)->assertOk();

        $response->assertJsonStructure([
            'data' => [
                'id', 'name', 'institution_code', 'category', 'subscription',
                'users_count', 'students_count', 'teachers_count', 'staff_count',
                'logo_url', 'logo_path',
            ],
        ]);
    }

    public function test_institution_users_are_listed_with_their_roles(): void
    {
        $institution = $this->institution('Users Campus');
        $admin = $this->institutionUser($institution, 'institution-admin', 'Campus Admin', 'admin@users.test');
        $accountant = $this->institutionUser($institution, 'accountant', 'Campus Accountant', 'acct@users.test');

        Sanctum::actingAs($this->platformUser());

        $response = $this->getJson('/api/admin/institution-users')->assertOk();
        $this->assertSame(2, $response->json('total'));

        $byRole = $this->getJson('/api/admin/institution-users?role=accountant')->assertOk();
        $this->assertSame(1, $byRole->json('total'));
        $this->assertSame($accountant->id, $byRole->json('data.0.id'));

        $byInstitution = $this->getJson('/api/admin/institution-users?institution_id='.$institution->id)->assertOk();
        $this->assertSame(2, $byInstitution->json('total'));

        $search = $this->getJson('/api/admin/institution-users?search='.urlencode($admin->email))->assertOk();
        $this->assertSame(1, $search->json('total'));

        $this->assertSame('accountant', $byRole->json('data.0.role'));
        $this->assertContains('accountant', $byRole->json('data.0.roles'));
    }

    public function test_platform_admin_creates_an_institution_user_with_a_role(): void
    {
        $institution = $this->institution('Create User Campus');

        Sanctum::actingAs($this->platformUser());

        $response = $this->postJson('/api/admin/institution-users', [
            'name' => 'Fresh Teacher',
            'email' => 'teacher@fresh.test',
            'phone' => '9800000001',
            'password' => 'secret123',
            'institution_id' => $institution->id,
            'role' => 'teacher',
        ])->assertCreated();

        $this->assertSame('teacher', $response->json('data.role'));

        $user = User::query()->where('email', 'teacher@fresh.test')->firstOrFail();
        $this->assertSame($institution->id, $user->institution_id);
        $this->assertTrue($user->is_active);

        setPermissionsTeamId($institution->id);
        $this->assertTrue($user->hasRole('teacher'));
        setPermissionsTeamId(null);
    }

    public function test_platform_admin_reassigns_a_user_to_another_institution(): void
    {
        $first = $this->institution('First Campus');
        $second = $this->institution('Second Campus');
        $user = $this->institutionUser($first, 'teacher', 'Mover', 'mover@x.test');

        Sanctum::actingAs($this->platformUser());

        $this->putJson('/api/admin/institution-users/'.$user->id, [
            'name' => 'Mover',
            'email' => 'mover@x.test',
            'institution_id' => $second->id,
            'role' => 'accountant',
        ])
            ->assertOk()
            ->assertJsonPath('data.role', 'accountant')
            ->assertJsonPath('data.institution.id', $second->id);

        $user->refresh();
        $this->assertSame($second->id, $user->institution_id);

        setPermissionsTeamId($second->id);
        $this->assertTrue($user->hasRole('accountant'));
        setPermissionsTeamId(null);

        // The old institution's role must not survive the move.
        setPermissionsTeamId($first->id);
        $user->unsetRelation('roles');
        $this->assertFalse($user->hasRole('teacher'));
        setPermissionsTeamId(null);
    }

    public function test_institution_user_status_can_be_toggled_but_not_by_self(): void
    {
        $institution = $this->institution('Toggle Campus');
        $target = $this->institutionUser($institution, 'teacher', 'Target', 'target@x.test');
        $actor = $this->platformUser();

        Sanctum::actingAs($actor);

        $this->patchJson('/api/admin/institution-users/'.$target->id.'/status', ['is_active' => false])
            ->assertOk()
            ->assertJsonPath('data.is_active', false);

        $this->patchJson('/api/admin/institution-users/'.$target->id.'/status', ['is_active' => true])
            ->assertOk()
            ->assertJsonPath('data.is_active', true);

        $this->patchJson('/api/admin/institution-users/'.$actor->id.'/status', ['is_active' => false])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('is_active');
    }

    public function test_institution_user_password_can_be_reset(): void
    {
        $institution = $this->institution('Reset Campus');
        $user = $this->institutionUser($institution, 'teacher', 'Resettable', 'reset@x.test', 'old-password');

        Sanctum::actingAs($this->platformUser());

        $this->postJson('/api/admin/institution-users/'.$user->id.'/password', [
            'password' => 'brand-new-pass',
            'password_confirmation' => 'brand-new-pass',
        ])->assertOk();

        $this->assertTrue(Hash::check('brand-new-pass', $user->fresh()->password));
        $this->assertFalse(Hash::check('old-password', $user->fresh()->password));
    }

    public function test_institution_roles_catalogue_is_returned(): void
    {
        Sanctum::actingAs($this->platformUser());

        $response = $this->getJson('/api/admin/institution-roles')->assertOk();
        $names = collect($response->json('data'))->pluck('name');

        foreach (['institution-owner', 'institution-admin', 'accountant', 'institution-staff'] as $role) {
            $this->assertTrue($names->contains($role), "Missing role {$role}");
        }

        $owner = collect($response->json('data'))->firstWhere('name', 'institution-owner');
        $this->assertSame('Institution Owner', $owner['label']);
        $this->assertContains('finance.manage', $owner['permissions']);
    }

    public function test_categories_are_created_updated_and_listed(): void
    {
        Sanctum::actingAs($this->platformUser());

        $created = $this->postJson('/api/admin/institution-categories', [
            'name' => 'Boarding School',
            'description' => 'Residential schools with hostel facilities.',
        ])
            ->assertCreated()
            ->assertJsonPath('data.name', 'Boarding School')
            ->assertJsonPath('data.slug', 'boarding-school');

        $this->assertDatabaseHas('institution_categories', ['name' => 'Boarding School']);

        $this->postJson('/api/admin/institution-categories', ['name' => 'Boarding School'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('name');

        $id = $created->json('data.id');

        $this->putJson('/api/admin/institution-categories/'.$id, [
            'name' => 'Boarding Schools',
            'description' => 'Updated description.',
        ])
            ->assertOk()
            ->assertJsonPath('data.name', 'Boarding Schools');

        $listed = $this->getJson('/api/admin/institution-categories')->assertOk();
        $this->assertGreaterThanOrEqual(6, count($listed->json('data')));
        $this->assertArrayHasKey('institutions_count', $listed->json('data.0'));
    }

    public function test_category_deletion_is_blocked_while_institutions_use_it(): void
    {
        $institution = $this->institution('Guarded Campus');
        $category = $institution->category()->firstOrFail();
        $target = InstitutionCategory::query()->where('slug', 'training-center')->firstOrFail();

        Sanctum::actingAs($this->platformUser());

        $this->deleteJson('/api/admin/institution-categories/'.$category->id)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('reassign_to');

        $this->assertDatabaseHas('institution_categories', ['id' => $category->id]);

        $this->deleteJson('/api/admin/institution-categories/'.$category->id, ['reassign_to' => $target->id])
            ->assertOk();

        $this->assertDatabaseMissing('institution_categories', ['id' => $category->id]);
        $this->assertDatabaseHas('institutions', [
            'id' => $institution->id,
            'institution_category_id' => $target->id,
            'type' => 'training-center',
        ]);
    }

    public function test_unused_category_can_be_deleted(): void
    {
        Sanctum::actingAs($this->platformUser());

        $category = InstitutionCategory::query()->create([
            'name' => 'Temporary Category',
            'slug' => 'temporary-category',
            'is_active' => true,
        ]);

        $this->deleteJson('/api/admin/institution-categories/'.$category->id)->assertOk();
        $this->assertDatabaseMissing('institution_categories', ['id' => $category->id]);
    }

    public function test_platform_dashboard_reports_management_summary_and_charts(): void
    {
        $school = InstitutionCategory::query()->where('slug', 'school')->firstOrFail();
        $college = InstitutionCategory::query()->where('slug', 'college')->firstOrFail();

        Institution::query()->create(['name' => 'A', 'institution_code' => 'A-1', 'type' => 'school', 'institution_category_id' => $school->id, 'status' => 'active']);
        Institution::query()->create(['name' => 'B', 'institution_code' => 'B-1', 'type' => 'college', 'institution_category_id' => $college->id, 'status' => 'inactive']);
        Institution::query()->create(['name' => 'C', 'institution_code' => 'C-1', 'type' => 'college', 'institution_category_id' => $college->id, 'status' => 'suspended']);

        Sanctum::actingAs($this->platformUser());

        $response = $this->getJson('/api/admin/dashboard')->assertOk();

        $response->assertJsonPath('data.institutions_total', 3)
            ->assertJsonPath('data.institutions_active', 1)
            ->assertJsonPath('data.institutions_inactive', 1)
            ->assertJsonPath('data.institutions_suspended', 1)
            ->assertJsonPath('data.categories_total', 5)
            ->assertJsonPath('data.institution_users_total', 0);

        $response->assertJsonStructure([
            'data' => [
                'charts' => ['institution_growth', 'category_distribution', 'status_distribution'],
            ],
        ]);

        $this->assertCount(12, $response->json('data.charts.institution_growth'));
        $this->assertGreaterThanOrEqual(1, count($response->json('data.charts.category_distribution')));
        $this->assertSame('Active', $response->json('data.charts.status_distribution.0.label'));
    }

    public function test_institution_users_cannot_reach_the_management_api(): void
    {
        $institution = $this->institution('Locked Campus');
        $user = $this->institutionUser($institution, 'institution-admin', 'Locked', 'locked@x.test');

        Sanctum::actingAs($user);

        $this->getJson('/api/admin/institutions')->assertForbidden();
        $this->getJson('/api/admin/institution-users')->assertForbidden();
        $this->getJson('/api/admin/institution-categories')->assertForbidden();
        $this->postJson('/api/admin/institutions', [])->assertForbidden();
        $this->deleteJson('/api/admin/institution-categories/1')->assertForbidden();
    }

    public function test_platform_users_cannot_reach_institution_data(): void
    {
        Sanctum::actingAs($this->platformUser());

        $this->getJson('/api/institution/dashboard')->assertForbidden();
        $this->getJson('/api/institution/students')->assertForbidden();
    }

    public function test_validation_rejects_missing_required_fields(): void
    {
        Sanctum::actingAs($this->platformUser());

        $this->postJson('/api/admin/institutions', [])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['name', 'admin_name', 'admin_email', 'admin_password', 'subscription_plan_id', 'starts_on', 'expires_on']);

        $this->postJson('/api/admin/institutions', array_merge($this->validCreatePayload($this->plan()), [
            'admin_password' => 'short',
            'expires_on' => '2025-01-01',
        ]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['admin_password', 'expires_on']);

        $this->postJson('/api/admin/institution-users', [])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['name', 'email', 'password', 'institution_id', 'role']);

        $this->postJson('/api/admin/institution-users', [
            'name' => 'X',
            'email' => 'x@x.test',
            'password' => 'secret123',
            'institution_id' => 999999,
            'role' => 'superuser',
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['institution_id', 'role']);
    }

    private function platformUser(): User
    {
        $user = User::factory()->create(['is_active' => true, 'institution_id' => null]);
        setPermissionsTeamId((int) config('permission.platform_team_id'));
        $user->assignRole('platform-super-admin');
        setPermissionsTeamId(null);

        return $user;
    }

    private function institution(string $name): Institution
    {
        $category = InstitutionCategory::query()->where('slug', 'school')->firstOrFail();

        $institution = Institution::query()->create([
            'name' => $name,
            'institution_code' => 'INS-'.strtoupper(substr(md5($name), 0, 6)),
            'type' => 'school',
            'institution_category_id' => $category->id,
            'status' => 'active',
        ]);

        app(ProvisionInstitutionRoles::class)->handle($institution);

        return $institution;
    }

    private function institutionUser(Institution $institution, string $role, string $name, string $email, string $password = 'password'): User
    {
        $user = User::factory()->create([
            'name' => $name,
            'email' => $email,
            'institution_id' => $institution->id,
            'is_active' => true,
            'password' => $password,
        ]);

        setPermissionsTeamId($institution->id);
        $user->assignRole($role);
        setPermissionsTeamId(null);

        return $user;
    }

    private function plan(): SubscriptionPlan
    {
        return SubscriptionPlan::query()->firstOrCreate(
            ['code' => 'campus'],
            [
                'name' => 'Campus',
                'price_monthly' => 8000,
                'currency' => 'NPR',
                'modules' => ['students', 'finance'],
                'is_active' => true,
            ],
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function validCreatePayload(SubscriptionPlan $plan): array
    {
        return [
            'name' => 'Payload Campus',
            'type' => 'school',
            'admin_name' => 'Payload Admin',
            'admin_email' => 'payload'.uniqid().'@x.test',
            'admin_password' => 'password1',
            'subscription_plan_id' => $plan->id,
            'starts_on' => '2026-01-01',
            'expires_on' => '2026-12-31',
        ];
    }
}
