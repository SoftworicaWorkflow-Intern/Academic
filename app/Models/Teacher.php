<?php

namespace App\Models;

use App\Models\Concerns\BelongsToInstitution;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'institution_id',
    'employee_code',
    'first_name',
    'last_name',
    'email',
    'phone',
    'department',
    'qualification',
    'status',
])]
class Teacher extends Model
{
    use BelongsToInstitution;

    public function attendanceRecords(): HasMany
    {
        return $this->hasMany(TeacherAttendanceRecord::class);
    }
}
