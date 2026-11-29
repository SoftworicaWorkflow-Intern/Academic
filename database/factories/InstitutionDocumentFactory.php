<?php

namespace Database\Factories;

use App\Models\Institution;
use App\Models\InstitutionDocument;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<InstitutionDocument>
 */
class InstitutionDocumentFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'institution_id' => Institution::factory(),
            'title' => fake()->sentence(3),
            'category' => 'policy',
            'description' => fake()->paragraph(),
            'original_name' => 'policy.pdf',
            'file_path' => fake()->filePath(),
            'mime_type' => 'application/pdf',
            'file_size' => 1024,
            'uploaded_by' => User::factory(),
        ];
    }
}
