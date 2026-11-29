<?php

namespace App\Services;

use App\Models\Institution;
use Spatie\Permission\Models\Role;

class ProvisionInstitutionRoles
{
    /**
     * @return array<string, array{description: string, permissions: list<string>}>
     */
    public function definitions(): array
    {
        return [
            'institution-owner' => [
                'description' => 'Manage all institution operations, users, and role access.',
                'permissions' => [
                    'institution.access',
                    'institution.users.manage',
                    'institution.roles.manage',
                    'students.manage',
                    'teachers.manage',
                    'staff.manage',
                    'staff.salary.view',
                    'academics.manage',
                    'attendance.manage',
                    'finance.manage',
                    'finance.collect',
                    'notices.manage',
                    'marks.enter',
                    'marks.publish',
                ],
            ],
            'institution-admin' => [
                'description' => 'Manage institution operations, users, and role access.',
                'permissions' => [
                    'institution.access',
                    'institution.users.manage',
                    'institution.roles.manage',
                    'students.manage',
                    'teachers.manage',
                    'staff.manage',
                    'staff.salary.view',
                    'academics.manage',
                    'attendance.manage',
                    'finance.manage',
                    'finance.collect',
                    'notices.manage',
                    'marks.enter',
                    'marks.publish',
                ],
            ],
            'principal' => [
                'description' => 'Oversee academics, staff, attendance, and student records.',
                'permissions' => [
                    'institution.access',
                    'students.manage',
                    'teachers.manage',
                    'staff.manage',
                    'academics.manage',
                    'attendance.manage',
                    'notices.manage',
                    'marks.enter',
                    'marks.publish',
                ],
            ],
            'accountant' => [
                'description' => 'Manage finance records, collect payments, and view salary details.',
                'permissions' => ['institution.access', 'finance.manage', 'finance.collect', 'staff.salary.view'],
            ],
            'cashier' => [
                'description' => 'Collect and record payments.',
                'permissions' => ['institution.access', 'finance.collect'],
            ],
            'teacher' => [
                'description' => 'Manage assigned student attendance and enter marks.',
                'permissions' => ['institution.access', 'attendance.manage', 'students.manage', 'marks.enter'],
            ],
            'academic-staff' => [
                'description' => 'Manage academic records, attendance, and examination results.',
                'permissions' => ['institution.access', 'academics.manage', 'students.manage', 'staff.manage', 'attendance.manage', 'marks.enter', 'marks.publish'],
            ],
            'student' => [
                'description' => 'Student access role with no staff-management permissions by default.',
                'permissions' => ['institution.access'],
            ],
            'institution-staff' => [
                'description' => 'Institution workspace access without additional module permissions.',
                'permissions' => ['institution.access'],
            ],
        ];
    }

    public function handle(Institution $institution): void
    {
        $previousTeamId = getPermissionsTeamId();
        setPermissionsTeamId($institution->getKey());

        try {
            foreach ($this->definitions() as $roleName => $definition) {
                $role = Role::withoutGlobalScope('active')
                    ->where('name', $roleName)
                    ->where('guard_name', 'web')
                    ->where('institution_id', $institution->getKey())
                    ->first();

                if ($role === null) {
                    $role = Role::create([
                        'name' => $roleName,
                        'guard_name' => 'web',
                        'institution_id' => $institution->getKey(),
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
        } finally {
            setPermissionsTeamId($previousTeamId);
        }
    }
}
