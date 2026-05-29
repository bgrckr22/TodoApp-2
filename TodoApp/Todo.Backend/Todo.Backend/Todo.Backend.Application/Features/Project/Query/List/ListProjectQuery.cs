using AutoMapper;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Project.Query.List
{
    public sealed record ListProjectQuery()
       : IRequest<Result<List<ProjectDto>>>;

    public sealed class ListProjectQueryHandler(
        IProjectRepository projectRepository,
        IProjectMembershipRepository membershipRepository,
        IMapper mapper,
        IUserContext userContext)
        : IRequestHandler<ListProjectQuery, Result<List<ProjectDto>>>
    {
        public async Task<Result<List<ProjectDto>>> Handle(
            ListProjectQuery request,
            CancellationToken cancellationToken)
        {
            var userId = userContext.UserId;

            if (userId == Guid.Empty)
                return Result<List<ProjectDto>>.Failure("Unauthorized");

            // IDs of projects the user has accepted membership in (not owned)
            var memberProjectIds = await membershipRepository
                .GetAll()
                .Where(m => m.UserId == userId
                         && m.Status == InvitationStatus.Accepted
                         && m.IsActive)
                .Select(m => m.ProjectId)
                .ToListAsync(cancellationToken);

            var projects = await projectRepository
                .GetAll()
                .Include(p => p.Boards)
                .Where(p =>
                    p.IsActive &&
                    (p.OwnerId == userId || memberProjectIds.Contains(p.Id)))
                .OrderByDescending(p => p.CreatedDate)
                .ToListAsync(cancellationToken);

            var dtoList = mapper.Map<List<ProjectDto>>(projects);

            return Result<List<ProjectDto>>.Succeed(dtoList);
        }
    }
}