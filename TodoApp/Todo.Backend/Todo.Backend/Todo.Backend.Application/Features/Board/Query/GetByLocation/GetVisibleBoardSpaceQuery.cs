using AutoMapper;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Board.Query.GetByLocation
{
    public sealed record GetVisibleBoardSpaceQuery(
        Guid BoardId,
        double OffsetX,
        double OffsetY,
        double ViewportWidth,
        double ViewportHeight,
        double ZoomLevel)
        : IRequest<Result<BoardSpaceDto>>;
    internal sealed class GetVisibleBoardSpaceQueryHandler(
       INodeRepository nodeRepository,
       IEdgeRepository edgeRepository,
       IBoardRepository boardRepository,
       IProjectAccessService projectAccess,
       IUserContext userContext,
       IMapper mapper
   ) : IRequestHandler<GetVisibleBoardSpaceQuery, Result<BoardSpaceDto>>
    {
        public async Task<Result<BoardSpaceDto>> Handle(
            GetVisibleBoardSpaceQuery request,
            CancellationToken cancellationToken)
        {
            var board = await boardRepository
                .Where(b => b.Id == request.BoardId && b.IsActive)
                .FirstOrDefaultAsync(cancellationToken);

            if (board == null)
                return Result<BoardSpaceDto>.Failure("Board not found.");

            var access = await projectAccess.GetAccessForProjectAsync(board.ProjectId, userContext.UserId, cancellationToken);
            if (access == ProjectAccessLevel.None)
                return Result<BoardSpaceDto>.Failure("Board not found.");

            double visibleWidth = request.ViewportWidth / request.ZoomLevel;
            double visibleHeight = request.ViewportHeight / request.ZoomLevel;

            var nodes = await nodeRepository
                .Where(n =>
                    n.BoardId == request.BoardId &&
                    n.IsActive &&
                    n.PositionX + n.Width >= request.OffsetX &&
                    n.PositionX <= request.OffsetX + visibleWidth &&
                    n.PositionY + n.Height >= request.OffsetY &&
                    n.PositionY <= request.OffsetY + visibleHeight)
                .ToListAsync(cancellationToken);

            var nodeIds = nodes.Select(n => n.Id).ToList();

            var edges = await edgeRepository
               .Where(e =>
                    e.BoardId == request.BoardId &&
                    e.IsActive &&
                    (
                        (e.SourceNodeId.HasValue && nodeIds.Contains(e.SourceNodeId.Value)) ||
                        (e.TargetNodeId.HasValue && nodeIds.Contains(e.TargetNodeId.Value))
                    )
                )
                .ToListAsync(cancellationToken);

            var dto = new BoardSpaceDto
            {
                BoardId = board.Id,
                BoardName = board.Name,
                Nodes = mapper.Map<List<NodeDto>>(nodes),
                Edges = mapper.Map<List<EdgeDto>>(edges)
            };

            return Result<BoardSpaceDto>.Succeed(dto);
        }
    }

}
