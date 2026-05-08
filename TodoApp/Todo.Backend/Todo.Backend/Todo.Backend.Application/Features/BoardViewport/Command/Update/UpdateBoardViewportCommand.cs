using GenericRepository;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using Todo.Backend.Application.Common.Interfaces;
using TS.Result;

namespace Todo.Backend.Application.Features.BoardViewport.Command.Update
{
    public sealed record UpdateBoardViewportCommand(
        Guid BoardId,
        double OffsetX,
        double OffsetY,
        double ScreenWidth,
        double ScreenHeight,
        double ZoomLevel
    ) : IRequest<Result<string>>;

    internal sealed class UpdateBoardViewportCommandHandler
(
    IBoardViewportRepository viewportRepository,
    IUnitOfWork unitOfWork,
    IUserContext userContext
) : IRequestHandler<UpdateBoardViewportCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(UpdateBoardViewportCommand request, CancellationToken cancellationToken)
        {

            var userId = userContext.UserId;
            if (userId == Guid.Empty)
                return Result<string>.Failure("Unauthorized");
            var viewport = await viewportRepository
     .Where(x => x.BoardId == request.BoardId && x.UserId == userId)
     .FirstOrDefaultAsync(cancellationToken);

            if (viewport == null)
            {
                viewport = new Domain.Entities.BoardViewport
                {
                    BoardId = request.BoardId,
                    UserId = userId
                };

                await viewportRepository.AddAsync(viewport);
            }
            else
            {
                viewportRepository.Update(viewport); // 🔥 EKLE
            }

            viewport.OffsetX = request.OffsetX;
            viewport.OffsetY = request.OffsetY;
            viewport.ScreenWidth = request.ScreenWidth;
            viewport.ScreenHeight = request.ScreenHeight;
            viewport.ZoomLevel = request.ZoomLevel;

            try
            {
                await unitOfWork.SaveChangesAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                var inner = ex.InnerException?.Message;
                throw new Exception(inner ?? ex.Message);
            }

            return Result<string>.Succeed("Viewport updated");
        }
    }

}