<?php

namespace App\Services;

class RolePermissionCatalog
{
    /**
     * @return list<array{name: string, permissions: list<array{name: string, label: string}>}>
     */
    public function groups(string $scope): array
    {
        if ($scope === 'platform') {
            return [
                ['name' => 'Dashboard', 'permissions' => [
                    ['name' => 'platform.dashboard.view', 'label' => 'View'],
                ]],
                ['name' => 'Institution Management', 'permissions' => [
                    ['name' => 'platform.institutions.view', 'label' => 'View'],
                    ['name' => 'platform.institutions.create', 'label' => 'Create'],
                    ['name' => 'platform.institutions.edit', 'label' => 'Edit'],
                ]],
                ['name' => 'System Management', 'permissions' => [
                    ['name' => 'platform.access', 'label' => 'Access platform workspace'],
                    ['name' => 'platform.users.view', 'label' => 'View users'],
                    ['name' => 'platform.subscriptions.view', 'label' => 'View subscriptions'],
                ]],
                ['name' => 'Module Management', 'permissions' => [
                    ['name' => 'platform.modules.view', 'label' => 'View'],
                    ['name' => 'platform.modules.edit', 'label' => 'Edit'],
                ]],
                ['name' => 'Roles & Permissions', 'permissions' => [
                    ['name' => 'platform.roles.view', 'label' => 'View'],
                    ['name' => 'platform.roles.create', 'label' => 'Create'],
                    ['name' => 'platform.roles.edit', 'label' => 'Edit'],
                    ['name' => 'platform.roles.delete', 'label' => 'Delete'],
                ]],
                ['name' => 'Support & Requests', 'permissions' => [
                    ['name' => 'platform.support.view', 'label' => 'View'],
                ]],
                ['name' => 'Reports & Monitoring', 'permissions' => [
                    ['name' => 'platform.reports.view', 'label' => 'View reports'],
                    ['name' => 'platform.activity.view', 'label' => 'View activity'],
                ]],
                ['name' => 'Configuration', 'permissions' => [
                    ['name' => 'platform.configuration.view', 'label' => 'View'],
                    ['name' => 'platform.configuration.manage', 'label' => 'Manage'],
                ]],
            ];
        }

        return [
            ['name' => 'Dashboard', 'permissions' => [
                ['name' => 'institution.access', 'label' => 'Access workspace'],
            ]],
            ['name' => 'Institution Management', 'permissions' => [
                ['name' => 'institution.users.view', 'label' => 'View users'],
                ['name' => 'institution.users.create', 'label' => 'Create users'],
                ['name' => 'institution.users.edit', 'label' => 'Edit users'],
                ['name' => 'institution.users.delete', 'label' => 'Delete users'],
                ['name' => 'institution.users.manage', 'label' => 'Manage users'],
                ['name' => 'institution.roles.view', 'label' => 'View roles'],
                ['name' => 'institution.roles.create', 'label' => 'Create roles'],
                ['name' => 'institution.roles.edit', 'label' => 'Edit roles'],
                ['name' => 'institution.roles.delete', 'label' => 'Delete roles'],
                ['name' => 'institution.roles.manage', 'label' => 'Manage roles'],
            ]],
            ['name' => 'Student Management', 'permissions' => [
                ['name' => 'students.view', 'label' => 'View'],
                ['name' => 'students.create', 'label' => 'Create'],
                ['name' => 'students.edit', 'label' => 'Edit'],
                ['name' => 'students.delete', 'label' => 'Delete'],
                ['name' => 'students.manage', 'label' => 'Manage'],
            ]],
            ['name' => 'Teacher Management', 'permissions' => [
                ['name' => 'teachers.view', 'label' => 'View'],
                ['name' => 'teachers.create', 'label' => 'Create'],
                ['name' => 'teachers.edit', 'label' => 'Edit'],
                ['name' => 'teachers.delete', 'label' => 'Delete'],
                ['name' => 'teachers.manage', 'label' => 'Manage'],
            ]],
            ['name' => 'Staff Management', 'permissions' => [
                ['name' => 'staff.view', 'label' => 'View'],
                ['name' => 'staff.create', 'label' => 'Create'],
                ['name' => 'staff.edit', 'label' => 'Edit'],
                ['name' => 'staff.delete', 'label' => 'Delete'],
                ['name' => 'staff.manage', 'label' => 'Manage'],
                ['name' => 'staff.salary.view', 'label' => 'View salary details'],
                ['name' => 'staff.activity.view', 'label' => 'View staff activity'],
            ]],
            ['name' => 'Academic Management', 'permissions' => [
                ['name' => 'academics.view', 'label' => 'View'],
                ['name' => 'academics.create', 'label' => 'Create'],
                ['name' => 'academics.edit', 'label' => 'Edit'],
                ['name' => 'academics.delete', 'label' => 'Delete'],
                ['name' => 'academics.manage', 'label' => 'Manage'],
            ]],
            ['name' => 'Attendance', 'permissions' => [
                ['name' => 'attendance.view', 'label' => 'View'],
                ['name' => 'attendance.create', 'label' => 'Create'],
                ['name' => 'attendance.edit', 'label' => 'Edit'],
                ['name' => 'attendance.delete', 'label' => 'Delete'],
                ['name' => 'attendance.manage', 'label' => 'Manage'],
            ]],
            ['name' => 'Examinations & Results', 'permissions' => [
                ['name' => 'marks.view', 'label' => 'View'],
                ['name' => 'marks.create', 'label' => 'Create'],
                ['name' => 'marks.edit', 'label' => 'Edit'],
                ['name' => 'marks.delete', 'label' => 'Delete'],
                ['name' => 'marks.manage', 'label' => 'Manage'],
                ['name' => 'marks.enter', 'label' => 'Enter marks'],
                ['name' => 'marks.publish', 'label' => 'Publish results'],
            ]],
            ['name' => 'Finance', 'permissions' => [
                ['name' => 'finance.view', 'label' => 'View'],
                ['name' => 'finance.create', 'label' => 'Create'],
                ['name' => 'finance.edit', 'label' => 'Edit'],
                ['name' => 'finance.delete', 'label' => 'Delete'],
                ['name' => 'finance.manage', 'label' => 'Manage'],
                ['name' => 'finance.collect', 'label' => 'Collect payments'],
            ]],
            ['name' => 'Notices & Documents', 'permissions' => [
                ['name' => 'notices.view', 'label' => 'View'],
                ['name' => 'notices.create', 'label' => 'Create'],
                ['name' => 'notices.edit', 'label' => 'Edit'],
                ['name' => 'notices.delete', 'label' => 'Delete'],
                ['name' => 'notices.manage', 'label' => 'Manage'],
            ]],
            ['name' => 'Reports', 'permissions' => [
                ['name' => 'reports.view', 'label' => 'View reports'],
            ]],
            ['name' => 'Institution Settings', 'permissions' => [
                ['name' => 'institution.settings.manage', 'label' => 'Manage school profile and logo'],
            ]],
        ];
    }

    /**
     * @return list<string>
     */
    public function permissionNames(string $scope): array
    {
        return collect($this->groups($scope))
            ->flatMap(fn (array $group): array => array_column($group['permissions'], 'name'))
            ->unique()
            ->values()
            ->all();
    }

    /**
     * @return array<string, array{description: string, permissions: list<string>}>
     */
    public function platformRoleDefaults(): array
    {
        $allPermissions = array_merge(['platform.access'], $this->permissionNames('platform'));

        return [
            'platform-super-admin' => [
                'description' => 'Full access to platform administration and role management.',
                'permissions' => array_values(array_unique($allPermissions)),
            ],
            'platform-admin' => [
                'description' => 'Manage institutions and platform operations with controlled role access.',
                'permissions' => [
                    'platform.access',
                    'platform.dashboard.view',
                    'platform.institutions.view',
                    'platform.institutions.create',
                    'platform.institutions.edit',
                    'platform.users.view',
                    'platform.subscriptions.view',
                    'platform.modules.view',
                    'platform.modules.edit',
                    'platform.roles.view',
                    'platform.support.view',
                    'platform.reports.view',
                    'platform.activity.view',
                    'platform.configuration.view',
                ],
            ],
            'it-administrator' => [
                'description' => 'Oversee technical operations, module configuration, and monitoring.',
                'permissions' => [
                    'platform.access',
                    'platform.dashboard.view',
                    'platform.institutions.view',
                    'platform.institutions.edit',
                    'platform.users.view',
                    'platform.subscriptions.view',
                    'platform.modules.view',
                    'platform.modules.edit',
                    'platform.roles.view',
                    'platform.support.view',
                    'platform.reports.view',
                    'platform.activity.view',
                    'platform.configuration.view',
                ],
            ],
            'it-support-staff' => [
                'description' => 'Review platform users and support activity.',
                'permissions' => [
                    'platform.access',
                    'platform.dashboard.view',
                    'platform.institutions.view',
                    'platform.users.view',
                    'platform.roles.view',
                    'platform.support.view',
                    'platform.activity.view',
                ],
            ],
        ];
    }
}
