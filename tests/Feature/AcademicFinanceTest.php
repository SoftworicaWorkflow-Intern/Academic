<?php

namespace Tests\Feature;

use App\Models\AcademicSession;
use App\Models\AttendanceRecord;
use App\Models\ClassSubject;
use App\Models\Examination;
use App\Models\ExpenseCategory;
use App\Models\Institution;
use App\Models\Invoice;
use App\Models\JournalEntry;
use App\Models\LedgerAccount;
use App\Models\Mark;
use App\Models\Payment;
use App\Models\SchoolClass;
use App\Models\Section;
use App\Models\Student;
use App\Models\Subject;
use App\Models\Teacher;
use App\Models\User;
use App\Services\MarkCalculator;
use App\Services\ProvisionInstitutionRoles;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class AcademicFinanceTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);
        $this->withHeader('Origin', (string) config('app.url'));
    }

    public function test_mark_totals_percentage_and_grade(): void
    {
        $result = app(MarkCalculator::class)->score([
            'theory_marks' => 70,
            'practical_marks' => 20,
            'full_marks' => 80,
            'pass_marks' => 32,
            'practical_full_marks' => 20,
            'practical_pass_marks' => 8,
        ]);

        $this->assertSame(90, $result['total']);
        $this->assertSame(90.0, $result['percentage']);
        $this->assertSame('A+', $result['grade']);
        $this->assertTrue($result['passed']);
    }

    public function test_valid_payload_creates_grading_scale_and_returns_201(): void
    {
        $campus = $this->campus('institution-admin');
        Sanctum::actingAs($campus['user']);

        $response = $this->postJson('/api/institution/grading-scales', [
            'name' => 'Standard Scale',
            'is_default' => true,
            'rules' => [
                [
                    'grade' => 'A',
                    'min_percent' => 80,
                    'max_percent' => 100,
                    'grade_point' => 4,
                    'remarks' => 'Excellent',
                ],
            ],
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.name', 'Standard Scale')
            ->assertJsonPath('data.is_default', true)
            ->assertJsonPath('data.rules.0.grade', 'A');

        $this->assertDatabaseHas('grading_scales', [
            'institution_id' => $campus['institution']->id,
            'name' => 'Standard Scale',
            'is_default' => true,
        ]);
    }

    public function test_accountant_is_redirected_to_the_finance_dashboard(): void
    {
        $campus = $this->campus('accountant');

        $this->postJson('/api/login', [
            'login' => $campus['user']->email,
            'password' => 'password',
        ])->assertOk()->assertJsonPath('user.redirect_to', '/accountant/dashboard');
    }

    public function test_expense_stays_inside_the_institution_until_it_is_approved_and_paid(): void
    {
        $first = $this->campus('institution-admin');
        $second = $this->campus('institution-admin');
        Sanctum::actingAs($first['user']);

        $this->getJson('/api/institution/expenses/categories')->assertOk();
        $category = ExpenseCategory::query()->firstOrFail();

        $created = $this->postJson('/api/institution/expenses', [
            'title' => 'Electricity bill',
            'expense_category_id' => $category->id,
            'amount' => 1500,
            'spent_on' => now()->toDateString(),
            'payment_method' => 'bank',
            'vendor' => 'Nepal Electricity',
        ])->assertCreated()->json('data');

        $this->assertSame('pending', $created['status']);
        $this->assertSame(0, JournalEntry::query()->where('reference', $created['number'])->count());

        Sanctum::actingAs($second['user']);
        $this->getJson('/api/institution/expenses/'.$created['id'])->assertNotFound();

        Sanctum::actingAs($first['user']);
        $this->postJson('/api/institution/expenses/'.$created['id'].'/pay')->assertStatus(422);
        $this->postJson('/api/institution/expenses/'.$created['id'].'/approve')->assertOk();
        $this->postJson('/api/institution/expenses/'.$created['id'].'/pay')->assertOk()
            ->assertJsonPath('data.status', 'paid');

        $this->assertSame(1, JournalEntry::query()->where('reference', $created['number'])->count());
    }

    public function test_refund_reverses_a_posted_receipt_and_marks_stay_inside_the_institution(): void
    {
        $first = $this->campus('institution-admin');
        $second = $this->campus('institution-admin');
        Sanctum::actingAs($first['user']);

        $class = SchoolClass::query()->create(['institution_id' => $first['institution']->id, 'name' => 'Grade 8', 'code' => 'G8']);
        $section = Section::query()->create(['institution_id' => $first['institution']->id, 'school_class_id' => $class->id, 'name' => 'A', 'capacity' => 1]);
        $otherClass = SchoolClass::query()->create(['institution_id' => $first['institution']->id, 'name' => 'Grade 9']);
        $student = Student::query()->create([
            'institution_id' => $first['institution']->id,
            'school_class_id' => $class->id,
            'admission_number' => 'A-9',
            'first_name' => 'Nima',
            'last_name' => 'Gurung',
            'status' => 'active',
        ]);

        $this->patchJson('/api/institution/students/'.$student->id.'/enrollment', [
            'school_class_id' => $otherClass->id,
            'section_id' => $section->id,
        ])->assertUnprocessable();

        $this->postJson('/api/institution/invoices', [
            'student_id' => $student->id,
            'amount' => 1000,
            'issued_on' => '2026-05-01',
            'due_on' => '2026-05-10',
        ])->assertCreated();

        $invoice = Invoice::query()->firstOrFail();
        $this->postJson('/api/institution/invoices/'.$invoice->id.'/payments', [
            'amount' => 1000,
            'paid_on' => '2026-05-02',
            'method' => 'cash',
        ])->assertCreated();

        $payment = Payment::query()->firstOrFail();
        $this->postJson('/api/institution/payments/'.$payment->id.'/reverse', [
            'reason' => 'Duplicate receipt',
        ])->assertOk();

        $this->assertSame('reversed', $payment->fresh()->status);
        $this->assertSame(0, $invoice->fresh()->paid_amount);

        $subject = Subject::query()->create([
            'institution_id' => $first['institution']->id,
            'name' => 'Science',
            'code' => 'SCI',
        ]);
        ClassSubject::query()->create([
            'institution_id' => $first['institution']->id,
            'school_class_id' => $class->id,
            'subject_id' => $subject->id,
            'full_marks' => 100,
            'pass_marks' => 40,
            'practical_full_marks' => 0,
            'practical_pass_marks' => 0,
        ]);
        $exam = Examination::query()->create([
            'institution_id' => $first['institution']->id,
            'school_class_id' => $class->id,
            'name' => 'Terminal',
            'exam_type' => 'terminal',
        ]);
        $student->update(['school_class_id' => $class->id]);

        $this->postJson('/api/institution/examinations/'.$exam->id.'/marks', [
            'student_id' => $student->id,
            'subject_id' => $subject->id,
            'theory_marks' => 80,
            'practical_marks' => 0,
        ])->assertOk()->assertJsonPath('data.result.grade', 'A');

        Sanctum::actingAs($second['user']);
        $this->getJson('/api/institution/examinations/'.$exam->id.'/results')->assertNotFound();
    }

    public function test_cashier_cannot_reverse_a_payment(): void
    {
        $cashier = $this->campus('cashier');
        Sanctum::actingAs($cashier['user']);

        $this->postJson('/api/institution/payments/1/reverse', ['reason' => 'No'])->assertForbidden();
    }

    public function test_bulk_teacher_attendance_rejects_teachers_from_another_institution(): void
    {
        $campus = $this->campus('institution-admin');
        $otherCampus = $this->campus('institution-admin');
        $teacher = Teacher::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'employee_code' => 'OTHER-001',
            'first_name' => 'Ravi',
            'last_name' => 'Shah',
            'status' => 'active',
        ]);
        Sanctum::actingAs($campus['user']);

        $this->postJson('/api/institution/teacher-attendance/bulk', [
            'attended_on' => now()->toDateString(),
            'records' => [
                ['teacher_id' => $teacher->id, 'status' => 'present'],
            ],
        ])->assertUnprocessable()->assertJsonValidationErrors(['records']);

        $this->assertDatabaseMissing('teacher_attendance_records', [
            'institution_id' => $campus['institution']->id,
            'teacher_id' => $teacher->id,
        ]);
    }

    public function test_school_admin_can_create_teacher_without_an_employee_code(): void
    {
        $campus = $this->campus('institution-admin');
        Sanctum::actingAs($campus['user']);

        $response = $this->postJson('/api/institution/teachers', [
            'first_name' => 'Asha',
            'last_name' => 'Rai',
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.first_name', 'Asha');

        $employeeCode = $response->json('data.employee_code');
        $this->assertNotEmpty($employeeCode);
        $this->assertDatabaseHas('teachers', [
            'institution_id' => $campus['institution']->id,
            'employee_code' => $employeeCode,
            'first_name' => 'Asha',
            'last_name' => 'Rai',
        ]);
    }

    public function test_attendance_summary_shows_status_counts_for_each_class_on_the_selected_date(): void
    {
        $campus = $this->campus('institution-admin');
        $firstClass = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 8',
        ]);
        $secondClass = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 9',
        ]);
        $presentStudent = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $firstClass->id,
            'admission_number' => 'A-001',
            'first_name' => 'Asha',
            'last_name' => 'Rai',
        ]);
        $absentStudent = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $firstClass->id,
            'admission_number' => 'A-002',
            'first_name' => 'Hari',
            'last_name' => 'Shah',
        ]);
        $lateStudent = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $firstClass->id,
            'admission_number' => 'A-003',
            'first_name' => 'Mina',
            'last_name' => 'Gurung',
        ]);
        $unmarkedStudent = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $secondClass->id,
            'admission_number' => 'B-001',
            'first_name' => 'Nima',
            'last_name' => 'Karki',
        ]);
        $otherCampus = $this->campus('institution-admin');
        $otherClass = SchoolClass::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'name' => 'Grade 8',
        ]);
        $otherStudent = Student::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'school_class_id' => $otherClass->id,
            'admission_number' => 'A-001',
            'first_name' => 'Other',
            'last_name' => 'Student',
        ]);
        Sanctum::actingAs($otherCampus['user']);

        $this->postJson('/api/institution/attendance', [
            'student_id' => $otherStudent->id,
            'attended_on' => '2026-12-09',
            'status' => 'present',
        ])->assertOk();

        Sanctum::actingAs($campus['user']);

        foreach ([
            [$presentStudent, 'present', '2026-12-09'],
            [$absentStudent, 'absent', '2026-12-09'],
            [$lateStudent, 'late', '2026-12-09'],
            [$unmarkedStudent, 'present', '2026-12-08'],
        ] as [$student, $status, $date]) {
            $this->postJson('/api/institution/attendance', [
                'student_id' => $student->id,
                'attended_on' => $date,
                'status' => $status,
            ])->assertOk();
        }

        $response = $this->getJson('/api/institution/attendance?date=2026-12-09');

        $response->assertOk()
            ->assertJsonPath('class_summaries.0.name', 'Grade 8')
            ->assertJsonPath('class_summaries.0.students_total', 3)
            ->assertJsonPath('class_summaries.0.marked_total', 3)
            ->assertJsonPath('class_summaries.0.present', 1)
            ->assertJsonPath('class_summaries.0.absent', 1)
            ->assertJsonPath('class_summaries.0.late', 1)
            ->assertJsonPath('class_summaries.0.unmarked', 0)
            ->assertJsonPath('class_summaries.1.name', 'Grade 9')
            ->assertJsonPath('class_summaries.1.students_total', 1)
            ->assertJsonPath('class_summaries.1.marked_total', 0)
            ->assertJsonPath('class_summaries.1.unmarked', 1);
    }

    public function test_attendance_report_filters_records_and_summary_by_class_and_section(): void
    {
        $campus = $this->campus('institution-admin');
        $class = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 8',
        ]);
        $firstSection = Section::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'name' => 'Section A',
        ]);
        $secondSection = Section::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'name' => 'Section B',
        ]);
        $otherClassInCampus = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 9',
        ]);
        $otherClassSection = Section::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $otherClassInCampus->id,
            'name' => 'Section A',
        ]);
        $firstStudent = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'section_id' => $firstSection->id,
            'admission_number' => 'A-001',
            'first_name' => 'Asha',
            'last_name' => 'Rai',
            'status' => 'active',
        ]);
        $secondStudent = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'section_id' => $secondSection->id,
            'admission_number' => 'B-001',
            'first_name' => 'Hari',
            'last_name' => 'Shah',
            'status' => 'active',
        ]);
        $otherClassStudent = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $otherClassInCampus->id,
            'section_id' => $otherClassSection->id,
            'admission_number' => 'C-001',
            'first_name' => 'Mina',
            'last_name' => 'Gurung',
            'status' => 'active',
        ]);
        $otherCampus = $this->campus('institution-admin');
        $otherClass = SchoolClass::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'name' => 'Other campus class',
        ]);
        $otherSection = Section::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'school_class_id' => $otherClass->id,
            'name' => 'Other campus section',
        ]);
        Sanctum::actingAs($campus['user']);

        foreach ([$firstStudent, $secondStudent, $otherClassStudent] as $student) {
            $this->postJson('/api/institution/attendance', [
                'student_id' => $student->id,
                'attended_on' => '2026-12-09',
                'status' => 'present',
            ])->assertOk();
        }

        $response = $this->getJson('/api/institution/attendance?date=2026-12-09&school_class_id='.$class->id.'&section_id='.$firstSection->id);

        $response->assertOk()
            ->assertJsonPath('data.0.student.first_name', 'Asha')
            ->assertJsonPath('data.0.student.section.name', 'Section A')
            ->assertJsonPath('class_summaries.0.students_total', 1)
            ->assertJsonPath('class_summaries.0.marked_total', 1)
            ->assertJsonPath('class_summaries.0.present', 1)
            ->assertJsonPath('class_summaries.0.unmarked', 0)
            ->assertJsonPath('class_options.0.id', $class->id)
            ->assertJsonPath('class_options.0.sections.0.name', 'Section A');
        $this->assertSame(
            [$class->id, $otherClassInCampus->id],
            array_column($response->json('class_options'), 'id'),
        );

        $this->getJson('/api/institution/attendance?date=2026-12-09&school_class_id='.$class->id)
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonCount(1, 'class_summaries')
            ->assertJsonPath('class_summaries.0.name', 'Grade 8');

        $this->getJson('/api/institution/attendance?school_class_id='.$otherClass->id)
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['school_class_id']);

        $this->getJson('/api/institution/attendance?school_class_id='.$class->id.'&section_id='.$secondSection->id)
            ->assertOk()
            ->assertJsonPath('data.0.student.first_name', 'Hari')
            ->assertJsonPath('class_summaries.0.students_total', 1);

        $this->getJson('/api/institution/attendance?school_class_id='.$class->id.'&section_id='.$otherSection->id)
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['section_id']);
    }

    public function test_school_admin_can_mark_attendance_for_a_class_section_in_one_request(): void
    {
        $campus = $this->campus('institution-admin');
        $class = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 8',
        ]);
        $section = Section::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'name' => 'Section A',
        ]);
        $otherSection = Section::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'name' => 'Section B',
        ]);
        $firstStudent = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'section_id' => $section->id,
            'admission_number' => 'A-001',
            'first_name' => 'Asha',
            'last_name' => 'Rai',
            'status' => 'active',
        ]);
        $secondStudent = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'section_id' => $section->id,
            'admission_number' => 'A-002',
            'first_name' => 'Hari',
            'last_name' => 'Shah',
            'status' => 'active',
        ]);
        $otherSectionStudent = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'section_id' => $otherSection->id,
            'admission_number' => 'B-001',
            'first_name' => 'Mina',
            'last_name' => 'Gurung',
            'status' => 'active',
        ]);
        $otherCampus = $this->campus('institution-admin');
        $otherStudent = Student::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'admission_number' => 'X-001',
            'first_name' => 'Other',
            'last_name' => 'Student',
            'status' => 'active',
        ]);
        Sanctum::actingAs($campus['user']);

        $this->postJson('/api/institution/attendance', [
            'student_id' => $firstStudent->id,
            'attended_on' => '2026-12-09',
            'status' => 'absent',
        ])->assertOk();

        $this->getJson('/api/institution/attendance?date=2026-12-09&school_class_id='.$class->id.'&section_id='.$section->id)
            ->assertOk()
            ->assertJsonCount(2, 'roster')
            ->assertJsonPath('roster.0.attendance_status', 'absent')
            ->assertJsonPath('roster.1.attendance_status', null);

        $this->postJson('/api/institution/attendance/bulk', [
            'school_class_id' => $class->id,
            'section_id' => $section->id,
            'attended_on' => '2026-12-09',
            'records' => [
                ['student_id' => $firstStudent->id, 'status' => 'present'],
                ['student_id' => $secondStudent->id, 'status' => 'late'],
            ],
        ])->assertOk()->assertJsonPath('data.saved_count', 2);

        $this->assertDatabaseHas('attendance_records', [
            'institution_id' => $campus['institution']->id,
            'student_id' => $firstStudent->id,
            'attended_on' => '2026-12-09',
            'status' => 'present',
        ]);
        $this->assertDatabaseHas('attendance_records', [
            'institution_id' => $campus['institution']->id,
            'student_id' => $secondStudent->id,
            'attended_on' => '2026-12-09',
            'status' => 'late',
        ]);

        $this->postJson('/api/institution/attendance/bulk', [
            'school_class_id' => $class->id,
            'section_id' => $section->id,
            'attended_on' => '2026-12-09',
            'records' => [
                ['student_id' => $otherSectionStudent->id, 'status' => 'present'],
            ],
        ])->assertUnprocessable()->assertJsonValidationErrors(['records.0.student_id']);

        $this->postJson('/api/institution/attendance/bulk', [
            'school_class_id' => $class->id,
            'section_id' => $section->id,
            'attended_on' => '2026-12-09',
            'records' => [
                ['student_id' => $otherStudent->id, 'status' => 'present'],
            ],
        ])->assertUnprocessable()->assertJsonValidationErrors(['records.0.student_id']);

        $this->assertDatabaseMissing('attendance_records', [
            'institution_id' => $campus['institution']->id,
            'student_id' => $otherSectionStudent->id,
            'attended_on' => '2026-12-09',
        ]);
    }

    public function test_principal_can_view_four_assigned_modules_but_cannot_change_records(): void
    {
        $campus = $this->campus('principal');
        $class = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 8',
        ]);
        $section = Section::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'name' => 'A',
        ]);
        $student = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'section_id' => $section->id,
            'admission_number' => 'P-001',
            'first_name' => 'Asha',
            'last_name' => 'Rai',
            'status' => 'active',
        ]);
        $subject = Subject::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Science',
            'code' => 'SCI',
        ]);
        ClassSubject::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'subject_id' => $subject->id,
            'full_marks' => 100,
            'pass_marks' => 40,
            'practical_full_marks' => 0,
            'practical_pass_marks' => 0,
        ]);
        $exam = Examination::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'name' => 'First Terminal',
            'exam_type' => 'First Terminal',
        ]);
        Mark::query()->create([
            'institution_id' => $campus['institution']->id,
            'examination_id' => $exam->id,
            'student_id' => $student->id,
            'subject_id' => $subject->id,
            'theory_marks' => 80,
            'practical_marks' => 0,
            'workflow_status' => 'published',
        ]);
        Sanctum::actingAs($campus['user']);

        $this->getJson('/api/institution/students')->assertOk();
        $this->getJson('/api/institution/students/'.$student->id)->assertOk();
        $this->getJson('/api/institution/teachers')->assertOk();
        $this->getJson('/api/institution/attendance')->assertOk();
        $this->getJson('/api/institution/classes')->assertOk();
        $this->getJson('/api/institution/examinations/'.$exam->id.'/results')
            ->assertOk()
            ->assertJsonPath('data.students.0.subjects.0.result.grade', 'A');
        $this->getJson('/api/institution/reports/students')->assertOk();
        $this->postJson('/api/institution/students', [
            'admission_number' => 'P-002',
            'first_name' => 'Mina',
            'last_name' => 'Shah',
        ])->assertForbidden();
        $this->postJson('/api/institution/examinations/'.$exam->id.'/marks', [
            'subject_id' => $subject->id,
            'marks' => [],
        ])->assertForbidden();
        $this->postJson('/api/institution/attendance', [
            'student_id' => $student->id,
            'attended_on' => now()->toDateString(),
            'status' => 'present',
        ])->assertForbidden();
        $this->postJson('/api/institution/attendance/bulk', [])->assertForbidden();
        $this->postJson('/api/institution/teachers', [
            'employee_code' => 'T-001',
            'first_name' => 'Hari',
            'last_name' => 'Gurung',
        ])->assertForbidden();
        $this->getJson('/api/institution/financial-reports')->assertForbidden();
        $this->getJson('/api/institution/logo/metadata')->assertForbidden();
        $this->postJson('/api/institution/logo', [])->assertForbidden();
        $this->deleteJson('/api/institution/logo')->assertForbidden();
    }

    public function test_principal_role_has_only_view_permissions_for_the_four_allowed_modules(): void
    {
        $campus = $this->campus('principal');
        setPermissionsTeamId($campus['institution']->id);
        $permissions = $campus['user']->getAllPermissions()->pluck('name')->sort()->values()->all();
        setPermissionsTeamId(null);

        $this->assertSame([
            'attendance.view',
            'institution.access',
            'marks.view',
            'reports.view',
            'students.view',
            'teachers.view',
        ], $permissions);
    }

    public function test_accountant_student_report_filters_live_records_and_keeps_tenants_separate(): void
    {
        $campus = $this->campus('accountant');
        $otherCampus = $this->campus('accountant');
        $class = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 8',
        ]);
        $section = Section::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'name' => 'A',
        ]);
        $student = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'section_id' => $section->id,
            'admission_number' => 'R-001',
            'first_name' => 'Asha',
            'last_name' => 'Rai',
            'admission_date' => '2026-03-10',
            'status' => 'active',
        ]);
        Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'admission_number' => 'R-002',
            'first_name' => 'Mina',
            'last_name' => 'Shah',
            'admission_date' => '2025-03-10',
            'status' => 'active',
        ]);
        Student::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'admission_number' => 'R-003',
            'first_name' => 'Other',
            'last_name' => 'School',
            'admission_date' => '2026-03-10',
            'status' => 'active',
        ]);
        Sanctum::actingAs($campus['user']);

        $this->getJson('/api/institution/reports/students?school_class_id='.$class->id.'&section_id='.$section->id.'&from=2026-01-01&to=2026-12-31')
            ->assertOk()
            ->assertJsonPath('summary.total', 1)
            ->assertJsonPath('summary.status_counts.active', 1)
            ->assertJsonPath('data.0.admission_number', $student->admission_number);

        $this->getJson('/api/institution/reports/students/export?school_class_id='.$class->id.'&section_id='.$section->id.'&from=2026-01-01&to=2026-12-31')
            ->assertDownload('student-report.csv');
    }

    public function test_accountant_teacher_and_attendance_reports_return_filtered_summaries(): void
    {
        $campus = $this->campus('accountant');
        $otherCampus = $this->campus('accountant');
        $class = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 9',
        ]);
        $student = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'admission_number' => 'A-901',
            'first_name' => 'Nima',
            'last_name' => 'Gurung',
            'status' => 'active',
        ]);
        $otherStudent = Student::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'admission_number' => 'O-901',
            'first_name' => 'Other',
            'last_name' => 'Student',
            'status' => 'active',
        ]);
        AttendanceRecord::query()->create([
            'institution_id' => $campus['institution']->id,
            'student_id' => $student->id,
            'attended_on' => '2026-03-11',
            'status' => 'present',
        ]);
        AttendanceRecord::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'student_id' => $otherStudent->id,
            'attended_on' => '2026-03-11',
            'status' => 'absent',
        ]);
        Teacher::query()->create([
            'institution_id' => $campus['institution']->id,
            'employee_code' => 'T-901',
            'first_name' => 'Laxmi',
            'last_name' => 'Karki',
            'department' => 'Science',
            'status' => 'active',
        ]);
        Teacher::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'employee_code' => 'T-902',
            'first_name' => 'Other',
            'last_name' => 'Teacher',
            'status' => 'active',
        ]);
        Sanctum::actingAs($campus['user']);

        $this->getJson('/api/institution/reports/teachers?search=T-901&status=active')
            ->assertOk()
            ->assertJsonPath('summary.total', 1)
            ->assertJsonPath('data.0.employee_code', 'T-901');
        $this->getJson('/api/institution/reports/attendance?from=2026-03-11&to=2026-03-11&school_class_id='.$class->id)
            ->assertOk()
            ->assertJsonPath('summary.total', 1)
            ->assertJsonPath('summary.status_counts.present', 1)
            ->assertJsonPath('summary.attendance_rate', 100);
    }

    public function test_analytics_and_marks_reports_use_tenant_scoped_published_records_and_respect_finance_access(): void
    {
        $principalCampus = $this->campus('principal');
        $otherCampus = $this->campus('principal');
        $schoolClass = SchoolClass::query()->create([
            'institution_id' => $principalCampus['institution']->id,
            'name' => 'Grade 7',
        ]);
        $student = Student::query()->create([
            'institution_id' => $principalCampus['institution']->id,
            'school_class_id' => $schoolClass->id,
            'admission_number' => 'AN-701',
            'roll_number' => '7',
            'first_name' => 'Asha',
            'last_name' => 'Rai',
            'status' => 'active',
        ]);
        $subject = Subject::query()->create([
            'institution_id' => $principalCampus['institution']->id,
            'name' => 'Mathematics',
            'code' => 'MATH-701',
        ]);
        ClassSubject::query()->create([
            'institution_id' => $principalCampus['institution']->id,
            'school_class_id' => $schoolClass->id,
            'subject_id' => $subject->id,
            'full_marks' => 100,
            'pass_marks' => 40,
            'practical_full_marks' => 0,
            'practical_pass_marks' => 0,
        ]);
        $examination = Examination::query()->create([
            'institution_id' => $principalCampus['institution']->id,
            'school_class_id' => $schoolClass->id,
            'name' => 'First Terminal',
            'exam_type' => 'First Terminal',
            'starts_on' => '2026-03-10',
        ]);
        Mark::query()->create([
            'institution_id' => $principalCampus['institution']->id,
            'examination_id' => $examination->id,
            'student_id' => $student->id,
            'subject_id' => $subject->id,
            'theory_marks' => 80,
            'practical_marks' => 0,
            'workflow_status' => 'published',
        ]);
        $draftExamination = Examination::query()->create([
            'institution_id' => $principalCampus['institution']->id,
            'school_class_id' => $schoolClass->id,
            'name' => 'Second Terminal',
            'exam_type' => 'Second Terminal',
            'starts_on' => '2026-03-20',
        ]);
        Mark::query()->create([
            'institution_id' => $principalCampus['institution']->id,
            'examination_id' => $draftExamination->id,
            'student_id' => $student->id,
            'subject_id' => $subject->id,
            'theory_marks' => 10,
            'practical_marks' => 0,
            'workflow_status' => 'draft',
        ]);
        AttendanceRecord::query()->create([
            'institution_id' => $principalCampus['institution']->id,
            'student_id' => $student->id,
            'attended_on' => '2026-03-11',
            'status' => 'present',
        ]);
        $otherClass = SchoolClass::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'name' => 'Other Grade',
        ]);
        $otherStudent = Student::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'school_class_id' => $otherClass->id,
            'admission_number' => 'AN-OTHER',
            'first_name' => 'Other',
            'last_name' => 'Student',
            'status' => 'active',
        ]);
        $otherSubject = Subject::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'name' => 'Other subject',
            'code' => 'OTHER-701',
        ]);
        $otherExamination = Examination::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'school_class_id' => $otherClass->id,
            'name' => 'Other Terminal',
            'exam_type' => 'First Terminal',
            'starts_on' => '2026-03-10',
        ]);
        Mark::query()->create([
            'institution_id' => $otherCampus['institution']->id,
            'examination_id' => $otherExamination->id,
            'student_id' => $otherStudent->id,
            'subject_id' => $otherSubject->id,
            'theory_marks' => 99,
            'practical_marks' => 0,
            'workflow_status' => 'published',
        ]);

        Sanctum::actingAs($principalCampus['user']);
        $analytics = $this->getJson('/api/institution/reports/analytics?from=2026-03-01&to=2026-03-31')
            ->assertOk()
            ->assertJsonPath('data.currency', $principalCampus['institution']->currency ?? 'NPR')
            ->assertJsonPath('data.metrics.total_students', 1)
            ->assertJsonPath('data.metrics.average_attendance', 100)
            ->assertJsonPath('data.metrics.examination_performance', 80)
            ->assertJsonPath('data.charts.student_distribution_by_class.0.label', 'Grade 7')
            ->assertJsonPath('data.charts.examination_performance_by_terminal.0.pass_rate', 100);
        $this->assertArrayNotHasKey('fee_collection_total', $analytics->json('data.metrics'));
        $this->assertArrayNotHasKey('monthly_fee_collection_trends', $analytics->json('data.charts'));

        $this->getJson('/api/institution/reports/marks?from=2026-03-01&to=2026-03-31&school_class_id='.$schoolClass->id)
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.student.name', 'Asha Rai')
            ->assertJsonPath('data.0.subject.name', 'Mathematics')
            ->assertJsonPath('data.0.obtained_marks', 80)
            ->assertJsonPath('data.0.grade', 'A');
        $this->get('/api/institution/reports/marks/export?examination_id='.$examination->id)
            ->assertOk()
            ->assertDownload('marks-examination-report.csv');

        $accountantCampus = $this->campus('accountant');
        Sanctum::actingAs($accountantCampus['user']);
        $this->getJson('/api/institution/reports/analytics')
            ->assertOk()
            ->assertJsonPath('data.metrics.fee_collection_total', 0)
            ->assertJsonPath('data.metrics.outstanding_fees', 0)
            ->assertJsonStructure(['data' => ['charts' => ['monthly_fee_collection_trends', 'income_vs_expenses']]]);
    }

    public function test_accountant_can_manage_logo_but_cannot_read_or_edit_school_profile(): void
    {
        $campus = $this->campus('accountant');
        Sanctum::actingAs($campus['user']);

        $this->getJson('/api/institution/profile')->assertForbidden();
        $this->patchJson('/api/institution/profile', ['name' => 'Unauthorized change'])->assertForbidden();
        $this->postJson('/api/institution/logo', [])->assertUnprocessable()
            ->assertJsonValidationErrors(['logo']);
    }

    public function test_principal_cannot_update_school_profile(): void
    {
        $campus = $this->campus('principal');
        Sanctum::actingAs($campus['user']);

        $this->patchJson('/api/institution/profile', ['name' => 'Changed School'])->assertForbidden();

        $this->assertSame($campus['institution']->name, $campus['institution']->fresh()->name);
    }

    public function test_school_admin_can_update_its_institution_profile(): void
    {
        $campus = $this->campus('institution-admin');
        Sanctum::actingAs($campus['user']);

        $this->patchJson('/api/institution/profile', [
            'name' => 'Updated School',
            'city' => 'Pokhara',
        ])->assertOk()
            ->assertJsonPath('data.name', 'Updated School')
            ->assertJsonPath('data.city', 'Pokhara');

        $this->assertDatabaseHas('institutions', [
            'id' => $campus['institution']->id,
            'name' => 'Updated School',
            'city' => 'Pokhara',
        ]);
    }

    public function test_school_admin_can_create_a_user_and_change_its_role(): void
    {
        $campus = $this->campus('institution-admin');
        Sanctum::actingAs($campus['user']);

        $user = $this->postJson('/api/institution/users', [
            'name' => 'New Accountant',
            'email' => 'new.accountant@example.test',
            'password' => 'strong-password',
            'role' => 'accountant',
        ])->assertCreated()
            ->assertJsonPath('data.role', 'accountant')
            ->json('data');

        $this->assertDatabaseHas('users', [
            'id' => $user['id'],
            'institution_id' => $campus['institution']->id,
            'email' => 'new.accountant@example.test',
        ]);

        $this->patchJson('/api/institution/users/'.$user['id'], [
            'name' => 'New Accountant',
            'email' => 'new.accountant@example.test',
            'username' => $user['username'],
            'phone' => null,
            'role' => 'principal',
        ])->assertOk()->assertJsonPath('data.role', 'principal');

        $this->getJson('/api/institution/users')
            ->assertOk()
            ->assertJsonFragment(['email' => 'new.accountant@example.test', 'role' => 'principal']);
    }

    public function test_school_admin_can_change_user_status_and_reset_its_password(): void
    {
        $campus = $this->campus('institution-admin');
        $user = User::factory()->create([
            'institution_id' => $campus['institution']->id,
            'is_active' => true,
        ]);
        setPermissionsTeamId($campus['institution']->id);
        $user->assignRole('accountant');
        setPermissionsTeamId(null);
        Sanctum::actingAs($campus['user']);

        $this->patchJson('/api/institution/users/'.$user->id.'/status', ['is_active' => false])
            ->assertOk()
            ->assertJsonPath('data.is_active', false);
        $this->postJson('/api/institution/users/'.$user->id.'/password', [
            'password' => 'replacement-password',
            'password_confirmation' => 'replacement-password',
        ])->assertOk();

        $this->assertDatabaseHas('users', ['id' => $user->id, 'is_active' => false]);
        $this->assertTrue(Hash::check('replacement-password', $user->fresh()->password));
    }

    public function test_school_admin_cannot_manage_users_from_another_institution(): void
    {
        $campus = $this->campus('institution-admin');
        $otherCampus = $this->campus('accountant');
        Sanctum::actingAs($campus['user']);
        $target = $otherCampus['user'];

        $this->getJson('/api/institution/users')
            ->assertOk()
            ->assertJsonMissing(['email' => $target->email]);
        $this->patchJson('/api/institution/users/'.$target->id, [
            'name' => 'Changed Name',
            'email' => $target->email,
            'username' => $target->username,
            'phone' => $target->phone,
            'role' => 'principal',
        ])->assertNotFound();
        $this->patchJson('/api/institution/users/'.$target->id.'/status', ['is_active' => false])->assertNotFound();
        $this->postJson('/api/institution/users/'.$target->id.'/password', [
            'password' => 'replacement-password',
            'password_confirmation' => 'replacement-password',
        ])->assertNotFound();

        $this->assertDatabaseHas('users', [
            'id' => $target->id,
            'institution_id' => $otherCampus['institution']->id,
            'email' => $otherCampus['user']->email,
        ]);
    }

    public function test_school_admin_cannot_manage_an_institution_owner_account(): void
    {
        $campus = $this->campus('institution-admin');
        $owner = User::factory()->create(['institution_id' => $campus['institution']->id]);
        setPermissionsTeamId($campus['institution']->id);
        $owner->assignRole('institution-owner');
        setPermissionsTeamId(null);
        Sanctum::actingAs($campus['user']);

        $this->patchJson('/api/institution/users/'.$owner->id, [
            'name' => $owner->name,
            'email' => $owner->email,
            'username' => $owner->username,
            'phone' => $owner->phone,
            'role' => 'accountant',
        ])->assertForbidden();
        $this->patchJson('/api/institution/users/'.$owner->id.'/status', ['is_active' => false])->assertForbidden();
        $this->postJson('/api/institution/users/'.$owner->id.'/password', [
            'password' => 'replacement-password',
            'password_confirmation' => 'replacement-password',
        ])->assertForbidden();

        setPermissionsTeamId($campus['institution']->id);
        $this->assertTrue($owner->fresh()->hasRole('institution-owner'));
        setPermissionsTeamId(null);
        $this->assertTrue($owner->fresh()->is_active);
    }

    public function test_school_admin_cannot_deactivate_its_own_account(): void
    {
        $campus = $this->campus('institution-admin');
        Sanctum::actingAs($campus['user']);

        $this->patchJson('/api/institution/users/'.$campus['user']->id.'/status', ['is_active' => false])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('is_active');

        $this->assertTrue($campus['user']->fresh()->is_active);
    }

    public static function rolesWithoutInstitutionUserManagement(): array
    {
        return [
            'accountant' => ['accountant'],
            'principal' => ['principal'],
            'cashier' => ['cashier'],
            'teacher' => ['teacher'],
            'academic staff' => ['academic-staff'],
            'institution staff' => ['institution-staff'],
        ];
    }

    #[DataProvider('rolesWithoutInstitutionUserManagement')]
    public function test_user_management_returns_403_for_roles_without_admin_access(string $role): void
    {
        $campus = $this->campus($role);
        Sanctum::actingAs($campus['user']);

        $this->getJson('/api/institution/users')->assertForbidden();
    }

    public function test_user_management_returns_401_without_authentication(): void
    {
        $this->getJson('/api/institution/users')->assertUnauthorized();
    }

    public function test_principal_dashboard_does_not_expose_financial_records(): void
    {
        $campus = $this->campus('principal');
        $student = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'admission_number' => 'P-100',
            'first_name' => 'Asha',
            'last_name' => 'Rai',
            'status' => 'active',
        ]);
        Invoice::query()->create([
            'institution_id' => $campus['institution']->id,
            'student_id' => $student->id,
            'number' => 'INV-PRINCIPAL-1',
            'issued_on' => now()->toDateString(),
            'due_on' => now()->addDays(7)->toDateString(),
            'amount' => 5000,
            'paid_amount' => 0,
            'status' => 'open',
        ]);
        Sanctum::actingAs($campus['user']);

        $this->getJson('/api/institution/dashboard')->assertOk()
            ->assertJsonPath('data.invoices_total', 0)
            ->assertJsonPath('data.finance.outstanding', 0)
            ->assertJsonPath('data.recent.invoices', [])
            ->assertJsonPath('data.upcoming.overdue_fees', []);
    }

    public function test_bulk_marks_are_saved_for_a_custom_examination_terminal(): void
    {
        $campus = $this->campus('institution-admin');
        Sanctum::actingAs($campus['user']);
        $class = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 8',
        ]);
        $student = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'admission_number' => 'A-008',
            'first_name' => 'Nima',
            'last_name' => 'Gurung',
            'status' => 'active',
        ]);
        $subject = Subject::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Science',
            'code' => 'SCI',
        ]);
        ClassSubject::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $class->id,
            'subject_id' => $subject->id,
            'full_marks' => 100,
            'pass_marks' => 40,
            'practical_full_marks' => 0,
            'practical_pass_marks' => 0,
        ]);
        $exam = $this->postJson('/api/institution/examinations', [
            'name' => 'First Terminal',
            'exam_type' => 'First Terminal',
            'school_class_id' => $class->id,
            'status' => 'scheduled',
        ])->assertCreated()->json('data');

        $this->postJson('/api/institution/examinations/'.$exam['id'].'/marks', [
            'subject_id' => $subject->id,
            'marks' => [
                ['student_id' => $student->id, 'theory_marks' => 76, 'practical_marks' => 0],
            ],
        ])
            ->assertOk()
            ->assertJsonPath('data.marks.0.result.percentage', 76)
            ->assertJsonPath('data.marks.0.result.grade', 'B+')
            ->assertJsonPath('data.marks.0.result.passed', true);

        $this->assertDatabaseHas('marks', [
            'examination_id' => $exam['id'],
            'student_id' => $student->id,
            'subject_id' => $subject->id,
            'theory_marks' => 76,
            'workflow_status' => 'draft',
        ]);
    }

    public function test_examination_rejects_an_end_date_before_its_start_date_with_422(): void
    {
        $campus = $this->campus('institution-admin');
        Sanctum::actingAs($campus['user']);
        $class = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 8',
        ]);

        $response = $this->postJson('/api/institution/examinations', [
            'name' => 'Second Terminal Examination',
            'exam_type' => 'Second Terminal',
            'school_class_id' => $class->id,
            'starts_on' => '2026-04-10',
            'ends_on' => '2026-04-09',
        ]);

        $response->assertUnprocessable()
            ->assertInvalid(['ends_on' => 'The end date must be on or after the start date.']);
        $this->assertDatabaseCount('examinations', 0);
    }

    public function test_examination_rejects_result_publication_before_its_end_date_with_422(): void
    {
        $campus = $this->campus('institution-admin');
        Sanctum::actingAs($campus['user']);
        $class = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 8',
        ]);

        $response = $this->postJson('/api/institution/examinations', [
            'name' => 'Second Terminal Examination',
            'exam_type' => 'Second Terminal',
            'school_class_id' => $class->id,
            'starts_on' => '2026-04-01',
            'ends_on' => '2026-04-10',
            'result_publication_on' => '2026-04-09',
        ]);

        $response->assertUnprocessable()
            ->assertInvalid(['result_publication_on' => 'The result publication date must be on or after the examination end date.']);
        $this->assertDatabaseCount('examinations', 0);
    }

    public function test_examination_rejects_duplicate_class_terminal_and_session_but_allows_other_sessions(): void
    {
        $campus = $this->campus('institution-admin');
        Sanctum::actingAs($campus['user']);
        $class = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 8',
        ]);
        $firstSession = AcademicSession::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => '2026-2027',
            'starts_on' => '2026-04-01',
            'ends_on' => '2027-03-31',
        ]);
        $secondSession = AcademicSession::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => '2027-2028',
            'starts_on' => '2027-04-01',
            'ends_on' => '2028-03-31',
        ]);
        $payload = [
            'name' => 'Second Terminal Examination',
            'exam_type' => 'Second Terminal',
            'school_class_id' => $class->id,
            'academic_session_id' => $firstSession->id,
        ];
        $created = $this->postJson('/api/institution/examinations', $payload)
            ->assertCreated()
            ->json('data');

        $duplicateResponse = $this->postJson('/api/institution/examinations', [
            ...$payload,
            'name' => 'Second Terminal Examination - Duplicate',
        ]);
        $otherSessionResponse = $this->postJson('/api/institution/examinations', [
            ...$payload,
            'academic_session_id' => $secondSession->id,
        ]);
        $sameExamUpdateResponse = $this->patchJson('/api/institution/examinations/'.$created['id'], $payload);

        $duplicateResponse->assertUnprocessable()
            ->assertInvalid(['exam_type' => 'An examination already exists for this class, terminal, and academic session.']);
        $otherSessionResponse->assertCreated();
        $sameExamUpdateResponse->assertOk();
        $this->assertDatabaseCount('examinations', 2);
    }

    /**
     * @return array{user: User, institution: Institution}
     */
    private function campus(string $role): array
    {
        $institution = Institution::query()->create([
            'name' => $role.' campus '.fake()->unique()->numerify(),
            'institution_code' => strtoupper(fake()->unique()->bothify('??###')),
            'type' => 'school',
            'status' => 'active',
        ]);
        app(ProvisionInstitutionRoles::class)->handle($institution);

        foreach ([
            ['1000', 'Cash', 'asset'],
            ['1010', 'Bank', 'asset'],
            ['1100', 'Accounts receivable', 'asset'],
            ['4000', 'Fee income', 'income'],
            ['5000', 'Operating expense', 'expense'],
        ] as [$code, $name, $type]) {
            LedgerAccount::query()->create([
                'institution_id' => $institution->id,
                'code' => $code,
                'name' => $name,
                'type' => $type,
            ]);
        }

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
