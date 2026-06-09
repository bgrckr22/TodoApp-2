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

namespace Todo.Backend.Application.Features.Project.Query.Search;

public sealed record SearchProjectsQuery(string? Search) : IRequest<Result<List<ProjectDto>>>;

internal sealed class SearchProjectsQueryHandler(
    IProjectRepository projectRepository,
    IProjectStarRepository starRepository,
    UserManager<AppUser> userManager,
    IMapper mapper,
    IUserContext userContext
) : IRequestHandler<SearchProjectsQuery, Result<List<ProjectDto>>>
{
    private const int ResultLimit = 20;

    public async Task<Result<List<ProjectDto>>> Handle(SearchProjectsQuery request, CancellationToken cancellationToken)
    {
        var userId = userContext.UserId;
        var term = request.Search?.Trim() ?? string.Empty;

        if (term.Length < 2)
            return Result<List<ProjectDto>>.Succeed(new List<ProjectDto>());

        // Matches by project name, description or hashtag — visible public projects only (mirrors the feed's visibility rule).
        var projects = await projectRepository
            .GetAll()
            .Include(p => p.Boards!.Where(b => b.IsActive))
            .Where(p => p.IsActive && p.IsPublic && p.OwnerId != userId &&
                (p.Name.Contains(term)
                 || (p.Description != null && p.Description.Contains(term))
                 || (p.Tags != null && p.Tags.Contains(term))))
            .OrderByDescending(p => p.CreatedDate)
            .Take(ResultLimit)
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
