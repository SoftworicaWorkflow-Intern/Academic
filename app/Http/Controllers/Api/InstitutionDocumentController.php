<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\InstitutionDocument;
use App\Services\InstitutionContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\File;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class InstitutionDocumentController extends Controller
{
    private const CATEGORIES = ['policy', 'academic', 'forms', 'circular', 'other'];

    private const FILE_TYPES = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'jpg', 'jpeg', 'png'];

    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'category' => ['nullable', Rule::in(self::CATEGORIES)],
        ]);

        $documents = InstitutionDocument::query()
            ->when($validated['category'] ?? null, fn ($query, string $category) => $query->where('category', $category))
            ->when($validated['search'] ?? null, function ($query, string $search): void {
                $query->where(function ($innerQuery) use ($search): void {
                    $innerQuery->where('title', 'like', '%'.$search.'%')
                        ->orWhere('original_name', 'like', '%'.$search.'%');
                });
            })
            ->latest()
            ->paginate(20);

        return response()->json(
            $documents->through(fn (InstitutionDocument $document): array => $this->documentData($document)),
        );
    }

    public function store(Request $request, InstitutionContext $context): JsonResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'category' => ['required', Rule::in(self::CATEGORIES)],
            'description' => ['nullable', 'string', 'max:2000'],
            'file' => ['required', File::types(self::FILE_TYPES)->max(10240)],
        ]);

        $file = $request->file('file');
        $path = $file->store('institution-documents/'.$context->current()->getKey(), 'local');

        if ($path === false) {
            throw new RuntimeException('The document could not be stored.');
        }

        $document = InstitutionDocument::query()->create([
            'title' => $validated['title'],
            'category' => $validated['category'],
            'description' => $validated['description'] ?? null,
            'original_name' => $file->getClientOriginalName(),
            'file_path' => $path,
            'mime_type' => $file->getMimeType(),
            'file_size' => $file->getSize(),
            'uploaded_by' => $request->user()?->getKey(),
        ]);

        return response()->json(['data' => $this->documentData($document)], 201);
    }

    public function show(int $institutionDocument): JsonResponse
    {
        return response()->json([
            'data' => $this->documentData(InstitutionDocument::query()->findOrFail($institutionDocument)),
        ]);
    }

    public function update(Request $request, int $institutionDocument): JsonResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'category' => ['required', Rule::in(self::CATEGORIES)],
            'description' => ['nullable', 'string', 'max:2000'],
        ]);
        $record = InstitutionDocument::query()->findOrFail($institutionDocument);

        $record->update($validated);

        return response()->json(['data' => $this->documentData($record->refresh())]);
    }

    public function download(int $institutionDocument): StreamedResponse
    {
        $document = InstitutionDocument::query()->findOrFail($institutionDocument);
        abort_unless(Storage::disk('local')->exists($document->file_path), 404);

        return Storage::disk('local')->download($document->file_path, $document->original_name);
    }

    public function preview(int $institutionDocument): StreamedResponse
    {
        $document = InstitutionDocument::query()->findOrFail($institutionDocument);
        abort_unless(in_array($document->mime_type, ['image/jpeg', 'image/png'], true), 404);

        $disk = Storage::disk('local');
        abort_unless($disk->exists($document->file_path), 404);

        return $disk->response(
            $document->file_path,
            headers: [
                'Content-Type' => $document->mime_type,
                'X-Content-Type-Options' => 'nosniff',
            ],
            disposition: 'inline',
        );
    }

    public function destroy(int $institutionDocument): JsonResponse
    {
        $document = InstitutionDocument::query()->findOrFail($institutionDocument);
        $disk = Storage::disk('local');
        if ($disk->exists($document->file_path) && ! $disk->delete($document->file_path)) {
            throw new RuntimeException('The document file could not be deleted.');
        }

        $document->delete();

        return response()->json(['message' => 'Document deleted.']);
    }

    /**
     * @return array<string, mixed>
     */
    private function documentData(InstitutionDocument $document): array
    {
        return $document->only([
            'id',
            'title',
            'category',
            'description',
            'original_name',
            'mime_type',
            'file_size',
            'uploaded_by',
            'created_at',
        ]);
    }
}
