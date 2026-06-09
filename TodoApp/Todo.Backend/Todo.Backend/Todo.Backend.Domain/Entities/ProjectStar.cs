using Todo.Backend.Domain.Abstractions;

namespace Todo.Backend.Domain.Entities;

public sealed class ProjectStar : BaseEntity
{
    public Guid ProjectId { get; set; }
    public Project Project { get; set; } = default!;

    public Guid UserId { get; set; }
    public AppUser User { get; set; } = default!;
}
