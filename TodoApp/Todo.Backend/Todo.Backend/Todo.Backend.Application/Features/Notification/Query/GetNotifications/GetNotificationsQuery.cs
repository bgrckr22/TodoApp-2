using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Notification.Query.GetNotifications;

public sealed record GetNotificationsQuery(int Page = 1, int PageSize = 20) : IRequest<Result<PagedResult<NotificationListDto>>>;

public sealed record NotificationListDto(
    Guid Id,
    string Type,
    Guid ActorUserId,
    string ActorUserName,
    string ActorFullName,
    string? ActorAvatarUrl,
    Guid? RelatedEntityId,
    string? ProjectName,
    bool IsRead,
    DateTime CreatedDate
);

internal sealed class GetNotificationsQueryHandler(
    INotificationRepository notificationRepository,
    IProjectRepository projectRepo,
    IUserContext userContext
) : IRequestHandler<GetNotificationsQuery, Result<PagedResult<NotificationListDto>>>
{
    public async Task<Result<PagedResult<NotificationListDto>>> Handle(GetNotificationsQuery request, CancellationToken cancellationToken)
    {
        var userId = userContext.UserId;
        var page = request.Page < 1 ? 1 : request.Page;
        var pageSize = request.PageSize < 1 ? 20 : request.PageSize;

        var query = notificationRepository
            .GetAll()
            .Where(n => n.RecipientUserId == userId && n.IsActive)
            .Include(n => n.Actor);

        var totalCount = await query.CountAsync(cancellationToken);

        var items = await query
            .OrderByDescending(n => n.CreatedDate)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(n => new
            {
                n.Id,
                n.Type,
                n.ActorUserId,
                ActorUserName = n.Actor.UserName,
                n.Actor.FirstName,
                n.Actor.LastName,
                n.Actor.AvatarUrl,
                n.RelatedEntityId,
                n.IsRead,
                n.CreatedDate
            })
            .ToListAsync(cancellationToken);

        var projectIds = items
            .Where(i => i.Type == NotificationType.ProjectInvite && i.RelatedEntityId.HasValue)
            .Select(i => i.RelatedEntityId!.Value)
            .Distinct()
            .ToList();

        var projectNames = projectIds.Count == 0
            ? new Dictionary<Guid, string>()
            : await projectRepo
                .GetAll()
                .Where(p => projectIds.Contains(p.Id))
                .ToDictionaryAsync(p => p.Id, p => p.Name, cancellationToken);

        var dtos = items
            .Select(i => new NotificationListDto(
                i.Id,
                i.Type.ToString(),
                i.ActorUserId,
                i.ActorUserName ?? string.Empty,
                string.Join(" ", i.FirstName, i.LastName).Trim(),
                i.AvatarUrl,
                i.RelatedEntityId,
                i.RelatedEntityId.HasValue && projectNames.TryGetValue(i.RelatedEntityId.Value, out var projectName)
                    ? projectName
                    : null,
                i.IsRead,
                i.CreatedDate))
            .ToList();

        return Result<PagedResult<NotificationListDto>>.Succeed(new PagedResult<NotificationListDto>
        {
            Items = dtos,
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount
        });
    }
}
