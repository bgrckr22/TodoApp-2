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

namespace Todo.Backend.Application.Features.Project.Query.Feed;

public sealed record GetProjectFeedQuery(int Page = 1, int PageSize = 20, string? Tag = null)
    : IRequest<Result<PagedResult<ProjectDto>>>;

internal sealed class GetProjectFeedQueryHandler(
    IProjectRepository projectRepository,
    IUserFollowRepository followRepository,
    IProjectStarRepository starRepository,
    IProjectCommentRepository commentRepository,
    UserManager<AppUser> userManager,
    IMapper mapper,
    IUserContext userContext
) : IRequestHandler<GetProjectFeedQuery, Result<PagedResult<ProjectDto>>>
{
    private const int DefaultPageSize = 20;
    private const int MaxPageSize = 50;

    public async Task<Result<PagedResult<ProjectDto>>> Handle(GetProjectFeedQuery request, CancellationToken cancellationToken)
    {
        var userId = userContext.UserId;
        var page = Math.Max(1, request.Page);
        var pageSize = request.PageSize <= 0 ? DefaultPageSize : Math.Min(request.PageSize, MaxPageSize);
        var tag = request.Tag?.Trim();

        // EF Core's DbContext isn't thread-safe, so these stay sequential — but the
        // project query below now does in one round trip what used to take two.
        var followingIds = await followRepository
            .GetAll()
            .Where(f => f.FollowerId == userId && f.IsActive)
            .Select(f => f.FollowingId)
            .ToListAsync(cancellationToken);

        var friendIds = await followRepository.GetMutualFollowUserIdsAsync(userId, cancellationToken);

        var starredProjectIds = (await starRepository
            .GetAll()
            .Where(s => s.UserId == userId && s.IsActive)
            .Select(s => s.ProjectId)
            .ToListAsync(cancellationToken))
            .ToHashSet();

        var query = projectRepository
            .GetAll()
            .Include(p => p.Boards!.Where(b => b.IsActive))
            .Where(p => p.IsActive && p.OwnerId != userId &&
                (p.Visibility == ProjectVisibility.Public ||
                 (p.Visibility == ProjectVisibility.FriendsOnly && friendIds.Contains(p.OwnerId))));

        if (!string.IsNullOrWhiteSpace(tag))
            query = query.Where(p => p.Tags != null && (
                p.Tags == tag
                || p.Tags.StartsWith(tag + ",")
                || p.Tags.EndsWith("," + tag)
                || p.Tags.Contains("," + tag + ",")));

        var totalCount = await query.CountAsync(cancellationToken);

        // Ranked + paged: projects from followed people first, then the most-discussed
        // (active comment count drives "öne çıkma"), then newest — so a lively
        // discussion lifts a project up the feed. The count is a correlated subquery,
        // so comments are never materialized here.
        var projects = await query
            .OrderByDescending(p => followingIds.Contains(p.OwnerId))
            .ThenByDescending(p => p.Comments!.Count(c => c.IsActive))
            .ThenByDescending(p => p.CreatedDate)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        var dtoList = mapper.Map<List<ProjectDto>>(projects);

        // Active comment counts for just this page (small IN-list, one round trip).
        var pageProjectIds = dtoList.Select(d => d.Id).ToList();
        var commentCounts = await commentRepository
            .GetAll()
            .Where(c => c.IsActive && pageProjectIds.Contains(c.ProjectId))
            .GroupBy(c => c.ProjectId)
            .Select(g => new { ProjectId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.ProjectId, x => x.Count, cancellationToken);

        foreach (var dto in dtoList)
        {
            dto.IsStarred = starredProjectIds.Contains(dto.Id);
            dto.CommentCount = commentCounts.TryGetValue(dto.Id, out var cc) ? cc : 0;
        }

        await ProjectOwnerHelper.AssignOwnerNamesAsync(userManager, dtoList, cancellationToken);

        return Result<PagedResult<ProjectDto>>.Succeed(new PagedResult<ProjectDto>
        {
            Items = dtoList,
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount,
        });
    }
}
