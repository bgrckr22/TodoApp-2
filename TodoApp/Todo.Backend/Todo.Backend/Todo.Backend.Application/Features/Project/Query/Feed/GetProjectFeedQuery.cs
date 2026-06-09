using AutoMapper;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Helpers;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Project.Query.Feed;

public sealed record GetProjectFeedQuery() : IRequest<Result<List<ProjectDto>>>;

internal sealed class GetProjectFeedQueryHandler(
    IProjectRepository projectRepository,
    IUserFollowRepository followRepository,
    IProjectStarRepository starRepository,
    UserManager<AppUser> userManager,
    IMapper mapper,
    IUserContext userContext
) : IRequestHandler<GetProjectFeedQuery, Result<List<ProjectDto>>>
{
    private const int FeedSize = 20;

    public async Task<Result<List<ProjectDto>>> Handle(GetProjectFeedQuery request, CancellationToken cancellationToken)
    {
        var userId = userContext.UserId;

        // EF Core's DbContext isn't thread-safe, so these stay sequential — but the
        // project query below now does in one round trip what used to take two.
        var followingIds = await followRepository
            .GetAll()
            .Where(f => f.FollowerId == userId && f.IsActive)
            .Select(f => f.FollowingId)
            .ToListAsync(cancellationToken);

        var starredProjectIds = (await starRepository
            .GetAll()
            .Where(s => s.UserId == userId && s.IsActive)
            .Select(s => s.ProjectId)
            .ToListAsync(cancellationToken))
            .ToHashSet();

        // Single ranked query: newest projects from followed people surface first,
        // backfilled with other recent public projects so the feed never feels empty.
        var projects = await projectRepository
            .GetAll()
            .Include(p => p.Boards!.Where(b => b.IsActive))
            .Where(p => p.IsActive && p.IsPublic && p.OwnerId != userId)
            .OrderByDescending(p => followingIds.Contains(p.OwnerId))
            .ThenByDescending(p => p.CreatedDate)
            .Take(FeedSize)
            .ToListAsync(cancellationToken);

        var dtoList = mapper.Map<List<ProjectDto>>(projects);
        foreach (var dto in dtoList)
            dto.IsStarred = starredProjectIds.Contains(dto.Id);

        await ProjectOwnerHelper.AssignOwnerNamesAsync(userManager, dtoList, cancellationToken);

        return Result<List<ProjectDto>>.Succeed(dtoList);
    }
}
