using GenericRepository;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repository;
using Todo.Backend.Infrastructure.Context;

namespace Todo.Backend.Infrastructure.Repository
{
    internal sealed class TodoItemRepository
        : Repository<TodoItem, ApplicationDbContext>, ITodoItemRepository
    {
        public TodoItemRepository(ApplicationDbContext context) : base(context)
        {
        }
    }
}
