using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Admin.Query.GetBoards;

public sealed record GetAdminBoardsQuery(string? Search, Guid? ProjectId, bool? IsActive, int Page = 1, int PageSize = 20)
    : IRequest<Result<PagedResult<AdminBoardDto>>>;

internal sealed class GetAdminBoardsQueryHandler(IBoardRepository boardRepository)
    : IRequestHandler<GetAdminBoardsQuery, Result<PagedResult<AdminBoardDto>>>
{
    private const int DefaultPageSize = 20;
    private const int MaxPageSize = 100;

    public async Task<Result<PagedResult<AdminBoardDto>>> Handle(GetAdminBoardsQuery request, CancellationToken cancellationToken)
    {
        var page = Math.Max(1, request.Page);
        var pageSize = request.PageSize <= 0 ? DefaultPageSize : Math.Min(request.PageSize, MaxPageSize);

        var query = boardRepository.GetAll();

        var search = request.Search?.Trim();
        if (!string.IsNullOrWhiteSpace(search))
            query = query.Where(b => b.Name.Contains(search));

        if (request.ProjectId.HasValue)
            query = query.Where(b => b.ProjectId == request.ProjectId.Value);

        if (request.IsActive.HasValue)
            query = query.Where(b => b.IsActive == request.IsActive.Value);

        var totalCount = await query.CountAsync(cancellationToken);

        var boards = await query
            .Include(b => b.Project)
            .Include(b => b.Nodes)
            .OrderByDescending(b => b.CreatedDate)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        var items = boards.Select(b => new AdminBoardDto
        {
            Id = b.Id,
            Name = b.Name,
            ProjectId = b.ProjectId,
            ProjectName = b.Project?.Name ?? string.Empty,
            IsActive = b.IsActive,
            NodeCount = b.Nodes?.Count(n => n.IsActive) ?? 0,
            CreatedDate = b.CreatedDate,
        }).ToList();

        return Result<PagedResult<AdminBoardDto>>.Succeed(new PagedResult<AdminBoardDto>
        {
            Items = items,
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount,
        });
    }
}
