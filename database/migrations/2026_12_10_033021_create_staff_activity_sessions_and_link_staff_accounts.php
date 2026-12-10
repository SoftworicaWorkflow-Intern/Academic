<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('staff', function (Blueprint $table): void {
            $table->foreignId('user_id')->nullable()->unique()->constrained()->nullOnDelete();
        });

        Schema::table('audit_logs', function (Blueprint $table): void {
            $table->unsignedBigInteger('department_id')->nullable();
            $table->string('department_name')->nullable();
            $table->index(['institution_id', 'user_id', 'created_at'], 'audit_logs_institution_user_created_index');
        });

        Schema::create('staff_activity_sessions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('institution_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('session_key_hash', 64);
            $table->string('current_page', 180)->nullable();
            $table->timestamp('last_seen_at');
            $table->timestamp('logged_in_at');
            $table->timestamp('logged_out_at')->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'session_key_hash']);
            $table->index(['institution_id', 'last_seen_at']);
        });

        $permissionId = DB::table('permissions')
            ->where('name', 'staff.activity.view')
            ->where('guard_name', 'web')
            ->value('id');

        if ($permissionId === null) {
            $permissionId = DB::table('permissions')->insertGetId([
                'name' => 'staff.activity.view',
                'guard_name' => 'web',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        $roleAssignments = DB::table('roles')
            ->whereIn('name', ['institution-owner', 'institution-admin'])
            ->where('institution_id', '>', 0)
            ->pluck('id')
            ->map(static fn (int $roleId): array => [
                'permission_id' => $permissionId,
                'role_id' => $roleId,
            ])
            ->all();

        if ($roleAssignments !== []) {
            DB::table('role_has_permissions')->insertOrIgnore($roleAssignments);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('staff_activity_sessions');

        Schema::table('audit_logs', function (Blueprint $table): void {
            $table->dropIndex('audit_logs_institution_user_created_index');
            $table->dropColumn(['department_id', 'department_name']);
        });

        Schema::table('staff', function (Blueprint $table): void {
            $table->dropForeign(['user_id']);
            $table->dropUnique(['user_id']);
            $table->dropColumn('user_id');
        });

        $permissionId = DB::table('permissions')
            ->where('name', 'staff.activity.view')
            ->where('guard_name', 'web')
            ->value('id');

        if ($permissionId !== null) {
            DB::table('role_has_permissions')->where('permission_id', $permissionId)->delete();
            DB::table('permissions')->where('id', $permissionId)->delete();
        }
    }
};
