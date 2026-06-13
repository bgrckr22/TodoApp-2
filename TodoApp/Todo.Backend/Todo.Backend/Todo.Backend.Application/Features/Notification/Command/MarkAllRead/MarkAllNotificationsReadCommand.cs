using GenericRepository;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Notification.Command.MarkAllRead;

public sealed record MarkAllNotificationsReadCommand : IRequest<Result<string>>;

internal sealed class MarkAllNotificationsReadCommandHandler(
    INotificationRepository notificationRepository,
    IUserContext userContext,
    IUnitOfWork unitOfWork
) : IRequestHandler<MarkAllNotificationsReadCommand, Result<string>>
{
    public async Task<Result<string>> Handle(MarkAllNotificationsReadCommand request, CancellationToken cancellationToken)
    {
        var unread = await notificationRepository
            .GetAll()
            .Where(n => n.RecipientUserId == userContext.UserId && n.IsActive && !n.IsRead)
            .ToListAsync(cancellationToken);

        foreach (var notification in unread)
            notification.IsRead = true;

        if (unread.Count > 0)
            await unitOfWork.SaveChangesAsync(cancellationToken);

        return Result<string>.Succeed("OK");
    }
}
