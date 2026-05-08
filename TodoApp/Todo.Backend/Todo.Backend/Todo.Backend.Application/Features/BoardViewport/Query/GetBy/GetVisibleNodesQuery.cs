using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.BoardViewport.Query.GetBy
{
    public sealed record GetVisibleNodesQuery(
        Guid BoardId,
        double OffsetX,
        double OffsetY,
        double Zoom,
        double Width,
        double Height
    ) : IRequest<Result<List<NodeDto>>>;


    internal sealed class GetVisibleNodesQueryHandler
    (
        INodeRepository nodeRepository,
        IBoardViewportRepository viewportRepository,
        IUserContext userContext
    )
        : IRequestHandler<GetVisibleNodesQuery, Result<List<NodeDto>>>
    {
        public async Task<Result<List<NodeDto>>> Handle(
            GetVisibleNodesQuery request,
            CancellationToken cancellationToken)
        {
            var userId = userContext.UserId;

            var viewport = await viewportRepository
                .Where(x =>
                    x.BoardId == request.BoardId &&
                    x.UserId == userId &&
                    x.IsActive)
                .FirstOrDefaultAsync(cancellationToken);

            if (viewport == null)
                return Result<List<NodeDto>>
                    .Succeed([]);

            const int PADDING = 1400;

            var scale = viewport.ZoomLevel;

            var left =
                (-viewport.OffsetX / scale) - PADDING;

            var top =
                (-viewport.OffsetY / scale) - PADDING;

            var right =
                left + (viewport.ScreenWidth / scale) + PADDING * 2;

            var bottom =
                top + (viewport.ScreenHeight / scale) + PADDING * 2;

            // 1. Önce visible node'ları çek
            var visibleNodes = await nodeRepository
                .Where(x =>
                    x.IsActive &&
                    x.BoardId == request.BoardId &&

                    x.PositionX < right &&
                    x.PositionX + x.Width > left &&

                    x.PositionY < bottom &&
                    x.PositionY + x.Height > top
                )
                .AsNoTracking()
                .ToListAsync(cancellationToken);

            // 2. Visible column id'lerini bul
            var visibleColumnIds = visibleNodes
                .Where(x => x.Type == NodeType.Column)
                .Select(x => x.Id)
                .ToList();

            // 3. Column child'larını getir
            var columnChildren = await nodeRepository
                .Where(x =>
                    x.IsActive &&
                    x.ParentId != null &&
                    visibleColumnIds.Contains(x.ParentId.Value)
                )
                .AsNoTracking()
                .ToListAsync(cancellationToken);

            // 4. Merge et
            var nodes = visibleNodes
                .Concat(columnChildren)
                .GroupBy(x => x.Id)
                .Select(x => x.First())
                .ToList();
            return Result<List<NodeDto>>
           .Succeed(
               nodes.Select(x => new NodeDto
               {
                   Id = x.Id,
                   Title = x.Title,
                   Content = x.Content,
                   PositionX = x.PositionX,
                   PositionY = x.PositionY,
                   Width = x.Width,
                   Height = x.Height,
                   Color = x.Color,
                   Type = x.Type,
                   ParentId = x.ParentId,
                   OrderIndex = x.OrderIndex
               }).ToList()
           );
        }
    }
}
