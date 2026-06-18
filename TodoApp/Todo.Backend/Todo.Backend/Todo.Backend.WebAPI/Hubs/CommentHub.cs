using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Todo.Backend.Application.Common.Interfaces;

namespace Todo.Backend.WebAPI.Hubs;

/// <summary>
/// Project-scoped discussion hub. A client joins the group for whichever project
/// it is viewing (dashboard tab or in-board panel) and receives live comment
/// add/update/delete events for it.
/// </summary>
[Authorize(AuthenticationSchemes = "Bearer")]
public sealed class CommentHub(IProjectAccessService projectAccess) : Hub
{
    public async Task JoinProject(string projectId)
    {
        var userId = Context.User?.FindFirst("Id")?.Value;

        if (!Guid.TryParse(projectId, out var pid) || !Guid.TryParse(userId, out var uid))
            throw new HubException("Invalid project.");

        // Same gate as reading comments: viewers (incl. public/friends visitors) may listen.
        var access = await projectAccess.GetAccessForProjectAsync(pid, uid, Context.ConnectionAborted);
        if (access == ProjectAccessLevel.None)
            throw new HubException("You do not have access to this project.");

        await Groups.AddToGroupAsync(Context.ConnectionId, ProjectGroup(projectId));
    }

    public Task LeaveProject(string projectId)
        => Groups.RemoveFromGroupAsync(Context.ConnectionId, ProjectGroup(projectId));

    public static string ProjectGroup(string projectId) => $"project:{projectId}";
}
