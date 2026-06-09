using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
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
        private readonly IProjectAccessService _projectAccess;
        private readonly IUserContext _userContext;

        public GetVisibleCanvasQueryHandler(
            INodeRepository nodeRepository,
            IEdgeRepository edgeRepository,
            IProjectAccessService projectAccess,
            IUserContext userContext)
        {
            _nodeRepository = nodeRepository;
            _edgeRepository = edgeRepository;
            _projectAccess = projectAccess;
            _userContext = userContext;
        }

        public async Task<Result<VisibleCanvasDto>> Handle(
            GetVisibleCanvasQuery request,
            CancellationToken cancellationToken)
        {
            var access = await _projectAccess.GetAccessForBoardAsync(request.BoardId, _userContext.UserId, cancellationToken);
            if (access == ProjectAccessLevel.None)
                return Result<VisibleCanvasDto>.Failure("Board not found.");

            if (request.Zoom <= 0) request.Zoom = 1;

            const int PADDING = 1400;
            var scale  = Math.Max(request.Zoom, 0.1);
            var left   = (-request.OffsetX / scale) - PADDING;
            var top    = (-request.OffsetY / scale) - PADDING;
            var right  = left + (request.Width  / scale) + PADDING * 2;
            var bottom = top  + (request.Height / scale) + PADDING * 2;

            // ── Project to NodeDto AT SQL LEVEL ─────────────────────────────────────
            // Using .Select() BEFORE .ToListAsync() generates a SQL CASE expression,
            // so SQL Server never reads the large NVARCHAR(MAX) Content column for
            // Upload/Drawing nodes.  Previously, full entities were materialised
            // (reading every blob) and content was stripped in memory — that caused
            // the 15-second page load.
            var visibleNodeDtos = await _nodeRepository
                .Where(x =>
                    x.IsActive &&
                    x.BoardId == request.BoardId &&
                    (
                        x.Type == NodeType.Column ||
                        (
                            x.PositionX <= right  &&
                            x.PositionX >= left - x.Width &&
                            x.PositionY <= bottom &&
                            x.PositionY >= top - x.Height
                        )
                    )
                )
                .AsNoTracking()
                .Select(x => new NodeDto
                {
                    Id        = x.Id,
                    Title     = x.Title,
                    // Only strip Upload blobs (large images). Drawing PNGs are small — include them.
                    Content   = x.Type == NodeType.Upload
                                ? string.Empty
                                : (x.Content ?? string.Empty),
                    PositionX = x.PositionX,
                    PositionY = x.PositionY,
                    Width     = x.Width,
                    Height    = x.Height,
                    Color     = x.Color,
                    Type      = x.Type,
                    ParentId  = x.ParentId,
                    OrderIndex = x.OrderIndex,
                })
                .ToListAsync(cancellationToken);

            // ── Column children ──────────────────────────────────────────────────────
            var visibleColumnIds = visibleNodeDtos
                .Where(x => x.Type == NodeType.Column)
                .Select(x => x.Id)
                .Distinct()
                .ToList();

            var parentIds = visibleNodeDtos
                .Where(x => x.ParentId != null)
                .Select(x => x.ParentId!.Value)
                .Distinct()
                .ToList();

            visibleColumnIds.AddRange(parentIds);
            visibleColumnIds = visibleColumnIds.Distinct().ToList();

            List<NodeDto> columnChildDtos = new();
            if (visibleColumnIds.Count > 0)
            {
                columnChildDtos = await _nodeRepository
                    .Where(x =>
                        x.IsActive &&
                        x.ParentId != null &&
                        visibleColumnIds.Contains(x.ParentId.Value)
                    )
                    .AsNoTracking()
                    .Select(x => new NodeDto
                    {
                        Id         = x.Id,
                        Title      = x.Title,
                        Content    = (x.Type == NodeType.Upload || x.Type == NodeType.Drawing)
                                     ? string.Empty
                                     : (x.Content ?? string.Empty),
                        PositionX  = x.PositionX,
                        PositionY  = x.PositionY,
                        Width      = x.Width,
                        Height     = x.Height,
                        Color      = x.Color,
                        Type       = x.Type,
                        ParentId   = x.ParentId,
                        OrderIndex = x.OrderIndex,
                    })
                    .ToListAsync(cancellationToken);
            }

            var nodeDtos = visibleNodeDtos
                .Concat(columnChildDtos)
                .GroupBy(x => x.Id)
                .Select(g => g.First())
                .ToList();

            var nodeIds = nodeDtos.Select(x => x.Id).ToList();

            var edgeDtos = await _edgeRepository
                .Where(x =>
                    x.BoardId == request.BoardId &&
                    (
                        (x.SourceNodeId != null && nodeIds.Contains(x.SourceNodeId.Value)) ||
                        (x.TargetNodeId != null && nodeIds.Contains(x.TargetNodeId.Value))
                    )
                )
                .AsNoTracking()
                .Select(x => new EdgeDto
                {
                    Id          = x.Id,
                    SourceNodeId = x.SourceNodeId,
                    TargetNodeId = x.TargetNodeId,
                    Color       = x.Color,
                    Label       = x.Label,
                    ArrowStart  = x.ArrowStart,
                    ArrowEnd    = x.ArrowEnd,
                    Style       = x.Style,
                    Thickness   = x.Thickness,
                })
                .ToListAsync(cancellationToken);

            return Result<VisibleCanvasDto>.Succeed(
                new VisibleCanvasDto { Nodes = nodeDtos, Edges = edgeDtos });
        }
    }
}
