using GenericRepository;
using Todo.Backend.Domain.Entities;

namespace Todo.Backend.Domain.Repositories;

public interface IUserFollowRepository : IRepository<UserFollow>
{
    Task<List<Guid>> GetMutualFollowUserIdsAsync(Guid userId, CancellationToken cancellationToken);
    Task<bool> AreMutualFollowersAsync(Guid userIdA, Guid userIdB, CancellationToken cancellationToken);
}
