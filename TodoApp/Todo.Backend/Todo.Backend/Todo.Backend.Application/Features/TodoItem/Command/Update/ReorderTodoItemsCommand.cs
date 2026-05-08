using GenericRepository;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Repository;
using TS.Result;

namespace Todo.Backend.Application.Features.TodoItem.Command.Update
{
    public sealed record ReorderTodoItemsCommand(
        Guid NodeId,
        List<Guid> ItemIdsInOrder
    ) : IRequest<Result<string>>;
    internal sealed class ReorderTodoItemsCommandHandler(
    ITodoItemRepository repo,
    IUnitOfWork unitOfWork
) : IRequestHandler<ReorderTodoItemsCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(ReorderTodoItemsCommand request, CancellationToken cancellationToken)
        {
            var items = await repo
                .WhereWithTracking(x => x.NodeId == request.NodeId)
                .ToListAsync(cancellationToken);

            for (int i = 0; i < request.ItemIdsInOrder.Count; i++)
            {
                var item = items.First(x => x.Id == request.ItemIdsInOrder[i]);
                item.OrderIndex = i;
            }

            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed("Reordered");
        }
    }

}



