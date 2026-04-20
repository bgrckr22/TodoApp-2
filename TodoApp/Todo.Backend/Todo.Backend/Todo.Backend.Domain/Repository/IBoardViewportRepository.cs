using GenericRepository;
using Todo.Backend.Domain.Entities;

public interface IBoardViewportRepository : IRepository<BoardViewport>
{
    Task<BoardViewport?> GetByBoardAndUserAsync(Guid boardId, Guid userId, CancellationToken cancellationToken);
}