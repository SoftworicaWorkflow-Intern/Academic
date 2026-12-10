<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\DB;
use LogicException;

#[Fillable([
    'institution_id',
    'user_id',
    'department_id',
    'department_name',
    'action',
    'subject_type',
    'subject_id',
    'metadata',
])]
class AuditLog extends Model
{
    protected static function booted(): void
    {
        static::creating(static function (AuditLog $auditLog): void {
            if ($auditLog->institution_id === null || $auditLog->user_id === null || $auditLog->department_id !== null) {
                return;
            }

            $department = DB::table('staff')
                ->leftJoin('staff_departments', 'staff_departments.id', '=', 'staff.department_id')
                ->where('staff.institution_id', $auditLog->institution_id)
                ->where('staff.user_id', $auditLog->user_id)
                ->first(['staff.department_id', 'staff_departments.name as department_name']);

            if ($department !== null) {
                $auditLog->department_id = $department->department_id;
                $auditLog->department_name = $department->department_name;
            }
        });

        static::updating(static function (): never {
            throw new LogicException('Activity records are append-only.');
        });

        static::deleting(static function (): never {
            throw new LogicException('Activity records are append-only.');
        });
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'metadata' => 'array',
        ];
    }
}
