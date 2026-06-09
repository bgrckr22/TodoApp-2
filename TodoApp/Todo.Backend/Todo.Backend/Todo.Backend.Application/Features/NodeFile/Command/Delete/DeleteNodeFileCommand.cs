using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.NodeFile.Command.Delete;

public sealed record DeleteNodeFileCommand(Guid FileId) : IRequest<Result<string>>;

internal sealed class DeleteNodeFileCommandHandler(
    INodeFileRepository fileRepo,
    IProjectAccessService projectAccess,
    IUserContext        userContext,
    IUnitOfWork         unitOfWork
) : IRequestHandler<DeleteNodeFileCommand, Result<string>>
{
    public async Task<Result<string>> Handle(
        DeleteNodeFileCommand request,
        CancellationToken     cancellationToken)
    {
        var file = await fileRepo.FirstOrDefaultAsync(
            f => f.Id == request.FileId && f.IsActive, cancellationToken);

        if (file is null)
            return Result<string>.Failure("File not found.");

        var access = await projectAccess.GetAccessForNodeAsync(file.NodeId, userContext.UserId, cancellationToken);
        if (access < ProjectAccessLevel.Editor)
            return Result<string>.Failure("You do not have permission to delete this file.");

        file.IsActive = false;
        await unitOfWork.SaveChangesAsync(cancellationToken);
        return Result<string>.Succeed("File deleted.");
    }
}
