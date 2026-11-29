<?php

namespace App\Models;

use App\Models\Concerns\BelongsToInstitution;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['institution_id', 'name', 'slug'])]
class ExpenseCategory extends Model
{
    use BelongsToInstitution;

    /**
     * @return list<string>
     */
    public static function defaults(): array
    {
        return [
            'Teacher & Staff Salaries',
            'Office Supplies',
            'Electricity & Water',
            'Internet & Telephone',
            'Transportation',
            'Building Maintenance',
            'Stationery & Printing',
            'Events & Programs',
            'Equipment & Furniture',
            'Other Expenses',
        ];
    }

    /**
     * @return HasMany<Expense, $this>
     */
    public function expenses(): HasMany
    {
        return $this->hasMany(Expense::class);
    }
}
