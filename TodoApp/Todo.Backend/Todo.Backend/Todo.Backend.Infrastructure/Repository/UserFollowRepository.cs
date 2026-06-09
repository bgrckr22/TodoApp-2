using GenericRepository;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repositories;
using Todo.Backend.Infrastructure.Context;

namespace Todo.Backend.Infrastructure.Repository;

internal sealed class UserFollowRepository
    : Repository<UserFollow, ApplicationDbContext>, IUserFollowRepository
{
    public UserFollowRepository(ApplicationDbContext context) : base(context) { }
}
