<?php

namespace App\Http\Controllers;

use App\Models\Invoice;
use App\Models\Project;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

class ProjectController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $projects = Project::where('organization_id', $request->user()->organization_id)
            ->orderBy('id')
            ->get();

        return response()->json(['data' => $projects]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:1', 'max:200'],
            'description' => ['sometimes', 'string', 'max:2000'],
        ]);

        $project = Project::create([
            'organization_id' => $request->user()->organization_id,
            'owner_id' => $request->user()->id,
            'name' => $data['name'],
            'description' => $data['description'] ?? '',
        ]);

        return response()->json($project->refresh(), 201);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $project = Project::where('organization_id', $request->user()->organization_id)->findOrFail($id);

        return response()->json($project);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $project = Project::where('organization_id', $request->user()->organization_id)->findOrFail($id);
        Gate::authorize('update', $project);

        $data = $request->validate([
            'name' => ['sometimes', 'string', 'min:1', 'max:200'],
            'description' => ['sometimes', 'string', 'max:2000'],
        ]);
        $project->update($data);

        return response()->json($project);
    }

    public function destroy(Request $request, int $id): Response
    {
        $project = Project::where('organization_id', $request->user()->organization_id)->findOrFail($id);
        Gate::authorize('delete', $project);

        $hasInvoices = Invoice::where('organization_id', $request->user()->organization_id)
            ->where('project_id', $project->id)
            ->exists();
        abort_if($hasInvoices, 409, 'A project with invoices cannot be deleted');

        $project->delete();

        return response()->noContent();
    }
}
