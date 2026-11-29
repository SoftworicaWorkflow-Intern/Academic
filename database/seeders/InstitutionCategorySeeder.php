<?php

namespace Database\Seeders;

use App\Models\Institution;
use App\Models\InstitutionCategory;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class InstitutionCategorySeeder extends Seeder
{
    /**
     * The default catalogue used by the Institution Management module.
     *
     * @var list<array{name: string, description: string}>
     */
    private const DEFAULTS = [
        ['name' => 'School', 'description' => 'Primary and secondary schools offering general education.'],
        ['name' => 'College', 'description' => 'Colleges offering higher secondary and undergraduate programmes.'],
        ['name' => 'University', 'description' => 'Universities delivering degree and postgraduate programmes.'],
        ['name' => 'Technical Institute', 'description' => 'Technical and vocational institutes teaching skilled trades.'],
        ['name' => 'Training Center', 'description' => 'Short-course and professional training centres.'],
    ];

    public function run(): void
    {
        foreach (self::DEFAULTS as $definition) {
            InstitutionCategory::query()->firstOrCreate(
                ['slug' => Str::slug($definition['name'])],
                [
                    'name' => $definition['name'],
                    'description' => $definition['description'],
                    'is_active' => true,
                ],
            );
        }

        $this->backfillInstitutions();
    }

    /**
     * Attach every existing institution to a category that matches its stored type
     * so the new foreign key is never left dangling.
     */
    private function backfillInstitutions(): void
    {
        foreach (Institution::query()->whereNull('institution_category_id')->cursor() as $institution) {
            $slug = Str::slug((string) $institution->type);

            $category = InstitutionCategory::query()->where('slug', $slug)->first();

            if ($category === null) {
                $category = InstitutionCategory::query()->create([
                    'name' => Str::title(str_replace('-', ' ', $slug)),
                    'slug' => $slug,
                    'description' => 'Created while backfilling existing institution types.',
                    'is_active' => true,
                ]);
            }

            $institution->update([
                'institution_category_id' => $category->getKey(),
                'type' => $category->slug,
            ]);
        }
    }
}
