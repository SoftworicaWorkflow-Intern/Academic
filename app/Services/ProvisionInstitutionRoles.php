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
        $adminPermissions = [
            'institution.access',
            'institution.users.view',
            'institution.users.create',
            'institution.users.edit',
            'institution.users.delete',
            'institution.users.manage',
            'institution.roles.view',
            'institution.roles.create',
            'institution.roles.edit',
            'institution.roles.delete',
            'institution.roles.manage',
            'institution.settings.manage',
            'students.view',
            'students.create',
            'students.edit',
            'students.delete',
            'students.manage',
            'teachers.view',
            'teachers.create',
            'teachers.edit',
            'teachers.delete',
            'teachers.manage',
            'staff.view',
            'staff.create',
            'staff.edit',
            'staff.delete',
            'staff.manage',
            'staff.salary.view',
            'staff.activity.view',
            'academics.view',
            'academics.create',
            'academics.edit',
            'academics.delete',
            'academics.manage',
            'attendance.view',
            'attendance.create',
            'attendance.edit',
            'attendance.delete',
            'attendance.manage',
            'marks.view',
            'marks.create',
            'marks.edit',
            'marks.delete',
            'marks.manage',
            'marks.enter',
            'marks.publish',
            'finance.view',
            'finance.create',
            'finance.edit',
            'finance.delete',
            'finance.manage',
            'finance.collect',
            'notices.view',
            'notices.create',
            'notices.edit',
            'notices.delete',
            'notices.manage',
            'reports.view',
        ];
        $accountantPermissions = [
            'institution.access',
            'institution.settings.manage',
            'students.view',
            'students.create',
            'students.edit',
            'students.manage',
            'teachers.view',
            'teachers.create',
            'teachers.edit',
            'teachers.manage',
            'academics.view',
            'academics.create',
            'academics.edit',
            'academics.manage',
            'attendance.view',
            'attendance.create',
            'attendance.edit',
            'attendance.manage',
            'marks.view',
            'marks.create',
            'marks.edit',
            'marks.manage',
            'marks.enter',
            'marks.publish',
            'finance.view',
            'finance.create',
            'finance.edit',
            'finance.manage',
            'finance.collect',
            'staff.salary.view',
            'notices.view',
            'reports.view',
        ];

        return [
            'institution-owner' => [
                'description' => 'Manage all institution operations, users, and role access.',
                'permissions' => $adminPermissions,
            ],
            'institution-admin' => [
                'description' => 'Manage institution operations, users, and role access.',
                'permissions' => $adminPermissions,
            ],
            'principal' => [
                'description' => 'View teacher, student, marks, and student attendance records.',
                'permissions' => [
                    'institution.access',
                    'students.view',
                    'teachers.view',
                    'attendance.view',
                    'marks.view',
                    'reports.view',
                ],
            ],
            'accountant' => [
                'description' => 'Manage finance records, collect payments, and view salary details.',
                'permissions' => $accountantPermissions,
            ],
            'cashier' => [
                'description' => 'Collect and record payments.',
                'permissions' => ['institution.access', 'finance.view', 'finance.collect'],
            ],
            'teacher' => [
                'description' => 'Manage assigned student attendance and enter marks.',
                'permissions' => [
                    'institution.access',
                    'students.view',
                    'attendance.view',
                    'attendance.manage',
                    'marks.view',
                    'marks.enter',
                ],
            ],
            'academic-staff' => [
                'description' => 'Manage academic records, attendance, and examination results.',
                'permissions' => [
                    'institution.access',
                    'students.view',
                    'students.manage',
                    'staff.view',
                    'staff.manage',
                    'academics.view',
                    'academics.manage',
                    'attendance.view',
                    'attendance.manage',
                    'marks.view',
                    'marks.enter',
                    'marks.publish',
                    'reports.view',
                ],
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
                    $role->syncPermissions($definition['permissions']);
                }
            }
        } finally {
            setPermissionsTeamId($previousTeamId);
        }
    }
}
