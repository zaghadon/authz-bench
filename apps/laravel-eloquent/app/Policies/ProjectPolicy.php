<?php

namespace App\Policies;

use App\Models\Project;
use App\Models\User;

class ProjectPolicy
{
    /**
     * A project may be changed by its owner or by an admin of its organization.
     */
    public function update(User $user, Project $project): bool
    {
        if ($user->organization_id !== $project->organization_id) {
            return false;
        }

        return $user->isAdmin() || $project->owner_id === $user->id;
    }

    /**
     * A project may be deleted by its owner or by an admin of its organization.
     */
    public function delete(User $user, Project $project): bool
    {
        return $this->update($user, $project);
    }
}
