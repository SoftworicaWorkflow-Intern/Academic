<?php

namespace Tests\Feature;

use App\Models\Institution;
use App\Models\User;
use App\Services\ProvisionInstitutionRoles;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class NoticeManagementTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->withoutVite();
        $this->withHeader('Origin', (string) config('app.url'));
        $this->seed(RolePermissionSeeder::class);
    }

    public function test_institution_admin_can_view_update_and_delete_a_notice(): void
    {
        $institution = $this->createInstitution('Notice School', 'NOTICE-01');
        Sanctum::actingAs($this->createUser($institution, 'institution-admin'));

        $noticeId = $this->postJson('/api/institution/notices', [
            'title' => 'Term dates',
            'body' => 'The new term starts on Monday.',
        ])
            ->assertCreated()
            ->assertJsonPath('data.title', 'Term dates')
            ->json('data.id');

        $this->getJson("/api/institution/notices/{$noticeId}")
            ->assertOk()
            ->assertJsonPath('data.body', 'The new term starts on Monday.');

        $this->patchJson("/api/institution/notices/{$noticeId}", [
            'title' => 'Updated term dates',
            'body' => 'The new term starts on Tuesday.',
        ])
            ->assertOk()
            ->assertJsonPath('data.title', 'Updated term dates');

        $this->assertDatabaseHas('notices', [
            'id' => $noticeId,
            'title' => 'Updated term dates',
            'body' => 'The new term starts on Tuesday.',
        ]);

        $this->deleteJson("/api/institution/notices/{$noticeId}")
            ->assertOk();

        $this->assertDatabaseMissing('notices', ['id' => $noticeId]);
    }

    public function test_notice_routes_reject_missing_permission_and_other_institutions(): void
    {
        $this->getJson('/api/institution/notices')->assertUnauthorized();

        $ownerInstitution = $this->createInstitution('Owner School', 'NOTICE-02');
        $owner = $this->createUser($ownerInstitution, 'institution-admin');
        Sanctum::actingAs($owner);
        $noticeId = $this->postJson('/api/institution/notices', [
            'title' => 'Private notice',
            'body' => 'Visible only to its institution.',
        ])->assertCreated()->json('data.id');

        $otherInstitution = $this->createInstitution('Other School', 'NOTICE-03');
        Sanctum::actingAs($this->createUser($otherInstitution, 'cashier'));

        $this->getJson('/api/institution/notices')->assertForbidden();

        Sanctum::actingAs($this->createUser($otherInstitution, 'institution-admin'));
        $this->getJson("/api/institution/notices/{$noticeId}")->assertNotFound();
        $this->patchJson("/api/institution/notices/{$noticeId}", [
            'title' => 'Changed',
            'body' => 'Changed',
        ])->assertNotFound();
        $this->deleteJson("/api/institution/notices/{$noticeId}")->assertNotFound();

        $this->assertDatabaseHas('notices', [
            'id' => $noticeId,
            'title' => 'Private notice',
        ]);
    }

    public function test_notice_creation_requires_a_title_and_body(): void
    {
        $institution = $this->createInstitution('Validation School', 'NOTICE-04');
        Sanctum::actingAs($this->createUser($institution, 'institution-admin'));

        $this->postJson('/api/institution/notices', [])
            ->assertUnprocessable()
            ->assertInvalid(['title', 'body']);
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
}
