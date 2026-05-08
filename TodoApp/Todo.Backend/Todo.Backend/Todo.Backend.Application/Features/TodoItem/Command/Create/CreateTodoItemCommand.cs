using GenericRepository;
using MediatR;
using Todo.Backend.Domain.Repositories;
using Todo.Backend.Domain.Repository;
using TS.Result;

namespace Todo.Backend.Application.Features.TodoItem.Command.Create
{
    public sealed record CreateTodoItemCommand(
        Guid NodeId,
        string Text,
        int OrderIndex
    ) : IRequest<Result<string>>;

    internal sealed class CreateTodoItemCommandHandler(
    ITodoItemRepository todoItemRepository,
    INodeRepository nodeRepository,
    IUnitOfWork unitOfWork
) : IRequestHandler<CreateTodoItemCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(CreateTodoItemCommand request, CancellationToken cancellationToken)
        {
            var nodeExists = await nodeRepository.AnyAsync(
                n => n.Id == request.NodeId && n.IsActive,
                cancellationToken);

            if (!nodeExists)
                return Result<string>.Failure("Node not found");

            var item = new Domain.Entities.TodoItem
            {
                NodeId = request.NodeId,
                Text = request.Text,
                OrderIndex = request.OrderIndex,
                IsCompleted = false
            };

            await todoItemRepository.AddAsync(item, cancellationToken);
            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(item.Id.ToString());
        }
    }
}
