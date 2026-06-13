using GenericRepository;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.UserFollow.Command.Follow;

public sealed record FollowUserCommand(Guid TargetUserId) : IRequest<Result<string>>;

internal sealed class FollowUserCommandHandler(
    IUserFollowRepository followRepository,
    INotificationRepository notificationRepository,
    INotificationPusher notificationPusher,
    UserManager<AppUser> userManager,
    IUserContext userContext,
    IUnitOfWork unitOfWork
) : IRequestHandler<FollowUserCommand, Result<string>>
{
    public async Task<Result<string>> Handle(FollowUserCommand request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        if (request.TargetUserId == callerId)
            return Result<string>.Failure("You cannot follow yourself.");

        var targetUser = await userManager.FindByIdAsync(request.TargetUserId.ToString());
        if (targetUser is null)
            return Result<string>.Failure("User not found.");

        bool alreadyFollowing = await followRepository.AnyAsync(
            f => f.FollowerId == callerId && f.FollowingId == request.TargetUserId, cancellationToken);
        if (alreadyFollowing)
            return Result<string>.Failure("You are already following this user.");

        var follow = new Domain.Entities.UserFollow
        {
            FollowerId = callerId,
            FollowingId = request.TargetUserId
        };

        await followRepository.AddAsync(follow, cancellationToken);

        var caller = await userManager.FindByIdAsync(callerId.ToString());

        var notification = new Domain.Entities.Notification
        {
            RecipientUserId = request.TargetUserId,
            ActorUserId = callerId,
            Type = NotificationType.NewFollower,
            RelatedEntityId = null
        };

        await notificationRepository.AddAsync(notification, cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        await notificationPusher.PushAsync(request.TargetUserId, new NotificationDto(
            notification.Id,
            notification.Type.ToString(),
            callerId,
            caller?.UserName ?? string.Empty,
            caller?.FullName ?? string.Empty,
            notification.RelatedEntityId,
            notification.CreatedDate
        ), cancellationToken);

        return Result<string>.Succeed(follow.Id.ToString());
    }
}
