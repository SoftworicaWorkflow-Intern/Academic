<?php

namespace Tests\Feature;

use App\Models\ClassSubject;
use App\Models\Institution;
use App\Models\SchoolClass;
use App\Models\Subject;
use App\Models\Teacher;
use App\Models\User;
use App\Services\ProvisionInstitutionRoles;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TeacherManagementTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);
        $this->withHeader('Origin', (string) config('app.url'));
    }

    public function test_admin_can_create_filter_view_update_and_delete_teachers(): void
    {
        $campus = $this->campus('institution-admin');
        Sanctum::actingAs($campus['user']);

        $created = $this->postJson('/api/institution/teachers', [
            'employee_code' => 'TCH-100',
            'first_name' => 'Sita',
            'last_name' => 'Shrestha',
            'gender' => 'female',
            'email' => 'sita@example.test',
            'phone' => '9800000001',
            'department' => 'Science',
            'qualification' => 'M.Sc.',
            'specialization' => 'Physics',
            'joining_date' => '2026-01-10',
            'employment_type' => 'full_time',
            'salary' => 45000,
            'status' => 'active',
            'assignments' => [],
        ])->assertCreated()->assertJsonPath('data.first_name', 'Sita');

        $teacherId = $created->json('data.id');
        $this->assertDatabaseHas('teachers', [
            'institution_id' => $campus['institution']->id,
            'employee_code' => 'TCH-100',
            'first_name' => 'Sita',
            'joining_date' => '2026-01-10 00:00:00',
        ]);

        $this->getJson('/api/institution/teachers?search=Sita&status=active&sort=name&direction=asc')
            ->assertOk()
            ->assertJsonPath('data.0.employee_code', 'TCH-100')
            ->assertJsonPath('summary.total', 1);

        $this->getJson('/api/institution/teachers/'.$teacherId)
            ->assertOk()
            ->assertJsonPath('data.email', 'sita@example.test');

        $this->postJson('/api/institution/teachers/'.$teacherId, [
            'first_name' => 'Sita',
            'last_name' => 'Adhikari',
            'phone' => '9800000099',
            'status' => 'inactive',
            'assignments' => [],
        ])->assertOk()->assertJsonPath('data.last_name', 'Adhikari');

        $this->deleteJson('/api/institution/teachers/'.$teacherId)->assertOk();
        $this->assertDatabaseMissing('teachers', ['id' => $teacherId]);
    }

    public function test_principal_has_view_access_but_cannot_create_teacher(): void
    {
        $campus = $this->campus('principal');
        Sanctum::actingAs($campus['user']);

        Teacher::query()->create([
            'institution_id' => $campus['institution']->id,
            'employee_code' => 'TCH-VIEW',
            'first_name' => 'Ram',
            'last_name' => 'Bhandari',
            'status' => 'active',
        ]);

        $this->getJson('/api/institution/teachers')
            ->assertOk()
            ->assertJsonCount(1, 'data');

        $this->postJson('/api/institution/teachers', [
            'first_name' => 'Denied',
            'last_name' => 'Teacher',
        ])->assertForbidden();
    }

    public function test_updating_teacher_without_assignment_data_preserves_existing_assignments(): void
    {
        $campus = $this->campus('institution-admin');
        Sanctum::actingAs($campus['user']);
        $teacher = Teacher::query()->create([
            'institution_id' => $campus['institution']->id,
            'employee_code' => 'TCH-ASSIGNED',
            'first_name' => 'Sita',
            'last_name' => 'Shrestha',
            'status' => 'active',
        ]);
        $schoolClass = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 5',
            'code' => 'G5',
        ]);
        $subject = Subject::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Science',
            'code' => 'SCI',
        ]);
        $assignment = ClassSubject::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $schoolClass->id,
            'subject_id' => $subject->id,
            'teacher_id' => $teacher->id,
            'full_marks' => 100,
            'pass_marks' => 40,
            'practical_full_marks' => 0,
            'practical_pass_marks' => 0,
        ]);

        $this->postJson('/api/institution/teachers/'.$teacher->id, [
            'first_name' => 'Sita',
            'last_name' => 'Adhikari',
            'status' => 'active',
        ])
            ->assertOk()
            ->assertJsonPath('data.last_name', 'Adhikari');

        $this->assertDatabaseHas('class_subjects', [
            'id' => $assignment->id,
            'teacher_id' => $teacher->id,
        ]);
    }

    public function test_teacher_records_do_not_leak_between_institutions(): void
    {
        $first = $this->campus('institution-admin');
        $second = $this->campus('institution-admin');

        Teacher::query()->create([
            'institution_id' => $first['institution']->id,
            'employee_code' => 'TCH-FIRST',
            'first_name' => 'First',
            'last_name' => 'Teacher',
            'status' => 'active',
        ]);

        Sanctum::actingAs($second['user']);
        $this->getJson('/api/institution/teachers')
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    /**
     * @return array{user: User, institution: Institution}
     */
    private function campus(string $role): array
    {
        $institution = Institution::query()->create([
            'name' => $role.' teacher campus '.fake()->unique()->numerify(),
            'institution_code' => strtoupper(fake()->unique()->bothify('??###')),
            'type' => 'school',
            'status' => 'active',
        ]);
        app(ProvisionInstitutionRoles::class)->handle($institution);

        $user = User::factory()->create([
            'institution_id' => $institution->id,
            'is_active' => true,
        ]);
        setPermissionsTeamId($institution->id);
        $user->assignRole($role);
        setPermissionsTeamId(null);

        return ['user' => $user, 'institution' => $institution];
    }
}
