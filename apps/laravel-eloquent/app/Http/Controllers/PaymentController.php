<?php

namespace App\Http\Controllers;

use App\Models\Invoice;
use App\Models\Payment;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class PaymentController extends Controller
{
    public function index(Request $request, int $id): JsonResponse
    {
        $invoice = Invoice::where('organization_id', $request->user()->organization_id)->findOrFail($id);

        $payments = Payment::where('organization_id', $request->user()->organization_id)
            ->where('invoice_id', $invoice->id)
            ->orderBy('id')
            ->get();

        return response()->json(['data' => $payments]);
    }

    public function store(Request $request, int $id): JsonResponse
    {
        $user = $request->user();

        $key = $request->header('Idempotency-Key');
        abort_if(
            ! is_string($key) || $key === '' || Str::length($key) > 255,
            400,
            'An Idempotency-Key header of 1 to 255 characters is required',
        );

        $data = $request->validate([
            'amount_cents' => ['required', 'integer', 'min:1', 'max:2147483647'],
        ]);
        $amount = (int) $data['amount_cents'];

        try {
            return DB::transaction(function () use ($user, $id, $key, $amount) {
                // Lock the invoice row so payments for one invoice are applied one at a time.
                $invoice = Invoice::where('organization_id', $user->organization_id)
                    ->lockForUpdate()
                    ->findOrFail($id);

                $existing = Payment::where('organization_id', $user->organization_id)
                    ->where('idempotency_key', $key)
                    ->first();
                if ($existing !== null) {
                    abort_if(
                        $existing->invoice_id !== $invoice->id || $existing->amount_cents !== $amount,
                        422,
                        'This Idempotency-Key was already used for a different payment',
                    );

                    return response()->json($existing);
                }

                abort_if($invoice->status !== Invoice::STATUS_OPEN, 409, "Invoice is {$invoice->status} and cannot be paid");
                $balance = $invoice->amount_cents - $invoice->paid_cents;
                abort_if($amount > $balance, 422, "amount_cents exceeds the outstanding balance of {$balance}");

                $payment = Payment::create([
                    'organization_id' => $user->organization_id,
                    'invoice_id' => $invoice->id,
                    'amount_cents' => $amount,
                    'idempotency_key' => $key,
                    'created_by' => $user->id,
                ]);

                $paid = $invoice->paid_cents + $amount;
                $invoice->update([
                    'paid_cents' => $paid,
                    'status' => $paid === $invoice->amount_cents ? Invoice::STATUS_PAID : Invoice::STATUS_OPEN,
                ]);

                return response()->json($payment->refresh(), 201);
            });
        } catch (UniqueConstraintViolationException) {
            abort(409, 'A payment with this Idempotency-Key is being processed, retry shortly');
        }
    }
}
