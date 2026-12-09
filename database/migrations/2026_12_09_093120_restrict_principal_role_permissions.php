<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        $allowedPermissions = DB::table('permissions')
            ->whereIn('name', [
                'institution.access',
                'students.view',
                'teachers.view',
                'attendance.view',
                'marks.view',
            ])
            ->pluck('id');

        if ($allowedPermissions->isEmpty()) {
            return;
        }

        $principalRoles = DB::table('roles')
            ->where('name', 'principal')
            ->where('is_system', true)
            ->pluck('id');

        if ($principalRoles->isNotEmpty()) {
            DB::table('role_has_permissions')
                ->whereIn('role_id', $principalRoles)
                ->whereNotIn('permission_id', $allowedPermissions)
                ->delete();
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        $permissionIds = DB::table('permissions')
            ->whereIn('name', ['academics.view', 'reports.view'])
            ->pluck('id');
        $principalRoles = DB::table('roles')
            ->where('name', 'principal')
            ->where('is_system', true)
            ->pluck('id');

        foreach ($principalRoles as $roleId) {
            foreach ($permissionIds as $permissionId) {
                DB::table('role_has_permissions')->insertOrIgnore([
                    'role_id' => $roleId,
                    'permission_id' => $permissionId,
                ]);
            }
        }
    }
};
