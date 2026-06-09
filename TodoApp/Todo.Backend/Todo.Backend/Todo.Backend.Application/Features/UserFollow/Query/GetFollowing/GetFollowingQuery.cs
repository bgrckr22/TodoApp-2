using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Application.Features.UserFollow.Query.GetFollowers;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.UserFollow.Query.GetFollowing;

public sealed record GetFollowingQuery(Guid UserId) : IRequest<Result<List<UserFollowDto>>>;

internal sealed class GetFollowingQueryHandler(
    IUserFollowRepository followRepository,
    IUserContext userContext
) : IRequestHandler<GetFollowingQuery, Result<List<UserFollowDto>>>
{
    public async Task<Result<List<UserFollowDto>>> Handle(GetFollowingQuery request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var following = await followRepository
            .GetAll()
            .Where(f => f.FollowerId == request.UserId && f.IsActive)
            .Include(f => f.Following)
            .ToListAsync(cancellationToken);

        var myFollowingIds = (await followRepository
            .GetAll()
            .Where(f => f.FollowerId == callerId && f.IsActive)
            .Select(f => f.FollowingId)
            .ToListAsync(cancellationToken))
            .ToHashSet();

        var result = following
            .Select(f => new UserFollowDto(
                f.Following.Id,
                f.Following.FullName,
                f.Following.UserName ?? "",
                f.Following.Email ?? "",
                myFollowingIds.Contains(f.Following.Id)))
            .ToList();

        return Result<List<UserFollowDto>>.Succeed(result);
    }
}
