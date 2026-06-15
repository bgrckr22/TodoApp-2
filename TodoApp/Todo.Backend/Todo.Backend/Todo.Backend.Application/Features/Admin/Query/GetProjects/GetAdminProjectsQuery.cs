using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Admin.Query.GetProjects;

public sealed record GetAdminProjectsQuery(string? Search, ProjectVisibility? Visibility, bool? IsActive, int Page = 1, int PageSize = 20)
    : IRequest<Result<PagedResult<AdminProjectDto>>>;

internal sealed class GetAdminProjectsQueryHandler(
    IProjectRepository projectRepository,
    UserManager<AppUser> userManager)
    : IRequestHandler<GetAdminProjectsQuery, Result<PagedResult<AdminProjectDto>>>
{
    private const int DefaultPageSize = 20;
    private const int MaxPageSize = 100;

    public async Task<Result<PagedResult<AdminProjectDto>>> Handle(GetAdminProjectsQuery request, CancellationToken cancellationToken)
    {
        var page = Math.Max(1, request.Page);
        var pageSize = request.PageSize <= 0 ? DefaultPageSize : Math.Min(request.PageSize, MaxPageSize);

        var query = projectRepository.GetAll();

        var search = request.Search?.Trim();
        if (!string.IsNullOrWhiteSpace(search))
            query = query.Where(p => p.Name.Contains(search));

        if (request.Visibility.HasValue)
            query = query.Where(p => p.Visibility == request.Visibility.Value);

        if (request.IsActive.HasValue)
            query = query.Where(p => p.IsActive == request.IsActive.Value);

        var totalCount = await query.CountAsync(cancellationToken);

        var projects = await query
            .Include(p => p.Boards)
            .Include(p => p.Members)
            .OrderByDescending(p => p.CreatedDate)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        var ownerIds = projects.Select(p => p.OwnerId).Distinct().ToList();
        var ownersById = await userManager.Users
            .Where(u => ownerIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, cancellationToken);

        var items = projects.Select(p => new AdminProjectDto
        {
            Id = p.Id,
            Name = p.Name,
            OwnerName = ownersById.TryGetValue(p.OwnerId, out var owner) ? owner.FullName : string.Empty,
            Visibility = p.Visibility,
            IsActive = p.IsActive,
            BoardCount = p.Boards?.Count(b => b.IsActive) ?? 0,
            MemberCount = p.Members?.Count(m => m.Status == InvitationStatus.Accepted && m.IsActive) ?? 0,
            CreatedDate = p.CreatedDate,
        }).ToList();

        return Result<PagedResult<AdminProjectDto>>.Succeed(new PagedResult<AdminProjectDto>
        {
            Items = items,
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount,
        });
    }
}
