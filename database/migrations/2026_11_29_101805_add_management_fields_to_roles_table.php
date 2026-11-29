<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('roles', function (Blueprint $table) {
            $table->text('description')->nullable();
            $table->boolean('is_active')->default(true);
            $table->boolean('is_system')->default(false);
        });

        DB::table('roles')
            ->whereIn('name', [
                'platform-super-admin',
                'platform-admin',
                'it-administrator',
                'it-support-staff',
                'institution-admin',
                'principal',
                'teacher',
                'accountant',
                'student',
                'institution-staff',
                'cashier',
                'academic-staff',
            ])
            ->update(['is_system' => true]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('roles', function (Blueprint $table) {
            $table->dropColumn(['description', 'is_active', 'is_system']);
        });
    }
};
