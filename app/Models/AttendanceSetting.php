<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AttendanceSetting extends Model
{
    protected $fillable = [
        'institution_id', 'default_method', 'school_opening_time', 'school_closing_time',
        'teacher_check_in_time', 'teacher_check_out_time', 'late_grace_minutes',
        'student_low_attendance_threshold', 'allow_editing', 'require_absent_remarks',
        'enable_check_in_out', 'working_days',
    ];

    protected function casts(): array
    {
        return [
            'allow_editing' => 'boolean',
            'require_absent_remarks' => 'boolean',
            'enable_check_in_out' => 'boolean',
            'working_days' => 'array',
        ];
    }
}
