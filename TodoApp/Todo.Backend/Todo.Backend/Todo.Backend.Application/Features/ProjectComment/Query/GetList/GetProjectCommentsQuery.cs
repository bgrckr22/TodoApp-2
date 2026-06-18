using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectComment.Query.GetList;

public sealed record GetProjectCommentsQuery(Guid ProjectId) : IRequest<Result<List<ProjectCommentDto>>>;

internal sealed class GetProjectCommentsQueryHandler(
    IProjectCommentRepository commentRepository,
    IProjectMembershipRepository membershipRepository,
    IProjectRepository projectRepository,
    IProjectAccessService projectAccess,
    IUserContext userContext
) : IRequestHandler<GetProjectCommentsQuery, Result<List<ProjectCommentDto>>>
{
    public async Task<Result<List<ProjectCommentDto>>> Handle(GetProjectCommentsQuery request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var access = await projectAccess.GetAccessForProjectAsync(request.ProjectId, callerId, cancellationToken);
        if (access == ProjectAccessLevel.None)
            return Result<List<ProjectCommentDto>>.Failure(404, "Project not found.");

        var project = await projectRepository.FirstOrDefaultAsync(
            p => p.Id == request.ProjectId && p.IsActive, cancellationToken);
        if (project is null)
            return Result<List<ProjectCommentDto>>.Failure(404, "Project not found.");

        var all = await commentRepository
            .GetAll()
            .Where(c => c.ProjectId == request.ProjectId)
            .Include(c => c.Author)
            .OrderBy(c => c.CreatedDate)
            .ToListAsync(cancellationToken);

        // Author roles: owner is implicit; accepted members carry their role; anyone
        // else who can see a public/friends project comments as a Viewer.
        var memberRoles = await membershipRepository
            .GetAll()
            .Where(m => m.ProjectId == request.ProjectId
                     && m.Status == InvitationStatus.Accepted
                     && m.IsActive)
            .ToDictionaryAsync(m => m.UserId, m => m.Role, cancellationToken);

        // Keep a deleted comment only if it still has a living descendant, so threads
        // stay intact and the gap renders as a tombstone instead of orphaning replies.
        var byId = all.ToDictionary(c => c.Id);
        var visible = new HashSet<Guid>();
        foreach (var c in all)
        {
            if (!c.IsActive) continue;
            var cur = c;
            while (cur is not null && visible.Add(cur.Id))
                cur = cur.ParentCommentId is Guid pid && byId.TryGetValue(pid, out var parent) ? parent : null;
        }

        var dtos = all
            .Where(c => visible.Contains(c.Id))
            .Select(c =>
            {
                bool deleted = !c.IsActive;
                string role = c.AuthorId == project.OwnerId
                    ? "Owner"
                    : memberRoles.TryGetValue(c.AuthorId, out var r)
                        ? (r == ProjectRole.Editor ? "Editor" : "Viewer")
                        : "Viewer";

                return new ProjectCommentDto
                {
                    Id = c.Id,
                    ProjectId = c.ProjectId,
                    ParentCommentId = c.ParentCommentId,
                    Content = deleted ? string.Empty : c.Content,
                    AuthorId = c.AuthorId,
                    AuthorName = deleted ? string.Empty : c.Author.FullName,
                    AuthorUserName = deleted ? string.Empty : (c.Author.UserName ?? string.Empty),
                    AuthorAvatarUrl = deleted ? null : c.Author.AvatarUrl,
                    AuthorRole = role,
                    CreatedDate = c.CreatedDate,
                    IsEdited = !deleted && c.UpdatedDate != null,
                    IsDeleted = deleted
                };
            })
            .ToList();

        return Result<List<ProjectCommentDto>>.Succeed(dtos);
    }
}
