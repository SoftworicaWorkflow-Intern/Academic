<?php

namespace Tests\Feature;

use App\Models\AcademicClass;
use App\Models\AcademicSession;
use App\Models\Institution;
use App\Models\Section;
use App\Models\Student;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AttendanceTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->seed(RolePermissionSeeder::class);
    }

    public function test_student_attendance_is_saved_for_the_authenticated_institution(): void
    {
        $institution = Institution::query()->create([
            'name' => 'North Campus',
            'institution_code' => 'NC-001',
            'type' => 'school',
            'status' => 'active',
        ]);
        $user = $this->createInstitutionAdmin($institution);
        $session = AcademicSession::query()->create([
            'institution_id' => $institution->id,
            'name' => '2026/2027',
            'start_date' => '2026-09-01',
            'end_date' => '2027-06-30',
            'is_current' => true,
            'status' => 'active',
        ]);
        $class = AcademicClass::query()->create([
            'institution_id' => $institution->id,
            'name' => 'Grade 10',
            'code' => 'G10',
        ]);
        $section = Section::query()->create([
            'institution_id' => $institution->id,
            'academic_class_id' => $class->id,
            'name' => 'A',
        ]);
        $student = Student::query()->create([
            'institution_id' => $institution->id,
            'academic_session_id' => $session->id,
            'academic_class_id' => $class->id,
            'section_id' => $section->id,
            'roll_number' => '1',
            'admission_number' => 'ADM-001',
            'full_name' => 'Test Student',
            'status' => 'active',
        ]);

        Sanctum::actingAs($user);
        $this->withHeader('Origin', (string) config('app.url'));

        $this->postJson('/api/institution/attendance/students', [
            'academic_session_id' => $session->id,
            'class_id' => $class->id,
            'section_id' => $section->id,
            'attendance_date' => '2026-11-26',
            'records' => [[
                'student_id' => $student->id,
                'status' => 'present',
                'remarks' => null,
            ]],
        ])->assertOk();

        $this->assertDatabaseHas('student_attendances', [
            'institution_id' => $institution->id,
            'student_id' => $student->id,
            'status' => 'present',
            'attendance_date' => '2026-11-26 00:00:00',
        ]);

        $this->getJson('/api/institution/attendance/students?'.http_build_query([
            'academic_session_id' => $session->id,
            'class_id' => $class->id,
            'section_id' => $section->id,
            'attendance_date' => '2026-11-26',
        ]))->assertOk()->assertJsonPath('summary.present', 1);
    }

    public function test_attendance_date_must_be_inside_academic_session(): void
    {
        $institution = Institution::query()->create([
            'name' => 'West Campus',
            'institution_code' => 'WC-001',
            'type' => 'school',
            'status' => 'active',
        ]);
        $user = $this->createInstitutionAdmin($institution);
        $session = AcademicSession::query()->create([
            'institution_id' => $institution->id,
            'name' => '2026/2027',
            'start_date' => '2026-09-01',
            'end_date' => '2027-06-30',
            'is_current' => true,
            'status' => 'active',
        ]);
        $class = AcademicClass::query()->create([
            'institution_id' => $institution->id,
            'name' => 'Grade 9',
        ]);
        $section = Section::query()->create([
            'institution_id' => $institution->id,
            'academic_class_id' => $class->id,
            'name' => 'B',
        ]);
        $student = Student::query()->create([
            'institution_id' => $institution->id,
            'academic_session_id' => $session->id,
            'academic_class_id' => $class->id,
            'section_id' => $section->id,
            'roll_number' => '2',
            'admission_number' => 'ADM-002',
            'full_name' => 'Another Student',
            'status' => 'active',
        ]);

        Sanctum::actingAs($user);

        $this->postJson('/api/institution/attendance/students', [
            'academic_session_id' => $session->id,
            'class_id' => $class->id,
            'section_id' => $section->id,
            'attendance_date' => '2028-01-01',
            'records' => [[
                'student_id' => $student->id,
                'status' => 'present',
            ]],
        ])->assertStatus(422);
    }

    private function createInstitutionAdmin(Institution $institution): User
    {
        $user = User::factory()->create([
            'institution_id' => $institution->id,
            'is_active' => true,
        ]);

        setPermissionsTeamId($institution->id);
        $role = Role::firstOrCreate([
            'name' => 'institution-admin',
            'guard_name' => 'web',
            'institution_id' => $institution->id,
        ]);
        $role->givePermissionTo('institution.access');
        $user->assignRole($role);
        setPermissionsTeamId(null);

        return $user;
    }
}
