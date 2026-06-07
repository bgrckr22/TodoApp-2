using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Node.Query.GetBounds;

public sealed record NodeBoundsDto(double MinX, double MinY, double MaxX, double MaxY);

public sealed record GetNodeBoundsQuery(Guid BoardId) : IRequest<Result<NodeBoundsDto>>;

internal sealed class GetNodeBoundsQueryHandler(
    INodeRepository nodeRepository
) : IRequestHandler<GetNodeBoundsQuery, Result<NodeBoundsDto>>
{
    public async Task<Result<NodeBoundsDto>> Handle(
        GetNodeBoundsQuery request,
        CancellationToken cancellationToken)
    {
        var positions = await nodeRepository
            .GetAll()
            .Where(n => n.BoardId == request.BoardId && n.IsActive && n.ParentId == null)
            .Select(n => new { n.PositionX, n.PositionY, n.Width, n.Height })
            .ToListAsync(cancellationToken);

        if (positions.Count == 0)
            return Result<NodeBoundsDto>.Failure("No nodes found.");

        var minX = positions.Min(p => p.PositionX);
        var minY = positions.Min(p => p.PositionY);
        var maxX = positions.Max(p => p.PositionX + p.Width);
        var maxY = positions.Max(p => p.PositionY + p.Height);

        return Result<NodeBoundsDto>.Succeed(new NodeBoundsDto(minX, minY, maxX, maxY));
    }
}
