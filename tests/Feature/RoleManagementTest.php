<?php

namespace Tests\Feature;

use App\Models\Institution;
use App\Models\Role;
use App\Models\User;
use App\Services\ProvisionInstitutionRoles;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Permission;
use Tests\TestCase;

class RoleManagementTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);
        $this->withoutHeader('Origin');
    }

    public function test_platform_manager_creates_a_role_with_permissions_and_audit_log(): void
    {
        $manager = $this->signInAsPlatformManager();

        $response = $this->postJson('/api/admin/roles', [
            'scope' => 'platform',
            'name' => 'Operations Reviewer',
            'description' => 'Reviews platform operations.',
            'is_active' => true,
            'permissions' => ['platform.access', 'platform.roles.view'],
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.name', 'Operations Reviewer')
            ->assertJsonPath('data.description', 'Reviews platform operations.')
            ->assertJsonPath('data.permissions.0.name', 'platform.access');

        $roleId = $response->json('data.id');
        $this->assertDatabaseHas('roles', [
            'id' => $roleId,
            'institution_id' => (int) config('permission.platform_team_id'),
            'name' => 'Operations Reviewer',
            'is_active' => true,
            'is_system' => false,
        ]);
        $this->assertDatabaseHas('audit_logs', [
            'institution_id' => null,
            'user_id' => $manager->id,
            'action' => 'role.created',
            'subject_id' => $roleId,
        ]);
    }

    public function test_platform_user_without_create_permission_receives_403(): void
    {
        $this->signInAsPlatformManager(['platform.access', 'platform.roles.view']);

        $this->postJson('/api/admin/roles', [
            'scope' => 'platform',
            'name' => 'Unauthorized Role',
            'is_active' => true,
            'permissions' => ['platform.access'],
        ])->assertForbidden();

        $this->assertDatabaseMissing('roles', ['name' => 'Unauthorized Role']);
    }

    public function test_role_name_must_be_unique_within_its_scope(): void
    {
        $this->signInAsPlatformManager();
        $this->createRole((int) config('permission.platform_team_id'), 'Duplicate Role', ['platform.access']);

        $this->postJson('/api/admin/roles', [
            'scope' => 'platform',
            'name' => 'Duplicate Role',
            'is_active' => true,
            'permissions' => ['platform.access'],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['name']);

        $this->assertSame(1, Role::withoutGlobalScope('active')->where('name', 'Duplicate Role')->count());
    }

    public function test_role_is_duplicated_with_permissions_and_audit_log(): void
    {
        $manager = $this->signInAsPlatformManager();
        $teamId = (int) config('permission.platform_team_id');
        $source = $this->createRole($teamId, 'Review Operator', ['platform.access', 'platform.roles.view']);

        $response = $this->postJson('/api/admin/roles/'.$source->id.'/duplicate?scope=platform');

        $response->assertCreated()
            ->assertJsonPath('data.name', 'Review Operator Copy')
            ->assertJsonCount(2, 'data.permissions');

        $this->assertDatabaseHas('roles', [
            'institution_id' => $teamId,
            'name' => 'Review Operator Copy',
            'is_system' => false,
        ]);
        $this->assertDatabaseHas('audit_logs', [
            'user_id' => $manager->id,
            'action' => 'role.duplicated',
            'subject_id' => $response->json('data.id'),
        ]);
    }

    public function test_role_update_changes_status_and_permissions(): void
    {
        $manager = $this->signInAsPlatformManager();
        $teamId = (int) config('permission.platform_team_id');
        $role = $this->createRole($teamId, 'Temporary Reviewer', ['platform.access']);

        $response = $this->putJson('/api/admin/roles/'.$role->id.'?scope=platform', [
            'name' => 'Inactive Reviewer',
            'description' => 'Read-only operations access.',
            'is_active' => false,
            'permissions' => ['platform.access', 'platform.roles.view'],
        ]);

        $response->assertOk()
            ->assertJsonPath('data.name', 'Inactive Reviewer')
            ->assertJsonPath('data.is_active', false)
            ->assertJsonPath('data.permissions.1.name', 'platform.roles.view');

        $this->assertDatabaseHas('roles', [
            'id' => $role->id,
            'name' => 'Inactive Reviewer',
            'description' => 'Read-only operations access.',
            'is_active' => false,
        ]);
        $this->assertDatabaseHas('audit_logs', [
            'user_id' => $manager->id,
            'action' => 'role.updated',
            'subject_id' => $role->id,
        ]);
    }

    public function test_inactive_roles_remain_visible_to_role_managers(): void
    {
        $this->signInAsPlatformManager();
        $role = $this->createRole((int) config('permission.platform_team_id'), 'Inactive Operator', ['platform.access']);
        $role->is_active = false;
        $role->save();

        $this->getJson('/api/admin/roles?scope=platform')
            ->assertOk()
            ->assertJsonFragment([
                'id' => $role->id,
                'name' => 'Inactive Operator',
                'is_active' => false,
            ]);
    }

    public function test_role_details_include_permissions_and_scoped_assigned_users(): void
    {
        $this->signInAsPlatformManager();
        $teamId = (int) config('permission.platform_team_id');
        $role = $this->createRole($teamId, 'Scoped Reviewer', ['platform.access', 'platform.roles.view']);
        $user = User::factory()->create([
            'name' => 'Role Detail User',
            'email' => 'role-detail@example.test',
            'is_active' => true,
        ]);
        $this->assignRole($user, $role, $teamId);

        $this->getJson('/api/admin/roles/'.$role->id.'?scope=platform')
            ->assertOk()
            ->assertJsonPath('data.role.name', 'Scoped Reviewer')
            ->assertJsonPath('data.role.assigned_users_count', 1)
            ->assertJsonPath('data.assigned_users.data.0.email', 'role-detail@example.test');
    }

    public function test_role_user_search_returns_assignment_status(): void
    {
        $this->signInAsPlatformManager();
        $teamId = (int) config('permission.platform_team_id');
        $role = $this->createRole($teamId, 'Searchable Reviewer', ['platform.access']);
        $user = User::factory()->create([
            'name' => 'Searchable User',
            'email' => 'searchable@example.test',
            'is_active' => true,
        ]);
        $this->assignRole($user, $role, $teamId);

        $this->getJson('/api/admin/roles/'.$role->id.'/users?scope=platform&search=searchable%40example.test')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.assigned', true)
            ->assertJsonPath('data.0.current_roles.0', 'Searchable Reviewer');
    }

    public function test_reseeding_preserves_inactive_system_roles_without_duplicates(): void
    {
        $role = Role::withoutGlobalScope('active')
            ->where('institution_id', (int) config('permission.platform_team_id'))
            ->where('name', 'platform-admin')
            ->firstOrFail();
        $role->is_active = false;
        $role->save();

        $this->seed(RolePermissionSeeder::class);

        $this->assertSame(1, Role::withoutGlobalScope('active')
            ->where('institution_id', (int) config('permission.platform_team_id'))
            ->where('name', 'platform-admin')
            ->count());
        $this->assertDatabaseHas('roles', [
            'id' => $role->id,
            'is_active' => false,
            'is_system' => true,
        ]);
    }

    public function test_institution_role_provisioning_preserves_inactive_defaults_without_duplicates(): void
    {
        $institution = $this->createInstitution('Inactive Default');
        $provisioner = app(ProvisionInstitutionRoles::class);
        $provisioner->handle($institution);
        $role = Role::withoutGlobalScope('active')
            ->where('institution_id', $institution->id)
            ->where('name', 'teacher')
            ->firstOrFail();
        $role->is_active = false;
        $role->save();

        $provisioner->handle($institution);

        $this->assertSame(1, Role::withoutGlobalScope('active')
            ->where('institution_id', $institution->id)
            ->where('name', 'teacher')
            ->count());
        $this->assertDatabaseHas('roles', ['id' => $role->id, 'is_active' => false]);
    }

    public function test_role_from_another_scope_is_not_found(): void
    {
        $this->signInAsPlatformManager();
        $institution = $this->createInstitution('Cross Scope');
        $institutionRole = $this->createRole($institution->id, 'Institution Coordinator', ['institution.access']);

        $this->getJson('/api/admin/roles/'.$institutionRole->id.'?scope=platform')
            ->assertNotFound();
    }

    public function test_user_from_another_institution_cannot_be_assigned_to_a_role(): void
    {
        $this->signInAsPlatformManager();
        $institution = $this->createInstitution('Role Owner');
        $role = $this->createRole($institution->id, 'Local Operator', ['institution.access']);
        $otherInstitution = $this->createInstitution('Other Institution');
        $user = User::factory()->create([
            'institution_id' => $otherInstitution->id,
            'is_active' => true,
        ]);

        $this->postJson('/api/admin/roles/'.$role->id.'/users?scope=institution&institution_id='.$institution->id, [
            'user_id' => $user->id,
        ])->assertNotFound();

        $this->assertDatabaseMissing('model_has_roles', [
            'role_id' => $role->id,
            'model_id' => $user->id,
            'model_type' => User::class,
            'institution_id' => $institution->id,
        ]);
    }

    public function test_system_role_cannot_be_deleted(): void
    {
        $this->signInAsPlatformManager();
        $systemRole = Role::withoutGlobalScope('active')
            ->where('institution_id', (int) config('permission.platform_team_id'))
            ->where('name', 'platform-super-admin')
            ->firstOrFail();

        $this->deleteJson('/api/admin/roles/'.$systemRole->id.'?scope=platform')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['role']);

        $this->assertDatabaseHas('roles', ['id' => $systemRole->id, 'is_system' => true]);
    }

    public function test_role_with_assigned_users_cannot_be_deleted(): void
    {
        $manager = $this->signInAsPlatformManager();
        $teamId = (int) config('permission.platform_team_id');
        $role = $this->createRole($teamId, 'Assigned Role', ['platform.access']);
        $user = User::factory()->create(['is_active' => true]);
        $this->assignRole($user, $role, $teamId);

        $this->deleteJson('/api/admin/roles/'.$role->id.'?scope=platform')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['role']);

        $this->assertDatabaseHas('roles', ['id' => $role->id, 'name' => 'Assigned Role']);
        $this->assertDatabaseHas('model_has_roles', [
            'role_id' => $role->id,
            'model_id' => $user->id,
            'model_type' => User::class,
            'institution_id' => $teamId,
        ]);
        $this->assertDatabaseMissing('audit_logs', [
            'user_id' => $manager->id,
            'action' => 'role.deleted',
            'subject_id' => $role->id,
        ]);
    }

    public function test_last_active_institution_administrator_cannot_be_reassigned(): void
    {
        $this->signInAsPlatformManager();
        $institution = $this->createInstitution('Admin Protection');
        app(ProvisionInstitutionRoles::class)->handle($institution);
        $administratorRole = Role::withoutGlobalScope('active')
            ->where('institution_id', $institution->id)
            ->where('name', 'institution-admin')
            ->firstOrFail();
        $replacementRole = $this->createRole($institution->id, 'Office Staff', ['institution.access']);
        $administrator = User::factory()->create([
            'institution_id' => $institution->id,
            'is_active' => true,
        ]);
        $this->assignRole($administrator, $administratorRole, $institution->id);

        $this->postJson('/api/admin/roles/'.$replacementRole->id.'/users?scope=institution&institution_id='.$institution->id, [
            'user_id' => $administrator->id,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['user_id']);

        $this->assertDatabaseHas('model_has_roles', [
            'role_id' => $administratorRole->id,
            'model_id' => $administrator->id,
            'model_type' => User::class,
            'institution_id' => $institution->id,
        ]);
        $this->assertDatabaseMissing('model_has_roles', [
            'role_id' => $replacementRole->id,
            'model_id' => $administrator->id,
            'model_type' => User::class,
            'institution_id' => $institution->id,
        ]);
    }

    public function test_first_super_admin_can_be_assigned_to_an_empty_protected_role(): void
    {
        $this->signInAsPlatformManager();
        $teamId = (int) config('permission.platform_team_id');
        $superAdminRole = Role::withoutGlobalScope('active')
            ->where('institution_id', $teamId)
            ->where('name', 'platform-super-admin')
            ->firstOrFail();
        $user = User::factory()->create(['is_active' => true]);

        $this->postJson('/api/admin/roles/'.$superAdminRole->id.'/users?scope=platform', [
            'user_id' => $user->id,
        ])->assertOk()
            ->assertJsonPath('data.id', $user->id);

        $this->assertDatabaseHas('model_has_roles', [
            'role_id' => $superAdminRole->id,
            'model_id' => $user->id,
            'model_type' => User::class,
            'institution_id' => $teamId,
        ]);
    }

    public function test_super_admin_cannot_lose_critical_role_management_permissions(): void
    {
        $this->signInAsPlatformManager();
        $teamId = (int) config('permission.platform_team_id');
        $superAdminRole = Role::withoutGlobalScope('active')
            ->where('institution_id', $teamId)
            ->where('name', 'platform-super-admin')
            ->firstOrFail();

        $this->putJson('/api/admin/roles/'.$superAdminRole->id.'?scope=platform', [
            'name' => $superAdminRole->name,
            'description' => $superAdminRole->description,
            'is_active' => true,
            'permissions' => ['platform.access', 'platform.roles.view'],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['permissions']);

        $this->assertDatabaseHas('role_has_permissions', [
            'role_id' => $superAdminRole->id,
            'permission_id' => Permission::query()->where('name', 'platform.roles.delete')->value('id'),
        ]);
    }

    public function test_principal_system_role_cannot_be_granted_permissions_outside_its_view_only_scope(): void
    {
        $this->signInAsPlatformManager();
        $institution = $this->createInstitution('Principal Role Scope');
        app(ProvisionInstitutionRoles::class)->handle($institution);
        $role = Role::withoutGlobalScope('active')
            ->where('institution_id', $institution->id)
            ->where('name', 'principal')
            ->firstOrFail();
        $permissions = app(ProvisionInstitutionRoles::class)->definitions()['principal']['permissions'];

        $this->putJson('/api/admin/roles/'.$role->id.'?scope=institution&institution_id='.$institution->id, [
            'name' => $role->name,
            'description' => $role->description,
            'is_active' => true,
            'permissions' => [...$permissions, 'finance.view'],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['permissions']);

        $this->putJson('/api/admin/roles/'.$role->id.'?scope=institution&institution_id='.$institution->id, [
            'name' => $role->name,
            'description' => $role->description,
            'is_active' => true,
            'permissions' => $permissions,
        ])->assertOk();
    }

    public function test_existing_default_roles_receive_only_their_allowed_report_and_settings_access(): void
    {
        $institution = $this->createInstitution('Legacy Role Permissions');
        app(ProvisionInstitutionRoles::class)->handle($institution);
        $roleRecords = DB::table('roles')
            ->where('institution_id', $institution->id)
            ->whereIn('name', ['institution-admin', 'accountant', 'principal'])
            ->get(['id', 'name'])
            ->keyBy('name');
        $permissionIds = Permission::query()
            ->whereIn('name', ['reports.view', 'institution.settings.manage'])
            ->pluck('id');
        $roleIds = $roleRecords->pluck('id');

        DB::table('role_has_permissions')
            ->whereIn('role_id', $roleIds)
            ->whereIn('permission_id', $permissionIds)
            ->delete();

        $migration = require database_path('migrations/2026_12_09_094842_create_and_assign_default_reports_settings_permissions.php');
        $migration->up();
        $principalMigration = require database_path('migrations/2026_12_09_115550_grant_reports_view_to_principal_roles.php');
        $principalMigration->up();

        foreach (['institution-admin', 'accountant'] as $roleName) {
            foreach ($permissionIds as $permissionId) {
                $this->assertDatabaseHas('role_has_permissions', [
                    'role_id' => $roleRecords[$roleName]->id,
                    'permission_id' => $permissionId,
                ]);
            }
        }

        $reportsPermissionId = Permission::query()->where('name', 'reports.view')->value('id');
        $settingsPermissionId = Permission::query()->where('name', 'institution.settings.manage')->value('id');
        $this->assertDatabaseHas('role_has_permissions', [
            'role_id' => $roleRecords['principal']->id,
            'permission_id' => $reportsPermissionId,
        ]);
        $this->assertDatabaseMissing('role_has_permissions', [
            'role_id' => $roleRecords['principal']->id,
            'permission_id' => $settingsPermissionId,
        ]);
    }

    public function test_institution_view_permission_allows_reading_students(): void
    {
        $this->signInAsInstitutionRole(['institution.access', 'students.view']);

        $this->getJson('/api/institution/students')->assertOk();
    }

    public function test_institution_view_permission_does_not_allow_creating_students(): void
    {
        $this->signInAsInstitutionRole(['institution.access', 'students.view']);

        $this->postJson('/api/institution/students', [
            'first_name' => 'Maya',
            'last_name' => 'Shrestha',
        ])->assertForbidden();

        $this->assertDatabaseMissing('students', ['first_name' => 'Maya', 'last_name' => 'Shrestha']);
    }

    public function test_institution_create_permission_allows_student_creation_without_view_access(): void
    {
        $this->signInAsInstitutionRole(['institution.access', 'students.create']);

        $this->postJson('/api/institution/students', [
            'first_name' => 'Maya',
            'last_name' => 'Shrestha',
            'admission_number' => 'M-001',
        ])->assertCreated()
            ->assertJsonPath('data.first_name', 'Maya');

        $this->assertDatabaseHas('students', [
            'first_name' => 'Maya',
            'last_name' => 'Shrestha',
            'admission_number' => 'M-001',
        ]);
    }

    private function signInAsPlatformManager(array $permissions = [
        'platform.access',
        'platform.roles.view',
        'platform.roles.create',
        'platform.roles.edit',
        'platform.roles.delete',
    ]): User
    {
        $teamId = (int) config('permission.platform_team_id');
        $user = User::factory()->create(['is_active' => true]);
        $role = $this->createRole($teamId, 'test-manager-'.uniqid(), $permissions);
        $this->assignRole($user, $role, $teamId);
        Sanctum::actingAs($user);

        return $user;
    }

    private function signInAsInstitutionRole(array $permissions): void
    {
        $institution = $this->createInstitution('Permission Scope');
        $user = User::factory()->create([
            'institution_id' => $institution->id,
            'is_active' => true,
        ]);
        $role = $this->createRole($institution->id, 'test-institution-role-'.uniqid(), $permissions);
        $this->assignRole($user, $role, $institution->id);
        Sanctum::actingAs($user);
    }

    private function createRole(int $teamId, string $name, array $permissions): Role
    {
        setPermissionsTeamId($teamId);
        $role = Role::query()->create([
            'institution_id' => $teamId,
            'name' => $name,
            'guard_name' => 'web',
            'is_active' => true,
            'is_system' => false,
        ]);
        $role->syncPermissions($permissions);
        setPermissionsTeamId(null);

        return $role;
    }

    private function assignRole(User $user, Role $role, int $teamId): void
    {
        setPermissionsTeamId($teamId);
        $user->assignRole($role);
        setPermissionsTeamId(null);
    }

    private function createInstitution(string $name): Institution
    {
        return Institution::query()->create([
            'name' => $name,
            'institution_code' => strtoupper(str_replace(' ', '-', $name)),
            'type' => 'school',
            'status' => 'active',
        ]);
    }
}
