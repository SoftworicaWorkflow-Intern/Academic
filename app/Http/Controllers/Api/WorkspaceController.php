<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AcademicSession;
use App\Models\AttendanceRecord;
use App\Models\ClassSubject;
use App\Models\FeeStructure;
use App\Models\Invoice;
use App\Models\JournalEntry;
use App\Models\Notice;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Models\Role;
use App\Models\SchoolClass;
use App\Models\Section;
use App\Models\Student;
use App\Models\Subject;
use App\Models\Teacher;
use App\Models\User;
use App\Services\FinanceService;
use App\Services\InstitutionContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class WorkspaceController extends Controller
{
    public function students(Request $request): JsonResponse
    {
        $perPage = in_array((int) $request->input('per_page'), [10, 25, 50, 100], true) ? (int) $request->input('per_page') : 10;
        $students = Student::query()
            ->with(['schoolClass:id,name', 'section:id,name,school_class_id', 'academicSession:id,name'])
            ->when($request->filled('search'), function ($query) use ($request): void {
                $search = '%'.$request->string('search')->toString().'%';
                $query->where(function ($inner) use ($search): void {
                    $inner->where('first_name', 'like', $search)
                        ->orWhere('last_name', 'like', $search)
                        ->orWhere('admission_number', 'like', $search)
                        ->orWhere('guardian_name', 'like', $search);
                });
            })
            ->when($request->filled('school_class_id'), fn ($query) => $query->where('school_class_id', $request->integer('school_class_id')))
            ->when($request->filled('section_id'), fn ($query) => $query->where('section_id', $request->integer('section_id')))
            ->when($request->filled('academic_session_id'), fn ($query) => $query->where('academic_session_id', $request->integer('academic_session_id')))
            ->when($request->filled('gender'), fn ($query) => $query->where('gender', $request->string('gender')->toString()))
            ->when($request->filled('status'), fn ($query) => $query->where('status', $request->string('status')->toString()))
            ->latest()
            ->paginate($perPage);

        return response()->json($students);
    }

    public function storeStudent(Request $request, InstitutionContext $context): JsonResponse
    {
        $validated = $this->validateStudent($request, $context->id());
        $validated['admission_number'] = $validated['admission_number'] ?: $this->nextAdmissionNumber();
        $validated['status'] = $validated['status'] ?? 'active';
        $student = Student::query()->create($validated);
        $this->storePhoto($request, $student);

        return response()->json(['data' => $student->fresh(['schoolClass:id,name', 'section:id,name', 'academicSession:id,name'])], 201);
    }

    public function updateStudent(Request $request, int $student, InstitutionContext $context): JsonResponse
    {
        $record = Student::query()->findOrFail($student);
        $validated = $this->validateStudent($request, $context->id(), $record->getKey());
        $record->update($validated);
        $this->storePhoto($request, $record);

        return response()->json(['data' => $record->fresh(['schoolClass:id,name', 'section:id,name', 'academicSession:id,name'])]);
    }

    public function destroyStudent(int $student): JsonResponse
    {
        $record = Student::query()->findOrFail($student);
        $record->update(['status' => 'archived']);
        $record->delete();

        return response()->json(['message' => 'Student archived.']);
    }

    public function showStudent(int $student): JsonResponse
    {
        $record = Student::query()->with([
            'schoolClass:id,name',
            'section:id,name',
            'academicSession:id,name',
            'invoices.payments',
            'attendanceRecords' => fn ($query) => $query->latest('attended_on')->limit(10),
            'marks.subject:id,name',
        ])->findOrFail($student);

        return response()->json(['data' => $record]);
    }

    public function studentPhoto(int $student): StreamedResponse
    {
        $record = Student::query()->findOrFail($student);
        abort_unless($record->photo_path && Storage::disk('local')->exists($record->photo_path), 404);

        return Storage::disk('local')->response($record->photo_path);
    }

    /**
     * @return array<string, mixed>
     */
    private function validateStudent(Request $request, ?int $institutionId, ?int $ignoreId = null): array
    {
        $validated = $request->validate([
            'first_name' => ['required', 'string', 'max:100'],
            'last_name' => ['required', 'string', 'max:100'],
            'admission_number' => ['nullable', 'string', 'max:50', Rule::unique('students', 'admission_number')->where('institution_id', $institutionId)->ignore($ignoreId)],
            'gender' => ['nullable', Rule::in(['female', 'male', 'other'])],
            'date_of_birth' => ['nullable', 'date'],
            'email' => ['nullable', 'email'],
            'guardian_name' => ['nullable', 'string', 'max:255'],
            'guardian_relationship' => ['nullable', 'string', 'max:50'],
            'guardian_phone' => ['nullable', 'string', 'max:30'],
            'guardian_email' => ['nullable', 'email'],
            'academic_session_id' => ['nullable', 'integer'],
            'school_class_id' => ['nullable', 'integer'],
            'section_id' => ['nullable', 'integer'],
            'admission_date' => ['nullable', 'date'],
            'previous_school' => ['nullable', 'string', 'max:255'],
            'province' => ['nullable', 'string', 'max:100'],
            'district' => ['nullable', 'string', 'max:100'],
            'municipality' => ['nullable', 'string', 'max:100'],
            'ward' => ['nullable', 'string', 'max:20'],
            'street' => ['nullable', 'string', 'max:255'],
            'permanent_address' => ['nullable', 'string', 'max:500'],
            'status' => ['nullable', Rule::in(['active', 'graduated', 'transferred', 'archived'])],
            'photo' => ['nullable', 'image', 'max:2048'],
        ]);

        unset($validated['photo']);

        if (! empty($validated['academic_session_id'])) {
            AcademicSession::query()->findOrFail($validated['academic_session_id']);
        }

        if (! empty($validated['school_class_id'])) {
            SchoolClass::query()->findOrFail($validated['school_class_id']);
        }

        if (! empty($validated['section_id'])) {
            $section = Section::query()->findOrFail($validated['section_id']);
            if (! empty($validated['school_class_id']) && $section->school_class_id !== (int) $validated['school_class_id']) {
                throw ValidationException::withMessages(['section_id' => 'This section does not belong to the selected class.']);
            }
        }

        return $validated;
    }

    private function nextAdmissionNumber(): string
    {
        $number = Student::query()->withTrashed()->count() + 1;

        do {
            $code = 'ADM-'.str_pad((string) $number, 4, '0', STR_PAD_LEFT);
            $number++;
        } while (Student::query()->withTrashed()->where('admission_number', $code)->exists());

        return $code;
    }

    private function storePhoto(Request $request, Student $student): void
    {
        if (! $request->hasFile('photo')) {
            return;
        }

        if ($student->photo_path) {
            Storage::disk('local')->delete($student->photo_path);
        }

        $path = $request->file('photo')?->store('students/'.$student->institution_id, 'local');
        $student->update(['photo_path' => $path]);
    }

    public function teachers(): JsonResponse
    {
        $request = request();
        $perPage = in_array((int) $request->input('per_page'), [10, 25, 50, 100], true) ? (int) $request->input('per_page') : 10;

        $query = Teacher::query()
            ->with([
                'classSubjects.subject:id,name',
                'classSubjects.schoolClass:id,name',
            ])
            ->when($request->filled('search'), function ($query) use ($request): void {
                $search = '%'.$request->string('search')->toString().'%';
                $query->where(function ($inner) use ($search): void {
                    $inner->where('first_name', 'like', $search)
                        ->orWhere('last_name', 'like', $search)
                        ->orWhere('employee_code', 'like', $search)
                        ->orWhere('phone', 'like', $search);
                });
            })
            ->when($request->filled('status'), fn ($query) => $query->where('status', $request->string('status')->toString()))
            ->when($request->filled('subject_id'), fn ($query) => $query->whereHas(
                'classSubjects',
                fn ($assignment) => $assignment->where('subject_id', $request->integer('subject_id')),
            ))
            ->when($request->filled('school_class_id'), fn ($query) => $query->whereHas(
                'classSubjects',
                fn ($assignment) => $assignment->where('school_class_id', $request->integer('school_class_id')),
            ));

        $sort = $request->string('sort')->toString();
        if ($sort === 'joining_date') {
            $query->orderBy('joining_date', $request->string('direction')->toString() === 'asc' ? 'asc' : 'desc');
        } elseif ($sort === 'name') {
            $query->orderBy('first_name', $request->string('direction')->toString() === 'desc' ? 'desc' : 'asc')
                ->orderBy('last_name', $request->string('direction')->toString() === 'desc' ? 'desc' : 'asc');
        } else {
            $query->latest();
        }

        $page = $query->paginate($perPage);
        $institutionId = app(InstitutionContext::class)->id();
        $summary = [
            'total' => Teacher::query()->count(),
            'active' => Teacher::query()->where('status', 'active')->count(),
            'inactive' => Teacher::query()->where('status', 'inactive')->count(),
            'new_this_month' => Teacher::query()->where('created_at', '>=', now()->startOfMonth())->count(),
        ];

        $canViewSalary = $institutionId !== null && (
            $request->user()?->can('staff.salary.view')
            || $request->user()?->can('finance.manage')
        );

        $data = collect($page->items())->map(function (Teacher $teacher) use ($canViewSalary): array {
            $record = $teacher->toArray();
            if (! $canViewSalary) {
                unset($record['salary']);
            }

            return $record;
        });

        return response()->json([
            ...$page->toArray(),
            'data' => $data->values(),
            'summary' => $summary,
        ]);
    }

    public function storeTeacher(Request $request, InstitutionContext $context): JsonResponse
    {
        $institutionId = $context->id();
        $validated = $this->validateTeacher($request, $institutionId);
        $validated['employee_code'] = $validated['employee_code'] ?: $this->nextTeacherEmployeeCode();
        $validated['status'] = $validated['status'] ?? 'active';
        $assignments = $validated['assignments'] ?? [];
        unset($validated['photo'], $validated['assignments']);

        $teacher = Teacher::query()->create($validated);
        $this->storeTeacherPhoto($request, $teacher);
        $this->syncTeacherAssignments($teacher, $assignments);

        return response()->json(['data' => $teacher->fresh(['classSubjects.subject:id,name', 'classSubjects.schoolClass:id,name'])], 201);
    }

    public function showTeacher(int $teacher): JsonResponse
    {
        $record = Teacher::query()
            ->with([
                'classSubjects.subject:id,name',
                'classSubjects.schoolClass:id,name',
                'attendanceRecords' => fn ($query) => $query->latest('attended_on')->limit(10),
            ])
            ->findOrFail($teacher);

        $data = $record->toArray();
        $canViewSalary = request()->user()?->can('staff.salary.view') || request()->user()?->can('finance.manage');
        if (! $canViewSalary) {
            unset($data['salary']);
        }

        return response()->json(['data' => $data]);
    }

    public function updateTeacher(Request $request, int $teacher, InstitutionContext $context): JsonResponse
    {
        $record = Teacher::query()->findOrFail($teacher);
        $validated = $this->validateTeacher($request, $context->id(), $record->getKey());
        $hasAssignments = array_key_exists('assignments', $validated);
        $assignments = $validated['assignments'] ?? [];
        unset($validated['photo'], $validated['assignments']);

        $record->update($validated);
        $this->storeTeacherPhoto($request, $record);
        if ($hasAssignments) {
            $this->syncTeacherAssignments($record, $assignments);
        }

        return response()->json(['data' => $record->fresh(['classSubjects.subject:id,name', 'classSubjects.schoolClass:id,name'])]);
    }

    public function destroyTeacher(int $teacher): JsonResponse
    {
        $record = Teacher::query()->findOrFail($teacher);
        ClassSubject::query()->where('teacher_id', $record->getKey())->update(['teacher_id' => null]);
        $record->delete();

        return response()->json(['message' => 'Teacher deleted.']);
    }

    public function teacherPhoto(int $teacher): StreamedResponse
    {
        $record = Teacher::query()->findOrFail($teacher);
        abort_unless($record->photo_path && Storage::disk('local')->exists($record->photo_path), 404);

        return Storage::disk('local')->response($record->photo_path);
    }

    /**
     * @return array<string, mixed>
     */
    private function validateTeacher(Request $request, ?int $institutionId, ?int $ignoreId = null): array
    {
        if (is_string($request->input('assignments'))) {
            $decodedAssignments = json_decode($request->input('assignments'), true);
            $request->merge([
                'assignments' => is_array($decodedAssignments) ? $decodedAssignments : [],
            ]);
        }

        $validated = $request->validate([
            'employee_code' => ['nullable', 'string', 'max:50', Rule::unique('teachers', 'employee_code')->where('institution_id', $institutionId)->ignore($ignoreId)],
            'first_name' => ['required', 'string', 'max:100'],
            'last_name' => ['required', 'string', 'max:100'],
            'gender' => ['nullable', Rule::in(['female', 'male', 'other'])],
            'date_of_birth' => ['nullable', 'date'],
            'email' => ['nullable', 'email'],
            'phone' => ['nullable', 'string', 'max:30'],
            'address' => ['nullable', 'string', 'max:500'],
            'department' => ['nullable', 'string', 'max:100'],
            'qualification' => ['nullable', 'string', 'max:255'],
            'specialization' => ['nullable', 'string', 'max:255'],
            'joining_date' => ['nullable', 'date'],
            'employment_type' => ['nullable', Rule::in(['full_time', 'part_time', 'contract', 'temporary'])],
            'salary' => ['nullable', 'integer', 'min:0'],
            'status' => ['nullable', Rule::in(['active', 'inactive'])],
            'photo' => ['nullable', 'image', 'max:2048'],
            'assignments' => ['sometimes', 'nullable', 'array'],
            'assignments.*.school_class_id' => ['required', 'integer'],
            'assignments.*.section_ids' => ['nullable', 'array'],
            'assignments.*.section_ids.*' => ['integer'],
            'assignments.*.subject_ids' => ['nullable', 'array'],
            'assignments.*.subject_ids.*' => ['integer'],
        ]);

        unset($validated['photo']);

        $canViewSalary = $request->user()?->can('staff.salary.view') || $request->user()?->can('finance.manage');
        if (! $canViewSalary) {
            unset($validated['salary']);
        }

        foreach ($validated['assignments'] ?? [] as $assignment) {
            $schoolClass = SchoolClass::query()->findOrFail($assignment['school_class_id']);
            foreach ($assignment['section_ids'] ?? [] as $sectionId) {
                $section = Section::query()->findOrFail($sectionId);
                if ((int) $section->school_class_id !== (int) $schoolClass->getKey()) {
                    throw ValidationException::withMessages(['assignments' => ['A selected section does not belong to the selected class.']]);
                }
            }
            foreach ($assignment['subject_ids'] ?? [] as $subjectId) {
                Subject::query()->findOrFail($subjectId);
            }
        }

        return $validated;
    }

    private function storeTeacherPhoto(Request $request, Teacher $teacher): void
    {
        if (! $request->hasFile('photo')) {
            return;
        }

        if ($teacher->photo_path) {
            Storage::disk('local')->delete($teacher->photo_path);
        }

        $path = $request->file('photo')?->store('teachers/'.$teacher->institution_id, 'local');
        $teacher->update(['photo_path' => $path]);
    }

    /**
     * @param  array<int, array<string, mixed>>  $assignments
     */
    private function syncTeacherAssignments(Teacher $teacher, array $assignments): void
    {
        ClassSubject::query()->where('teacher_id', $teacher->getKey())->update([
            'teacher_id' => null,
            'applicable_section_ids' => null,
        ]);

        foreach ($assignments as $assignment) {
            $schoolClassId = (int) $assignment['school_class_id'];
            $sectionIds = array_values(array_unique(array_map('intval', $assignment['section_ids'] ?? [])));
            foreach ($assignment['subject_ids'] ?? [] as $subjectId) {
                $subject = Subject::query()->findOrFail((int) $subjectId);
                ClassSubject::query()->updateOrCreate(
                    [
                        'school_class_id' => $schoolClassId,
                        'subject_id' => (int) $subjectId,
                        'academic_session_id' => null,
                    ],
                    [
                        'teacher_id' => $teacher->getKey(),
                        'applicable_section_ids' => $sectionIds ?: null,
                        'full_marks' => $subject->full_marks,
                        'pass_marks' => $subject->pass_marks,
                        'practical_full_marks' => $subject->practical_full_marks,
                        'practical_pass_marks' => $subject->practical_pass_marks,
                    ],
                );
            }
        }
    }

    private function nextTeacherEmployeeCode(): string
    {
        do {
            $code = 'TCH-'.Str::upper(Str::random(8));
        } while (Teacher::query()->where('employee_code', $code)->exists());

        return $code;
    }

    public function sessions(): JsonResponse
    {
        return response()->json(['data' => AcademicSession::query()->orderByDesc('starts_on')->get()]);
    }

    public function storeSession(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'code' => ['nullable', 'string', 'max:30'],
            'starts_on' => ['required', 'date'],
            'registration_starts_on' => ['nullable', 'date'],
            'registration_ends_on' => ['nullable', 'date', 'after_or_equal:registration_starts_on'],
            'ends_on' => ['required', 'date', 'after_or_equal:starts_on'],
            'description' => ['nullable', 'string'],
            'status' => ['nullable', 'string', 'max:30'],
            'is_current' => ['boolean'],
        ]);

        if ($request->boolean('is_current')) {
            AcademicSession::query()->update(['is_current' => false]);
        }

        return response()->json(['data' => AcademicSession::query()->create($validated)], 201);
    }

    public function classes(): JsonResponse
    {
        return response()->json(['data' => SchoolClass::query()->with('sections')->orderBy('name')->get()]);
    }

    public function storeClass(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'code' => ['nullable', 'string', 'max:20'],
            'level' => ['nullable', 'string', 'max:50'],
            'academic_session_id' => ['nullable', 'integer'],
            'teacher_id' => ['nullable', 'integer'],
            'description' => ['nullable', 'string'],
            'default_capacity' => ['nullable', 'integer', 'min:0'],
            'status' => ['nullable', 'string', 'max:30'],
            'section' => ['nullable', 'string', 'max:50'],
        ]);

        $class = SchoolClass::query()->create(collect($validated)->except('section')->all());

        if (! empty($validated['section'])) {
            Section::query()->create([
                'school_class_id' => $class->getKey(),
                'name' => $validated['section'],
            ]);
        }

        return response()->json(['data' => $class->load('sections')], 201);
    }

    public function subjects(): JsonResponse
    {
        return response()->json(['data' => Subject::query()->orderBy('name')->get()]);
    }

    public function storeSubject(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'code' => ['required', 'string', 'max:20'],
            'description' => ['nullable', 'string'],
            'category' => ['nullable', 'string', 'max:50'],
            'subject_type' => ['nullable', 'string', 'max:30'],
            'credit_hours' => ['nullable', 'integer', 'min:0'],
            'full_marks' => ['nullable', 'integer', 'min:0'],
            'pass_marks' => ['nullable', 'integer', 'min:0'],
            'practical_full_marks' => ['nullable', 'integer', 'min:0'],
            'practical_pass_marks' => ['nullable', 'integer', 'min:0'],
            'status' => ['nullable', 'string', 'max:30'],
        ]);

        return response()->json(['data' => Subject::query()->create($validated)], 201);
    }

    public function attendance(Request $request): JsonResponse
    {
        $institutionId = app(InstitutionContext::class)->id();
        $validated = $request->validate([
            'date' => ['nullable', 'date'],
            'school_class_id' => [
                'nullable',
                'integer',
                Rule::exists('school_classes', 'id')->where('institution_id', $institutionId),
            ],
            'section_id' => [
                'nullable',
                'integer',
                Rule::exists('sections', 'id')->where(fn ($query) => $query
                    ->where('institution_id', $institutionId)
                    ->where('school_class_id', $request->input('school_class_id'))),
            ],
        ]);
        $date = $validated['date'] ?? null;
        $schoolClassId = $validated['school_class_id'] ?? null;
        $sectionId = $validated['section_id'] ?? null;
        $summaryDate = $date ?? today()->toDateString();

        $records = AttendanceRecord::query()
            ->with([
                'student:id,first_name,last_name,admission_number,school_class_id,section_id',
                'student.schoolClass:id,name',
                'student.section:id,name',
            ])
            ->when($date !== null, fn ($query) => $query->whereDate('attended_on', $date))
            ->when($schoolClassId !== null || $sectionId !== null, fn ($query) => $query->whereHas(
                'student',
                fn ($studentQuery) => $studentQuery
                    ->when($schoolClassId !== null, fn ($studentQuery) => $studentQuery->where('school_class_id', $schoolClassId))
                    ->when($sectionId !== null, fn ($studentQuery) => $studentQuery->where('section_id', $sectionId)),
            ))
            ->latest('attended_on')
            ->paginate(30);

        $classSummaries = SchoolClass::query()
            ->when($schoolClassId !== null, fn ($query) => $query->whereKey($schoolClassId))
            ->leftJoin('students', function ($join) use ($sectionId): void {
                $join->on('students.school_class_id', '=', 'school_classes.id')
                    ->whereColumn('students.institution_id', 'school_classes.institution_id')
                    ->where('students.status', 'active')
                    ->whereNull('students.deleted_at');
                if ($sectionId !== null) {
                    $join->where('students.section_id', $sectionId);
                }
            })
            ->leftJoin('attendance_records', function ($join) use ($summaryDate): void {
                $join->on('attendance_records.student_id', '=', 'students.id')
                    ->whereColumn('attendance_records.institution_id', 'school_classes.institution_id')
                    ->whereDate('attendance_records.attended_on', $summaryDate);
            })
            ->select('school_classes.id', 'school_classes.name')
            ->selectRaw('COUNT(DISTINCT students.id) as students_total')
            ->selectRaw('COUNT(attendance_records.id) as marked_total')
            ->selectRaw("SUM(CASE WHEN attendance_records.status = 'present' THEN 1 ELSE 0 END) as present")
            ->selectRaw("SUM(CASE WHEN attendance_records.status = 'absent' THEN 1 ELSE 0 END) as absent")
            ->selectRaw("SUM(CASE WHEN attendance_records.status = 'late' THEN 1 ELSE 0 END) as late")
            ->groupBy('school_classes.id', 'school_classes.name')
            ->orderBy('school_classes.name')
            ->get()
            ->map(fn ($class): array => [
                'id' => (int) $class->id,
                'name' => $class->name,
                'students_total' => (int) $class->students_total,
                'marked_total' => (int) $class->marked_total,
                'present' => (int) $class->present,
                'absent' => (int) $class->absent,
                'late' => (int) $class->late,
                'unmarked' => max(0, (int) $class->students_total - (int) $class->marked_total),
            ])
            ->all();

        $classOptions = SchoolClass::query()
            ->with(['sections' => fn ($query) => $query->select('id', 'school_class_id', 'name')->orderBy('name')])
            ->orderBy('name')
            ->get(['id', 'name'])
            ->map(fn (SchoolClass $schoolClass): array => [
                'id' => (int) $schoolClass->id,
                'name' => $schoolClass->name,
                'sections' => $schoolClass->sections
                    ->map(fn (Section $section): array => [
                        'id' => (int) $section->id,
                        'name' => $section->name,
                    ])
                    ->all(),
            ])
            ->all();

        $roster = $schoolClassId === null
            ? []
            : Student::query()
                ->where('school_class_id', $schoolClassId)
                ->where('status', 'active')
                ->when($sectionId !== null, fn ($query) => $query->where('section_id', $sectionId))
                ->with(['attendanceRecords' => fn ($query) => $query
                    ->whereDate('attended_on', $summaryDate)
                    ->select('id', 'student_id', 'status')])
                ->orderBy('last_name')
                ->orderBy('first_name')
                ->get(['id', 'first_name', 'last_name', 'admission_number', 'school_class_id', 'section_id'])
                ->map(fn (Student $student): array => [
                    'id' => (int) $student->id,
                    'first_name' => $student->first_name,
                    'last_name' => $student->last_name,
                    'admission_number' => $student->admission_number,
                    'attendance_status' => $student->attendanceRecords->first()?->status,
                ])
                ->all();

        $response = $records->toArray();
        $response['class_summaries'] = $classSummaries;
        $response['class_options'] = $classOptions;
        $response['roster'] = $roster;

        return response()->json($response);
    }

    public function storeAttendance(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'student_id' => ['required', 'integer'],
            'attended_on' => ['required', 'date'],
            'status' => ['required', Rule::in(['present', 'absent', 'late'])],
        ]);

        Student::query()->findOrFail($validated['student_id']);

        $record = AttendanceRecord::query()->updateOrCreate(
            [
                'student_id' => $validated['student_id'],
                'attended_on' => $validated['attended_on'],
            ],
            ['status' => $validated['status']],
        );

        return response()->json(['data' => $record->load('student:id,first_name,last_name,admission_number')]);
    }

    public function storeBulkAttendance(Request $request): JsonResponse
    {
        $institutionId = app(InstitutionContext::class)->id();
        $schoolClassId = $request->input('school_class_id');
        $sectionId = $request->input('section_id');

        $validated = $request->validate([
            'attended_on' => ['required', 'date'],
            'school_class_id' => [
                'required',
                'integer',
                Rule::exists('school_classes', 'id')->where('institution_id', $institutionId),
            ],
            'section_id' => [
                'nullable',
                'integer',
                Rule::exists('sections', 'id')->where(fn ($query) => $query
                    ->where('institution_id', $institutionId)
                    ->where('school_class_id', $schoolClassId)),
            ],
            'records' => ['required', 'array', 'min:1'],
            'records.*.student_id' => [
                'required',
                'integer',
                'distinct:strict',
                Rule::exists('students', 'id')->where(function ($query) use ($institutionId, $schoolClassId, $sectionId): void {
                    $query->where('institution_id', $institutionId)
                        ->where('school_class_id', $schoolClassId)
                        ->where('status', 'active')
                        ->whereNull('deleted_at')
                        ->when($sectionId !== null, fn ($studentQuery) => $studentQuery->where('section_id', $sectionId));
                }),
            ],
            'records.*.status' => ['required', Rule::in(['present', 'absent', 'late'])],
        ]);

        $records = array_map(fn (array $recordData): array => [
            'institution_id' => $institutionId,
            'student_id' => $recordData['student_id'],
            'attended_on' => $validated['attended_on'],
            'status' => $recordData['status'],
        ], $validated['records']);
        AttendanceRecord::query()->upsert($records, ['student_id', 'attended_on'], ['status']);

        return response()->json(['data' => ['saved_count' => count($records)]]);
    }

    public function feeStructures(): JsonResponse
    {
        return response()->json(['data' => FeeStructure::query()->latest()->get()]);
    }

    public function storeFeeStructure(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'amount' => ['required', 'integer', 'min:1'],
            'school_class_id' => ['nullable', 'integer'],
        ]);

        return response()->json(['data' => FeeStructure::query()->create($validated)], 201);
    }

    public function invoices(): JsonResponse
    {
        return response()->json(
            Invoice::query()
                ->with([
                    'student:id,first_name,last_name,admission_number',
                    'feeStructure:id,name,amount,fee_type,payment_schedule',
                ])
                ->latest()
                ->paginate(15),
        );
    }

    public function storeInvoice(Request $request, FinanceService $finance): JsonResponse
    {
        $validated = $request->validate([
            'student_id' => ['required', 'integer'],
            'amount' => ['required', 'integer', 'min:1'],
            'issued_on' => ['required', 'date'],
            'due_on' => ['required', 'date', 'after_or_equal:issued_on'],
            'fee_structure_id' => ['nullable', 'integer', 'exists:fee_structures,id'],
            'description' => ['nullable', 'string', 'max:255'],
        ]);

        $actor = $request->user();
        abort_unless($actor instanceof User, 401);

        return response()->json(['data' => $finance->issueInvoice($validated, $actor)], 201);
    }

    public function storePayment(Request $request, int $invoice, FinanceService $finance): JsonResponse
    {
        $invoiceModel = Invoice::query()->findOrFail($invoice);

        $allowedMethods = PaymentMethod::query()
            ->where('enabled', true)
            ->pluck('code')
            ->push('cash', 'bank', 'online', 'esewa', 'khalti')
            ->unique()
            ->values()
            ->all();

        $validated = $request->validate([
            'amount' => ['required', 'integer', 'min:1'],
            'paid_on' => ['required', 'date'],
            'method' => ['required', 'string', Rule::in($allowedMethods)],
        ]);

        $actor = $request->user();
        abort_unless($actor instanceof User, 401);

        $payment = $finance->collect($invoiceModel, $validated['amount'], $validated['paid_on'], $validated['method'], $actor);

        return response()->json(['data' => $payment], 201);
    }

    public function reversePayment(Request $request, int $payment, FinanceService $finance): JsonResponse
    {
        $validated = $request->validate([
            'reason' => ['required', 'string', 'max:255'],
        ]);
        $record = Payment::query()->findOrFail($payment);
        $actor = $request->user();
        abort_unless($actor instanceof User, 401);

        return response()->json(['data' => $finance->reverse($record, $validated['reason'], $actor)]);
    }

    public function storeExpense(Request $request, FinanceService $finance): JsonResponse
    {
        $validated = $request->validate([
            'amount' => ['required', 'integer', 'min:1'],
            'spent_on' => ['required', 'date'],
            'paid_from' => ['required', Rule::in(['cash', 'bank'])],
            'description' => ['required', 'string', 'max:255'],
        ]);
        $actor = $request->user();
        abort_unless($actor instanceof User, 401);
        $institutionId = app(InstitutionContext::class)->id();
        abort_if($institutionId === null, 403);

        return response()->json([
            'data' => $finance->recordExpense($institutionId, $validated['amount'], $validated['spent_on'], $validated['paid_from'], $validated['description'], $actor),
        ], 201);
    }

    public function payments(): JsonResponse
    {
        return response()->json(
            Payment::query()->with('invoice.student:id,first_name,last_name')->latest()->paginate(15),
        );
    }

    public function ledger(): JsonResponse
    {
        $entries = JournalEntry::query()->with('lines.account')->latest('entry_date')->limit(50)->get();

        return response()->json(['data' => $entries]);
    }

    public function institutionUsers(Request $request): JsonResponse
    {
        abort_unless(
            $request->user()?->can('institution.users.view')
            || $request->user()?->can('institution.users.manage'),
            403,
        );
        $institutionId = app(InstitutionContext::class)->id();
        $users = User::query()
            ->where('institution_id', $institutionId)
            ->with(['roles:id,name', 'staff:id,user_id,employee_id,department_id', 'staff.department:id,name'])
            ->orderBy('name')
            ->get(['id', 'name', 'email', 'username', 'phone', 'is_active']);

        return response()->json([
            'data' => $users->map(fn (User $user): array => [
                'id' => $user->getKey(),
                'name' => $user->name,
                'email' => $user->email,
                'username' => $user->username,
                'phone' => $user->phone,
                'is_active' => $user->is_active,
                'role' => $user->roles->first()?->name,
                'staff' => $user->staff === null ? null : [
                    'id' => $user->staff->getKey(),
                    'employee_id' => $user->staff->employee_id,
                    'department' => $user->staff->department?->name,
                ],
            ]),
        ]);
    }

    public function institutionRoles(Request $request): JsonResponse
    {
        abort_unless(
            $request->user()?->can('institution.roles.view')
            || $request->user()?->can('institution.roles.manage'),
            403,
        );
        $institutionId = app(InstitutionContext::class)->id();
        $roles = Role::query()
            ->where('institution_id', $institutionId)
            ->with('permissions:id,name')
            ->get(['id', 'name', 'institution_id']);

        return response()->json(['data' => $roles]);
    }

    public function notices(): JsonResponse
    {
        return response()->json(['data' => Notice::query()->latest()->get()]);
    }

    public function showNotice(int $notice): JsonResponse
    {
        return response()->json(['data' => Notice::query()->findOrFail($notice)]);
    }

    public function storeNotice(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'body' => ['required', 'string', 'max:5000'],
        ]);

        $notice = Notice::query()->create($validated + ['published_at' => now()]);

        return response()->json(['data' => $notice], 201);
    }

    public function updateNotice(Request $request, int $notice): JsonResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'body' => ['required', 'string', 'max:5000'],
        ]);
        $record = Notice::query()->findOrFail($notice);

        $record->update($validated);

        return response()->json(['data' => $record->refresh()]);
    }

    public function destroyNotice(int $notice): JsonResponse
    {
        Notice::query()->findOrFail($notice)->delete();

        return response()->json(['message' => 'Notice deleted.']);
    }
}
