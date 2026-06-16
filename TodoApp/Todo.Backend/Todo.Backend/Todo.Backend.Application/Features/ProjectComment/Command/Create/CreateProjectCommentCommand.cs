using GenericRepository;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectComment.Command.Create;

public sealed record CreateProjectCommentCommand(
    Guid ProjectId,
    Guid? ParentCommentId,
    string Content
) : IRequest<Result<ProjectCommentDto>>;

internal sealed class CreateProjectCommentCommandHandler(
    IProjectCommentRepository commentRepository,
    IProjectAccessService projectAccess,
    ICommentBroadcaster broadcaster,
    UserManager<Domain.Entities.AppUser> userManager,
    IUserContext userContext,
    IUnitOfWork unitOfWork
) : IRequestHandler<CreateProjectCommentCommand, Result<ProjectCommentDto>>
{
    public async Task<Result<ProjectCommentDto>> Handle(CreateProjectCommentCommand request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var content = request.Content?.Trim();
        if (string.IsNullOrWhiteSpace(content))
            return Result<ProjectCommentDto>.Failure(400, "Comment cannot be empty.");
        if (content.Length > 4000)
            return Result<ProjectCommentDto>.Failure(400, "Comment is too long.");

        var access = await projectAccess.GetAccessForProjectAsync(request.ProjectId, callerId, cancellationToken);
        if (access == ProjectAccessLevel.None)
            return Result<ProjectCommentDto>.Failure(404, "Project not found.");

        // Replies must point at a live comment in the same project.
        if (request.ParentCommentId is Guid parentId)
        {
            bool parentOk = await commentRepository.AnyAsync(
                c => c.Id == parentId && c.ProjectId == request.ProjectId && c.IsActive,
                cancellationToken);
            if (!parentOk)
                return Result<ProjectCommentDto>.Failure(400, "Parent comment not found.");
        }

        var comment = new Domain.Entities.ProjectComment
        {
            ProjectId = request.ProjectId,
            ParentCommentId = request.ParentCommentId,
            AuthorId = callerId,
            Content = content
        };

        await commentRepository.AddAsync(comment, cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);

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
            IsEdited = false,
            IsDeleted = false
        };

        await broadcaster.CommentAddedAsync(dto, cancellationToken);

        return Result<ProjectCommentDto>.Succeed(dto);
    }
}
