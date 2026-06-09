using AutoMapper;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Board.Query.GetBy
{
    public sealed record GetBoardSpaceQuery(Guid BoardId)
          : IRequest<Result<BoardSpaceDto>>;

    internal sealed class GetBoardSpaceQueryHandler(
       IBoardRepository boardRepository,
       INodeRepository nodeRepository,
       IEdgeRepository edgeRepository,
       IProjectAccessService projectAccess,
       IUserContext userContext,
       IMapper mapper
   ) : IRequestHandler<GetBoardSpaceQuery, Result<BoardSpaceDto>>
    {
        public async Task<Result<BoardSpaceDto>> Handle(
            GetBoardSpaceQuery request,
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

            var nodes = await nodeRepository
                .Where(n => n.BoardId == request.BoardId && n.IsActive)
                .OrderBy(n => n.ZIndex)
                .ToListAsync(cancellationToken);

            var edges = await edgeRepository
                .Where(e => e.BoardId == request.BoardId && e.IsActive)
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
