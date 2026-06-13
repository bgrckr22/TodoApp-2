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

namespace Todo.Backend.Application.Features.Project.Query.Search;

public sealed record SearchProjectsQuery(string? Search, int Page = 1, int PageSize = 20, string? Tag = null)
    : IRequest<Result<PagedResult<ProjectDto>>>;

internal sealed class SearchProjectsQueryHandler(
    IProjectRepository projectRepository,
    IProjectStarRepository starRepository,
    IUserFollowRepository followRepository,
    UserManager<AppUser> userManager,
    IMapper mapper,
    IUserContext userContext
) : IRequestHandler<SearchProjectsQuery, Result<PagedResult<ProjectDto>>>
{
    private const int DefaultPageSize = 20;
    private const int MaxPageSize = 50;

    public async Task<Result<PagedResult<ProjectDto>>> Handle(SearchProjectsQuery request, CancellationToken cancellationToken)
    {
        var userId = userContext.UserId;
        var term = request.Search?.Trim() ?? string.Empty;
        var tag = request.Tag?.Trim();
        var page = Math.Max(1, request.Page);
        var pageSize = request.PageSize <= 0 ? DefaultPageSize : Math.Min(request.PageSize, MaxPageSize);

        if (term.Length < 2)
            return Result<PagedResult<ProjectDto>>.Succeed(new PagedResult<ProjectDto>
            {
                Items = new List<ProjectDto>(),
                Page = page,
                PageSize = pageSize,
                TotalCount = 0,
            });

        var friendIds = await followRepository.GetMutualFollowUserIdsAsync(userId, cancellationToken);

        // Matches by project name, description or hashtag — visible projects only (mirrors the feed's visibility rule).
        var query = projectRepository
            .GetAll()
            .Include(p => p.Boards!.Where(b => b.IsActive))
            .Where(p => p.IsActive && p.OwnerId != userId &&
                (p.Visibility == ProjectVisibility.Public ||
                 (p.Visibility == ProjectVisibility.FriendsOnly && friendIds.Contains(p.OwnerId))) &&
                (p.Name.Contains(term)
                 || (p.Description != null && p.Description.Contains(term))
                 || (p.Tags != null && p.Tags.Contains(term))));

        if (!string.IsNullOrWhiteSpace(tag))
            query = query.Where(p => p.Tags != null && (
                p.Tags == tag
                || p.Tags.StartsWith(tag + ",")
                || p.Tags.EndsWith("," + tag)
                || p.Tags.Contains("," + tag + ",")));

        var totalCount = await query.CountAsync(cancellationToken);

        var projects = await query
            .OrderByDescending(p => p.CreatedDate)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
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

        return Result<PagedResult<ProjectDto>>.Succeed(new PagedResult<ProjectDto>
        {
            Items = dtoList,
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount,
        });
    }
}
