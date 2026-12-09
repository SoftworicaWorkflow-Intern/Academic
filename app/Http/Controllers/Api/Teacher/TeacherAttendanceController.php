<?php

namespace App\Http\Controllers\Api\Teacher;

use App\Http\Controllers\Controller;
use App\Models\Teacher;
use App\Models\TeacherAttendanceRecord;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TeacherAttendanceController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $records = TeacherAttendanceRecord::query()
            ->with(['teacher:id,employee_code,first_name,last_name,department', 'markedBy:id,name'])
            ->when($request->filled('date'), fn ($q) => $q->whereDate('attended_on', $request->string('date')->toString()))
            ->when($request->filled('teacher_id'), fn ($q) => $q->where('teacher_id', $request->integer('teacher_id')))
            ->when($request->filled('status'), fn ($q) => $q->where('status', $request->string('status')->toString()))
            ->when($request->filled('department'), fn ($q) => $q->whereHas('teacher', fn ($sq) => $sq->where('department', $request->string('department')->toString())))
            ->when($request->filled('from'), fn ($q) => $q->whereDate('attended_on', '>=', $request->string('from')->toString()))
            ->when($request->filled('to'), fn ($q) => $q->whereDate('attended_on', '<=', $request->string('to')->toString()))
            ->latest('attended_on')
            ->paginate($request->integer('per_page', 30));

        return response()->json($records);
    }

    public function summary(Request $request): JsonResponse
    {
        $date = $request->filled('date') ? $request->string('date')->toString() : now()->toDateString();

        $totalTeachers = Teacher::query()->where('status', 'active')->count();

        $attendance = TeacherAttendanceRecord::query()
            ->whereDate('attended_on', $date)
            ->get();

        $present = $attendance->where('status', 'present')->count();
        $absent = $attendance->where('status', 'absent')->count();
        $late = $attendance->where('status', 'late')->count();
        $halfDay = $attendance->where('status', 'half_day')->count();
        $onLeave = $attendance->where('status', 'on_leave')->count();

        return response()->json([
            'data' => [
                'date' => $date,
                'total' => $totalTeachers,
                'present' => $present,
                'absent' => $absent,
                'late' => $late,
                'half_day' => $halfDay,
                'on_leave' => $onLeave,
                'not_marked' => $totalTeachers - ($present + $absent + $late + $halfDay + $onLeave),
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'teacher_id' => ['required', 'integer'],
            'attended_on' => ['required', 'date'],
            'status' => ['required', Rule::in(['present', 'absent', 'late', 'half_day', 'on_leave'])],
            'check_in' => ['nullable', 'date_format:H:i,H:i:s'],
            'check_out' => ['nullable', 'date_format:H:i,H:i:s'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        Teacher::query()->findOrFail($validated['teacher_id']);

        $record = TeacherAttendanceRecord::query()->updateOrCreate(
            ['teacher_id' => $validated['teacher_id'], 'attended_on' => $validated['attended_on']],
            [
                'status' => $validated['status'],
                'check_in' => $validated['check_in'] ?? null,
                'check_out' => $validated['check_out'] ?? null,
                'notes' => $validated['notes'] ?? null,
                'marked_by' => $request->user()?->getKey(),
            ],
        );

        return response()->json(['data' => $record->load(['teacher:id,employee_code,first_name,last_name,department', 'markedBy:id,name'])]);
    }

    public function bulkStore(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'attended_on' => ['required', 'date'],
            'records' => ['required', 'array', 'min:1'],
            'records.*.teacher_id' => ['required', 'integer'],
            'records.*.status' => ['required', Rule::in(['present', 'absent', 'late', 'half_day', 'on_leave'])],
            'records.*.check_in' => ['nullable', 'date_format:H:i,H:i:s'],
            'records.*.check_out' => ['nullable', 'date_format:H:i,H:i:s'],
            'records.*.notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $teacherIds = array_column($validated['records'], 'teacher_id');
        $validTeacherCount = Teacher::query()->whereIn('id', array_unique($teacherIds))->count();

        if ($validTeacherCount !== count(array_unique($teacherIds))) {
            throw ValidationException::withMessages([
                'records' => 'One or more selected teachers are not available in this institution.',
            ]);
        }

        $created = [];
        foreach ($validated['records'] as $recordData) {
            $record = TeacherAttendanceRecord::query()->updateOrCreate(
                ['teacher_id' => $recordData['teacher_id'], 'attended_on' => $validated['attended_on']],
                [
                    'status' => $recordData['status'],
                    'check_in' => $recordData['check_in'] ?? null,
                    'check_out' => $recordData['check_out'] ?? null,
                    'notes' => $recordData['notes'] ?? null,
                    'marked_by' => $request->user()?->getKey(),
                ],
            );
            $created[] = $record->load(['teacher:id,employee_code,first_name,last_name,department', 'markedBy:id,name']);
        }

        return response()->json(['data' => $created], 201);
    }

    public function show(TeacherAttendanceRecord $teacherAttendance): JsonResponse
    {
        return response()->json(['data' => $teacherAttendance->load(['teacher:id,employee_code,first_name,last_name,department', 'markedBy:id,name'])]);
    }

    public function update(Request $request, TeacherAttendanceRecord $teacherAttendance): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', Rule::in(['present', 'absent', 'late', 'half_day', 'on_leave'])],
            'check_in' => ['nullable', 'date_format:H:i,H:i:s'],
            'check_out' => ['nullable', 'date_format:H:i,H:i:s'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $teacherAttendance->update([
            'status' => $validated['status'],
            'check_in' => $validated['check_in'] ?? null,
            'check_out' => $validated['check_out'] ?? null,
            'notes' => $validated['notes'] ?? null,
            'marked_by' => $request->user()?->getKey(),
        ]);

        return response()->json(['data' => $teacherAttendance->fresh()->load(['teacher:id,employee_code,first_name,last_name,department', 'markedBy:id,name'])]);
    }

    public function destroy(TeacherAttendanceRecord $teacherAttendance): JsonResponse
    {
        $teacherAttendance->delete();

        return response()->json(['message' => 'Attendance record deleted.']);
    }

    public function history(Request $request): JsonResponse
    {
        $period = $request->string('period', 'daily')->toString();
        $from = $request->filled('from') ? $request->string('from')->toString() : null;
        $to = $request->filled('to') ? $request->string('to')->toString() : null;

        $query = TeacherAttendanceRecord::query()
            ->with('teacher:id,employee_code,first_name,last_name,department');

        if ($from) {
            $query->whereDate('attended_on', '>=', $from);
        }
        if ($to) {
            $query->whereDate('attended_on', '<=', $to);
        }

        $records = $query->latest('attended_on')->paginate($request->integer('per_page', 30));

        return response()->json($records);
    }

    public function statistics(Request $request): JsonResponse
    {
        $period = $request->string('period', 'monthly')->toString();
        $from = $request->filled('from') ? $request->string('from')->toString() : now()->startOfMonth()->toDateString();
        $to = $request->filled('to') ? $request->string('to')->toString() : now()->toDateString();

        $teacherId = $request->filled('teacher_id') ? $request->integer('teacher_id') : null;

        $query = TeacherAttendanceRecord::query()
            ->whereBetween('attended_on', [$from, $to]);

        if ($teacherId) {
            $query->where('teacher_id', $teacherId);
        }

        $records = $query->get();

        $stats = [
            'total_days' => $records->groupBy('attended_on')->count(),
            'total_records' => $records->count(),
            'present' => $records->where('status', 'present')->count(),
            'absent' => $records->where('status', 'absent')->count(),
            'late' => $records->where('status', 'late')->count(),
            'half_day' => $records->where('status', 'half_day')->count(),
            'on_leave' => $records->where('status', 'on_leave')->count(),
        ];

        $stats['attendance_rate'] = $stats['total_records'] > 0
            ? round((($stats['present'] + $stats['late'] + $stats['half_day']) / $stats['total_records']) * 100, 2)
            : 0;

        $monthlyData = $records->groupBy(function ($r) {
            return Carbon::parse($r->attended_on)->format('Y-m');
        })->map(function ($group) {
            $total = $group->count();
            $present = $group->where('status', 'present')->count() +
                       $group->where('status', 'late')->count() +
                       $group->where('status', 'half_day')->count();

            return [
                'label' => Carbon::parse($group->first()->attended_on)->format('M Y'),
                'total' => $total,
                'present' => $present,
                'absent' => $group->where('status', 'absent')->count(),
                'late' => $group->where('status', 'late')->count(),
                'half_day' => $group->where('status', 'half_day')->count(),
                'on_leave' => $group->where('status', 'on_leave')->count(),
                'rate' => $total > 0 ? round(($present / $total) * 100, 2) : 0,
            ];
        })->values();

        return response()->json([
            'data' => [
                'summary' => $stats,
                'monthly' => $monthlyData,
            ],
        ]);
    }
}
