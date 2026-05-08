using GenericRepository;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Repository;
using TS.Result;

namespace Todo.Backend.Application.Features.TodoItem.Command.Update
{
    public sealed record UpdateTodoItemCommand(
        Guid Id,
        string? Text,
        bool? IsCompleted
    ) : IRequest<Result<string>>;

    internal sealed class UpdateTodoItemCommandHandler(
    ITodoItemRepository todoItemRepository,
    IUnitOfWork unitOfWork
) : IRequestHandler<UpdateTodoItemCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(UpdateTodoItemCommand request, CancellationToken cancellationToken)
        {
            var item = await todoItemRepository
                .WhereWithTracking(x => x.Id == request.Id)
                .FirstOrDefaultAsync(cancellationToken);

            if (item is null)
                return Result<string>.Failure("Todo item not found");

            if (request.Text != null)
                item.Text = request.Text;

            if (request.IsCompleted.HasValue)
                item.IsCompleted = request.IsCompleted.Value;

            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(item.Id.ToString());
        }
    }
}
