namespace Todo.Backend.Application.Common.Interfaces;

public sealed record NotificationDto(
    Guid Id,
    string Type,
    Guid ActorUserId,
    string ActorUserName,
    string ActorFullName,
    Guid? RelatedEntityId,
    DateTime CreatedDate
);

public interface INotificationPusher
{
    Task PushAsync(Guid recipientUserId, NotificationDto notification, CancellationToken cancellationToken);
}
