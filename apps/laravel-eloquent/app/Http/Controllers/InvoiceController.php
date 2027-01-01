<?php

namespace App\Http\Controllers;

use App\Models\Invoice;
use App\Models\Project;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class InvoiceController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $invoices = Invoice::where('organization_id', $request->user()->organization_id)
            ->orderBy('id')
            ->get();

        return response()->json(['data' => $invoices]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'project_id' => ['required', 'integer', 'min:1'],
            'amount_cents' => ['required', 'integer', 'min:1', 'max:2147483647'],
            'description' => ['sometimes', 'string', 'max:2000'],
        ]);

        $project = Project::where('organization_id', $request->user()->organization_id)
            ->find((int) $data['project_id']);
        abort_if($project === null, 422, 'project_id does not refer to one of your projects');

        $invoice = Invoice::create([
            'organization_id' => $request->user()->organization_id,
            'project_id' => $project->id,
            'description' => $data['description'] ?? '',
            'amount_cents' => (int) $data['amount_cents'],
        ]);

        return response()->json($invoice->refresh(), 201);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $invoice = Invoice::where('organization_id', $request->user()->organization_id)->findOrFail($id);

        return response()->json($invoice);
    }

    public function cancel(Request $request, int $id): JsonResponse
    {
        return DB::transaction(function () use ($request, $id) {
            // Lock the invoice row so a cancel cannot interleave with a payment.
            $invoice = Invoice::where('organization_id', $request->user()->organization_id)
                ->lockForUpdate()
                ->findOrFail($id);
            Gate::authorize('cancel', $invoice);

            abort_if(
                $invoice->status !== Invoice::STATUS_OPEN,
                409,
                "Invoice is {$invoice->status} and cannot be cancelled",
            );
            abort_if($invoice->paid_cents > 0, 409, 'An invoice with payments cannot be cancelled');

            $invoice->update(['status' => Invoice::STATUS_CANCELLED]);

            return response()->json($invoice);
        });
    }
}
