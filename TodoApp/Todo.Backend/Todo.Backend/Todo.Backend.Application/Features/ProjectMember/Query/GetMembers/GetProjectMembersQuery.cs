using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectMember.Query.GetMembers;

public sealed record GetProjectMembersQuery(Guid ProjectId) : IRequest<Result<List<ProjectMemberDto>>>;

public sealed record ProjectMemberDto(
    Guid   MembershipId,
    Guid   UserId,
    string FullName,
    string Email,
    string UserName,
    string? AvatarUrl,
    ProjectRole       Role,
    InvitationStatus  Status,
    DateTime  InvitedAt,
    DateTime? AcceptedAt
);

internal sealed class GetProjectMembersQueryHandler(
    IProjectMembershipRepository repo,
    IProjectRepository projectRepo,
    IUserContext userContext
) : IRequestHandler<GetProjectMembersQuery, Result<List<ProjectMemberDto>>>
{
    public async Task<Result<List<ProjectMemberDto>>> Handle(GetProjectMembersQuery request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var project = await projectRepo.FirstOrDefaultAsync(
            p => p.IsActive && p.Id == request.ProjectId, cancellationToken);

        if (project is null)
            return Result<List<ProjectMemberDto>>.Failure("Project not found.");

        bool isOwner = project.OwnerId == callerId;
        bool isMember = isOwner || await repo.AnyAsync(
            m => m.ProjectId == request.ProjectId
              && m.UserId == callerId
              && m.Status == InvitationStatus.Accepted
              && m.IsActive, cancellationToken);

        if (!isMember)
            return Result<List<ProjectMemberDto>>.Succeed(new List<ProjectMemberDto>());

        var members = await repo
            .GetAll()
            .Where(m => m.ProjectId == request.ProjectId && m.IsActive)
            .Include(m => m.User)
            .Select(m => new ProjectMemberDto(
                m.Id,
                m.UserId,
                m.User.FirstName + " " + m.User.LastName,
                m.User.Email ?? "",
                m.User.UserName ?? "",
                m.User.AvatarUrl,
                m.Role,
                m.Status,
                m.InvitedAt,
                m.AcceptedAt))
            .ToListAsync(cancellationToken);

        return Result<List<ProjectMemberDto>>.Succeed(members);
    }
}
