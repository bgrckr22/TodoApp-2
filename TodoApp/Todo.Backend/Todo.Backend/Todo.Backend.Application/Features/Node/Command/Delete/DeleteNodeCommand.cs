using GenericRepository;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Node.Command.Delete
{
    public sealed record DeleteNodeCommand(
            Guid Id,
            DateTime DeletedDate,
            bool IsActive = false
        ) : IRequest<Result<string>>;


    internal sealed class DeleteNodeCommandHandler
        (
            INodeRepository nodeRepository,
            IUnitOfWork unitOfWork
        ) : IRequestHandler<DeleteNodeCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(DeleteNodeCommand request, CancellationToken cancellationToken)
        {
            Domain.Entities.Node? node = await nodeRepository.WhereWithTracking(t => t.Id == request.Id).FirstOrDefaultAsync(cancellationToken);

            if (node == null)
            {
                return Result<string>.Failure("Node not found");
            }
            node.IsActive = false;
            node.DeletedDate = DateTime.Now;
            await unitOfWork.SaveChangesAsync(cancellationToken);
            return Result<string>.Succeed(node.Id.ToString());
        }
    }
}
