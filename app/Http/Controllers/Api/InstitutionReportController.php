<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AttendanceRecord;
use App\Models\ClassSubject;
use App\Models\Examination;
use App\Models\Expense;
use App\Models\Invoice;
use App\Models\Mark;
use App\Models\Payment;
use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\Subject;
use App\Models\Teacher;
use App\Services\InstitutionContext;
use App\Services\MarkCalculator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class InstitutionReportController extends Controller
{
    public function lookups(Request $request): JsonResponse
    {
        abort_unless(
            $request->user()?->can('students.view')
                || $request->user()?->can('attendance.view')
                || $request->user()?->can('marks.view')
                || $request->user()?->can('marks.enter'),
            403,
        );

        $user = $request->user();
        $canViewMarks = $user?->can('marks.view') || $user?->can('marks.enter');

        return response()->json([
            'data' => [
                'classes' => SchoolClass::query()
                    ->with('sections:id,school_class_id,name')
                    ->orderBy('name')
                    ->get(['id', 'name']),
                'subjects' => $canViewMarks
                    ? Subject::query()->orderBy('name')->get(['id', 'name'])
                    : [],
                'examinations' => $canViewMarks
                    ? Examination::query()->orderByDesc('starts_on')->orderByDesc('id')->get(['id', 'name', 'exam_type', 'starts_on'])
                    : [],
            ],
        ]);
    }

    public function analytics(Request $request, MarkCalculator $calculator, InstitutionContext $institutionContext): JsonResponse
    {
        $filters = $request->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
        ]);
        $from = $filters['from'] ?? now()->startOfMonth()->toDateString();
        $to = $filters['to'] ?? today()->toDateString();

        $attendance = AttendanceRecord::query()
            ->whereDate('attended_on', '>=', $from)
            ->whereDate('attended_on', '<=', $to)
            ->selectRaw('COUNT(*) AS total, SUM(CASE WHEN status IN (\'present\', \'late\') THEN 1 ELSE 0 END) AS attended')
            ->first();
        $attendanceTotal = (int) ($attendance?->total ?? 0);
        $attendanceRate = $attendanceTotal === 0
            ? 0
            : round(((int) $attendance->attended / $attendanceTotal) * 100, 1);
        $monthExpression = $this->monthGroupExpression('attended_on');
        $attendanceTrend = AttendanceRecord::query()
            ->whereDate('attended_on', '>=', $from)
            ->whereDate('attended_on', '<=', $to)
            ->selectRaw("{$monthExpression} AS month, COUNT(*) AS total, SUM(CASE WHEN status IN ('present', 'late') THEN 1 ELSE 0 END) AS attended")
            ->groupByRaw($monthExpression)
            ->orderBy('month')
            ->get()
            ->map(static fn (object $row): array => [
                'month' => $row->month,
                'attendance_rate' => (int) $row->total === 0 ? 0 : round(((int) $row->attended / (int) $row->total) * 100, 1),
                'total' => (int) $row->total,
            ])
            ->all();
        $distribution = Student::query()
            ->leftJoin('school_classes', function ($join): void {
                $join->on('school_classes.id', '=', 'students.school_class_id')
                    ->on('school_classes.institution_id', '=', 'students.institution_id');
            })
            ->selectRaw("COALESCE(school_classes.name, 'Unassigned') AS label, COUNT(students.id) AS total")
            ->groupBy('school_classes.name')
            ->orderByDesc('total')
            ->limit(12)
            ->get()
            ->map(static fn (object $row): array => ['label' => $row->label, 'total' => (int) $row->total])
            ->all();
        $markPerformance = $this->markPerformance(
            $this->publishedMarksInRange($from, $to),
            $calculator,
        );

        $data = [
            'currency' => $institutionContext->current()->currency ?? 'NPR',
            'range' => ['from' => $from, 'to' => $to],
            'metrics' => [
                'total_students' => Student::query()->count(),
                'total_teachers' => Teacher::query()->count(),
                'average_attendance' => $attendanceRate,
                'examination_performance' => $markPerformance['average_percentage'],
            ],
            'charts' => [
                'student_distribution_by_class' => $distribution,
                'monthly_attendance_trends' => $attendanceTrend,
                'examination_performance_by_terminal' => $markPerformance['terminals'],
                'subject_wise_performance' => $markPerformance['subjects'],
            ],
        ];

        if ($this->canViewFinance($request)) {
            $financial = $this->financialAnalytics($from, $to);
            $data['metrics']['fee_collection_total'] = $financial['collection_total'];
            $data['metrics']['outstanding_fees'] = $financial['outstanding_fees'];
            $data['charts']['monthly_fee_collection_trends'] = $financial['collection_trend'];
            $data['charts']['income_vs_expenses'] = $financial['income_vs_expenses'];
        }

        return response()->json(['data' => $data]);
    }

    public function marks(Request $request, MarkCalculator $calculator): JsonResponse
    {
        $this->authorizeMarksReport($request);
        $filters = $this->markFilters($request);
        $query = $this->markQuery($filters, $request);
        $page = $query
            ->orderBy($filters['sort_by'] ?? 'examination_id', $filters['sort_direction'] ?? 'desc')
            ->paginate($filters['per_page'] ?? 20, ['*'], 'page', $filters['page'] ?? 1)
            ->withQueryString();
        $records = $this->scoredMarks($page->getCollection(), $calculator);

        return response()->json(array_merge($page->toArray(), [
            'data' => $records,
            'summary' => [
                'total' => $page->total(),
                'workflow_status_counts' => $this->workflowStatusCounts($query),
            ],
        ]));
    }

    public function exportMarks(Request $request, MarkCalculator $calculator): StreamedResponse
    {
        $this->authorizeMarksReport($request);
        $filters = $this->markFilters($request);
        $query = $this->markQuery($filters, $request);

        return response()->streamDownload(function () use ($query, $calculator): void {
            $output = fopen('php://output', 'w');

            if ($output === false) {
                throw new \RuntimeException('Unable to open the report output stream.');
            }

            fwrite($output, "\xEF\xBB\xBF");
            fputcsv($output, ['Terminal', 'Exam', 'Class', 'Section', 'Roll number', 'Student', 'Subject', 'Obtained marks', 'Full marks', 'Pass marks', 'Percentage', 'Grade', 'Result', 'Status'], ',', '"', '\\');
            $query->reorder()->chunkById(500, function (EloquentCollection $marks) use ($output, $calculator): void {
                foreach ($this->scoredMarks($marks, $calculator) as $mark) {
                    fputcsv($output, [
                        $this->spreadsheetSafe($mark['examination']['exam_type'] ?? ''),
                        $this->spreadsheetSafe($mark['examination']['name'] ?? ''),
                        $this->spreadsheetSafe($mark['student']['school_class']['name'] ?? ''),
                        $this->spreadsheetSafe($mark['student']['section']['name'] ?? ''),
                        $this->spreadsheetSafe($mark['student']['roll_number'] ?? ''),
                        $this->spreadsheetSafe($mark['student']['name'] ?? ''),
                        $this->spreadsheetSafe($mark['subject']['name'] ?? ''),
                        $mark['obtained_marks'],
                        $mark['full_marks'],
                        $mark['pass_marks'],
                        $mark['percentage'],
                        $mark['grade'],
                        $mark['result'],
                        $mark['workflow_status'],
                    ], ',', '"', '\\');
                }
            });
            fclose($output);
        }, 'marks-examination-report.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function students(Request $request): JsonResponse
    {
        $this->authorizeReport($request, 'students.view');
        $filters = $this->filters($request, [
            'admission_number',
            'roll_number',
            'first_name',
            'last_name',
            'admission_date',
            'created_at',
            'status',
        ]);
        $query = $this->studentQuery($filters);
        $page = $query
            ->orderBy($filters['sort_by'] ?? 'admission_number', $filters['sort_direction'] ?? 'asc')
            ->paginate($filters['per_page'] ?? 20, ['*'], 'page', $filters['page'] ?? 1)
            ->withQueryString();

        return response()->json(array_merge($page->toArray(), [
            'summary' => [
                'total' => $page->total(),
                'status_counts' => $this->statusCounts($query),
            ],
        ]));
    }

    public function teachers(Request $request): JsonResponse
    {
        $this->authorizeReport($request, 'teachers.view');
        $filters = $this->filters($request, [
            'employee_code',
            'first_name',
            'last_name',
            'department',
            'status',
            'created_at',
        ]);
        $query = $this->teacherQuery($filters);
        $page = $query
            ->orderBy($filters['sort_by'] ?? 'first_name', $filters['sort_direction'] ?? 'asc')
            ->paginate($filters['per_page'] ?? 20, ['*'], 'page', $filters['page'] ?? 1)
            ->withQueryString();

        return response()->json(array_merge($page->toArray(), [
            'summary' => [
                'total' => $page->total(),
                'status_counts' => $this->statusCounts($query),
            ],
        ]));
    }

    public function attendance(Request $request): JsonResponse
    {
        $this->authorizeReport($request, 'attendance.view');
        $filters = $this->filters($request, ['attended_on', 'status', 'created_at']);
        $filters['student_id'] = $request->validate([
            'student_id' => ['nullable', 'integer', 'min:1'],
        ])['student_id'] ?? null;
        $query = $this->attendanceQuery($filters);
        $page = $query
            ->orderBy($filters['sort_by'] ?? 'attended_on', $filters['sort_direction'] ?? 'desc')
            ->paginate($filters['per_page'] ?? 20, ['*'], 'page', $filters['page'] ?? 1)
            ->withQueryString();
        $statusCounts = $this->statusCounts($query);
        $total = $page->total();

        return response()->json(array_merge($page->toArray(), [
            'summary' => [
                'total' => $total,
                'status_counts' => $statusCounts,
                'attendance_rate' => $total === 0
                    ? 0
                    : round((($statusCounts['present'] ?? 0) + ($statusCounts['late'] ?? 0)) / $total * 100, 1),
            ],
        ]));
    }

    public function exportStudents(Request $request): StreamedResponse
    {
        $this->authorizeReport($request, 'students.view');
        $filters = $this->filters($request, [
            'admission_number',
            'roll_number',
            'first_name',
            'last_name',
            'admission_date',
            'created_at',
            'status',
        ]);

        return $this->streamCsv(
            'student-report.csv',
            ['Admission number', 'Roll number', 'Student', 'Class', 'Section', 'Admission date', 'Status'],
            $this->studentQuery($filters)->with([
                'schoolClass:id,name',
                'section:id,name,school_class_id',
            ]),
            static fn (Student $student): array => [
                $student->admission_number,
                $student->roll_number,
                trim($student->first_name.' '.$student->last_name),
                $student->schoolClass?->name,
                $student->section?->name,
                $student->admission_date?->toDateString(),
                $student->status,
            ],
        );
    }

    public function exportTeachers(Request $request): StreamedResponse
    {
        $this->authorizeReport($request, 'teachers.view');
        $filters = $this->filters($request, [
            'employee_code',
            'first_name',
            'last_name',
            'department',
            'status',
            'created_at',
        ]);

        return $this->streamCsv(
            'teacher-report.csv',
            ['Employee code', 'Teacher', 'Email', 'Phone', 'Department', 'Status', 'Added on'],
            $this->teacherQuery($filters),
            static fn (Teacher $teacher): array => [
                $teacher->employee_code,
                trim($teacher->first_name.' '.$teacher->last_name),
                $teacher->email,
                $teacher->phone,
                $teacher->department,
                $teacher->status,
                $teacher->created_at?->toDateString(),
            ],
        );
    }

    public function exportAttendance(Request $request): StreamedResponse
    {
        $this->authorizeReport($request, 'attendance.view');
        $filters = $this->filters($request, ['attended_on', 'status', 'created_at']);
        $filters['student_id'] = $request->validate([
            'student_id' => ['nullable', 'integer', 'min:1'],
        ])['student_id'] ?? null;

        return $this->streamCsv(
            'student-attendance-report.csv',
            ['Date', 'Admission number', 'Roll number', 'Student', 'Class', 'Section', 'Status'],
            $this->attendanceQuery($filters)->with([
                'student:id,first_name,last_name,admission_number,roll_number,school_class_id,section_id',
                'student.schoolClass:id,name',
                'student.section:id,name,school_class_id',
            ]),
            static fn (AttendanceRecord $record): array => [
                $record->attended_on?->toDateString(),
                $record->student?->admission_number,
                $record->student?->roll_number,
                trim(($record->student?->first_name ?? '').' '.($record->student?->last_name ?? '')),
                $record->student?->schoolClass?->name,
                $record->student?->section?->name,
                $record->status,
            ],
        );
    }

    /**
     * @return Builder<Mark>
     */
    private function publishedMarksInRange(string $from, string $to): Builder
    {
        return Mark::query()
            ->where('workflow_status', 'published')
            ->whereHas('examination', function (Builder $query) use ($from, $to): void {
                $query->where(function (Builder $dateQuery) use ($from, $to): void {
                    $dateQuery->whereBetween('starts_on', [$from, $to])
                        ->orWhere(function (Builder $fallbackQuery) use ($from, $to): void {
                            $fallbackQuery->whereNull('starts_on')
                                ->whereDate('created_at', '>=', $from)
                                ->whereDate('created_at', '<=', $to);
                        });
                });
            });
    }

    /**
     * @param  Builder<Mark>  $query
     * @return array{average_percentage: float, terminals: array<int, array{label: string, average_percentage: float, pass_rate: float, count: int}>, subjects: array<int, array{label: string, average_percentage: float, count: int}>}
     */
    private function markPerformance(Builder $query, MarkCalculator $calculator): array
    {
        $terminalTotals = [];
        $subjectTotals = [];
        $overallTotal = 0.0;
        $overallCount = 0;

        $query
            ->with([
                'examination:id,name,exam_type,school_class_id,academic_session_id',
                'subject:id,name,full_marks,pass_marks,practical_full_marks,practical_pass_marks',
            ])
            ->chunkById(500, function (EloquentCollection $marks) use (&$terminalTotals, &$subjectTotals, &$overallTotal, &$overallCount, $calculator): void {
                $classIds = $marks->map(fn (Mark $mark): ?int => $mark->examination?->school_class_id)->filter()->unique()->values();
                $subjectIds = $marks->pluck('subject_id')->unique()->values();
                $assignments = ClassSubject::query()
                    ->whereIn('school_class_id', $classIds)
                    ->whereIn('subject_id', $subjectIds)
                    ->get(['school_class_id', 'subject_id', 'academic_session_id', 'full_marks', 'pass_marks', 'practical_full_marks', 'practical_pass_marks'])
                    ->keyBy(fn (ClassSubject $assignment): string => implode(':', [
                        $assignment->school_class_id,
                        $assignment->subject_id,
                        $assignment->academic_session_id ?? 'null',
                    ]));

                foreach ($marks as $mark) {
                    $examination = $mark->examination;
                    $subject = $mark->subject;

                    if ($examination === null || $subject === null) {
                        continue;
                    }

                    $assignmentKey = implode(':', [$examination->school_class_id, $mark->subject_id, $examination->academic_session_id ?? 'null']);
                    $assignment = $assignments->get($assignmentKey)
                        ?? $assignments->get(implode(':', [$examination->school_class_id, $mark->subject_id, 'null']));
                    $score = $calculator->score([
                        'theory_marks' => (int) $mark->theory_marks,
                        'practical_marks' => (int) $mark->practical_marks,
                        'full_marks' => (int) ($assignment?->full_marks ?? $subject->full_marks),
                        'pass_marks' => (int) ($assignment?->pass_marks ?? $subject->pass_marks),
                        'practical_full_marks' => (int) ($assignment?->practical_full_marks ?? $subject->practical_full_marks),
                        'practical_pass_marks' => (int) ($assignment?->practical_pass_marks ?? $subject->practical_pass_marks),
                    ]);
                    $terminal = $examination->exam_type ?: $examination->name;
                    $subjectLabel = $subject->name;

                    $terminalTotals[$terminal] ??= ['sum' => 0.0, 'passed' => 0, 'count' => 0];
                    $terminalTotals[$terminal]['sum'] += $score['percentage'];
                    $terminalTotals[$terminal]['passed'] += $score['passed'] ? 1 : 0;
                    $terminalTotals[$terminal]['count']++;

                    $subjectTotals[$subjectLabel] ??= ['sum' => 0.0, 'count' => 0];
                    $subjectTotals[$subjectLabel]['sum'] += $score['percentage'];
                    $subjectTotals[$subjectLabel]['count']++;

                    $overallTotal += $score['percentage'];
                    $overallCount++;
                }
            });

        $terminals = collect($terminalTotals)
            ->map(static fn (array $totals, string $label): array => [
                'label' => $label,
                'average_percentage' => round($totals['sum'] / $totals['count'], 1),
                'pass_rate' => round(($totals['passed'] / $totals['count']) * 100, 1),
                'count' => $totals['count'],
            ])
            ->sortBy('label')
            ->values()
            ->all();
        $subjects = collect($subjectTotals)
            ->map(static fn (array $totals, string $label): array => [
                'label' => $label,
                'average_percentage' => round($totals['sum'] / $totals['count'], 1),
                'count' => $totals['count'],
            ])
            ->sortByDesc('average_percentage')
            ->take(10)
            ->values()
            ->all();

        return [
            'average_percentage' => $overallCount === 0 ? 0.0 : round($overallTotal / $overallCount, 1),
            'terminals' => $terminals,
            'subjects' => $subjects,
        ];
    }

    /**
     * @return array<string, int>
     */
    private function workflowStatusCounts(Builder $query): array
    {
        return (clone $query)
            ->reorder()
            ->select('workflow_status')
            ->selectRaw('COUNT(*) AS status_total')
            ->groupBy('workflow_status')
            ->pluck('status_total', 'workflow_status')
            ->map(static fn (int|string $total): int => (int) $total)
            ->all();
    }

    /**
     * @return array<string, mixed>
     */
    private function markFilters(Request $request): array
    {
        return $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
            'school_class_id' => ['nullable', 'integer', 'min:1'],
            'section_id' => ['nullable', 'integer', 'min:1'],
            'student_id' => ['nullable', 'integer', 'min:1'],
            'subject_id' => ['nullable', 'integer', 'min:1'],
            'examination_id' => ['nullable', 'integer', 'min:1'],
            'terminal' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', Rule::in(['draft', 'submitted', 'approved', 'published', 'locked'])],
            'sort_by' => ['nullable', Rule::in(['examination_id', 'student_id', 'subject_id', 'theory_marks', 'workflow_status', 'created_at'])],
            'sort_direction' => ['nullable', Rule::in(['asc', 'desc'])],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
            'page' => ['nullable', 'integer', 'min:1'],
        ]);
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<Mark>
     */
    private function markQuery(array $filters, Request $request): Builder
    {
        $query = Mark::query()->with([
            'examination:id,name,exam_type,school_class_id,academic_session_id,starts_on',
            'examination.schoolClass:id,name',
            'student:id,first_name,last_name,admission_number,roll_number,school_class_id,section_id',
            'student.schoolClass:id,name',
            'student.section:id,name,school_class_id',
            'subject:id,name,full_marks,pass_marks,practical_full_marks,practical_pass_marks',
        ]);

        if (! $request->user()?->can('marks.enter')) {
            $query->where('workflow_status', 'published');
        }

        if (isset($filters['status'])) {
            $query->where('workflow_status', $filters['status']);
        }

        if (isset($filters['subject_id'])) {
            $query->where('subject_id', $filters['subject_id']);
        }

        if (isset($filters['examination_id'])) {
            $query->where('examination_id', $filters['examination_id']);
        }

        if (isset($filters['school_class_id'])) {
            $query->whereHas('examination', fn (Builder $examQuery): Builder => $examQuery->where('school_class_id', $filters['school_class_id']));
        }

        if (isset($filters['section_id']) || isset($filters['student_id'])) {
            $query->whereHas('student', function (Builder $studentQuery) use ($filters): void {
                $studentQuery
                    ->when(isset($filters['section_id']), fn (Builder $inner): Builder => $inner->where('section_id', $filters['section_id']))
                    ->when(isset($filters['student_id']), fn (Builder $inner): Builder => $inner->whereKey($filters['student_id']));
            });
        }

        if (isset($filters['terminal']) || isset($filters['from']) || isset($filters['to'])) {
            $query->whereHas('examination', function (Builder $examQuery) use ($filters): void {
                $examQuery->when(isset($filters['terminal']), fn (Builder $inner): Builder => $inner->where('exam_type', $filters['terminal']));

                if (isset($filters['from']) || isset($filters['to'])) {
                    $examQuery->where(function (Builder $dateQuery) use ($filters): void {
                        $dateQuery->where(function (Builder $startsOnQuery) use ($filters): void {
                            $startsOnQuery->whereNotNull('starts_on')
                                ->when(isset($filters['from']), fn (Builder $inner): Builder => $inner->whereDate('starts_on', '>=', $filters['from']))
                                ->when(isset($filters['to']), fn (Builder $inner): Builder => $inner->whereDate('starts_on', '<=', $filters['to']));
                        })->orWhere(function (Builder $createdAtQuery) use ($filters): void {
                            $createdAtQuery->whereNull('starts_on')
                                ->when(isset($filters['from']), fn (Builder $inner): Builder => $inner->whereDate('created_at', '>=', $filters['from']))
                                ->when(isset($filters['to']), fn (Builder $inner): Builder => $inner->whereDate('created_at', '<=', $filters['to']));
                        });
                    });
                }
            });
        }

        if (isset($filters['search'])) {
            $search = '%'.trim($filters['search']).'%';
            $query->where(function (Builder $searchQuery) use ($search): void {
                $searchQuery
                    ->whereHas('student', function (Builder $studentQuery) use ($search): void {
                        $studentQuery->where('first_name', 'like', $search)
                            ->orWhere('last_name', 'like', $search)
                            ->orWhere('admission_number', 'like', $search)
                            ->orWhere('roll_number', 'like', $search);
                    })
                    ->orWhereHas('subject', fn (Builder $subjectQuery): Builder => $subjectQuery->where('name', 'like', $search))
                    ->orWhereHas('examination', fn (Builder $examQuery): Builder => $examQuery->where('name', 'like', $search)->orWhere('exam_type', 'like', $search));
            });
        }

        return $query;
    }

    /**
     * @param  EloquentCollection<int, Mark>  $marks
     * @return array<int, array<string, mixed>>
     */
    private function scoredMarks(EloquentCollection $marks, MarkCalculator $calculator): array
    {
        $classIds = $marks->map(fn (Mark $mark): ?int => $mark->examination?->school_class_id)->filter()->unique()->values();
        $subjectIds = $marks->pluck('subject_id')->unique()->values();
        $assignments = ClassSubject::query()
            ->whereIn('school_class_id', $classIds)
            ->whereIn('subject_id', $subjectIds)
            ->get(['school_class_id', 'subject_id', 'academic_session_id', 'full_marks', 'pass_marks', 'practical_full_marks', 'practical_pass_marks'])
            ->keyBy(fn (ClassSubject $assignment): string => implode(':', [
                $assignment->school_class_id,
                $assignment->subject_id,
                $assignment->academic_session_id ?? 'null',
            ]));

        return $marks->map(function (Mark $mark) use ($assignments, $calculator): array {
            $student = $mark->student;
            $subject = $mark->subject;
            $examination = $mark->examination;
            $assignment = $student === null || $subject === null || $examination === null
                ? null
                : $assignments->get(implode(':', [$examination->school_class_id, $mark->subject_id, $examination->academic_session_id ?? 'null']))
                    ?? $assignments->get(implode(':', [$examination->school_class_id, $mark->subject_id, 'null']));

            $fullMarks = (int) ($assignment?->full_marks ?? $subject?->full_marks ?? 0);
            $passMarks = (int) ($assignment?->pass_marks ?? $subject?->pass_marks ?? 0);
            $practicalFullMarks = (int) ($assignment?->practical_full_marks ?? $subject?->practical_full_marks ?? 0);
            $practicalPassMarks = (int) ($assignment?->practical_pass_marks ?? $subject?->practical_pass_marks ?? 0);
            $score = $calculator->score([
                'theory_marks' => (int) $mark->theory_marks,
                'practical_marks' => (int) $mark->practical_marks,
                'full_marks' => $fullMarks,
                'pass_marks' => $passMarks,
                'practical_full_marks' => $practicalFullMarks,
                'practical_pass_marks' => $practicalPassMarks,
            ]);

            return [
                'id' => $mark->getKey(),
                'examination' => [
                    'id' => $examination?->getKey(),
                    'name' => $examination?->name,
                    'exam_type' => $examination?->exam_type,
                ],
                'student' => [
                    'id' => $student?->getKey(),
                    'name' => trim(($student?->first_name ?? '').' '.($student?->last_name ?? '')),
                    'admission_number' => $student?->admission_number,
                    'roll_number' => $student?->roll_number,
                    'school_class' => $examination?->schoolClass?->only(['id', 'name']),
                    'section' => $student?->section?->only(['id', 'name']),
                ],
                'subject' => ['id' => $subject?->getKey(), 'name' => $subject?->name],
                'theory_marks' => (int) $mark->theory_marks,
                'practical_marks' => (int) $mark->practical_marks,
                'obtained_marks' => $score['total'],
                'full_marks' => $score['maximum'],
                'pass_marks' => $passMarks + $practicalPassMarks,
                'percentage' => $score['percentage'],
                'grade' => $score['grade'],
                'result' => $score['passed'] ? 'Pass' : 'Fail',
                'workflow_status' => $mark->workflow_status,
            ];
        })->all();
    }

    private function authorizeMarksReport(Request $request): void
    {
        abort_unless($request->user()?->can('marks.view') || $request->user()?->can('marks.enter'), 403);
    }

    private function canViewFinance(Request $request): bool
    {
        $user = $request->user();

        return (bool) ($user?->can('finance.view') || $user?->can('finance.manage') || $user?->can('finance.collect'));
    }

    /**
     * @return array{collection_total: int, outstanding_fees: int, collection_trend: array<int, array{month: string, amount: int}>, income_vs_expenses: array<int, array{month: string, income: int, expenses: int}>}
     */
    private function financialAnalytics(string $from, string $to): array
    {
        $collectionQuery = Payment::query()
            ->where('status', 'posted')
            ->whereDate('paid_on', '>=', $from)
            ->whereDate('paid_on', '<=', $to);
        $collectionTrend = (clone $collectionQuery)
            ->selectRaw($this->monthGroupExpression('paid_on').' AS month, SUM(amount) AS amount')
            ->groupByRaw($this->monthGroupExpression('paid_on'))
            ->orderBy('month')
            ->get()
            ->mapWithKeys(static fn (object $row): array => [$row->month => (int) $row->amount]);
        $expenseTrend = Expense::query()
            ->where('status', 'paid')
            ->whereDate('spent_on', '>=', $from)
            ->whereDate('spent_on', '<=', $to)
            ->selectRaw($this->monthGroupExpression('spent_on').' AS month, SUM(amount) AS amount')
            ->groupByRaw($this->monthGroupExpression('spent_on'))
            ->orderBy('month')
            ->get()
            ->mapWithKeys(static fn (object $row): array => [$row->month => (int) $row->amount]);
        $months = $collectionTrend->keys()
            ->merge($expenseTrend->keys())
            ->unique()
            ->sort()
            ->values();
        $outstandingFees = Invoice::query()
            ->where('status', '!=', 'cancelled')
            ->whereColumn('paid_amount', '<', 'amount')
            ->selectRaw('COALESCE(SUM(amount - paid_amount), 0) AS balance')
            ->value('balance');

        return [
            'collection_total' => (int) (clone $collectionQuery)->sum('amount'),
            'outstanding_fees' => (int) $outstandingFees,
            'collection_trend' => $months
                ->map(fn (string $month): array => ['month' => $month, 'amount' => $collectionTrend->get($month, 0)])
                ->all(),
            'income_vs_expenses' => $months
                ->map(fn (string $month): array => [
                    'month' => $month,
                    'income' => $collectionTrend->get($month, 0),
                    'expenses' => $expenseTrend->get($month, 0),
                ])
                ->all(),
        ];
    }

    private function monthGroupExpression(string $column): string
    {
        return match (DB::connection()->getDriverName()) {
            'sqlite' => "strftime('%Y-%m', {$column})",
            'pgsql' => "TO_CHAR({$column}, 'YYYY-MM')",
            default => "DATE_FORMAT({$column}, '%Y-%m')",
        };
    }

    /**
     * @param  list<string>  $sortable
     * @return array<string, mixed>
     */
    private function filters(Request $request, array $sortable): array
    {
        return $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
            'school_class_id' => ['nullable', 'integer', 'min:1'],
            'section_id' => ['nullable', 'integer', 'min:1'],
            'status' => ['nullable', 'string', 'max:30'],
            'sort_by' => ['nullable', Rule::in($sortable)],
            'sort_direction' => ['nullable', Rule::in(['asc', 'desc'])],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
            'page' => ['nullable', 'integer', 'min:1'],
        ]);
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<Student>
     */
    private function studentQuery(array $filters): Builder
    {
        return Student::query()
            ->with([
                'schoolClass:id,name',
                'section:id,name,school_class_id',
            ])
            ->when(isset($filters['school_class_id']), fn (Builder $query) => $query->where('school_class_id', $filters['school_class_id']))
            ->when(isset($filters['section_id']), fn (Builder $query) => $query->where('section_id', $filters['section_id']))
            ->when(isset($filters['status']), fn (Builder $query) => $query->where('status', $filters['status']))
            ->when(isset($filters['from']), fn (Builder $query) => $query->whereDate('admission_date', '>=', $filters['from']))
            ->when(isset($filters['to']), fn (Builder $query) => $query->whereDate('admission_date', '<=', $filters['to']))
            ->when(isset($filters['search']), function (Builder $query) use ($filters): void {
                $search = '%'.trim($filters['search']).'%';
                $query->where(function (Builder $searchQuery) use ($search): void {
                    $searchQuery->where('first_name', 'like', $search)
                        ->orWhere('last_name', 'like', $search)
                        ->orWhere('admission_number', 'like', $search)
                        ->orWhere('roll_number', 'like', $search);
                });
            });
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<Teacher>
     */
    private function teacherQuery(array $filters): Builder
    {
        return Teacher::query()
            ->when(isset($filters['status']), fn (Builder $query) => $query->where('status', $filters['status']))
            ->when(isset($filters['from']), fn (Builder $query) => $query->whereDate('created_at', '>=', $filters['from']))
            ->when(isset($filters['to']), fn (Builder $query) => $query->whereDate('created_at', '<=', $filters['to']))
            ->when(isset($filters['search']), function (Builder $query) use ($filters): void {
                $search = '%'.trim($filters['search']).'%';
                $query->where(function (Builder $searchQuery) use ($search): void {
                    $searchQuery->where('first_name', 'like', $search)
                        ->orWhere('last_name', 'like', $search)
                        ->orWhere('employee_code', 'like', $search)
                        ->orWhere('email', 'like', $search)
                        ->orWhere('department', 'like', $search);
                });
            });
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<AttendanceRecord>
     */
    private function attendanceQuery(array $filters): Builder
    {
        return AttendanceRecord::query()
            ->with([
                'student:id,first_name,last_name,admission_number,roll_number,school_class_id,section_id',
                'student.schoolClass:id,name',
                'student.section:id,name,school_class_id',
            ])
            ->when(isset($filters['from']), fn (Builder $query) => $query->whereDate('attended_on', '>=', $filters['from']))
            ->when(isset($filters['to']), fn (Builder $query) => $query->whereDate('attended_on', '<=', $filters['to']))
            ->when(isset($filters['status']), fn (Builder $query) => $query->where('status', $filters['status']))
            ->when(isset($filters['school_class_id']) || isset($filters['section_id']), function (Builder $query) use ($filters): void {
                $query->whereHas('student', function (Builder $studentQuery) use ($filters): void {
                    $studentQuery
                        ->when(isset($filters['school_class_id']), fn (Builder $inner) => $inner->where('school_class_id', $filters['school_class_id']))
                        ->when(isset($filters['section_id']), fn (Builder $inner) => $inner->where('section_id', $filters['section_id']));
                });
            })
            ->when(isset($filters['student_id']), fn (Builder $query) => $query->where('student_id', $filters['student_id']))
            ->when(isset($filters['search']), function (Builder $query) use ($filters): void {
                $search = '%'.trim($filters['search']).'%';
                $query->whereHas('student', function (Builder $studentQuery) use ($search): void {
                    $studentQuery->where('first_name', 'like', $search)
                        ->orWhere('last_name', 'like', $search)
                        ->orWhere('admission_number', 'like', $search)
                        ->orWhere('roll_number', 'like', $search);
                });
            });
    }

    /**
     * @return array<string, int>
     */
    private function statusCounts(Builder $query): array
    {
        return (clone $query)
            ->reorder()
            ->select('status')
            ->selectRaw('COUNT(*) AS status_total')
            ->groupBy('status')
            ->pluck('status_total', 'status')
            ->map(static fn (int|string $total): int => (int) $total)
            ->all();
    }

    private function authorizeReport(Request $request, string $permission): void
    {
        abort_unless($request->user()?->can($permission), 403);
    }

    /**
     * @param  list<string>  $headers
     * @param  \Closure(object): array<int, mixed>  $formatRow
     */
    private function streamCsv(string $filename, array $headers, Builder $query, \Closure $formatRow): StreamedResponse
    {
        return response()->streamDownload(function () use ($headers, $query, $formatRow): void {
            $output = fopen('php://output', 'w');

            if ($output === false) {
                throw new \RuntimeException('Unable to open the report output stream.');
            }

            fwrite($output, "\xEF\xBB\xBF");
            fputcsv($output, $headers, ',', '"', '\\');
            $query->reorder()->chunkById(500, function ($records) use ($output, $formatRow): void {
                foreach ($records as $record) {
                    fputcsv(
                        $output,
                        array_map(fn (mixed $value): mixed => $this->spreadsheetSafe($value), $formatRow($record)),
                        ',',
                        '"',
                        '\\',
                    );
                }
            });
            fclose($output);
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    private function spreadsheetSafe(mixed $value): mixed
    {
        if (! is_string($value) || preg_match('/^[\t\r\n ]*[=+\-@]/', $value) !== 1) {
            return $value;
        }

        return "'".$value;
    }
}
