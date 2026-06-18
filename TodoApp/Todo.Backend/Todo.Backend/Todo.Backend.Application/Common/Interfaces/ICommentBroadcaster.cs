namespace Todo.Backend.Application.Common.Interfaces;

/// <summary>
/// Pushes project-comment changes to everyone currently viewing that project
/// (dashboard discussion tab or in-board panel). Implemented in the WebAPI layer
/// over a SignalR hub, mirroring <see cref="INotificationPusher"/>.
/// </summary>
public interface ICommentBroadcaster
{
    Task CommentAddedAsync(ProjectCommentDto comment, CancellationToken cancellationToken);
    Task CommentUpdatedAsync(ProjectCommentDto comment, CancellationToken cancellationToken);
    Task CommentDeletedAsync(Guid projectId, Guid commentId, CancellationToken cancellationToken);
}
