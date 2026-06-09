using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.UserFollow.Command.Unfollow;

public sealed record UnfollowUserCommand(Guid TargetUserId) : IRequest<Result<string>>;

internal sealed class UnfollowUserCommandHandler(
    IUserFollowRepository followRepository,
    IUserContext userContext,
    IUnitOfWork unitOfWork
) : IRequestHandler<UnfollowUserCommand, Result<string>>
{
    public async Task<Result<string>> Handle(UnfollowUserCommand request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var follow = await followRepository.FirstOrDefaultAsync(
            f => f.FollowerId == callerId && f.FollowingId == request.TargetUserId, cancellationToken);

        if (follow is null)
            return Result<string>.Failure("You are not following this user.");

        followRepository.Delete(follow);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        return Result<string>.Succeed("Unfollowed.");
    }
}
