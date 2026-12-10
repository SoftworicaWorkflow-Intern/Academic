<?php

namespace Tests\Feature;

use App\Mail\FeeReminder;
use App\Models\AcademicSession;
use App\Models\FeeCategory;
use App\Models\FeeStructure;
use App\Models\Institution;
use App\Models\Invoice;
use App\Models\LedgerAccount;
use App\Models\Payment;
use App\Models\SchoolClass;
use App\Models\Section;
use App\Models\Student;
use App\Models\User;
use App\Services\ProvisionInstitutionRoles;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class FinanceModulesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->withoutVite();
        $this->withHeader('Origin', (string) config('app.url'));
        $this->seed(RolePermissionSeeder::class);
    }

    public function test_invoice_totals_update_the_ledger_and_can_be_cancelled_before_collection(): void
    {
        $campus = $this->campus('Northstar');
        Sanctum::actingAs($campus['user']);
        $session = AcademicSession::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => '2026/2027',
            'code' => '2026-27',
            'starts_on' => '2026-04-01',
            'ends_on' => '2027-03-31',
            'status' => 'active',
            'is_current' => true,
        ]);
        $schoolClass = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 7',
            'code' => 'G7',
        ]);
        $category = FeeCategory::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Tuition',
            'code' => 'TUITION',
            'kind' => 'tuition',
            'billing_type' => 'recurring',
            'default_amount' => 1000,
            'is_active' => true,
        ]);
        $student = $this->student($campus['institution'], 'INV-001');

        $response = $this->postJson('/api/institution/invoices', [
            'student_id' => $student->id,
            'amount' => 1000,
            'discount_amount' => 150,
            'late_fee_amount' => 50,
            'fee_category_id' => $category->id,
            'school_class_id' => $schoolClass->id,
            'academic_session_id' => $session->id,
            'description' => 'Term tuition',
            'issued_on' => today()->toDateString(),
            'due_on' => today()->addDays(10)->toDateString(),
        ]);

        $response
            ->assertCreated()
            ->assertJsonPath('data.base_amount', 1000)
            ->assertJsonPath('data.discount_amount', 150)
            ->assertJsonPath('data.late_fee_amount', 50)
            ->assertJsonPath('data.amount', 900)
            ->assertJsonPath('data.school_class.id', $schoolClass->id)
            ->assertJsonPath('data.academic_session.id', $session->id)
            ->assertJsonPath('data.display_status', 'unpaid');
        $invoiceId = $response->json('data.id');

        $this->patchJson("/api/institution/invoices/{$invoiceId}", [
            'amount' => 1600,
            'discount_amount' => 200,
            'late_fee_amount' => 100,
            'issued_on' => today()->toDateString(),
            'due_on' => today()->addDays(12)->toDateString(),
        ])->assertOk()->assertJsonPath('data.amount', 1500);

        $this->assertDatabaseHas('invoices', [
            'id' => $invoiceId,
            'base_amount' => 1600,
            'discount_amount' => 200,
            'late_fee_amount' => 100,
            'amount' => 1500,
        ]);
        $this->assertDatabaseCount('journal_entries', 2);

        $this->postJson("/api/institution/invoices/{$invoiceId}/cancel", [
            'reason' => 'Invoice entered in error',
        ])->assertOk()->assertJsonPath('data.display_status', 'cancelled');

        $this->assertDatabaseHas('invoices', ['id' => $invoiceId, 'status' => 'cancelled']);
        $this->assertDatabaseCount('journal_entries', 3);
    }

    public function test_student_bill_options_match_student_assignments_and_include_pending_dues(): void
    {
        $campus = $this->campus('Northstar');
        Sanctum::actingAs($campus['user']);
        $session = AcademicSession::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => '2026/2027',
            'code' => '2026-27',
            'starts_on' => '2026-04-01',
            'ends_on' => '2027-03-31',
            'status' => 'active',
            'is_current' => true,
        ]);
        $studentClass = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 7',
            'code' => 'G7',
        ]);
        $otherClass = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 8',
            'code' => 'G8',
        ]);
        $studentSection = Section::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $studentClass->id,
            'name' => 'A',
        ]);
        $otherSection = Section::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $studentClass->id,
            'name' => 'B',
        ]);
        $student = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $studentClass->id,
            'section_id' => $studentSection->id,
            'academic_session_id' => $session->id,
            'admission_number' => 'BILL-001',
            'first_name' => 'Asha',
            'last_name' => 'Rai',
            'status' => 'active',
        ]);

        $applicableClassFee = $this->feeStructure($campus['institution'], 'Class tuition', 1200, $studentClass);
        $applicableSectionFee = $this->feeStructure($campus['institution'], 'Section library', 300, $studentClass, $studentSection, $session);
        $this->feeStructure($campus['institution'], 'Other section fee', 400, $studentClass, $otherSection, $session);
        $this->feeStructure($campus['institution'], 'Other class fee', 500, $otherClass, null, $session);
        $this->issueInvoice($student, 700);

        $options = $this->getJson("/api/institution/finance/students/{$student->id}/bill-options")
            ->assertOk()
            ->assertJsonPath('data.student.admission_number', 'BILL-001')
            ->assertJsonPath('data.pending_balance', 700);
        $returnedStructureIds = array_column($options->json('data.fee_structures'), 'id');
        sort($returnedStructureIds);
        $expectedStructureIds = [$applicableClassFee->id, $applicableSectionFee->id];
        sort($expectedStructureIds);

        $this->assertSame($expectedStructureIds, $returnedStructureIds);

        $otherCampus = $this->campus('Maple');
        $otherStudent = $this->student($otherCampus['institution'], 'MAP-001');
        $foreignFee = $this->feeStructure($otherCampus['institution'], 'Foreign fee', 900);
        $this->getJson("/api/institution/finance/students/{$otherStudent->id}/bill-options")
            ->assertNotFound();
        $this->postJson('/api/institution/student-bills', [
            'student_id' => $student->id,
            'fee_structure_ids' => [$foreignFee->id],
            'issued_on' => today()->toDateString(),
            'due_on' => today()->addDays(10)->toDateString(),
        ])->assertUnprocessable()->assertInvalid('fee_structure_ids.0');
        $this->assertDatabaseCount('invoices', 1);
    }

    public function test_student_search_matches_full_name_for_students_without_pending_invoices(): void
    {
        $campus = $this->campus('Northstar');
        Sanctum::actingAs($campus['user']);
        $student = $this->student($campus['institution'], 'FULL-001');
        $student->update([
            'first_name' => 'Asha',
            'last_name' => 'Rai',
        ]);

        $this->getJson('/api/institution/finance/students?'.http_build_query([
            'search' => 'Asha Rai',
            'include_all' => '1',
        ]))
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $student->id)
            ->assertJsonPath('data.0.name', 'Asha Rai');
    }

    public function test_generated_student_bill_uses_fee_structure_amounts_and_stays_editable_and_payable(): void
    {
        $campus = $this->campus('Evergreen');
        Sanctum::actingAs($campus['user']);
        $schoolClass = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 5',
            'code' => 'G5',
        ]);
        $session = AcademicSession::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => '2026/2027',
            'code' => '2026-27',
            'starts_on' => '2026-04-01',
            'ends_on' => '2027-03-31',
            'status' => 'active',
            'is_current' => true,
        ]);
        $student = Student::query()->create([
            'institution_id' => $campus['institution']->id,
            'school_class_id' => $schoolClass->id,
            'academic_session_id' => $session->id,
            'admission_number' => 'BILL-002',
            'first_name' => 'Nima',
            'last_name' => 'Gurung',
            'status' => 'active',
        ]);
        $tuition = $this->feeStructure($campus['institution'], 'Annual tuition', 1200, $schoolClass, null, $session);
        $library = $this->feeStructure($campus['institution'], 'Library', 300, $schoolClass, null, $session);
        $otherClass = SchoolClass::query()->create([
            'institution_id' => $campus['institution']->id,
            'name' => 'Grade 6',
            'code' => 'G6',
        ]);
        $inapplicableFee = $this->feeStructure($campus['institution'], 'Grade 6 fee', 500, $otherClass, null, $session);

        $this->postJson('/api/institution/student-bills', [
            'student_id' => $student->id,
            'fee_structure_ids' => [$tuition->id, $library->id],
            'amount' => 1,
            'issued_on' => today()->toDateString(),
            'due_on' => today()->addDays(10)->toDateString(),
        ])
            ->assertCreated()
            ->assertJsonPath('data.amount', 1500)
            ->assertJsonPath('data.items.0.description', 'Annual tuition')
            ->assertJsonPath('data.display_status', 'unpaid');
        $invoice = Invoice::query()->firstOrFail();

        $this->assertDatabaseHas('invoice_items', [
            'invoice_id' => $invoice->id,
            'fee_structure_id' => $tuition->id,
            'description' => 'Annual tuition',
            'amount' => 1200,
        ]);
        $this->assertDatabaseHas('journal_entries', ['reference' => $invoice->number]);
        $this->getJson('/api/institution/invoices')
            ->assertOk()
            ->assertJsonPath('data.0.items.0.description', 'Annual tuition');

        $this->postJson('/api/institution/student-bills', [
            'student_id' => $student->id,
            'fee_structure_ids' => [$inapplicableFee->id],
            'issued_on' => today()->toDateString(),
            'due_on' => today()->addDays(10)->toDateString(),
        ])->assertUnprocessable()->assertInvalid('fee_structure_ids');
        $this->assertDatabaseCount('invoices', 1);

        $this->patchJson("/api/institution/invoices/{$invoice->id}", [
            'amount' => 1900,
            'items' => [
                ['fee_structure_id' => $tuition->id, 'description' => 'Annual tuition', 'amount' => 1500],
                ['fee_structure_id' => $library->id, 'description' => 'Library', 'amount' => 400],
            ],
            'issued_on' => today()->toDateString(),
            'due_on' => today()->addDays(12)->toDateString(),
        ])->assertOk()->assertJsonPath('data.amount', 1900);

        $this->assertDatabaseHas('invoice_items', [
            'invoice_id' => $invoice->id,
            'fee_structure_id' => $tuition->id,
            'amount' => 1500,
        ]);

        $this->postJson("/api/institution/invoices/{$invoice->id}/payments", [
            'amount' => 400,
            'paid_on' => today()->toDateString(),
            'method' => 'cash',
        ])->assertCreated()
            ->assertJsonPath('data.invoice.display_status', 'partial')
            ->assertJsonPath('data.invoice.balance_due', 1500);
    }

    public function test_duplicate_collection_requests_do_not_post_a_second_payment(): void
    {
        $campus = $this->campus('Evergreen');
        Sanctum::actingAs($campus['user']);
        $student = $this->student($campus['institution'], 'PAY-001');
        $invoice = $this->issueInvoice($student, 1000);
        $payload = [
            'amount' => 400,
            'paid_on' => today()->toDateString(),
            'method' => 'bank',
            'transaction_id' => 'BANK-REF-001',
            'idempotency_key' => 'c5c6e227-75d2-4b3b-b971-953e39f109a4',
        ];

        $first = $this->postJson("/api/institution/invoices/{$invoice->id}/payments", $payload)->assertCreated();
        $repeat = $this->postJson("/api/institution/invoices/{$invoice->id}/payments", $payload)->assertCreated();

        $this->assertSame($first->json('data.id'), $repeat->json('data.id'));
        $this->assertDatabaseCount('payments', 1);
        $this->assertDatabaseCount('journal_entries', 2);

        $this->postJson("/api/institution/invoices/{$invoice->id}/payments", [
            ...$payload,
            'amount' => 100,
            'idempotency_key' => 'b5c6e227-75d2-4b3b-b971-953e39f109a4',
        ])->assertUnprocessable()->assertInvalid('transaction_id');

        $paymentId = $first->json('data.id');
        $this->postJson("/api/institution/payments/{$paymentId}/verify")
            ->assertOk()
            ->assertJsonPath('data.verified_by', $campus['user']->id);
        $this->postJson("/api/institution/payments/{$paymentId}/reverse", [
            'reason' => 'Duplicate bank entry',
        ])->assertOk()->assertJsonPath('data.status', 'reversed');

        $this->assertDatabaseHas('payments', ['id' => $paymentId, 'status' => 'reversed']);
        $this->assertDatabaseHas('invoices', ['id' => $invoice->id, 'paid_amount' => 0, 'status' => 'open']);
        $this->assertDatabaseCount('journal_entries', 3);
    }

    public function test_reports_and_exports_are_limited_to_the_active_institution(): void
    {
        $firstCampus = $this->campus('Cedar');
        $firstStudent = $this->student($firstCampus['institution'], 'CED-001');
        Sanctum::actingAs($firstCampus['user']);
        $firstInvoice = $this->issueInvoice($firstStudent, 1000);
        $firstPayment = $this->collect($firstInvoice, 400, 'CASH-001');
        fwrite(STDERR, json_encode($firstPayment->getAttributes()));

        $otherCampus = $this->campus('Maple');
        $otherStudent = $this->student($otherCampus['institution'], 'MAP-001');
        Sanctum::actingAs($otherCampus['user']);
        $otherInvoice = $this->issueInvoice($otherStudent, 2000);
        $this->collect($otherInvoice, 800, 'CASH-002');

        Sanctum::actingAs($firstCampus['user']);
        $this->getJson("/api/institution/invoices/{$otherInvoice->id}")->assertNotFound();

        $from = today()->toDateString();
        $reportResponse = $this->getJson("/api/institution/financial-reports?period=day&from={$from}&to={$from}");
        fwrite(STDERR, json_encode($reportResponse->json()));
        $reportResponse
            ->assertOk()
            ->assertJsonPath('data.summary.collection_total', 400)
            ->assertJsonPath('data.summary.paid_total', 400)
            ->assertJsonPath('data.summary.outstanding_total', 600);

        $this->get("/api/institution/financial-reports/export?report=payments&from={$from}&to={$from}")
            ->assertOk()
            ->assertDownload()
            ->assertStreamed();

        $this->assertSame($firstCampus['institution']->id, $firstPayment->institution_id);
        $this->assertSame(1, Payment::query()->where('institution_id', $firstCampus['institution']->id)->count());
    }

    public function test_outstanding_reminders_email_the_guardian_and_reject_missing_addresses(): void
    {
        $campus = $this->campus('Summit');
        Sanctum::actingAs($campus['user']);
        $student = $this->student($campus['institution'], 'SUM-001', 'guardian@example.test');
        $invoice = $this->issueInvoice($student, 1000);
        Mail::fake();

        $this->postJson("/api/institution/outstanding-fees/{$invoice->id}/reminders")
            ->assertOk()
            ->assertJsonPath('message', 'Fee reminder sent successfully.');

        Mail::assertSent(FeeReminder::class, function (FeeReminder $mail) use ($invoice): bool {
            return $mail->hasTo('guardian@example.test')
                && $mail->invoice->is($invoice);
        });

        $studentWithoutEmail = $this->student($campus['institution'], 'SUM-002');
        $invoiceWithoutEmail = $this->issueInvoice($studentWithoutEmail, 500);

        $this->postJson("/api/institution/outstanding-fees/{$invoiceWithoutEmail->id}/reminders")
            ->assertUnprocessable()
            ->assertInvalid(['student' => 'does not have a guardian email address']);

        Mail::assertSentCount(1);
    }

    /**
     * @return array{institution: Institution, user: User}
     */
    private function campus(string $name): array
    {
        $institution = Institution::query()->create([
            'name' => $name.' Academy',
            'institution_code' => strtoupper($name).'-'.fake()->unique()->numerify('###'),
            'type' => 'school',
            'status' => 'active',
            'currency' => 'NPR',
        ]);
        app(ProvisionInstitutionRoles::class)->handle($institution);

        foreach ([
            ['1000', 'Cash', 'asset'],
            ['1010', 'Bank', 'asset'],
            ['1100', 'Accounts receivable', 'asset'],
            ['4000', 'Fee income', 'income'],
            ['5000', 'Operating expense', 'expense'],
        ] as [$code, $accountName, $type]) {
            LedgerAccount::query()->create([
                'institution_id' => $institution->id,
                'code' => $code,
                'name' => $accountName,
                'type' => $type,
            ]);
        }

        $user = User::factory()->create([
            'institution_id' => $institution->id,
            'is_active' => true,
        ]);
        setPermissionsTeamId($institution->id);
        $user->assignRole('institution-admin');
        setPermissionsTeamId(null);

        return ['institution' => $institution, 'user' => $user];
    }

    private function student(Institution $institution, string $admissionNumber, ?string $guardianEmail = null): Student
    {
        return Student::query()->create([
            'institution_id' => $institution->id,
            'first_name' => 'Asha',
            'last_name' => 'Rai',
            'admission_number' => $admissionNumber,
            'guardian_name' => 'Maya Rai',
            'guardian_email' => $guardianEmail,
            'status' => 'active',
        ]);
    }

    private function feeStructure(
        Institution $institution,
        string $name,
        int $amount,
        ?SchoolClass $schoolClass = null,
        ?Section $section = null,
        ?AcademicSession $session = null,
    ): FeeStructure {
        return FeeStructure::query()->create([
            'institution_id' => $institution->id,
            'fee_category_id' => null,
            'school_class_id' => $schoolClass?->id,
            'section_id' => $section?->id,
            'academic_session_id' => $session?->id,
            'name' => $name,
            'amount' => $amount,
            'fee_type' => 'compulsory',
            'payment_schedule' => 'one_time',
            'billing_type' => 'one_time',
            'is_active' => true,
        ]);
    }

    private function issueInvoice(Student $student, int $amount): Invoice
    {
        $response = $this->postJson('/api/institution/invoices', [
            'student_id' => $student->id,
            'amount' => $amount,
            'issued_on' => today()->toDateString(),
            'due_on' => today()->addDays(10)->toDateString(),
        ])->assertCreated();

        return Invoice::query()->findOrFail($response->json('data.id'));
    }

    private function collect(Invoice $invoice, int $amount, string $transactionId): Payment
    {
        $response = $this->postJson("/api/institution/invoices/{$invoice->id}/payments", [
            'amount' => $amount,
            'paid_on' => today()->toDateString(),
            'method' => 'cash',
            'transaction_id' => $transactionId,
        ])->assertCreated();

        return Payment::query()->findOrFail($response->json('data.id'));
    }
}
