using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.BoardViewport.Query.GetBy
{
    public sealed class GetVisibleCanvasQuery
        : IRequest<Result<VisibleCanvasDto>>
    {
        public Guid BoardId { get; set; }

        public double OffsetX { get; set; }

        public double OffsetY { get; set; }

        public double Zoom { get; set; }

        public double Width { get; set; }

        public double Height { get; set; }
    }

    internal sealed class GetVisibleCanvasQueryHandler
        : IRequestHandler<GetVisibleCanvasQuery, Result<VisibleCanvasDto>>
    {
        private readonly INodeRepository _nodeRepository;
        private readonly IEdgeRepository _edgeRepository;

        public GetVisibleCanvasQueryHandler(
            INodeRepository nodeRepository,
            IEdgeRepository edgeRepository)
        {
            _nodeRepository = nodeRepository;
            _edgeRepository = edgeRepository;
        }

        public async Task<Result<VisibleCanvasDto>> Handle(
            GetVisibleCanvasQuery request,
            CancellationToken cancellationToken)
        {
            if (request.Zoom <= 0)
            {
                request.Zoom = 1;
            }

            const int PADDING = 1400;

            var scale = Math.Max(request.Zoom, 0.1);

            var left =
                (-request.OffsetX / scale) - PADDING;

            var top =
                (-request.OffsetY / scale) - PADDING;

            var right =
                left + (request.Width / scale) + PADDING * 2;

            var bottom =
                top + (request.Height / scale) + PADDING * 2;

            var visibleNodes = await _nodeRepository
                .Where(x =>
                    x.IsActive &&
                    x.BoardId == request.BoardId &&

                    (
                        x.Type == NodeType.Column ||

                        (
                            x.PositionX <= right &&
                            x.PositionX >= left - x.Width &&

                            x.PositionY <= bottom &&
                            x.PositionY >= top - x.Height
                        )
                    )
                )
                .AsNoTracking()
                .ToListAsync(cancellationToken);

            var visibleColumnIds = visibleNodes
                .Where(x => x.Type == NodeType.Column)
                .Select(x => x.Id)
                .Distinct()
                .ToList();

            var parentIds = visibleNodes
                .Where(x => x.ParentId != null)
                .Select(x => x.ParentId!.Value)
                .Distinct()
                .ToList();

            visibleColumnIds.AddRange(parentIds);

            visibleColumnIds = visibleColumnIds
                .Distinct()
                .ToList();

            var columnChildren = await _nodeRepository
                .Where(x =>
                    x.IsActive &&
                    x.ParentId != null &&
                    visibleColumnIds.Contains(x.ParentId.Value)
                )
                .AsNoTracking()
                .ToListAsync(cancellationToken);

            var nodes = visibleNodes
                .Concat(columnChildren)
                .GroupBy(x => x.Id)
                .Select(x => x.First())
                .ToList();

            var nodeIds = nodes
                .Select(x => x.Id)
                .ToList();

            var edges = await _edgeRepository
                .Where(x =>
                    x.BoardId == request.BoardId &&

                    (
                        (x.SourceNodeId != null &&
                         nodeIds.Contains(x.SourceNodeId.Value))

                        ||

                        (x.TargetNodeId != null &&
                         nodeIds.Contains(x.TargetNodeId.Value))
                    )
                )
                .AsNoTracking()
                .ToListAsync(cancellationToken);
            
            var nodeDtos = nodes
                .Select(x => new NodeDto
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
                })
                .ToList();

            var edgeDtos = edges
                .Select(x => new EdgeDto
                {
                    Id = x.Id,
                    SourceNodeId = x.SourceNodeId,
                    TargetNodeId = x.TargetNodeId,
                    Color = x.Color,
                    Label = x.Label,
                    ArrowStart = x.ArrowStart,
                    ArrowEnd = x.ArrowEnd,
                    Style = x.Style,
                    Thickness = x.Thickness
                })
                .ToList();

            return Result<VisibleCanvasDto>.Succeed(
                new VisibleCanvasDto
                {
                    Nodes = nodeDtos,
                    Edges = edgeDtos
                });
        }
    }
}