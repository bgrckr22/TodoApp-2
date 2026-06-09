using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.UserFollow.Query.GetFollowers;

public sealed record GetFollowersQuery(Guid UserId) : IRequest<Result<List<UserFollowDto>>>;

public sealed record UserFollowDto(
    Guid UserId,
    string FullName,
    string UserName,
    string Email,
    bool IsFollowedByMe
);

internal sealed class GetFollowersQueryHandler(
    IUserFollowRepository followRepository,
    IUserContext userContext
) : IRequestHandler<GetFollowersQuery, Result<List<UserFollowDto>>>
{
    public async Task<Result<List<UserFollowDto>>> Handle(GetFollowersQuery request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var followers = await followRepository
            .GetAll()
            .Where(f => f.FollowingId == request.UserId && f.IsActive)
            .Include(f => f.Follower)
            .ToListAsync(cancellationToken);

        var myFollowingIds = (await followRepository
            .GetAll()
            .Where(f => f.FollowerId == callerId && f.IsActive)
            .Select(f => f.FollowingId)
            .ToListAsync(cancellationToken))
            .ToHashSet();

        var result = followers
            .Select(f => new UserFollowDto(
                f.Follower.Id,
                f.Follower.FullName,
                f.Follower.UserName ?? "",
                f.Follower.Email ?? "",
                myFollowingIds.Contains(f.Follower.Id)))
            .ToList();

        return Result<List<UserFollowDto>>.Succeed(result);
    }
}
