<?php

namespace App\Models;

use App\Models\Concerns\BelongsToInstitution;
use Database\Factories\InstitutionDocumentFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

#[Fillable([
    'institution_id',
    'title',
    'category',
    'description',
    'original_name',
    'file_path',
    'mime_type',
    'file_size',
    'uploaded_by',
])]
class InstitutionDocument extends Model
{
    use BelongsToInstitution;

    /** @use HasFactory<InstitutionDocumentFactory> */
    use HasFactory;
}
