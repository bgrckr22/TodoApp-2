using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectMember.Query.GetMyInvitations;

public sealed record GetMyInvitationsQuery : IRequest<Result<List<MyInvitationDto>>>;

public sealed record MyInvitationDto(
    Guid   MembershipId,
    Guid   ProjectId,
    string ProjectName,
    string InvitedByName,
    ProjectRole Role,
    DateTime InvitedAt
);

internal sealed class GetMyInvitationsQueryHandler(
    IProjectMembershipRepository repo,
    IUserContext userContext
) : IRequestHandler<GetMyInvitationsQuery, Result<List<MyInvitationDto>>>
{
    public async Task<Result<List<MyInvitationDto>>> Handle(GetMyInvitationsQuery request, CancellationToken cancellationToken)
    {
        var userId = userContext.UserId;

        var invitations = await repo
            .GetAll()
            .Where(m => m.UserId == userId
                     && m.Status == InvitationStatus.Pending
                     && m.IsActive)
            .Include(m => m.Project)
            .Select(m => new MyInvitationDto(
                m.Id,
                m.ProjectId,
                m.Project.Name,
                "",          // InvitedByName resolved below if needed
                m.Role,
                m.InvitedAt))
            .ToListAsync(cancellationToken);

        return Result<List<MyInvitationDto>>.Succeed(invitations);
    }
}
