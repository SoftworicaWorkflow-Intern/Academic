<?php

use App\Http\Controllers\Api\AttendanceController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\DashboardController;
use Illuminate\Support\Facades\Route;

Route::post('/login', [AuthController::class, 'login'])
    ->middleware('throttle:login')
    ->name('api.login');

Route::middleware('auth:sanctum')->group(function (): void {
    Route::get('/user', [AuthController::class, 'user'])->name('api.user');
    Route::post('/logout', [AuthController::class, 'logout'])->name('api.logout');

    Route::prefix('admin')
        ->middleware(['platform.context', 'permission:platform.access'])
        ->group(function (): void {
            Route::get('/dashboard', [DashboardController::class, 'platform'])
                ->name('api.admin.dashboard');
        });

    Route::prefix('institution')
        ->middleware(['institution.context', 'permission:institution.access'])
        ->group(function (): void {
            Route::get('/dashboard', [DashboardController::class, 'institution'])
                ->name('api.institution.dashboard');
            Route::get('/attendance/metadata', [AttendanceController::class, 'metadata'])
                ->name('api.institution.attendance.metadata');
            Route::get('/attendance/students', [AttendanceController::class, 'studentAttendance'])
                ->name('api.institution.attendance.students');
            Route::post('/attendance/students', [AttendanceController::class, 'saveStudentAttendance'])
                ->name('api.institution.attendance.students.save');
            Route::get('/attendance/teachers', [AttendanceController::class, 'teacherAttendance'])
                ->name('api.institution.attendance.teachers');
            Route::post('/attendance/teachers', [AttendanceController::class, 'saveTeacherAttendance'])
                ->name('api.institution.attendance.teachers.save');
            Route::get('/attendance/reports', [AttendanceController::class, 'reports'])
                ->name('api.institution.attendance.reports');
            Route::get('/attendance/settings', [AttendanceController::class, 'settings'])
                ->name('api.institution.attendance.settings');
            Route::put('/attendance/settings', [AttendanceController::class, 'settings'])
                ->name('api.institution.attendance.settings.update');
            Route::get('/attendance/export', [AttendanceController::class, 'export'])
                ->name('api.institution.attendance.export');
        });
});
