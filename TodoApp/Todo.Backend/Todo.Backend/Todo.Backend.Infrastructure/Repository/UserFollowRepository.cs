using GenericRepository;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repositories;
using Todo.Backend.Infrastructure.Context;

namespace Todo.Backend.Infrastructure.Repository;

internal sealed class UserFollowRepository
    : Repository<UserFollow, ApplicationDbContext>, IUserFollowRepository
{
    public UserFollowRepository(ApplicationDbContext context) : base(context) { }

    public async Task<List<Guid>> GetMutualFollowUserIdsAsync(Guid userId, CancellationToken cancellationToken)
    {
        var followingIds = await GetAll()
            .Where(f => f.FollowerId == userId && f.IsActive)
            .Select(f => f.FollowingId)
            .ToListAsync(cancellationToken);

        var followerIds = await GetAll()
            .Where(f => f.FollowingId == userId && f.IsActive)
            .Select(f => f.FollowerId)
            .ToListAsync(cancellationToken);

        return followingIds.Intersect(followerIds).ToList();
    }

    public async Task<bool> AreMutualFollowersAsync(Guid userIdA, Guid userIdB, CancellationToken cancellationToken)
    {
        var aFollowsB = await AnyAsync(
            f => f.FollowerId == userIdA && f.FollowingId == userIdB && f.IsActive, cancellationToken);
        if (!aFollowsB) return false;

        return await AnyAsync(
            f => f.FollowerId == userIdB && f.FollowingId == userIdA && f.IsActive, cancellationToken);
    }
}
