<?php

namespace App\Models;

use App\Models\Concerns\BelongsToInstitution;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasMany as EloquentHasMany;

#[Fillable([
    'institution_id',
    'employee_code',
    'photo_path',
    'first_name',
    'last_name',
    'gender',
    'date_of_birth',
    'email',
    'phone',
    'address',
    'department',
    'qualification',
    'specialization',
    'joining_date',
    'employment_type',
    'salary',
    'status',
])]
class Teacher extends Model
{
    use BelongsToInstitution;

    protected function casts(): array
    {
        return [
            'date_of_birth' => 'date',
            'joining_date' => 'date',
            'salary' => 'integer',
        ];
    }

    public function attendanceRecords(): HasMany
    {
        return $this->hasMany(TeacherAttendanceRecord::class);
    }

    public function classSubjects(): EloquentHasMany
    {
        return $this->hasMany(ClassSubject::class);
    }
}
