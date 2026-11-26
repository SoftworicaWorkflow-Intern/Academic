<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AttendanceAuditLog extends Model
{
    protected $fillable = [
        'institution_id', 'user_id', 'attendance_type', 'attendance_id',
        'action', 'before', 'after',
    ];

    protected function casts(): array
    {
        return ['before' => 'array', 'after' => 'array'];
    }
}
