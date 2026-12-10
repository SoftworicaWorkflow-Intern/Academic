<?php

use App\Http\Controllers\Api\AcademicRecordController;
use App\Http\Controllers\Api\Admin\InstitutionUserController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\ExpenseController;
use App\Http\Controllers\Api\FeeController;
use App\Http\Controllers\Api\FinanceController;
use App\Http\Controllers\Api\InstitutionController;
use App\Http\Controllers\Api\InstitutionDocumentController;
use App\Http\Controllers\Api\InstitutionReportController;
use App\Http\Controllers\Api\PasswordController;
use App\Http\Controllers\Api\RoleManagementController;
use App\Http\Controllers\Api\Staff\StaffAttendanceController;
use App\Http\Controllers\Api\Staff\StaffController;
use App\Http\Controllers\Api\Staff\StaffDepartmentController;
use App\Http\Controllers\Api\Staff\StaffDesignationController;
use App\Http\Controllers\Api\StaffActivityController;
use App\Http\Controllers\Api\Teacher\TeacherAttendanceController;
use App\Http\Controllers\Api\WorkspaceController;
use Illuminate\Support\Facades\Route;

Route::post('/forgot-password', [PasswordController::class, 'forgot'])->middleware('throttle:login');
Route::post('/reset-password', [PasswordController::class, 'reset'])->middleware('throttle:login');

Route::post('/login', [AuthController::class, 'login'])
    ->middleware('throttle:login')
    ->name('api.login');

Route::middleware('auth:sanctum')->group(function (): void {
    Route::get('/user', [AuthController::class, 'user'])->name('api.user');
    Route::post('/logout', [AuthController::class, 'logout'])->name('api.logout');
    Route::put('/password', [PasswordController::class, 'update']);

    Route::prefix('admin')
        ->middleware(['platform.context', 'permission:platform.access'])
        ->group(function (): void {
            Route::get('/dashboard', [DashboardController::class, 'platform'])->middleware('permission:platform.dashboard.view')->name('api.admin.dashboard');
            Route::get('/plans', [InstitutionController::class, 'plans'])->middleware('permission:platform.configuration.view')->name('api.admin.plans');
            Route::get('/users', [InstitutionController::class, 'platformUsers'])->middleware('permission:platform.users.view');
            Route::get('/institution-categories', [InstitutionController::class, 'categories'])->middleware('permission:platform.institutions.view');
            Route::get('/subscriptions', [InstitutionController::class, 'subscriptions'])->middleware('permission:platform.subscriptions.view');
            Route::get('/modules', [InstitutionController::class, 'modules'])->middleware('permission:platform.modules.view');
            Route::patch('/modules/{module}', [InstitutionController::class, 'updateModule'])->middleware('permission:platform.modules.edit')->whereNumber('module');
            Route::get('/activity-logs', [InstitutionController::class, 'activity'])->middleware('permission:platform.activity.view');
            Route::get('/roles/institutions', [RoleManagementController::class, 'institutions'])->middleware('permission:platform.roles.view');
            Route::get('/roles/permissions', [RoleManagementController::class, 'permissions'])->middleware('permission:platform.roles.view');
            Route::get('/roles', [RoleManagementController::class, 'index'])->middleware('permission:platform.roles.view');
            Route::post('/roles', [RoleManagementController::class, 'store'])->middleware('permission:platform.roles.create');
            Route::post('/roles/{role}/duplicate', [RoleManagementController::class, 'duplicate'])->middleware('permission:platform.roles.create')->whereNumber('role');
            Route::get('/roles/{role}/users', [RoleManagementController::class, 'users'])->middleware('permission:platform.roles.view')->whereNumber('role');
            Route::post('/roles/{role}/users', [RoleManagementController::class, 'assignUser'])->middleware('permission:platform.roles.edit')->whereNumber('role');
            Route::delete('/roles/{role}/users/{user}', [RoleManagementController::class, 'removeUser'])->middleware('permission:platform.roles.edit')->whereNumber('role')->whereNumber('user');
            Route::get('/roles/{role}', [RoleManagementController::class, 'show'])->middleware('permission:platform.roles.view')->whereNumber('role');
            Route::match(['put', 'patch'], '/roles/{role}', [RoleManagementController::class, 'update'])->middleware('permission:platform.roles.edit')->whereNumber('role');
            Route::delete('/roles/{role}', [RoleManagementController::class, 'destroy'])->middleware('permission:platform.roles.delete')->whereNumber('role');
            Route::get('/institutions', [InstitutionController::class, 'index'])->middleware('permission:platform.institutions.view')->name('api.admin.institutions.index');
            Route::post('/institutions', [InstitutionController::class, 'store'])->middleware('permission:platform.institutions.create')->name('api.admin.institutions.store');
            Route::get('/institutions/{institution}', [InstitutionController::class, 'show'])->middleware('permission:platform.institutions.view')->name('api.admin.institutions.show');
            Route::match(['put', 'patch'], '/institutions/{institution}', [InstitutionController::class, 'update'])->middleware('permission:platform.institutions.edit')->name('api.admin.institutions.update');
            Route::patch('/institutions/{institution}/status', [InstitutionController::class, 'updateStatus'])->middleware('permission:platform.institutions.edit')->name('api.admin.institutions.status');
            Route::post('/institutions/{institution}/logo', [InstitutionController::class, 'uploadLogo'])->middleware('permission:platform.institutions.edit')->whereNumber('institution');
            Route::get('/institutions/{institution}/logo', [InstitutionController::class, 'logo'])->middleware('permission:platform.institutions.view')->whereNumber('institution');
            Route::post('/institution-categories', [InstitutionController::class, 'storeCategory'])->middleware('permission:platform.institutions.create');
            Route::match(['put', 'patch'], '/institution-categories/{category}', [InstitutionController::class, 'updateCategory'])->middleware('permission:platform.institutions.edit')->whereNumber('category');
            Route::delete('/institution-categories/{category}', [InstitutionController::class, 'destroyCategory'])->middleware('permission:platform.institutions.edit')->whereNumber('category');
            Route::get('/institution-roles', [InstitutionUserController::class, 'roles'])->middleware('permission:platform.users.view');
            Route::get('/institution-users', [InstitutionUserController::class, 'index'])->middleware('permission:platform.users.view');
            Route::post('/institution-users', [InstitutionUserController::class, 'store'])->middleware('permission:platform.institutions.edit');
            Route::match(['put', 'patch'], '/institution-users/{user}', [InstitutionUserController::class, 'update'])->middleware('permission:platform.institutions.edit')->whereNumber('user');
            Route::patch('/institution-users/{user}/status', [InstitutionUserController::class, 'updateStatus'])->middleware('permission:platform.institutions.edit')->whereNumber('user');
            Route::post('/institution-users/{user}/password', [InstitutionUserController::class, 'resetPassword'])->middleware('permission:platform.institutions.edit')->whereNumber('user');
        });

    Route::prefix('institution')
        ->middleware(['institution.context', 'permission:institution.access', 'activity.track'])
        ->group(function (): void {
            Route::get('/dashboard', [DashboardController::class, 'institution'])->name('api.institution.dashboard');
            Route::get('/logo', [InstitutionController::class, 'institutionLogo']);
            Route::middleware('permission:institution.settings.manage')->group(function (): void {
                Route::get('/logo/metadata', [InstitutionController::class, 'institutionLogoMetadata']);
                Route::post('/logo', [InstitutionController::class, 'uploadInstitutionLogo']);
                Route::delete('/logo', [InstitutionController::class, 'removeInstitutionLogo']);
            });
            Route::middleware('permission:institution.users.manage')->group(function (): void {
                Route::get('/profile', [InstitutionController::class, 'profile']);
                Route::patch('/profile', [InstitutionController::class, 'updateProfile']);
            });
            Route::get('/users', [WorkspaceController::class, 'institutionUsers']);
            Route::get('/roles', [WorkspaceController::class, 'institutionRoles']);
            Route::middleware('permission:institution.users.manage')->group(function (): void {
                Route::get('/users/staff-options', [InstitutionUserController::class, 'staffOptions']);
                Route::post('/users', [InstitutionUserController::class, 'storeForInstitution']);
                Route::patch('/users/{user}', [InstitutionUserController::class, 'updateForInstitution'])->whereNumber('user');
                Route::patch('/users/{user}/status', [InstitutionUserController::class, 'updateStatusForInstitution'])->whereNumber('user');
                Route::post('/users/{user}/password', [InstitutionUserController::class, 'resetPasswordForInstitution'])->whereNumber('user');
            });
            Route::post('/staff-activity/heartbeat', [StaffActivityController::class, 'heartbeat'])->middleware('throttle:60,1');
            Route::middleware('permission:staff.activity.view')->group(function (): void {
                Route::get('/staff-activity', [StaffActivityController::class, 'index']);
                Route::get('/staff-activity/export', [StaffActivityController::class, 'export']);
                Route::get('/staff-activity/{user}/timeline', [StaffActivityController::class, 'timeline'])->whereNumber('user');
                Route::get('/staff-activity/{user}/photo', [StaffActivityController::class, 'photo'])->whereNumber('user');
            });
            Route::get('/accountant/dashboard', [DashboardController::class, 'accountant'])->middleware('module.permission:finance');

            Route::middleware('module.permission:students')->group(function (): void {
                Route::get('/students', [WorkspaceController::class, 'students']);
                Route::post('/students', [WorkspaceController::class, 'storeStudent']);
                Route::post('/students/{student}', [WorkspaceController::class, 'updateStudent'])->whereNumber('student');
                Route::delete('/students/{student}', [WorkspaceController::class, 'destroyStudent'])->whereNumber('student');
                Route::get('/students/{student}', [WorkspaceController::class, 'showStudent'])->whereNumber('student');
                Route::get('/students/{student}/photo', [WorkspaceController::class, 'studentPhoto'])->whereNumber('student');
            });

            Route::middleware('module.permission:teachers')->group(function (): void {
                Route::middleware('permission:teachers.view')->group(function (): void {
                    Route::get('/teachers', [WorkspaceController::class, 'teachers']);
                    Route::get('/teachers/{teacher}', [WorkspaceController::class, 'showTeacher'])->whereNumber('teacher');
                    Route::get('/teachers/{teacher}/photo', [WorkspaceController::class, 'teacherPhoto'])->whereNumber('teacher');
                });
                Route::middleware('permission:teachers.create')->post('/teachers', [WorkspaceController::class, 'storeTeacher']);
                Route::middleware('permission:teachers.edit')->post('/teachers/{teacher}', [WorkspaceController::class, 'updateTeacher'])->whereNumber('teacher');
                Route::middleware('permission:teachers.delete')->delete('/teachers/{teacher}', [WorkspaceController::class, 'destroyTeacher'])->whereNumber('teacher');
            });

            Route::middleware('module.permission:staff')->group(function (): void {
                Route::get('/staff-summary', [StaffController::class, 'summary']);
                Route::get('/staff', [StaffController::class, 'index']);
                Route::post('/staff', [StaffController::class, 'store']);
                Route::get('/staff/{staff}', [StaffController::class, 'show'])->whereNumber('staff');
                Route::post('/staff/{staff}', [StaffController::class, 'update'])->whereNumber('staff');
                Route::delete('/staff/{staff}', [StaffController::class, 'destroy'])->whereNumber('staff');
                Route::patch('/staff/{staff}/status', [StaffController::class, 'changeStatus'])->whereNumber('staff');
                Route::get('/staff/{staff}/photo', [StaffController::class, 'photo'])->whereNumber('staff');
                Route::post('/staff/{staff}/documents', [StaffController::class, 'uploadDocument'])->whereNumber('staff');
                Route::get('/staff/{staff}/documents/{document}', [StaffController::class, 'downloadDocument'])->whereNumber('staff')->whereNumber('document');
                Route::delete('/staff/{staff}/documents/{document}', [StaffController::class, 'destroyDocument'])->whereNumber('staff')->whereNumber('document');

                Route::get('/staff-departments', [StaffDepartmentController::class, 'index']);
                Route::post('/staff-departments', [StaffDepartmentController::class, 'store']);
                Route::patch('/staff-departments/{department}', [StaffDepartmentController::class, 'update'])->whereNumber('department');
                Route::delete('/staff-departments/{department}', [StaffDepartmentController::class, 'destroy'])->whereNumber('department');

                Route::get('/staff-designations', [StaffDesignationController::class, 'index']);
                Route::post('/staff-designations', [StaffDesignationController::class, 'store']);
                Route::patch('/staff-designations/{designation}', [StaffDesignationController::class, 'update'])->whereNumber('designation');
                Route::delete('/staff-designations/{designation}', [StaffDesignationController::class, 'destroy'])->whereNumber('designation');
            });

            Route::middleware('module.permission:staff,attendance')->group(function (): void {
                Route::get('/staff-attendance', [StaffAttendanceController::class, 'index']);
                Route::post('/staff-attendance', [StaffAttendanceController::class, 'store']);
                Route::get('/staff-leaves', [StaffAttendanceController::class, 'leaves']);
                Route::post('/staff-leaves', [StaffAttendanceController::class, 'storeLeave']);
                Route::patch('/staff-leaves/{leave}', [StaffAttendanceController::class, 'reviewLeave'])->whereNumber('leave');
            });

            Route::middleware('module.permission:academics,marks')->group(function (): void {
                Route::get('/classes', [WorkspaceController::class, 'classes']);
                Route::get('/subjects', [WorkspaceController::class, 'subjects']);
                Route::get('/sessions', [WorkspaceController::class, 'sessions']);
                Route::get('/academic-sessions', [AcademicRecordController::class, 'sessions']);
                Route::get('/classes/{schoolClass}/students', [AcademicRecordController::class, 'classStudents'])->whereNumber('schoolClass');
                Route::get('/student-enrollments', [AcademicRecordController::class, 'studentEnrollments']);
                Route::get('/class-subjects', [AcademicRecordController::class, 'classSubjects']);
                Route::get('/timetable-periods', [AcademicRecordController::class, 'timetablePeriods']);
                Route::get('/timetable-entries', [AcademicRecordController::class, 'timetableEntries']);
                Route::get('/grading-scales', [AcademicRecordController::class, 'gradingScales']);
            });

            Route::middleware('module.permission:academics')->group(function (): void {
                Route::get('/sessions', [WorkspaceController::class, 'sessions']);
                Route::get('/academic-sessions', [AcademicRecordController::class, 'sessions']);
                Route::post('/sessions', [WorkspaceController::class, 'storeSession']);
                Route::post('/academic-sessions', [AcademicRecordController::class, 'storeSession']);
                Route::patch('/academic-sessions/{academicSession}', [AcademicRecordController::class, 'updateSession'])->whereNumber('academicSession');
                Route::post('/academic-sessions/{academicSession}/archive', [AcademicRecordController::class, 'archiveSession'])->whereNumber('academicSession');
                Route::post('/academic-sessions/{academicSession}/set-current', [AcademicRecordController::class, 'setCurrentSession'])->whereNumber('academicSession');
                Route::post('/classes', [WorkspaceController::class, 'storeClass']);
                Route::patch('/classes/{schoolClass}', [AcademicRecordController::class, 'updateClass'])->whereNumber('schoolClass');
                Route::delete('/classes/{schoolClass}', [AcademicRecordController::class, 'destroyClass'])->whereNumber('schoolClass');
                Route::post('/sections', [AcademicRecordController::class, 'storeSection']);
                Route::patch('/sections/{section}', [AcademicRecordController::class, 'updateSection'])->whereNumber('section');
                Route::delete('/sections/{section}', [AcademicRecordController::class, 'destroySection'])->whereNumber('section');
                Route::patch('/students/{student}/enrollment', [AcademicRecordController::class, 'enroll'])->whereNumber('student');
                Route::post('/subjects', [WorkspaceController::class, 'storeSubject']);
                Route::patch('/subjects/{subject}', [AcademicRecordController::class, 'updateSubject'])->whereNumber('subject');
                Route::delete('/subjects/{subject}', [AcademicRecordController::class, 'destroySubject'])->whereNumber('subject');
                Route::post('/class-subjects', [AcademicRecordController::class, 'assignSubject']);
                Route::delete('/class-subjects/{classSubject}', [AcademicRecordController::class, 'destroyClassSubject'])->whereNumber('classSubject');

                Route::post('/timetable-periods', [AcademicRecordController::class, 'storeTimetablePeriod']);
                Route::patch('/timetable-periods/{timetablePeriod}', [AcademicRecordController::class, 'updateTimetablePeriod'])->whereNumber('timetablePeriod');
                Route::delete('/timetable-periods/{timetablePeriod}', [AcademicRecordController::class, 'destroyTimetablePeriod'])->whereNumber('timetablePeriod');
                Route::post('/timetable-entries', [AcademicRecordController::class, 'storeTimetableEntry']);
                Route::patch('/timetable-entries/{timetableEntry}', [AcademicRecordController::class, 'updateTimetableEntry'])->whereNumber('timetableEntry');
                Route::delete('/timetable-entries/{timetableEntry}', [AcademicRecordController::class, 'destroyTimetableEntry'])->whereNumber('timetableEntry');

                Route::post('/grading-scales', [AcademicRecordController::class, 'storeGradingScale']);
                Route::patch('/grading-scales/{gradingScale}', [AcademicRecordController::class, 'updateGradingScale'])->whereNumber('gradingScale');
                Route::delete('/grading-scales/{gradingScale}', [AcademicRecordController::class, 'destroyGradingScale'])->whereNumber('gradingScale');
            });

            Route::middleware('module.permission:marks')->group(function (): void {
                Route::get('/examinations', [AcademicRecordController::class, 'examinations']);
                Route::get('/examinations/{examination}/subjects', [AcademicRecordController::class, 'examinationSubjects'])->whereNumber('examination');
                Route::get('/examinations/{examination}/results', [AcademicRecordController::class, 'results'])->whereNumber('examination');
            });

            Route::middleware('permission:academics.manage')->group(function (): void {
                Route::post('/examinations', [AcademicRecordController::class, 'storeExamination']);
                Route::patch('/examinations/{examination}', [AcademicRecordController::class, 'updateExamination'])->whereNumber('examination');
                Route::delete('/examinations/{examination}', [AcademicRecordController::class, 'destroyExamination'])->whereNumber('examination');
                Route::post('/examinations/{examination}/subjects', [AcademicRecordController::class, 'storeExaminationSubject'])->whereNumber('examination');
                Route::delete('/examination-subjects/{examinationSubject}', [AcademicRecordController::class, 'destroyExaminationSubject'])->whereNumber('examinationSubject');
            });

            Route::middleware('permission:marks.enter')->group(function (): void {
                Route::post('/examinations/{examination}/marks', [AcademicRecordController::class, 'storeMarks'])->whereNumber('examination');
            });

            Route::middleware('permission:marks.publish')->group(function (): void {
                Route::post('/examinations/{examination}/publish', [AcademicRecordController::class, 'publish'])->whereNumber('examination');
                Route::post('/examinations/{examination}/workflow', [AcademicRecordController::class, 'markWorkflow'])->whereNumber('examination');
            });

            Route::middleware('module.permission:attendance')->group(function (): void {
                Route::get('/attendance', [WorkspaceController::class, 'attendance']);
                Route::post('/attendance', [WorkspaceController::class, 'storeAttendance']);
                Route::middleware('permission:attendance.manage')->post('/attendance/bulk', [WorkspaceController::class, 'storeBulkAttendance']);
            });

            Route::middleware('permission:attendance.manage')->group(function (): void {
                Route::get('/teacher-attendance', [TeacherAttendanceController::class, 'index']);
                Route::get('/teacher-attendance/summary', [TeacherAttendanceController::class, 'summary']);
                Route::post('/teacher-attendance', [TeacherAttendanceController::class, 'store']);
                Route::post('/teacher-attendance/bulk', [TeacherAttendanceController::class, 'bulkStore']);
                Route::get('/teacher-attendance/history', [TeacherAttendanceController::class, 'history']);
                Route::get('/teacher-attendance/statistics', [TeacherAttendanceController::class, 'statistics']);
                Route::get('/teacher-attendance/{teacherAttendance}', [TeacherAttendanceController::class, 'show'])->whereNumber('teacherAttendance');
                Route::patch('/teacher-attendance/{teacherAttendance}', [TeacherAttendanceController::class, 'update'])->whereNumber('teacherAttendance');
                Route::delete('/teacher-attendance/{teacherAttendance}', [TeacherAttendanceController::class, 'destroy'])->whereNumber('teacherAttendance');
            });

            Route::middleware('module.permission:finance')->group(function (): void {
                Route::get('/invoices', [FinanceController::class, 'invoices']);
                Route::get('/invoices/{invoice}', [FinanceController::class, 'showInvoice'])->whereNumber('invoice');
                Route::get('/payments', [FinanceController::class, 'payments']);
                Route::get('/payments/{payment}', [FinanceController::class, 'showPayment'])->whereNumber('payment');
                Route::get('/fee-structures', [FeeController::class, 'structures']);
                Route::get('/fee-structures/{feeStructure}', [FeeController::class, 'showStructure'])->whereNumber('feeStructure');
                Route::get('/payment-methods', [FeeController::class, 'paymentMethods']);
                Route::get('/finance/lookups', [FinanceController::class, 'lookups']);
                Route::get('/finance/students', [FinanceController::class, 'students']);
                Route::get('/finance/students/{student}/bill-options', [FinanceController::class, 'studentBillOptions'])->whereNumber('student');
                Route::get('/outstanding-fees', [FinanceController::class, 'outstanding']);
                Route::post('/outstanding-fees/{invoice}/reminders', [FinanceController::class, 'sendReminder'])->whereNumber('invoice');
            });

            Route::middleware('permission:reports.view')->group(function (): void {
                Route::get('/reports/lookups', [InstitutionReportController::class, 'lookups']);
                Route::get('/reports/analytics', [InstitutionReportController::class, 'analytics']);
                Route::get('/reports/students', [InstitutionReportController::class, 'students']);
                Route::get('/reports/students/export', [InstitutionReportController::class, 'exportStudents']);
                Route::get('/reports/teachers', [InstitutionReportController::class, 'teachers']);
                Route::get('/reports/teachers/export', [InstitutionReportController::class, 'exportTeachers']);
                Route::get('/reports/attendance', [InstitutionReportController::class, 'attendance']);
                Route::get('/reports/attendance/export', [InstitutionReportController::class, 'exportAttendance']);
                Route::get('/reports/marks', [InstitutionReportController::class, 'marks']);
                Route::get('/reports/marks/export', [InstitutionReportController::class, 'exportMarks']);
            });

            Route::middleware('module.permission:finance')->group(function (): void {
                Route::get('/fee-summary', [FeeController::class, 'summary']);
                Route::get('/financial-reports', [FinanceController::class, 'reports']);
                Route::get('/financial-reports/export', [FinanceController::class, 'exportReport']);

                Route::get('/fee-categories', [FeeController::class, 'categories']);
                Route::post('/fee-categories', [FeeController::class, 'storeCategory']);
                Route::get('/fee-categories/{feeCategory}', [FeeController::class, 'showCategory'])->whereNumber('feeCategory');
                Route::match(['put', 'patch'], '/fee-categories/{feeCategory}', [FeeController::class, 'updateCategory'])->whereNumber('feeCategory');
                Route::delete('/fee-categories/{feeCategory}', [FeeController::class, 'destroyCategory'])->whereNumber('feeCategory');

                Route::post('/fee-structures', [FeeController::class, 'storeStructure']);
                Route::match(['put', 'patch'], '/fee-structures/{feeStructure}', [FeeController::class, 'updateStructure'])->whereNumber('feeStructure');
                Route::delete('/fee-structures/{feeStructure}', [FeeController::class, 'destroyStructure'])->whereNumber('feeStructure');

                Route::get('/scholarships', [FeeController::class, 'scholarships']);
                Route::post('/scholarships', [FeeController::class, 'storeScholarship']);
                Route::match(['put', 'patch'], '/scholarships/{scholarship}', [FeeController::class, 'updateScholarship'])->whereNumber('scholarship');
                Route::delete('/scholarships/{scholarship}', [FeeController::class, 'destroyScholarship'])->whereNumber('scholarship');

                Route::get('/late-fee-settings', [FeeController::class, 'lateFeeSettings']);
                Route::match(['post', 'put', 'patch'], '/late-fee-settings', [FeeController::class, 'updateLateFeeSettings']);

                Route::post('/payment-methods', [FeeController::class, 'storePaymentMethod']);
                Route::match(['put', 'patch'], '/payment-methods/{paymentMethod}', [FeeController::class, 'updatePaymentMethod'])->whereNumber('paymentMethod');
                Route::delete('/payment-methods/{paymentMethod}', [FeeController::class, 'destroyPaymentMethod'])->whereNumber('paymentMethod');

                Route::post('/fee-plans', [AcademicRecordController::class, 'storeFeePlan']);
                Route::post('/invoices', [FinanceController::class, 'storeInvoice']);
                Route::post('/student-bills', [FinanceController::class, 'storeStudentBill']);
                Route::patch('/invoices/{invoice}', [FinanceController::class, 'updateInvoice'])->whereNumber('invoice');
                Route::post('/invoices/{invoice}/cancel', [FinanceController::class, 'cancelInvoice'])->whereNumber('invoice');
                Route::get('/ledger', [WorkspaceController::class, 'ledger']);
                Route::get('/expenses/summary', [ExpenseController::class, 'summary']);
                Route::get('/expenses/categories', [ExpenseController::class, 'categories']);
                Route::get('/expenses/reports', [ExpenseController::class, 'reports']);
                Route::get('/expenses/export', [ExpenseController::class, 'export']);
                Route::get('/expenses', [ExpenseController::class, 'index']);
                Route::post('/expenses', [ExpenseController::class, 'store']);
                Route::get('/expenses/{expense}', [ExpenseController::class, 'show'])->whereNumber('expense');
                Route::match(['put', 'patch', 'post'], '/expenses/{expense}', [ExpenseController::class, 'update'])->whereNumber('expense');
                Route::post('/expenses/{expense}/approve', [ExpenseController::class, 'approve'])->whereNumber('expense');
                Route::post('/expenses/{expense}/reject', [ExpenseController::class, 'reject'])->whereNumber('expense');
                Route::post('/expenses/{expense}/pay', [ExpenseController::class, 'pay'])->whereNumber('expense');
                Route::get('/expenses/{expense}/receipt', [ExpenseController::class, 'receipt'])->whereNumber('expense');
                Route::post('/payments/{payment}/verify', [FinanceController::class, 'verifyPayment'])->whereNumber('payment');
                Route::post('/payments/{payment}/reverse', [FinanceController::class, 'reversePayment'])->whereNumber('payment');
            });

            Route::middleware('permission:finance.collect')->group(function (): void {
                Route::post('/invoices/{invoice}/payments', [FinanceController::class, 'storePayment'])->whereNumber('invoice');
            });

            Route::middleware('module.permission:notices')->group(function (): void {
                Route::get('/notices', [WorkspaceController::class, 'notices']);
                Route::post('/notices', [WorkspaceController::class, 'storeNotice']);
                Route::get('/notices/{notice}', [WorkspaceController::class, 'showNotice'])->whereNumber('notice');
                Route::patch('/notices/{notice}', [WorkspaceController::class, 'updateNotice'])->whereNumber('notice');
                Route::delete('/notices/{notice}', [WorkspaceController::class, 'destroyNotice'])->whereNumber('notice');

                Route::get('/documents', [InstitutionDocumentController::class, 'index']);
                Route::post('/documents', [InstitutionDocumentController::class, 'store']);
                Route::get('/documents/{institutionDocument}', [InstitutionDocumentController::class, 'show'])->whereNumber('institutionDocument');
                Route::patch('/documents/{institutionDocument}', [InstitutionDocumentController::class, 'update'])->whereNumber('institutionDocument');
                Route::get('/documents/{institutionDocument}/preview', [InstitutionDocumentController::class, 'preview'])->whereNumber('institutionDocument');
                Route::get('/documents/{institutionDocument}/download', [InstitutionDocumentController::class, 'download'])->whereNumber('institutionDocument');
                Route::delete('/documents/{institutionDocument}', [InstitutionDocumentController::class, 'destroy'])->whereNumber('institutionDocument');
            });
        });
});
