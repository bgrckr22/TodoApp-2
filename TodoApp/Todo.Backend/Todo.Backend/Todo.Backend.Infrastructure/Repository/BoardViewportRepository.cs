using GenericRepository;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repository;
using Todo.Backend.Infrastructure.Context;

internal sealed class BoardViewportRepository
    : Repository<BoardViewport, ApplicationDbContext>, IBoardViewportRepository
{
    public BoardViewportRepository(ApplicationDbContext context) : base(context)
    {
    }
    public async Task<BoardViewport?> GetByBoardAndUserAsync(Guid boardId, Guid userId, CancellationToken cancellationToken)
    {
        return await WhereWithTracking(x =>
                x.BoardId == boardId &&
                x.UserId == userId)
            .FirstOrDefaultAsync(cancellationToken);
    }

}