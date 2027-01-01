<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

class DatabaseSeeder extends Seeder
{
    /**
     * Load the shared seed file. All credentials in it are test values.
     */
    public function run(): void
    {
        if (DB::table('organizations')->exists()) {
            $this->command?->info('seed: database already has data, skipping');

            return;
        }

        $path = env('SEED_FILE', base_path('../../seed/seed.json'));
        $seed = json_decode((string) file_get_contents($path), true);
        if (! is_array($seed)) {
            throw new RuntimeException("Cannot read seed file at {$path}");
        }

        $now = now();
        $stamps = ['created_at' => $now, 'updated_at' => $now];

        foreach ($seed['organizations'] as $organization) {
            DB::table('organizations')->insert([
                'id' => $organization['id'],
                'slug' => $organization['slug'],
                'name' => $organization['name'],
            ] + $stamps);
        }

        foreach ($seed['users'] as $user) {
            DB::table('users')->insert([
                'id' => $user['id'],
                'organization_id' => $user['organization_id'],
                'name' => $user['name'],
                'email' => $user['email'],
                'password' => Hash::make($user['password']),
                'role' => $user['role'],
            ] + $stamps);
        }

        foreach ($seed['projects'] as $project) {
            DB::table('projects')->insert([
                'id' => $project['id'],
                'organization_id' => $project['organization_id'],
                'owner_id' => $project['owner_id'],
                'name' => $project['name'],
                'description' => $project['description'],
            ] + $stamps);
        }

        foreach ($seed['invoices'] as $invoice) {
            DB::table('invoices')->insert([
                'id' => $invoice['id'],
                'organization_id' => $invoice['organization_id'],
                'project_id' => $invoice['project_id'],
                'description' => $invoice['description'],
                'amount_cents' => $invoice['amount_cents'],
                'paid_cents' => $invoice['paid_cents'],
                'currency' => $invoice['currency'],
                'status' => $invoice['status'],
            ] + $stamps);
        }

        foreach ($seed['payments'] as $payment) {
            DB::table('payments')->insert([
                'id' => $payment['id'],
                'organization_id' => $payment['organization_id'],
                'invoice_id' => $payment['invoice_id'],
                'amount_cents' => $payment['amount_cents'],
                'idempotency_key' => $payment['idempotency_key'],
                'created_by' => $payment['created_by'],
                'created_at' => $now,
            ]);
        }

        // Rows were inserted with explicit ids, so move each sequence past them.
        foreach (['organizations', 'users', 'projects', 'invoices', 'payments'] as $table) {
            DB::statement("SELECT setval(pg_get_serial_sequence('{$table}', 'id'), (SELECT MAX(id) FROM {$table}))");
        }

        $this->command?->info(sprintf(
            'seed: %d organizations, %d users, %d projects, %d invoices',
            count($seed['organizations']),
            count($seed['users']),
            count($seed['projects']),
            count($seed['invoices']),
        ));
    }
}
