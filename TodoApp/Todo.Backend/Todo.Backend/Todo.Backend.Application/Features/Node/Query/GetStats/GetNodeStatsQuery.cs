using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Node.Query.GetStats;

public sealed record NodeStatDto(int Type, int Count);

public sealed record GetNodeStatsQuery(Guid BoardId) : IRequest<Result<List<NodeStatDto>>>;

internal sealed class GetNodeStatsQueryHandler(
    INodeRepository nodeRepository
) : IRequestHandler<GetNodeStatsQuery, Result<List<NodeStatDto>>>
{
    public async Task<Result<List<NodeStatDto>>> Handle(
        GetNodeStatsQuery request,
        CancellationToken cancellationToken)
    {
        var stats = await nodeRepository
            .GetAll()
            .Where(n => n.BoardId == request.BoardId && n.IsActive)
            .GroupBy(n => n.Type)
            .Select(g => new NodeStatDto((int)g.Key, g.Count()))
            .ToListAsync(cancellationToken);

        return Result<List<NodeStatDto>>.Succeed(stats);
    }
}
