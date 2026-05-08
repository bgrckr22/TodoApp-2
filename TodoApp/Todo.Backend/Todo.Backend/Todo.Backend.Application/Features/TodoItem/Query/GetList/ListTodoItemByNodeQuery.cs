using AutoMapper;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Repository;
using TS.Result;

namespace Todo.Backend.Application.Features.TodoItem.Query.GetList
{
    public sealed record ListTodoItemsByNodeQuery(Guid NodeId)
        : IRequest<Result<List<TodoItemDto>>>;

    public sealed class ListTodoItemsByNodeQueryHandler(
    ITodoItemRepository todoItemRepository,
    IMapper mapper
) : IRequestHandler<ListTodoItemsByNodeQuery, Result<List<TodoItemDto>>>
    {
        public async Task<Result<List<TodoItemDto>>> Handle(
            ListTodoItemsByNodeQuery request,
            CancellationToken cancellationToken)
        {
            var items = await todoItemRepository
                .GetAll()
                .Where(x => x.NodeId == request.NodeId && x.IsActive)
                .OrderBy(x => x.OrderIndex)
                .ToListAsync(cancellationToken);

            var dto = mapper.Map<List<TodoItemDto>>(items);

            return Result<List<TodoItemDto>>.Succeed(dto);
        }
    }
}
