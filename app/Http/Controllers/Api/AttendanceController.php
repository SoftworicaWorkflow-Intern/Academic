<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AcademicClass;
use App\Models\AcademicSession;
use App\Models\AttendanceAuditLog;
use App\Models\AttendanceSetting;
use App\Models\Section;
use App\Models\Student;
use App\Models\StudentAttendance;
use App\Models\Teacher;
use App\Models\TeacherAttendance;
use App\Services\InstitutionContext;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AttendanceController extends Controller
{
    public function __construct(private InstitutionContext $institutionContext) {}

    public function metadata(Request $request)
    {
        $institutionId = $this->institutionContext->current()->getKey();

        return response()->json([
            'sessions' => AcademicSession::query()
                ->where('institution_id', $institutionId)->orderByDesc('is_current')->orderByDesc('start_date')->get(),
            'classes' => AcademicClass::query()
                ->where('institution_id', $institutionId)->orderBy('name')->get(),
            'sections' => Section::query()
                ->where('institution_id', $institutionId)->orderBy('name')->get(),
            'periods' => DB::table('attendance_periods')->where('institution_id', $institutionId)->orderBy('sort_order')->get(),
        ]);
    }

    public function studentAttendance(Request $request)
    {
        $institutionId = $this->institutionContext->current()->getKey();
        $validated = $request->validate([
            'academic_session_id' => ['required', 'integer'],
            'class_id' => ['required', 'integer'],
            'section_id' => ['required', 'integer'],
            'attendance_date' => ['required', 'date'],
            'period_id' => ['nullable', 'integer'],
        ]);

        $students = Student::query()
            ->where('institution_id', $institutionId)
            ->where('academic_session_id', $validated['academic_session_id'])
            ->where('academic_class_id', $validated['class_id'])
            ->where('section_id', $validated['section_id'])
            ->where('status', 'active')
            ->orderBy('roll_number')
            ->get();

        $attendanceQuery = StudentAttendance::query()
            ->where('institution_id', $institutionId)
            ->whereDate('attendance_date', $validated['attendance_date'])
            ->whereIn('student_id', $students->pluck('id'));

        if (! empty($validated['period_id'])) {
            $attendanceQuery->where('attendance_period_id', $validated['period_id']);
        } else {
            $attendanceQuery->whereNull('attendance_period_id');
        }

        $attendance = $attendanceQuery->get()->keyBy('student_id');
        $rows = $students->map(fn (Student $student) => [
            'id' => $student->id,
            'roll_number' => $student->roll_number,
            'admission_number' => $student->admission_number,
            'full_name' => $student->full_name,
            'photo_url' => $student->photo_url,
            'class_name' => $student->academicClass?->name,
            'section_name' => $student->section?->name,
            'attendance' => $attendance->get($student->id),
        ]);

        $counts = collect(['present' => 0, 'absent' => 0, 'late' => 0, 'leave' => 0]);
        foreach ($attendance as $record) {
            $counts[$record->status] = ($counts[$record->status] ?? 0) + 1;
        }
        $marked = $attendance->count();
        $percentage = $marked === 0 ? 0 : round((($counts['present'] + $counts['late']) / $marked) * 100, 1);

        return response()->json([
            'students' => $rows,
            'summary' => [
                'total' => $students->count(),
                'present' => $counts['present'],
                'absent' => $counts['absent'],
                'late' => $counts['late'],
                'leave' => $counts['leave'],
                'percentage' => $percentage,
            ],
        ]);
    }

    public function saveStudentAttendance(Request $request)
    {
        $user = $request->user();
        $institutionId = $this->institutionContext->current()->getKey();

        abort_unless(
            $user?->hasAnyRole(['institution-admin', 'academic-staff', 'teacher']),
            403,
        );

        $validated = $request->validate([
            'academic_session_id' => ['required', 'integer'],
            'class_id' => ['required', 'integer'],
            'section_id' => ['required', 'integer'],
            'attendance_date' => ['required', 'date'],
            'period_id' => ['nullable', 'integer'],
            'submitted' => ['sometimes', 'boolean'],
            'records' => ['required', 'array', 'min:1'],
            'records.*.student_id' => ['required', 'integer'],
            'records.*.status' => ['required', 'in:present,absent,late,leave'],
            'records.*.check_in_time' => ['nullable', 'date_format:H:i'],
            'records.*.remarks' => ['nullable', 'string', 'max:1000'],
        ]);

        $session = AcademicSession::query()
            ->where('institution_id', $institutionId)
            ->whereKey($validated['academic_session_id'])
            ->firstOrFail();

        if (
            Carbon::parse($validated['attendance_date'])->lt($session->start_date)
            || Carbon::parse($validated['attendance_date'])->gt($session->end_date)
        ) {
            abort(422, 'The attendance date is outside the academic session.');
        }

        if ($user->hasRole('teacher') && ! $user->hasRole('institution-admin')) {
            $hasAssignment = DB::table('teacher_class_assignments')
                ->join('teachers', 'teachers.id', '=', 'teacher_class_assignments.teacher_id')
                ->where('teacher_class_assignments.institution_id', $institutionId)
                ->where('teachers.user_id', $user->id)
                ->where('teacher_class_assignments.academic_class_id', $validated['class_id'])
                ->where(function ($query) use ($validated) {
                    $query->whereNull('teacher_class_assignments.section_id')
                        ->orWhere('teacher_class_assignments.section_id', $validated['section_id']);
                })
                ->exists();

            abort_unless($hasAssignment, 403, 'You are not assigned to this class and section.');
        }

        $setting = AttendanceSetting::query()->firstOrCreate(
            ['institution_id' => $institutionId],
            ['default_method' => 'daily', 'late_grace_minutes' => 10, 'student_low_attendance_threshold' => 75],
        );

        DB::transaction(function () use ($validated, $institutionId, $user, $setting) {
            foreach ($validated['records'] as $record) {
                $student = Student::query()
                    ->where('institution_id', $institutionId)
                    ->whereKey($record['student_id'])
                    ->where('academic_session_id', $validated['academic_session_id'])
                    ->where('academic_class_id', $validated['class_id'])
                    ->where('section_id', $validated['section_id'])
                    ->firstOrFail();

                if ($setting->require_absent_remarks && $record['status'] === 'absent' && empty($record['remarks'])) {
                    abort(422, 'Remarks are required for absent students.');
                }

                $before = StudentAttendance::query()
                    ->where('institution_id', $institutionId)
                    ->where('student_id', $student->id)
                    ->where('academic_session_id', $validated['academic_session_id'])
                    ->whereDate('attendance_date', $validated['attendance_date'])
                    ->when(! empty($validated['period_id']), fn ($query) => $query->where('attendance_period_id', $validated['period_id']))
                    ->when(empty($validated['period_id']), fn ($query) => $query->whereNull('attendance_period_id'))
                    ->first();

                if ($before && ! $setting->allow_editing) {
                    abort(403, 'Attendance editing is disabled.');
                }

                $values = [
                    'institution_id' => $institutionId,
                    'student_id' => $student->id,
                    'academic_session_id' => $validated['academic_session_id'],
                    'academic_class_id' => $validated['class_id'],
                    'section_id' => $validated['section_id'],
                    'attendance_period_id' => $validated['period_id'] ?? null,
                    'attendance_date' => $validated['attendance_date'],
                    'status' => $record['status'],
                    'check_in_time' => $record['check_in_time'] ?? null,
                    'remarks' => $record['remarks'] ?? null,
                    'marked_by' => $user->id,
                ];

                $attendance = StudentAttendance::query()->updateOrCreate(
                    [
                        'institution_id' => $institutionId,
                        'student_id' => $student->id,
                        'academic_session_id' => $validated['academic_session_id'],
                        'attendance_date' => $validated['attendance_date'],
                        'attendance_period_id' => $validated['period_id'] ?? null,
                    ],
                    $values,
                );

                AttendanceAuditLog::query()->create([
                    'institution_id' => $institutionId,
                    'user_id' => $user->id,
                    'attendance_type' => 'student',
                    'attendance_id' => $attendance->id,
                    'action' => $before ? 'updated' : 'created',
                    'before' => $before?->only([
                        'status', 'check_in_time', 'remarks', 'marked_by',
                    ]),
                    'after' => $attendance->only([
                        'status', 'check_in_time', 'remarks', 'marked_by',
                    ]),
                ]);
            }
        });

        return response()->json(['message' => 'Student attendance saved successfully.']);
    }

    public function teacherAttendance(Request $request)
    {
        $institutionId = $this->institutionContext->current()->getKey();
        $date = $request->validate(['attendance_date' => ['required', 'date']])['attendance_date'];

        $teachers = Teacher::query()
            ->where('institution_id', $institutionId)
            ->where('status', 'active')
            ->when($request->filled('department'), fn ($query) => $query->where('department', $request->string('department')))
            ->orderBy('full_name')
            ->get();

        $attendance = TeacherAttendance::query()
            ->where('institution_id', $institutionId)
            ->whereDate('attendance_date', $date)
            ->get()
            ->keyBy('teacher_id');

        $rows = $teachers->map(fn (Teacher $teacher) => [
            'id' => $teacher->id,
            'employee_id' => $teacher->employee_id,
            'full_name' => $teacher->full_name,
            'photo_url' => $teacher->photo_url,
            'department' => $teacher->department,
            'designation' => $teacher->designation,
            'attendance' => $attendance->get($teacher->id),
        ]);

        $counts = collect(['present' => 0, 'absent' => 0, 'late' => 0, 'half_day' => 0, 'leave' => 0]);
        foreach ($attendance as $record) {
            $counts[$record->status] = ($counts[$record->status] ?? 0) + 1;
        }
        $marked = $attendance->count();

        return response()->json([
            'teachers' => $rows,
            'summary' => [
                'total' => $teachers->count(),
                'present' => $counts['present'],
                'absent' => $counts['absent'],
                'late' => $counts['late'],
                'half_day' => $counts['half_day'],
                'leave' => $counts['leave'],
                'percentage' => $marked === 0 ? 0 : round((($counts['present'] + $counts['late'] + $counts['half_day'] * 0.5) / $marked) * 100, 1),
            ],
        ]);
    }

    public function saveTeacherAttendance(Request $request)
    {
        $user = $request->user();
        $institutionId = $this->institutionContext->current()->getKey();
        abort_unless($user?->hasAnyRole(['institution-admin', 'academic-staff']), 403);

        $validated = $request->validate([
            'attendance_date' => ['required', 'date'],
            'records' => ['required', 'array', 'min:1'],
            'records.*.teacher_id' => ['required', 'integer'],
            'records.*.status' => ['required', 'in:present,absent,late,half_day,leave'],
            'records.*.check_in_time' => ['nullable', 'date_format:H:i'],
            'records.*.check_out_time' => ['nullable', 'date_format:H:i'],
            'records.*.remarks' => ['nullable', 'string', 'max:1000'],
        ]);

        $setting = AttendanceSetting::query()->firstOrCreate(
            ['institution_id' => $institutionId],
            ['default_method' => 'daily', 'late_grace_minutes' => 10, 'student_low_attendance_threshold' => 75],
        );

        DB::transaction(function () use ($validated, $institutionId, $user, $setting) {
            foreach ($validated['records'] as $record) {
                $teacher = Teacher::query()
                    ->where('institution_id', $institutionId)
                    ->whereKey($record['teacher_id'])
                    ->firstOrFail();

                $before = TeacherAttendance::query()
                    ->where('institution_id', $institutionId)
                    ->where('teacher_id', $teacher->id)
                    ->whereDate('attendance_date', $validated['attendance_date'])
                    ->first();

                if ($before && ! $setting->allow_editing) {
                    abort(403, 'Attendance editing is disabled.');
                }

                $workingMinutes = null;
                if (! empty($record['check_in_time']) && ! empty($record['check_out_time'])) {
                    $checkIn = Carbon::createFromFormat('H:i', $record['check_in_time']);
                    $checkOut = Carbon::createFromFormat('H:i', $record['check_out_time']);
                    $workingMinutes = $checkOut->greaterThan($checkIn)
                        ? (int) $checkIn->diffInMinutes($checkOut)
                        : 0;
                }

                $status = $record['status'];
                if (
                    $status === 'present'
                    && ! empty($record['check_in_time'])
                    && ! empty($setting->teacher_check_in_time)
                    && Carbon::createFromFormat('H:i', $record['check_in_time'])
                        ->greaterThan(Carbon::createFromFormat('H:i', $setting->teacher_check_in_time)->addMinutes($setting->late_grace_minutes))
                ) {
                    $status = 'late';
                }

                $values = [
                    'institution_id' => $institutionId,
                    'teacher_id' => $teacher->id,
                    'attendance_date' => $validated['attendance_date'],
                    'status' => $status,
                    'check_in_time' => $record['check_in_time'] ?? null,
                    'check_out_time' => $record['check_out_time'] ?? null,
                    'working_minutes' => $workingMinutes,
                    'remarks' => $record['remarks'] ?? null,
                    'marked_by' => $user->id,
                ];

                $attendance = TeacherAttendance::query()->updateOrCreate(
                    [
                        'institution_id' => $institutionId,
                        'teacher_id' => $teacher->id,
                        'attendance_date' => $validated['attendance_date'],
                    ],
                    $values,
                );

                AttendanceAuditLog::query()->create([
                    'institution_id' => $institutionId,
                    'user_id' => $user->id,
                    'attendance_type' => 'teacher',
                    'attendance_id' => $attendance->id,
                    'action' => $before ? 'updated' : 'created',
                    'before' => $before?->only(['status', 'check_in_time', 'check_out_time', 'working_minutes', 'remarks', 'marked_by']),
                    'after' => $attendance->only(['status', 'check_in_time', 'check_out_time', 'working_minutes', 'remarks', 'marked_by']),
                ]);
            }
        });

        return response()->json(['message' => 'Teacher attendance saved successfully.']);
    }

    public function reports(Request $request)
    {
        $institutionId = $this->institutionContext->current()->getKey();
        $reportType = $request->string('report_type')->toString() ?: 'student';
        $start = $request->input('start_date');
        $end = $request->input('end_date');

        if ($reportType === 'teacher') {
            $query = TeacherAttendance::query()
                ->where('institution_id', $institutionId)
                ->with('teacher');
            if ($start) {
                $query->whereDate('attendance_date', '>=', $start);
            }
            if ($end) {
                $query->whereDate('attendance_date', '<=', $end);
            }
            if ($request->filled('teacher_id')) {
                $query->where('teacher_id', $request->integer('teacher_id'));
            }

            $records = $query->get();
            $grouped = $records->groupBy('teacher_id')->map(function ($items) {
                $teacher = $items->first()->teacher;
                $total = $items->count();
                $counts = $items->countBy('status');
                $workingMinutes = $items->sum('working_minutes');
                $percentage = $total === 0 ? 0 : round((($counts['present'] + $counts['late'] + $counts['half_day'] * 0.5) / $total) * 100, 1);

                return [
                    'employee_id' => $teacher?->employee_id,
                    'teacher_name' => $teacher?->full_name,
                    'department' => $teacher?->department,
                    'total_working_days' => $total,
                    'present' => $counts['present'],
                    'absent' => $counts['absent'],
                    'late' => $counts['late'],
                    'half_day' => $counts['half_day'],
                    'leave' => $counts['leave'],
                    'total_working_hours' => round($workingMinutes / 60, 1),
                    'attendance_percentage' => $percentage,
                ];
            })->values();

            $summary = [
                'working_days' => $records->pluck('attendance_date')->unique()->count(),
                'average_attendance' => $grouped->avg('attendance_percentage') ?? 0,
                'total_absences' => $records->where('status', 'absent')->count(),
                'total_late' => $records->where('status', 'late')->count(),
            ];

            return response()->json([
                'report_type' => 'teacher',
                'summary' => $summary,
                'rows' => $grouped,
                'trends' => $records->groupBy(fn ($record) => substr((string) $record->attendance_date, 0, 7))
                    ->map(fn ($items, $month) => [
                        'month' => $month,
                        'present' => $items->whereIn('status', ['present', 'late'])->count(),
                        'absent' => $items->where('status', 'absent')->count(),
                    ])
                    ->sortKeys()->values(),
            ]);
        }

        $query = StudentAttendance::query()
            ->where('institution_id', $institutionId)
            ->with(['student.academicClass', 'student.section']);
        if ($start) {
            $query->whereDate('attendance_date', '>=', $start);
        }
        if ($end) {
            $query->whereDate('attendance_date', '<=', $end);
        }
        if ($request->filled('student_id')) {
            $query->where('student_id', $request->integer('student_id'));
        }
        if ($request->filled('class_id')) {
            $query->where('academic_class_id', $request->integer('class_id'));
        }
        if ($request->filled('section_id')) {
            $query->where('section_id', $request->integer('section_id'));
        }

        $records = $query->get();
        $setting = AttendanceSetting::query()->where('institution_id', $institutionId)->first();
        $threshold = $setting?->student_low_attendance_threshold ?? 75;
        $grouped = $records->groupBy('student_id')->map(function ($items) use ($threshold) {
            $student = $items->first()->student;
            $total = $items->count();
            $counts = $items->countBy('status');
            $percentage = $total === 0 ? 0 : round((($counts['present'] + $counts['late']) / $total) * 100, 1);

            return [
                'roll_number' => $student?->roll_number,
                'admission_number' => $student?->admission_number,
                'student_name' => $student?->full_name,
                'class' => $student?->academicClass?->name,
                'section' => $student?->section?->name,
                'total_working_days' => $total,
                'present' => $counts['present'],
                'absent' => $counts['absent'],
                'late' => $counts['late'],
                'leave' => $counts['leave'],
                'attendance_percentage' => $percentage,
                'low_attendance' => $percentage < $threshold,
            ];
        })->values();

        $summary = [
            'working_days' => $records->pluck('attendance_date')->unique()->count(),
            'average_attendance' => $grouped->avg('attendance_percentage') ?? 0,
            'total_absences' => $records->where('status', 'absent')->count(),
            'total_late' => $records->where('status', 'late')->count(),
        ];

        return response()->json([
            'report_type' => 'student',
            'summary' => $summary,
            'rows' => $grouped,
            'trends' => $records->groupBy(fn ($record) => substr((string) $record->attendance_date, 0, 7))
                ->map(fn ($items, $month) => [
                    'month' => $month,
                    'present' => $items->whereIn('status', ['present', 'late'])->count(),
                    'absent' => $items->where('status', 'absent')->count(),
                ])
                ->sortKeys()->values(),
        ]);
    }

    public function settings(Request $request)
    {
        $institutionId = $this->institutionContext->current()->getKey();
        $setting = AttendanceSetting::query()->firstOrCreate(
            ['institution_id' => $institutionId],
            [
                'default_method' => 'daily',
                'late_grace_minutes' => 10,
                'student_low_attendance_threshold' => 75,
                'allow_editing' => true,
                'require_absent_remarks' => false,
                'enable_check_in_out' => true,
                'working_days' => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
            ],
        );

        if ($request->isMethod('PUT') || $request->isMethod('PATCH')) {
            abort_unless($request->user()?->hasRole('institution-admin'), 403);
            $validated = $request->validate([
                'default_method' => ['required', 'in:daily,period-wise'],
                'school_opening_time' => ['nullable', 'date_format:H:i'],
                'school_closing_time' => ['nullable', 'date_format:H:i'],
                'teacher_check_in_time' => ['nullable', 'date_format:H:i'],
                'teacher_check_out_time' => ['nullable', 'date_format:H:i'],
                'late_grace_minutes' => ['required', 'integer', 'min:0', 'max:180'],
                'student_low_attendance_threshold' => ['required', 'integer', 'min:1', 'max:100'],
                'allow_editing' => ['required', 'boolean'],
                'require_absent_remarks' => ['required', 'boolean'],
                'enable_check_in_out' => ['required', 'boolean'],
                'working_days' => ['required', 'array'],
                'working_days.*' => ['string'],
            ]);
            $setting->update($validated);
        }

        return response()->json(['data' => $setting->fresh()]);
    }

    public function export(Request $request): StreamedResponse
    {
        $institution = $this->institutionContext->current();
        $report = $this->reports($request)->getData(true);
        $format = $request->string('format')->toString() ?: 'csv';

        $headers = $format === 'pdf'
            ? [
                'Content-Type' => 'text/html; charset=UTF-8',
                'Content-Disposition' => 'inline; filename="attendance-report.html"',
            ]
            : [
                'Content-Type' => 'text/csv; charset=UTF-8',
                'Content-Disposition' => 'attachment; filename="attendance-report.csv"',
            ];

        $callback = function () use ($report, $institution, $format) {
            $output = fopen('php://output', 'w');
            if ($format === 'pdf') {
                echo '<!doctype html><html><head><meta charset="utf-8"><title>Attendance Report</title><style>body{font-family:sans-serif}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ddd;padding:8px;font-size:12px}th{background:#eff6ff}@media print{body{margin:20px}}</style></head><body>';
                echo '<h1>'.e($institution->name).' - Attendance Report</h1>';
                echo '<p>Report type: '.e($report['report_type']).'</p>';
                echo '<table><thead><tr>';
                if (! empty($report['rows'])) {
                    foreach (array_keys($report['rows'][0]) as $heading) {
                        echo '<th>'.e(str_replace('_', ' ', ucfirst((string) $heading))).'</th>';
                    }
                    echo '</tr></thead><tbody>';
                    foreach ($report['rows'] as $row) {
                        echo '<tr>';
                        foreach ($row as $value) {
                            echo '<td>'.e(is_bool($value) ? ($value ? 'Yes' : 'No') : (string) $value).'</td>';
                        }
                        echo '</tr>';
                    }
                }
                echo '</tbody></table></body></html>';
                fclose($output);

                return;
            }

            if (! empty($report['rows'])) {
                fputcsv($output, array_keys($report['rows'][0]));
                foreach ($report['rows'] as $row) {
                    fputcsv($output, array_values($row));
                }
            }
            fclose($output);
        };

        return response()->stream($callback, 200, $headers);
    }
}
