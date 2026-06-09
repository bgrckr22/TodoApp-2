using GenericRepository;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Edge.Command.Delete
{
    public sealed record DeleteEdgeCommand(
        Guid Id
    ) : IRequest<Result<string>>;

    public sealed class DeleteEdgeCommandHandler(
       IEdgeRepository edgeRepository,
       IProjectAccessService projectAccess,
       IUserContext userContext,
       IUnitOfWork unitOfWork
   ) : IRequestHandler<DeleteEdgeCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(
            DeleteEdgeCommand request,
            CancellationToken cancellationToken)
        {
            var edge = await edgeRepository
                .Where(x => x.Id == request.Id)
                .FirstOrDefaultAsync(cancellationToken);

            if (edge is null)
                return Result<string>.Failure("Edge not found");

            var access = await projectAccess.GetAccessForBoardAsync(edge.BoardId, userContext.UserId, cancellationToken);
            if (access < ProjectAccessLevel.Editor)
                return Result<string>.Failure("You do not have permission to delete this edge.");

            edgeRepository.Delete(edge);

            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(request.Id.ToString());
        }
    }
}
