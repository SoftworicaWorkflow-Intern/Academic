<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\Payment;
use App\Models\User;
use App\Services\FinanceService;
use App\Services\InstitutionContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ExpenseController extends Controller
{
    public function summary(InstitutionContext $context): JsonResponse
    {
        $this->ensureCategories();
        $base = Expense::query()->where('status', '!=', 'rejected');

        return response()->json(['data' => [
            'currency' => $context->current()->currency ?? 'NPR',
            'total' => (int) (clone $base)->sum('amount'),
            'today' => (int) (clone $base)->where('status', 'paid')->whereDate('spent_on', today())->sum('amount'),
            'month' => (int) (clone $base)->where('status', 'paid')->whereBetween('spent_on', [now()->startOfMonth()->toDateString(), now()->endOfMonth()->toDateString()])->sum('amount'),
            'year' => (int) (clone $base)->where('status', 'paid')->whereBetween('spent_on', [now()->startOfYear()->toDateString(), now()->endOfYear()->toDateString()])->sum('amount'),
            'pending' => (int) (clone $base)->where('status', 'pending')->sum('amount'),
        ]]);
    }

    public function categories(): JsonResponse
    {
        $this->ensureCategories();

        return response()->json(['data' => ExpenseCategory::query()->orderBy('name')->get()]);
    }

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'expense_category_id' => ['nullable', 'integer'],
            'status' => ['nullable', Rule::in(['pending', 'approved', 'paid', 'rejected'])],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'page' => ['nullable', 'integer'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $query = Expense::query()->with(['category:id,name', 'recorder:id,name', 'approver:id,name'])->latest('spent_on');

        if (! empty($filters['search'])) {
            $search = $filters['search'];
            $query->where(function ($builder) use ($search): void {
                $builder->where('title', 'like', "%{$search}%")
                    ->orWhere('number', 'like', "%{$search}%")
                    ->orWhere('vendor', 'like', "%{$search}%")
                    ->orWhere('reference_number', 'like', "%{$search}%");
            });
        }

        if (! empty($filters['expense_category_id'])) {
            $query->where('expense_category_id', $filters['expense_category_id']);
        }

        if (! empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (! empty($filters['from'])) {
            $query->whereDate('spent_on', '>=', $filters['from']);
        }

        if (! empty($filters['to'])) {
            $query->whereDate('spent_on', '<=', $filters['to']);
        }

        return response()->json($query->paginate($filters['per_page'] ?? 10));
    }

    public function show(int $expense): JsonResponse
    {
        return response()->json(['data' => $this->find($expense)->load(['category', 'recorder:id,name', 'approver:id,name'])]);
    }

    public function store(Request $request): JsonResponse
    {
        $expense = Expense::query()->create($this->validated($request) + [
            'number' => $this->nextNumber(),
            'recorded_by' => $request->user()?->getKey(),
            'status' => 'pending',
            'paid_from' => $this->ledgerSource($request->string('payment_method')->toString()),
        ]);

        return response()->json(['data' => $expense->load(['category', 'recorder:id,name'])], 201);
    }

    public function update(Request $request, int $expense): JsonResponse
    {
        $record = $this->find($expense);
        abort_if($record->status === 'paid', 422, 'A paid expense cannot be edited.');

        $record->update($this->validated($request, $record) + [
            'paid_from' => $this->ledgerSource($request->string('payment_method')->toString()),
        ]);

        return response()->json(['data' => $record->fresh(['category', 'recorder:id,name', 'approver:id,name'])]);
    }

    public function approve(Request $request, int $expense): JsonResponse
    {
        $record = $this->find($expense);
        abort_unless($record->status === 'pending', 422, 'Only a pending expense can be approved.');

        $actor = $request->user();
        abort_unless($actor instanceof User, 401);
        $record->update([
            'status' => 'approved',
            'approved_by' => $actor->getKey(),
            'approved_at' => now(),
        ]);

        return response()->json(['data' => $record->fresh(['category', 'recorder:id,name', 'approver:id,name'])]);
    }

    public function reject(int $expense): JsonResponse
    {
        $record = $this->find($expense);
        abort_unless(in_array($record->status, ['pending', 'approved'], true), 422, 'This expense cannot be rejected.');
        $record->update(['status' => 'rejected']);

        return response()->json(['data' => $record->fresh(['category', 'recorder:id,name', 'approver:id,name'])]);
    }

    public function pay(Request $request, int $expense, FinanceService $finance): JsonResponse
    {
        $record = $this->find($expense);
        abort_unless($record->status === 'approved', 422, 'Approve the expense before marking it paid.');
        $actor = $request->user();
        abort_unless($actor instanceof User, 401);

        return response()->json(['data' => $finance->postExpense($record, $actor)]);
    }

    public function receipt(int $expense)
    {
        $record = $this->find($expense);
        abort_unless($record->receipt_path && Storage::disk('local')->exists($record->receipt_path), 404);

        return Storage::disk('local')->response($record->receipt_path);
    }

    public function reports(Request $request, InstitutionContext $context): JsonResponse
    {
        $filters = $request->validate([
            'period' => ['nullable', Rule::in(['day', 'month', 'year'])],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
        ]);
        [$from, $to] = $this->range($filters);

        $paid = Expense::query()->where('status', 'paid')->whereDate('spent_on', '>=', $from)->whereDate('spent_on', '<=', $to);
        $pending = Expense::query()->where('status', 'pending');
        $income = (int) Payment::query()->where('status', 'posted')->whereDate('paid_on', '>=', $from)->whereDate('paid_on', '<=', $to)->sum('amount');
        $expenseTotal = (int) (clone $paid)->sum('amount');

        $categories = ExpenseCategory::query()->orderBy('name')->get()->map(function (ExpenseCategory $category) use ($from, $to): array {
            return [
                'name' => $category->name,
                'amount' => (int) $category->expenses()->where('status', 'paid')->whereDate('spent_on', '>=', $from)->whereDate('spent_on', '<=', $to)->sum('amount'),
            ];
        });

        return response()->json(['data' => [
            'currency' => $context->current()->currency ?? 'NPR',
            'period' => $filters['period'] ?? 'month',
            'from' => $from,
            'to' => $to,
            'paid_total' => $expenseTotal,
            'pending_total' => (int) $pending->sum('amount'),
            'income_total' => $income,
            'net' => $income - $expenseTotal,
            'categories' => $categories,
        ]]);
    }

    public function export(Request $request): StreamedResponse
    {
        $filters = $request->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'status' => ['nullable', Rule::in(['pending', 'approved', 'paid', 'rejected'])],
        ]);

        $rows = Expense::query()->with('category:id,name')->orderBy('spent_on');
        if (! empty($filters['from'])) {
            $rows->whereDate('spent_on', '>=', $filters['from']);
        }
        if (! empty($filters['to'])) {
            $rows->whereDate('spent_on', '<=', $filters['to']);
        }
        if (! empty($filters['status'])) {
            $rows->where('status', $filters['status']);
        }

        return response()->streamDownload(function () use ($rows): void {
            $handle = fopen('php://output', 'w');
            fputcsv($handle, ['Number', 'Title', 'Category', 'Date', 'Amount', 'Method', 'Vendor', 'Reference', 'Status']);
            $rows->each(function (Expense $expense) use ($handle): void {
                fputcsv($handle, [
                    $expense->number, $expense->title, $expense->category?->name, $expense->spent_on?->toDateString(),
                    $expense->amount, $expense->payment_method, $expense->vendor, $expense->reference_number, $expense->status,
                ]);
            });
            fclose($handle);
        }, 'expenses.csv', ['Content-Type' => 'text/csv']);
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array{0: string, 1: string}
     */
    private function range(array $filters): array
    {
        if (! empty($filters['from']) && ! empty($filters['to'])) {
            return [$filters['from'], $filters['to']];
        }

        $period = $filters['period'] ?? 'month';

        return match ($period) {
            'day' => [now()->toDateString(), now()->toDateString()],
            'year' => [now()->startOfYear()->toDateString(), now()->endOfYear()->toDateString()],
            default => [now()->startOfMonth()->toDateString(), now()->endOfMonth()->toDateString()],
        };
    }

    private function find(int $id): Expense
    {
        return Expense::query()->findOrFail($id);
    }

    /**
     * @return array<string, mixed>
     */
    private function validated(Request $request, ?Expense $expense = null): array
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'expense_category_id' => ['required', 'integer', Rule::exists('expense_categories', 'id')->where('institution_id', app(InstitutionContext::class)->id())],
            'description' => ['nullable', 'string', 'max:1000'],
            'amount' => ['required', 'integer', 'min:1'],
            'spent_on' => ['required', 'date'],
            'payment_method' => ['required', Rule::in(['cash', 'bank', 'cheque', 'online'])],
            'vendor' => ['nullable', 'string', 'max:160'],
            'reference_number' => ['nullable', 'string', 'max:80'],
            'remarks' => ['nullable', 'string', 'max:500'],
            'receipt' => ['nullable', 'file', 'mimes:jpg,jpeg,png,pdf', 'max:4096'],
        ]);

        if ($request->hasFile('receipt')) {
            if ($expense?->receipt_path) {
                Storage::disk('local')->delete($expense->receipt_path);
            }
            $institutionId = app(InstitutionContext::class)->id();
            $validated['receipt_path'] = $request->file('receipt')->store("expenses/{$institutionId}", 'local');
        }

        unset($validated['receipt']);
        $validated['description'] = $validated['description'] ?? '';

        return $validated;
    }

    private function nextNumber(): string
    {
        $latest = Expense::query()->whereNotNull('number')->orderByDesc('id')->value('number');
        $sequence = $latest ? ((int) Str::afterLast($latest, '-')) + 1 : 1;

        return 'EXP-'.str_pad((string) $sequence, 4, '0', STR_PAD_LEFT);
    }

    private function ledgerSource(string $method): string
    {
        return $method === 'cash' ? 'cash' : 'bank';
    }

    private function ensureCategories(): void
    {
        if (ExpenseCategory::query()->exists()) {
            return;
        }

        foreach (ExpenseCategory::defaults() as $name) {
            ExpenseCategory::query()->create([
                'name' => $name,
                'slug' => Str::slug($name),
            ]);
        }
    }
}
