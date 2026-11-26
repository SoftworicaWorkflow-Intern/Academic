<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TeacherAttendance extends Model
{
    protected $fillable = [
        'institution_id', 'teacher_id', 'attendance_date', 'status',
        'check_in_time', 'check_out_time', 'working_minutes', 'remarks', 'marked_by',
    ];

    protected function casts(): array
    {
        return ['attendance_date' => 'date', 'working_minutes' => 'integer'];
    }

    public function teacher(): BelongsTo
    {
        return $this->belongsTo(Teacher::class);
    }
}
