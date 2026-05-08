using GenericRepository;
using Todo.Backend.Domain.Entities;

namespace Todo.Backend.Domain.Repository
{
    public interface ITodoItemRepository : IRepository<TodoItem>
    {
    }
}
