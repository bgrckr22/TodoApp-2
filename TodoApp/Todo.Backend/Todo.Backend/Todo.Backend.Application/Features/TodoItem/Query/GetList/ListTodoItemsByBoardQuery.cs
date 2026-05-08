using AutoMapper;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Repository;
using TS.Result;

namespace Todo.Backend.Application.Features.TodoItem.Query.GetList
{
    public sealed record ListTodoItemsByBoardQuery(Guid BoardId)
        : IRequest<Result<List<TodoItemDto>>>;

    public sealed class ListTodoItemsByBoardQueryHandler(
        ITodoItemRepository todoItemRepository,
        IMapper mapper
    ) : IRequestHandler<ListTodoItemsByBoardQuery, Result<List<TodoItemDto>>>
    {
        public async Task<Result<List<TodoItemDto>>> Handle(
            ListTodoItemsByBoardQuery request,
            CancellationToken cancellationToken)
        {
            var items = await todoItemRepository
                .GetAll()
                .Include(x => x.Node)
                .Where(x => x.Node.BoardId == request.BoardId && x.IsActive)
                .OrderBy(x => x.NodeId)
                .ThenBy(x => x.OrderIndex)
                .ToListAsync(cancellationToken);

            var dto = mapper.Map<List<TodoItemDto>>(items);

            return Result<List<TodoItemDto>>.Succeed(dto);
        }
    }

}
