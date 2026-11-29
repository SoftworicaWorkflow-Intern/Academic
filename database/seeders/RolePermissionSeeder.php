<?php

namespace Database\Seeders;

use App\Models\Institution;
use App\Services\ProvisionInstitutionRoles;
use App\Services\RolePermissionCatalog;
use Illuminate\Database\Seeder;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;

class RolePermissionSeeder extends Seeder
{
    public function run(): void
    {
        $provision = app(ProvisionInstitutionRoles::class);
        $catalog = app(RolePermissionCatalog::class);
        $names = array_merge(
            $catalog->permissionNames('platform'),
            $catalog->permissionNames('institution'),
            ...array_map(
                fn (array $role): array => $role['permissions'],
                array_values($provision->definitions()),
            ),
        );

        foreach (array_unique($names) as $permissionName) {
            Permission::firstOrCreate([
                'name' => $permissionName,
                'guard_name' => 'web',
            ]);
        }

        $this->ensurePlatformRoles($catalog);

        foreach (Institution::query()->cursor() as $institution) {
            $provision->handle($institution);
        }

        setPermissionsTeamId(null);
    }

    private function ensurePlatformRoles(RolePermissionCatalog $catalog): void
    {
        setPermissionsTeamId((int) config('permission.platform_team_id'));

        foreach ($catalog->platformRoleDefaults() as $roleName => $definition) {
            $role = Role::withoutGlobalScope('active')
                ->where('name', $roleName)
                ->where('guard_name', 'web')
                ->where('institution_id', (int) config('permission.platform_team_id'))
                ->first();

            if ($role === null) {
                $role = Role::create([
                    'name' => $roleName,
                    'guard_name' => 'web',
                    'institution_id' => (int) config('permission.platform_team_id'),
                    'description' => $definition['description'],
                    'is_system' => true,
                ]);

                $role->syncPermissions($definition['permissions']);
            } else {
                if ($role->description === null) {
                    $role->description = $definition['description'];
                }

                $role->is_system = true;
                $role->save();
                $role->givePermissionTo($definition['permissions']);
            }
        }
    }
}
