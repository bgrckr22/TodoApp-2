using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Notification.Command.MarkRead;

public sealed record MarkNotificationReadCommand(Guid NotificationId) : IRequest<Result<string>>;

internal sealed class MarkNotificationReadCommandHandler(
    INotificationRepository notificationRepository,
    IUserContext userContext,
    IUnitOfWork unitOfWork
) : IRequestHandler<MarkNotificationReadCommand, Result<string>>
{
    public async Task<Result<string>> Handle(MarkNotificationReadCommand request, CancellationToken cancellationToken)
    {
        var notification = await notificationRepository.FirstOrDefaultAsync(
            n => n.Id == request.NotificationId && n.RecipientUserId == userContext.UserId, cancellationToken);

        if (notification is null)
            return Result<string>.Failure("Notification not found.");

        if (!notification.IsRead)
        {
            notification.IsRead = true;
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }

        return Result<string>.Succeed(notification.Id.ToString());
    }
}
