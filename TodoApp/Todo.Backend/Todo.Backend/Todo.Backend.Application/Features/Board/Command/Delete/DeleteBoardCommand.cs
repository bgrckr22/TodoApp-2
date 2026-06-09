using GenericRepository;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Board.Command.Delete
{
    public sealed record DeleteBoardCommand(Guid Id) : IRequest<Result<string>>;

    internal sealed class DeleteBoardCommandHandler(
        IBoardRepository boardRepository,
        IProjectAccessService projectAccess,
        IUserContext userContext,
        IUnitOfWork unitOfWork
    ) : IRequestHandler<DeleteBoardCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(DeleteBoardCommand request, CancellationToken cancellationToken)
        {
            var board = await boardRepository
                .WhereWithTracking(b => b.Id == request.Id && b.IsActive)
                .FirstOrDefaultAsync(cancellationToken);

            if (board is null)
                return Result<string>.Failure("Board not found.");

            var access = await projectAccess.GetAccessForProjectAsync(board.ProjectId, userContext.UserId, cancellationToken);
            if (access < ProjectAccessLevel.Editor)
                return Result<string>.Failure("You do not have permission to delete this board.");

            board.IsActive = false;

            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(board.Id.ToString());
        }
    }
}
