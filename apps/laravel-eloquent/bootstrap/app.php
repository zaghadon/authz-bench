<?php

use Illuminate\Auth\AuthenticationException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // The app has no login page, so a guest gets a 401 response and is never redirected.
        $middleware->redirectGuestsTo(fn () => null);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        // Every API error has the same shape: {"error": code, "message": text}.
        $exceptions->render(function (AuthenticationException $e, Request $request) {
            if ($request->is('api/*')) {
                return response()->json(['error' => 'unauthorized', 'message' => 'Authentication required'], 401);
            }
        });

        $exceptions->render(function (ValidationException $e, Request $request) {
            if ($request->is('api/*')) {
                return response()->json(['error' => 'unprocessable', 'message' => $e->validator->errors()->first()], 422);
            }
        });

        $exceptions->render(function (HttpExceptionInterface $e, Request $request) {
            if (! $request->is('api/*')) {
                return null;
            }

            $status = $e->getStatusCode();
            [$code, $message] = match ($status) {
                400 => ['bad_request', $e->getMessage()],
                403 => ['forbidden', 'You are not allowed to do this'],
                404 => ['not_found', 'Not found'],
                405 => ['method_not_allowed', 'Method not allowed'],
                409 => ['conflict', $e->getMessage()],
                422 => ['unprocessable', $e->getMessage()],
                default => ['error', 'Request failed'],
            };

            return response()->json(['error' => $code, 'message' => $message], $status);
        });
    })->create();
