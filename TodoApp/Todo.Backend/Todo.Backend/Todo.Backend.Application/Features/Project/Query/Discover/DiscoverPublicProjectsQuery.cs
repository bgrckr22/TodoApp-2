using AutoMapper;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Helpers;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Project.Query.Discover
{
    public sealed record DiscoverPublicProjectsQuery(string? Search) : IRequest<Result<List<ProjectDto>>>;

    internal sealed class DiscoverPublicProjectsQueryHandler(
        IProjectRepository projectRepository,
        IProjectMembershipRepository membershipRepository,
        IProjectStarRepository starRepository,
        IUserFollowRepository followRepository,
        UserManager<AppUser> userManager,
        IMapper mapper,
        IUserContext userContext
    ) : IRequestHandler<DiscoverPublicProjectsQuery, Result<List<ProjectDto>>>
    {
        public async Task<Result<List<ProjectDto>>> Handle(DiscoverPublicProjectsQuery request, CancellationToken cancellationToken)
        {
            var userId = userContext.UserId;

            var memberProjectIds = await membershipRepository
                .GetAll()
                .Where(m => m.UserId == userId
                         && m.Status == InvitationStatus.Accepted
                         && m.IsActive)
                .Select(m => m.ProjectId)
                .ToListAsync(cancellationToken);

            var friendIds = await followRepository.GetMutualFollowUserIdsAsync(userId, cancellationToken);

            var query = projectRepository
                .GetAll()
                .Include(p => p.Boards!.Where(b => b.IsActive))
                .Where(p =>
                    p.IsActive &&
                    p.OwnerId != userId &&
                    !memberProjectIds.Contains(p.Id) &&
                    (p.Visibility == ProjectVisibility.Public ||
                     (p.Visibility == ProjectVisibility.FriendsOnly && friendIds.Contains(p.OwnerId))));

            if (!string.IsNullOrWhiteSpace(request.Search))
                query = query.Where(p => p.Name.Contains(request.Search));

            var projects = await query
                .OrderByDescending(p => p.CreatedDate)
                .ToListAsync(cancellationToken);

            var starredProjectIds = (await starRepository
                .GetAll()
                .Where(s => s.UserId == userId && s.IsActive)
                .Select(s => s.ProjectId)
                .ToListAsync(cancellationToken))
                .ToHashSet();

            var dtoList = mapper.Map<List<ProjectDto>>(projects);
            foreach (var dto in dtoList)
                dto.IsStarred = starredProjectIds.Contains(dto.Id);

            await ProjectOwnerHelper.AssignOwnerNamesAsync(userManager, dtoList, cancellationToken);

            return Result<List<ProjectDto>>.Succeed(dtoList);
        }
    }
}
