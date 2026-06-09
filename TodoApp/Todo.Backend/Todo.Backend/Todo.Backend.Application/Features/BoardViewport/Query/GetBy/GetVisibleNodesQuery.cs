using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.BoardViewport.Query.GetBy
{
    // 🚀 POST BODY İÇİN CLASS KULLAN
    public sealed class GetVisibleNodesQuery
        : IRequest<Result<List<NodeDto>>>
    {
        public Guid BoardId { get; set; }

        public double OffsetX { get; set; }

        public double OffsetY { get; set; }

        public double Zoom { get; set; }

        public double Width { get; set; }

        public double Height { get; set; }
    }

    internal sealed class GetVisibleNodesQueryHandler
        : IRequestHandler<GetVisibleNodesQuery, Result<List<NodeDto>>>
    {
        private readonly INodeRepository _nodeRepository;
        private readonly IProjectAccessService _projectAccess;
        private readonly IUserContext _userContext;

        public GetVisibleNodesQueryHandler(
            INodeRepository nodeRepository,
            IProjectAccessService projectAccess,
            IUserContext userContext)
        {
            _nodeRepository = nodeRepository;
            _projectAccess = projectAccess;
            _userContext = userContext;
        }

        public async Task<Result<List<NodeDto>>> Handle(
     GetVisibleNodesQuery request,
     CancellationToken cancellationToken)
        {
            var access = await _projectAccess.GetAccessForBoardAsync(request.BoardId, _userContext.UserId, cancellationToken);
            if (access == ProjectAccessLevel.None)
                return Result<List<NodeDto>>.Failure("Board not found.");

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

            // =========================
            // VISIBLE NODES
            // =========================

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

            // =========================
            // COLUMN IDS
            // =========================

            var visibleColumnIds = visibleNodes
                .Where(x => x.Type == NodeType.Column)
                .Select(x => x.Id)
                .Distinct()
                .ToList();

            // 🔥 CHILD → PARENT FIX
            var parentIds = visibleNodes
                .Where(x => x.ParentId != null)
                .Select(x => x.ParentId!.Value)
                .Distinct()
                .ToList();

            visibleColumnIds.AddRange(parentIds);

            visibleColumnIds = visibleColumnIds
                .Distinct()
                .ToList();

            // =========================
            // COLUMN CHILDREN
            // =========================

            var columnChildren = await _nodeRepository
                .Where(x =>
                    x.IsActive &&
                    x.ParentId != null &&
                    visibleColumnIds.Contains(x.ParentId.Value)
                )
                .AsNoTracking()
                .ToListAsync(cancellationToken);

            // =========================
            // MERGE
            // =========================

            var nodes = visibleNodes
                .Concat(columnChildren)
                .GroupBy(x => x.Id)
                .Select(x => x.First())
                .ToList();

            // =========================
            // DTO
            // =========================

            var result = nodes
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

            return Result<List<NodeDto>>
                .Succeed(result);
        }
    }
}