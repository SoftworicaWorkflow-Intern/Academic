<?php

namespace App\Models;

use Database\Factories\InstitutionFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

#[Fillable([
    'name',
    'institution_code',
    'type',
    'institution_category_id',
    'logo_path',
    'registration_number',
    'email',
    'phone',
    'website',
    'principal_name',
    'province',
    'district',
    'municipality',
    'city',
    'country',
    'ward',
    'address',
    'currency',
    'status',
])]
class Institution extends Model
{
    /** @use HasFactory<InstitutionFactory> */
    use HasFactory;

    /**
     * @return BelongsTo<InstitutionCategory, $this>
     */
    public function category(): BelongsTo
    {
        return $this->belongsTo(InstitutionCategory::class, 'institution_category_id');
    }

    /**
     * @return HasMany<User, $this>
     */
    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    /**
     * @return HasMany<Subscription, $this>
     */
    public function subscriptions(): HasMany
    {
        return $this->hasMany(Subscription::class);
    }

    /**
     * @return HasMany<InstitutionModule, $this>
     */
    public function modules(): HasMany
    {
        return $this->hasMany(InstitutionModule::class);
    }

    /**
     * @return HasOne<InstitutionSetting, $this>
     */
    public function settings(): HasOne
    {
        return $this->hasOne(InstitutionSetting::class);
    }
}
