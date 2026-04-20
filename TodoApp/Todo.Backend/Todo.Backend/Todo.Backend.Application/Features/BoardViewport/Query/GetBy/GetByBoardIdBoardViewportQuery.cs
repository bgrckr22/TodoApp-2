using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Dtos;
using TS.Result;

namespace Todo.Backend.Application.Features.BoardViewport.Query.GetBy
{
    public sealed record GetBoardViewportQuery(Guid BoardId) : IRequest<Result<BoardViewportDto>>;

    internal sealed class GetBoardViewportQueryHandler
(
    IBoardViewportRepository viewportRepository,
    IUserContext userContext
) : IRequestHandler<GetBoardViewportQuery, Result<BoardViewportDto>>
    {
        public async Task<Result<BoardViewportDto>> Handle(GetBoardViewportQuery request, CancellationToken cancellationToken)
        {
            var userId = userContext.UserId;

            var viewport = await viewportRepository
                .Where(x => x.BoardId == request.BoardId && x.UserId == userId)
                .FirstOrDefaultAsync(cancellationToken);

            if (viewport is null)
            {
                return Result<BoardViewportDto>.Succeed(new BoardViewportDto
                {
                    BoardId = request.BoardId,
                    UserId = userId,
                    OffsetX = 0,
                    OffsetY = 0,
                    ZoomLevel = 1
                });
            }

            return Result<BoardViewportDto>.Succeed(new BoardViewportDto
            {
                BoardId = viewport.BoardId,
                UserId = viewport.UserId,
                OffsetX = viewport.OffsetX,
                OffsetY = viewport.OffsetY,
                ZoomLevel = viewport.ZoomLevel
            });
        }
    }
}
