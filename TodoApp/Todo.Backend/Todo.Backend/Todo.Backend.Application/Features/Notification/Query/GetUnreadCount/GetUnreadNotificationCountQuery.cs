using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Notification.Query.GetUnreadCount;

public sealed record GetUnreadNotificationCountQuery : IRequest<Result<int>>;

internal sealed class GetUnreadNotificationCountQueryHandler(
    INotificationRepository notificationRepository,
    IUserContext userContext
) : IRequestHandler<GetUnreadNotificationCountQuery, Result<int>>
{
    public async Task<Result<int>> Handle(GetUnreadNotificationCountQuery request, CancellationToken cancellationToken)
    {
        var count = await notificationRepository
            .GetAll()
            .Where(n => n.RecipientUserId == userContext.UserId && n.IsActive && !n.IsRead)
            .CountAsync(cancellationToken);

        return Result<int>.Succeed(count);
    }
}
