using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectComment.Command.Delete;

public sealed record DeleteProjectCommentCommand(Guid Id) : IRequest<Result<string>>;

internal sealed class DeleteProjectCommentCommandHandler(
    IProjectCommentRepository commentRepository,
    IProjectAccessService projectAccess,
    ICommentBroadcaster broadcaster,
    IUserContext userContext,
    IUnitOfWork unitOfWork
) : IRequestHandler<DeleteProjectCommentCommand, Result<string>>
{
    public async Task<Result<string>> Handle(DeleteProjectCommentCommand request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var comment = await commentRepository.FirstOrDefaultAsync(
            c => c.Id == request.Id && c.IsActive, cancellationToken);

        if (comment is null)
            return Result<string>.Failure(404, "Comment not found.");

        // Author can delete their own; project owner (and admins) can moderate any.
        var access = await projectAccess.GetAccessForProjectAsync(comment.ProjectId, callerId, cancellationToken);
        bool canDelete = comment.AuthorId == callerId
                      || access == ProjectAccessLevel.Owner
                      || userContext.IsAdmin;

        if (!canDelete)
            return Result<string>.Failure(403, "You are not allowed to delete this comment.");

        // Soft delete — replies stay in place and render as a tombstone.
        comment.IsActive = false;
        comment.DeletedDate = DateTime.UtcNow;
        comment.DeletedBy = callerId;

        commentRepository.Update(comment);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        await broadcaster.CommentDeletedAsync(comment.ProjectId, comment.Id, cancellationToken);

        return Result<string>.Succeed(comment.Id.ToString());
    }
}
