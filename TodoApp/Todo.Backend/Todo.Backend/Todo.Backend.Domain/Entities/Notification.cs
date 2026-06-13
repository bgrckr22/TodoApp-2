using Todo.Backend.Domain.Abstractions;
using Todo.Backend.Domain.Enums;

namespace Todo.Backend.Domain.Entities;

public sealed class Notification : BaseEntity
{
    public Guid RecipientUserId { get; set; }
    public AppUser Recipient { get; set; } = default!;

    public Guid ActorUserId { get; set; }
    public AppUser Actor { get; set; } = default!;

    public NotificationType Type { get; set; }

    public Guid? RelatedEntityId { get; set; }

    public bool IsRead { get; set; }
}
