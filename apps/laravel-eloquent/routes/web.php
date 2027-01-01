<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return response(
        "Ledgerly: projects and invoices for small teams.\n".
        "This deployment serves the JSON API only. Sign in with POST /api/login.\n",
        200,
        ['Content-Type' => 'text/plain; charset=utf-8'],
    );
});
