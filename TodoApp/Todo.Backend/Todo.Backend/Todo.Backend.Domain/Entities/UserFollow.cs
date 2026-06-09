using Todo.Backend.Domain.Abstractions;

namespace Todo.Backend.Domain.Entities;

public sealed class UserFollow : BaseEntity
{
    public Guid FollowerId { get; set; }
    public AppUser Follower { get; set; } = default!;

    public Guid FollowingId { get; set; }
    public AppUser Following { get; set; } = default!;
}
