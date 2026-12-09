<?php

namespace Tests\Feature;

use App\Models\Institution;
use App\Models\InstitutionDocument;
use App\Models\User;
use App\Services\ProvisionInstitutionRoles;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InstitutionDocumentTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->withoutVite();
        $this->withHeader('Origin', (string) config('app.url'));
        $this->seed(RolePermissionSeeder::class);
    }

    public function test_institution_admin_can_upload_view_edit_download_and_delete_a_document(): void
    {
        Storage::fake('local');
        $institution = $this->createInstitution('Library School', 'DOC-01');
        Sanctum::actingAs($this->createUser($institution, 'institution-admin'));

        $file = UploadedFile::fake()->create('policy.pdf', 40, 'application/pdf');
        $documentId = $this->post('/api/institution/documents', [
            'title' => 'Student policy',
            'category' => 'policy',
            'description' => 'Current student conduct policy.',
            'file' => $file,
        ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('data.title', 'Student policy')
            ->assertJsonPath('data.original_name', 'policy.pdf')
            ->json('data.id');

        $document = InstitutionDocument::query()->findOrFail($documentId);
        Storage::disk('local')->assertExists($document->file_path);

        $this->getJson("/api/institution/documents/{$documentId}")
            ->assertOk()
            ->assertJsonPath('data.description', 'Current student conduct policy.');
        $this->getJson('/api/institution/documents?search=Student')
            ->assertOk()
            ->assertJsonPath('data.0.title', 'Student policy');
        $this->getJson('/api/institution/documents?category=academic')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $this->patchJson("/api/institution/documents/{$documentId}", [
            'title' => 'Revised student policy',
            'category' => 'policy',
            'description' => 'Updated policy.',
        ])
            ->assertOk()
            ->assertJsonPath('data.title', 'Revised student policy');

        $this->get("/api/institution/documents/{$documentId}/download")
            ->assertOk()
            ->assertHeader('content-type', 'application/pdf');
        $this->get("/api/institution/documents/{$documentId}/preview")->assertNotFound();

        $this->deleteJson("/api/institution/documents/{$documentId}")
            ->assertOk();

        $this->assertDatabaseMissing('institution_documents', ['id' => $documentId]);
        Storage::disk('local')->assertMissing($document->file_path);
    }

    public function test_institution_document_routes_enforce_permission_and_tenant_scope(): void
    {
        Storage::fake('local');
        $ownerInstitution = $this->createInstitution('Document Owner', 'DOC-02');
        $owner = $this->createUser($ownerInstitution, 'institution-admin');
        $filePath = 'institution-documents/'.$ownerInstitution->getKey().'/policy.pdf';
        Storage::disk('local')->put($filePath, 'private document');
        $document = InstitutionDocument::factory()->for($ownerInstitution)->create([
            'uploaded_by' => $owner->getKey(),
            'file_path' => $filePath,
        ]);

        $otherInstitution = $this->createInstitution('Document Other', 'DOC-03');
        Sanctum::actingAs($this->createUser($otherInstitution, 'cashier'));
        $this->getJson('/api/institution/documents')->assertForbidden();

        Sanctum::actingAs($this->createUser($otherInstitution, 'institution-admin'));
        $this->getJson("/api/institution/documents/{$document->getKey()}")->assertNotFound();
        $this->get("/api/institution/documents/{$document->getKey()}/download")->assertNotFound();
        $this->deleteJson("/api/institution/documents/{$document->getKey()}")->assertNotFound();

        $this->assertDatabaseHas('institution_documents', [
            'id' => $document->getKey(),
            'institution_id' => $ownerInstitution->getKey(),
        ]);
        Storage::disk('local')->assertExists($filePath);
    }

    public function test_document_upload_rejects_unsupported_file_types(): void
    {
        Storage::fake('local');
        $institution = $this->createInstitution('Validation Library', 'DOC-04');
        Sanctum::actingAs($this->createUser($institution, 'institution-admin'));

        $this->post('/api/institution/documents', [
            'title' => 'Unsafe file',
            'category' => 'other',
            'file' => UploadedFile::fake()->create('script.exe', 10, 'application/octet-stream'),
        ], ['Accept' => 'application/json'])
            ->assertUnprocessable()
            ->assertInvalid('file');

        $this->assertDatabaseCount('institution_documents', 0);
        Storage::disk('local')->assertEmpty();
    }

    public function test_image_documents_are_served_inline_for_preview(): void
    {
        Storage::fake('local');
        $institution = $this->createInstitution('Image Library', 'DOC-05');
        Sanctum::actingAs($this->createUser($institution, 'institution-admin'));

        $documentId = $this->post('/api/institution/documents', [
            'title' => 'Campus image',
            'category' => 'academic',
            'file' => UploadedFile::fake()->create('campus.png', 20, 'image/png'),
        ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->json('data.id');

        $this->get("/api/institution/documents/{$documentId}/preview")
            ->assertOk()
            ->assertHeader('content-type', 'image/png')
            ->assertHeader('x-content-type-options', 'nosniff');
    }

    public function test_accountant_can_upload_view_metadata_and_remove_the_institution_logo(): void
    {
        Storage::fake('local');
        $institution = $this->createInstitution('Branding School', 'LOGO-01');
        Sanctum::actingAs($this->createUser($institution, 'accountant'));

        $uploadResponse = $this->postJson('/api/institution/logo', [
            'logo' => $this->logoUpload(),
        ])
            ->assertOk()
            ->assertJsonPath('data.file_size_bytes', strlen($this->logoImageContent()));
        $this->assertIsString($uploadResponse->json('data.last_updated'));
        $this->assertIsString($uploadResponse->json('data.logo_url'));

        $logoPath = $institution->fresh()->logo_path;
        $this->assertNotNull($logoPath);
        Storage::disk('local')->assertExists($logoPath);

        $this->getJson('/api/institution/logo/metadata')
            ->assertOk()
            ->assertJsonPath('data.file_size_bytes', strlen($this->logoImageContent()));

        $this->deleteJson('/api/institution/logo')
            ->assertOk()
            ->assertJsonPath('data.logo_url', null)
            ->assertJsonPath('data.file_size_bytes', null)
            ->assertJsonPath('data.last_updated', null);

        $this->assertDatabaseHas('institutions', [
            'id' => $institution->getKey(),
            'logo_path' => null,
        ]);
        Storage::disk('local')->assertMissing($logoPath);
    }

    public function test_logo_settings_are_tenant_scoped_and_reject_invalid_uploads(): void
    {
        Storage::fake('local');
        $logoOwner = $this->createInstitution('Logo Owner', 'LOGO-02');
        Sanctum::actingAs($this->createUser($logoOwner, 'accountant'));
        $this->postJson('/api/institution/logo', ['logo' => $this->logoUpload()])->assertOk();
        $logoPath = $logoOwner->fresh()->logo_path;
        $this->assertNotNull($logoPath);

        $otherInstitution = $this->createInstitution('Other Logo School', 'LOGO-03');
        Sanctum::actingAs($this->createUser($otherInstitution, 'accountant'));

        $this->getJson('/api/institution/logo/metadata')
            ->assertOk()
            ->assertJsonPath('data.logo_url', null);
        $this->deleteJson('/api/institution/logo')
            ->assertOk()
            ->assertJsonPath('data.logo_url', null);
        $this->assertDatabaseHas('institutions', [
            'id' => $logoOwner->getKey(),
            'logo_path' => $logoPath,
        ]);
        Storage::disk('local')->assertExists($logoPath);

        $this->postJson('/api/institution/logo', [
            'logo' => UploadedFile::fake()->create('unsafe.exe', 10, 'application/octet-stream'),
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['logo']);
        $this->postJson('/api/institution/logo', [
            'logo' => UploadedFile::fake()->createWithContent(
                'oversized.png',
                $this->logoImageContent().str_repeat('x', 2 * 1024 * 1024),
            ),
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['logo']);
    }

    private function createInstitution(string $name, string $code): Institution
    {
        $institution = Institution::query()->create([
            'name' => $name,
            'institution_code' => $code,
            'type' => 'school',
            'status' => 'active',
            'currency' => 'NPR',
        ]);

        app(ProvisionInstitutionRoles::class)->handle($institution);

        return $institution;
    }

    private function createUser(Institution $institution, string $role): User
    {
        $user = User::factory()->create([
            'institution_id' => $institution->getKey(),
            'is_active' => true,
        ]);

        setPermissionsTeamId($institution->getKey());
        $user->assignRole($role);
        setPermissionsTeamId(null);

        return $user;
    }

    private function logoUpload(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('school-logo.png', $this->logoImageContent());
    }

    private function logoImageContent(): string
    {
        return base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
            true,
        ) ?: throw new \RuntimeException('Unable to decode the PNG test fixture.');
    }
}
