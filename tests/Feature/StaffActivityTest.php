<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Institution;
use App\Models\Staff;
use App\Models\StaffActivitySession;
use App\Models\StaffDepartment;
use App\Models\User;
use App\Services\ProvisionInstitutionRoles;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StaffActivityTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);
        $this->withoutHeader('Origin');
    }

    public function test_school_admin_can_view_online_staff_and_filter_by_role_department_and_status(): void
    {
        $institution = $this->institution('North Campus', 'NC-001');
        $admin = $this->user($institution, 'Admin User', 'institution-admin', 'admin@north.test');
        $accountant = $this->user($institution, 'Asha Rai', 'accountant', 'asha@north.test');
        $department = $this->department($institution, 'Finance');
        $staff = $this->staff($institution, $department, $accountant);

        Sanctum::actingAs($accountant);
        $this->postJson('/api/institution/staff-activity/heartbeat', [
            'page' => '/accountant/dashboard',
        ])->assertOk();

        Sanctum::actingAs($admin);
        $response = $this->getJson('/api/institution/staff-activity?search=Asha&role=accountant&department_id='.$department->id.'&status=online');

        $response->assertOk()
            ->assertJsonPath('data.0.id', $accountant->id)
            ->assertJsonPath('data.0.name', 'Asha Rai')
            ->assertJsonPath('data.0.role', 'accountant')
            ->assertJsonPath('data.0.department.name', 'Finance')
            ->assertJsonPath('data.0.is_online', true)
            ->assertJsonPath('data.0.current_page', '/accountant/dashboard')
            ->assertJsonPath('summary.total_staff', 2)
            ->assertJsonPath('summary.online_staff', 1)
            ->assertJsonPath('summary.offline_staff', 1);

        $this->assertSame($staff->id, $response->json('data.0.staff.id'));
        $this->assertDatabaseHas('staff_activity_sessions', [
            'institution_id' => $institution->id,
            'user_id' => $accountant->id,
            'current_page' => '/accountant/dashboard',
        ]);

        $this->postJson('/api/institution/staff-activity/heartbeat', [
            'page' => 'https://outside.test/private',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['page']);
    }

    public function test_staff_activity_is_tenant_scoped_and_requires_the_monitoring_permission(): void
    {
        $firstInstitution = $this->institution('East Campus', 'EC-001');
        $secondInstitution = $this->institution('West Campus', 'WC-001');
        $firstAdmin = $this->user($firstInstitution, 'East Admin', 'institution-admin', 'east-admin@test.test');
        $secondAdmin = $this->user($secondInstitution, 'West Admin', 'institution-admin', 'west-admin@test.test');
        $accountant = $this->user($firstInstitution, 'East Accountant', 'accountant', 'east-accountant@test.test');

        Sanctum::actingAs($firstAdmin);
        $firstResponse = $this->getJson('/api/institution/staff-activity')
            ->assertOk()
            ->assertJsonPath('summary.total_staff', 2);
        $this->assertSame(
            [$firstAdmin->id, $accountant->id],
            collect($firstResponse->json('data'))->pluck('id')->sort()->values()->all(),
        );

        Sanctum::actingAs($accountant);
        $this->getJson('/api/institution/staff-activity')->assertForbidden();

        Sanctum::actingAs($secondAdmin);
        $secondResponse = $this->getJson('/api/institution/staff-activity')
            ->assertOk()
            ->assertJsonPath('summary.total_staff', 1);
        $this->assertSame([$secondAdmin->id], collect($secondResponse->json('data'))->pluck('id')->all());
        $this->getJson('/api/institution/staff-activity/'.$accountant->id.'/timeline')
            ->assertNotFound();
    }

    public function test_account_creation_links_a_staff_profile_and_logs_login_and_logout_without_secrets(): void
    {
        $institution = $this->institution('South Campus', 'SC-001');
        $admin = $this->user($institution, 'School Admin', 'institution-admin', 'admin@south.test');
        $department = $this->department($institution, 'Academic');
        $adminStaff = $this->staff($institution, $department, $admin, 'EMP-001');
        $teacherStaff = $this->staff($institution, $department, null, 'EMP-002');

        $this->withCredentials();
        $loginResponse = $this->withHeader('Origin', (string) config('app.url'))
            ->postJson('/api/login', [
                'login' => $admin->email,
                'password' => 'password',
            ]);
        $loginResponse->assertOk();
        $sessionCookie = $loginResponse->getCookie((string) config('session.cookie'), false);
        $this->assertNotNull($sessionCookie);
        $this->withUnencryptedCookie((string) config('session.cookie'), $sessionCookie->getValue());

        $this->getJson('/api/institution/users/staff-options')
            ->assertOk()
            ->assertJsonPath('data.1.id', $teacherStaff->id);

        $created = $this->postJson('/api/institution/users', [
            'name' => 'Teacher Account',
            'email' => 'teacher@south.test',
            'password' => 'temporary-secret',
            'role' => 'teacher',
            'staff_id' => $teacherStaff->id,
        ])->assertCreated();

        $teacherUserId = $created->json('data.id');
        $this->assertDatabaseHas('staff', [
            'id' => $teacherStaff->id,
            'user_id' => $teacherUserId,
        ]);
        $this->assertDatabaseHas('audit_logs', [
            'institution_id' => $institution->id,
            'user_id' => $admin->id,
            'department_id' => $department->id,
            'action' => 'auth.login',
        ]);

        $accountLog = AuditLog::query()
            ->where('user_id', $admin->id)
            ->where('action', 'account.created')
            ->latest('id')
            ->firstOrFail();
        $this->assertStringNotContainsString('temporary-secret', json_encode($accountLog->metadata));
        $this->assertArrayNotHasKey('password', $accountLog->metadata);
        $this->getJson('/api/institution/staff-activity/'.$admin->id.'/timeline')
            ->assertOk()
            ->assertJsonPath('data.1.action', 'auth.login')
            ->assertJsonPath('data.1.subject_id', $admin->id);

        $this->withHeader('Origin', (string) config('app.url'))
            ->postJson('/api/logout')
            ->assertOk();
        $this->assertDatabaseHas('audit_logs', [
            'institution_id' => $institution->id,
            'user_id' => $admin->id,
            'action' => 'auth.logout',
        ]);
        $this->assertNotNull(StaffActivitySession::query()
            ->where('user_id', $admin->id)
            ->value('logged_out_at'));
    }

    public function test_inactive_sessions_are_not_reported_online(): void
    {
        $institution = $this->institution('Central Campus', 'CC-001');
        $admin = $this->user($institution, 'School Admin', 'institution-admin', 'admin@central.test');
        $teacher = $this->user($institution, 'Teacher User', 'teacher', 'teacher@central.test');

        Sanctum::actingAs($teacher);
        $this->postJson('/api/institution/staff-activity/heartbeat', [
            'page' => '/teacher/dashboard',
        ])->assertOk();
        StaffActivitySession::query()->where('user_id', $teacher->id)->update([
            'last_seen_at' => now()->subMinutes(3),
        ]);

        Sanctum::actingAs($admin);
        $this->getJson('/api/institution/staff-activity?status=offline&search=Teacher')
            ->assertOk()
            ->assertJsonPath('data.0.id', $teacher->id)
            ->assertJsonPath('data.0.is_online', false)
            ->assertJsonPath('data.0.current_page', null)
            ->assertJsonPath('summary.online_staff', 0);
    }

    private function institution(string $name, string $code): Institution
    {
        $institution = Institution::query()->create([
            'name' => $name,
            'institution_code' => $code,
            'type' => 'school',
            'status' => 'active',
        ]);

        app(ProvisionInstitutionRoles::class)->handle($institution);

        return $institution;
    }

    private function user(Institution $institution, string $name, string $role, string $email): User
    {
        $user = User::factory()->create([
            'name' => $name,
            'email' => $email,
            'institution_id' => $institution->id,
            'is_active' => true,
        ]);
        $previousTeamId = getPermissionsTeamId();
        setPermissionsTeamId($institution->id);
        $user->assignRole($role);
        setPermissionsTeamId($previousTeamId);

        return $user;
    }

    private function department(Institution $institution, string $name): StaffDepartment
    {
        return StaffDepartment::query()->create([
            'institution_id' => $institution->id,
            'name' => $name,
        ]);
    }

    private function staff(Institution $institution, StaffDepartment $department, ?User $user, string $employeeId = 'EMP-001'): Staff
    {
        $name = explode(' ', $user?->name ?? 'Unlinked Staff', 2);

        return Staff::query()->create([
            'institution_id' => $institution->id,
            'user_id' => $user?->id,
            'employee_id' => $employeeId,
            'first_name' => $name[0],
            'last_name' => $name[1] ?? 'Staff',
            'email' => $user?->email,
            'department_id' => $department->id,
        ]);
    }
}
