<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('expense_categories', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('institution_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('slug');
            $table->timestamps();
            $table->unique(['institution_id', 'slug']);
        });

        Schema::table('expenses', function (Blueprint $table): void {
            $table->string('number')->nullable()->after('institution_id');
            $table->string('title')->nullable()->after('number');
            $table->foreignId('expense_category_id')->nullable()->after('title')->constrained()->nullOnDelete();
            $table->string('payment_method')->default('cash')->after('paid_from');
            $table->string('vendor')->nullable()->after('payment_method');
            $table->string('reference_number')->nullable()->after('vendor');
            $table->string('receipt_path')->nullable()->after('reference_number');
            $table->foreignId('recorded_by')->nullable()->after('receipt_path')->constrained('users')->nullOnDelete();
            $table->string('status')->default('paid')->after('recorded_by');
            $table->string('remarks')->nullable()->after('status');
            $table->foreignId('approved_by')->nullable()->after('remarks')->constrained('users')->nullOnDelete();
            $table->timestamp('approved_at')->nullable()->after('approved_by');
            $table->timestamp('posted_at')->nullable()->after('approved_at');
        });

        DB::table('expenses')->orderBy('id')->each(function (object $expense): void {
            DB::table('expenses')->where('id', $expense->id)->update([
                'number' => 'EXP-'.str_pad((string) $expense->id, 4, '0', STR_PAD_LEFT),
                'title' => $expense->description,
                'payment_method' => $expense->paid_from,
                'status' => 'paid',
                'posted_at' => $expense->created_at,
            ]);
        });

        Schema::table('expenses', function (Blueprint $table): void {
            $table->unique(['institution_id', 'number']);
        });
    }

    public function down(): void
    {
        Schema::table('expenses', function (Blueprint $table): void {
            $table->dropUnique(['institution_id', 'number']);
            $table->dropConstrainedForeignId('expense_category_id');
            $table->dropConstrainedForeignId('recorded_by');
            $table->dropConstrainedForeignId('approved_by');
            $table->dropColumn([
                'number', 'title', 'payment_method', 'vendor', 'reference_number',
                'receipt_path', 'status', 'remarks', 'approved_at', 'posted_at',
            ]);
        });

        Schema::dropIfExists('expense_categories');
    }
};
