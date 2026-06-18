using Microsoft.AspNetCore.SignalR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.WebAPI.Hubs;

namespace Todo.Backend.WebAPI.Services;

internal sealed class SignalRCommentBroadcaster(IHubContext<CommentHub> hubContext) : ICommentBroadcaster
{
    public Task CommentAddedAsync(ProjectCommentDto comment, CancellationToken cancellationToken)
        => hubContext.Clients.Group(CommentHub.ProjectGroup(comment.ProjectId.ToString()))
                     .SendAsync("CommentAdded", comment, cancellationToken);

    public Task CommentUpdatedAsync(ProjectCommentDto comment, CancellationToken cancellationToken)
        => hubContext.Clients.Group(CommentHub.ProjectGroup(comment.ProjectId.ToString()))
                     .SendAsync("CommentUpdated", comment, cancellationToken);

    public Task CommentDeletedAsync(Guid projectId, Guid commentId, CancellationToken cancellationToken)
        => hubContext.Clients.Group(CommentHub.ProjectGroup(projectId.ToString()))
                     .SendAsync("CommentDeleted", new { projectId, commentId }, cancellationToken);
}
