using GenericRepository;
using MediatR;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Admin.Command.UpdateBoard;

public sealed record UpdateAdminBoardCommand(Guid Id, string Name, bool IsActive) : IRequest<Result<string>>;

internal sealed class UpdateAdminBoardCommandHandler(
    IBoardRepository boardRepository,
    IUnitOfWork unitOfWork)
    : IRequestHandler<UpdateAdminBoardCommand, Result<string>>
{
    public async Task<Result<string>> Handle(UpdateAdminBoardCommand request, CancellationToken cancellationToken)
    {
        var board = await boardRepository.FirstOrDefaultAsync(b => b.Id == request.Id, cancellationToken);
        if (board is null)
            return Result<string>.Failure("Pano bulunamadı");

        board.Name = request.Name;
        board.IsActive = request.IsActive;

        boardRepository.Update(board);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        return Result<string>.Succeed("Güncellendi");
    }
}
