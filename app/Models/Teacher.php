<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Teacher extends Model
{
    protected $fillable = [
        'institution_id', 'user_id', 'employee_id', 'full_name', 'photo_url',
        'department', 'designation', 'status',
    ];

    public function attendances(): HasMany
    {
        return $this->hasMany(TeacherAttendance::class);
    }
}
