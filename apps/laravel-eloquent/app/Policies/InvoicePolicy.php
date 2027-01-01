<?php

namespace App\Policies;

use App\Models\Invoice;
use App\Models\User;

class InvoicePolicy
{
    /**
     * An invoice may be cancelled only by an admin of its organization.
     */
    public function cancel(User $user, Invoice $invoice): bool
    {
        return $user->organization_id === $invoice->organization_id && $user->isAdmin();
    }
}
