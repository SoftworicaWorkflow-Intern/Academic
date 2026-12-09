<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        $permissionId = DB::table('permissions')
            ->where('name', 'reports.view')
            ->where('guard_name', 'web')
            ->value('id');

        if ($permissionId === null) {
            return;
        }

        $principalRoleIds = DB::table('roles')
            ->where('name', 'principal')
            ->where('is_system', true)
            ->whereNotNull('institution_id')
            ->pluck('id');

        foreach ($principalRoleIds as $roleId) {
            DB::table('role_has_permissions')->insertOrIgnore([
                'role_id' => $roleId,
                'permission_id' => $permissionId,
            ]);
        }

        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        $permissionId = DB::table('permissions')
            ->where('name', 'reports.view')
            ->where('guard_name', 'web')
            ->value('id');

        if ($permissionId === null) {
            return;
        }

        $principalRoleIds = DB::table('roles')
            ->where('name', 'principal')
            ->where('is_system', true)
            ->whereNotNull('institution_id')
            ->pluck('id');

        DB::table('role_has_permissions')
            ->whereIn('role_id', $principalRoleIds)
            ->where('permission_id', $permissionId)
            ->delete();

        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }
};
