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

namespace Todo.Backend.Application.Features.UserProfile.Query.GetStarredProjects;

public sealed record GetUserStarredProjectsQuery(string Username) : IRequest<Result<List<ProjectDto>>>;

internal sealed class GetUserStarredProjectsQueryHandler(
    UserManager<AppUser> userManager,
    IProjectRepository projectRepository,
    IProjectStarRepository starRepository,
    IUserFollowRepository followRepository,
    IMapper mapper,
    IUserContext userContext
) : IRequestHandler<GetUserStarredProjectsQuery, Result<List<ProjectDto>>>
{
    public async Task<Result<List<ProjectDto>>> Handle(GetUserStarredProjectsQuery request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var target = await userManager.Users
            .FirstOrDefaultAsync(u => u.UserName == request.Username && u.IsActive, cancellationToken);

        if (target is null)
            return Result<List<ProjectDto>>.Succeed(new List<ProjectDto>());

        var isOwn = callerId == target.Id;

        // Get project IDs starred by the target user
        var starredIds = await starRepository
            .GetAll()
            .Where(s => s.UserId == target.Id && s.IsActive)
            .Select(s => s.ProjectId)
            .ToListAsync(cancellationToken);

        if (starredIds.Count == 0)
            return Result<List<ProjectDto>>.Succeed(new List<ProjectDto>());

        // Load those projects — public ones only (or all if own profile)
        var query = projectRepository
            .GetAll()
            .Include(p => p.Boards!.Where(b => b.IsActive))
            .Include(p => p.Stars!.Where(s => s.IsActive))
            .Where(p => p.IsActive && starredIds.Contains(p.Id));

        if (!isOwn)
        {
            var friendIds = await followRepository.GetMutualFollowUserIdsAsync(callerId, cancellationToken);
            query = query.Where(p =>
                p.Visibility == ProjectVisibility.Public ||
                (p.Visibility == ProjectVisibility.FriendsOnly && friendIds.Contains(p.OwnerId)));
        }

        var projects = await query
            .OrderByDescending(p => p.CreatedDate)
            .ToListAsync(cancellationToken);

        // Determine which of these the caller has starred
        HashSet<Guid> callerStarredIds = new();
        if (callerId != Guid.Empty)
        {
            callerStarredIds = (await starRepository
                .GetAll()
                .Where(s => s.UserId == callerId && s.IsActive)
                .Select(s => s.ProjectId)
                .ToListAsync(cancellationToken))
                .ToHashSet();
        }

        var dtoList = mapper.Map<List<ProjectDto>>(projects);
        foreach (var dto in dtoList)
            dto.IsStarred = callerStarredIds.Contains(dto.Id);

        await ProjectOwnerHelper.AssignOwnerNamesAsync(userManager, dtoList, cancellationToken);

        return Result<List<ProjectDto>>.Succeed(dtoList);
    }
}
