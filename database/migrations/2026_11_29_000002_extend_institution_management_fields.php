<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('institutions', function (Blueprint $table): void {
            $table->foreignId('institution_category_id')
                ->nullable()
                ->after('type')
                ->constrained('institution_categories')
                ->nullOnDelete();
            $table->string('logo_path')->nullable()->after('institution_category_id');
            $table->string('principal_name')->nullable()->after('website');
            $table->string('city', 100)->nullable()->after('municipality');
            $table->string('country', 100)->nullable()->after('city');
        });

        Schema::table('users', function (Blueprint $table): void {
            $table->string('phone', 30)->nullable()->after('email');
        });
    }

    public function down(): void
    {
        Schema::table('institutions', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('institution_category_id');
            $table->dropColumn(['logo_path', 'principal_name', 'city', 'country']);
        });

        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn('phone');
        });
    }
};
