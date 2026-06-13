using Microsoft.AspNetCore.SignalR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.WebAPI.Hubs;

namespace Todo.Backend.WebAPI.Services;

internal sealed class SignalRNotificationPusher(IHubContext<NotificationHub> hubContext) : INotificationPusher
{
    public Task PushAsync(Guid recipientUserId, NotificationDto notification, CancellationToken cancellationToken)
        => hubContext.Clients.Group(recipientUserId.ToString()).SendAsync("NewNotification", notification, cancellationToken);
}
