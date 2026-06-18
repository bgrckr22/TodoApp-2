using GenericRepository;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectComment.Command.Update;

public sealed record UpdateProjectCommentCommand(
    Guid Id,
    string Content
) : IRequest<Result<ProjectCommentDto>>;

internal sealed class UpdateProjectCommentCommandHandler(
    IProjectCommentRepository commentRepository,
    IProjectAccessService projectAccess,
    ICommentBroadcaster broadcaster,
    UserManager<Domain.Entities.AppUser> userManager,
    IUserContext userContext,
    IUnitOfWork unitOfWork
) : IRequestHandler<UpdateProjectCommentCommand, Result<ProjectCommentDto>>
{
    public async Task<Result<ProjectCommentDto>> Handle(UpdateProjectCommentCommand request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var content = request.Content?.Trim();
        if (string.IsNullOrWhiteSpace(content))
            return Result<ProjectCommentDto>.Failure(400, "Comment cannot be empty.");
        if (content.Length > 4000)
            return Result<ProjectCommentDto>.Failure(400, "Comment is too long.");

        var comment = await commentRepository.FirstOrDefaultAsync(
            c => c.Id == request.Id && c.IsActive, cancellationToken);

        if (comment is null)
            return Result<ProjectCommentDto>.Failure(404, "Comment not found.");

        // Only the author can edit their own comment.
        if (comment.AuthorId != callerId)
            return Result<ProjectCommentDto>.Failure(403, "You can only edit your own comments.");

        comment.Content = content;
        comment.UpdatedDate = DateTime.UtcNow;
        comment.UpdatedBy = callerId;

        commentRepository.Update(comment);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        var access = await projectAccess.GetAccessForProjectAsync(comment.ProjectId, callerId, cancellationToken);
        var author = await userManager.FindByIdAsync(callerId.ToString());

        var dto = new ProjectCommentDto
        {
            Id = comment.Id,
            ProjectId = comment.ProjectId,
            ParentCommentId = comment.ParentCommentId,
            Content = comment.Content,
            AuthorId = callerId,
            AuthorName = author?.FullName ?? string.Empty,
            AuthorUserName = author?.UserName ?? string.Empty,
            AuthorAvatarUrl = author?.AvatarUrl,
            AuthorRole = access switch
            {
                ProjectAccessLevel.Owner => "Owner",
                ProjectAccessLevel.Editor => "Editor",
                _ => "Viewer"
            },
            CreatedDate = comment.CreatedDate,
            IsEdited = true,
            IsDeleted = false
        };

        await broadcaster.CommentUpdatedAsync(dto, cancellationToken);

        return Result<ProjectCommentDto>.Succeed(dto);
    }
}
