using GenericRepository;
using MediatR;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using Todo.Backend.Domain.Repository;
using TS.Result;

namespace Todo.Backend.Application.Features.TodoItem.Command.Delete
{
    public sealed record DeleteTodoItemCommand(
        Guid Id
    ) : IRequest<Result<string>>;

    internal sealed class DeleteTodoItemCommandHandler(
    ITodoItemRepository todoItemRepository,
    IUnitOfWork unitOfWork
) : IRequestHandler<DeleteTodoItemCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(DeleteTodoItemCommand request, CancellationToken cancellationToken)
        {
            var item = await todoItemRepository
                .WhereWithTracking(x => x.Id == request.Id)
                .FirstOrDefaultAsync(cancellationToken);

            if (item is null)
                return Result<string>.Failure("Todo item not found");

            item.IsActive = false;
            item.DeletedDate = DateTime.Now;

            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(item.Id.ToString());
        }
    }
}
