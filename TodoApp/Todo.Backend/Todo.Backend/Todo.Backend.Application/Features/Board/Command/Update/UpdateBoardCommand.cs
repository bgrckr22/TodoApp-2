using GenericRepository;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Board.Command.Update
{
    public sealed record UpdateBoardCommand(
        Guid Id,
        string Name,
        string? Description
    ) : IRequest<Result<string>>;

    internal sealed class UpdateBoardCommandHandler(
        IBoardRepository boardRepository,
        IProjectAccessService projectAccess,
        IUserContext userContext,
        IUnitOfWork unitOfWork
    ) : IRequestHandler<UpdateBoardCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(UpdateBoardCommand request, CancellationToken cancellationToken)
        {
            var board = await boardRepository
                .WhereWithTracking(b => b.Id == request.Id && b.IsActive)
                .FirstOrDefaultAsync(cancellationToken);

            if (board is null)
                return Result<string>.Failure("Board not found.");

            var access = await projectAccess.GetAccessForProjectAsync(board.ProjectId, userContext.UserId, cancellationToken);
            if (access < ProjectAccessLevel.Editor)
                return Result<string>.Failure("You do not have permission to modify this board.");

            board.Name = request.Name;

            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(board.Id.ToString());
        }
    }
}
