using Todo.Backend.Domain.Abstractions;
using Todo.Backend.Domain.Enums;

namespace Todo.Backend.Domain.Entities;

public sealed class ProjectMembership : BaseEntity
{
    public Guid ProjectId { get; set; }
    public Project Project { get; set; } = default!;

    public Guid UserId { get; set; }
    public AppUser User { get; set; } = default!;

    public Guid InvitedByUserId { get; set; }

    public ProjectRole Role { get; set; } = ProjectRole.Viewer;
    public InvitationStatus Status { get; set; } = InvitationStatus.Pending;

    public DateTime InvitedAt { get; set; } = DateTime.UtcNow;
    public DateTime? AcceptedAt { get; set; }
}
