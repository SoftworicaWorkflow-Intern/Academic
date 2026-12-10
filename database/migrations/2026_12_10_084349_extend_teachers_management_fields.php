<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('teachers', function (Blueprint $table) {
            $table->string('photo_path')->nullable()->after('employee_code');
            $table->string('gender')->nullable()->after('last_name');
            $table->date('date_of_birth')->nullable()->after('gender');
            $table->text('address')->nullable()->after('phone');
            $table->string('specialization')->nullable()->after('qualification');
            $table->date('joining_date')->nullable()->after('specialization');
            $table->string('employment_type')->nullable()->after('joining_date');
            $table->unsignedInteger('salary')->nullable()->after('employment_type');
            $table->index(['institution_id', 'status', 'joining_date'], 'teachers_directory_index');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('teachers', function (Blueprint $table) {
            $table->dropIndex('teachers_directory_index');
            $table->dropColumn([
                'photo_path',
                'gender',
                'date_of_birth',
                'address',
                'specialization',
                'joining_date',
                'employment_type',
                'salary',
            ]);
        });
    }
};
