using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.UserFollow.Query.GetStats;

public sealed record GetFollowStatsQuery(Guid UserId) : IRequest<Result<FollowStatsDto>>;

public sealed record FollowStatsDto(
    int FollowerCount,
    int FollowingCount,
    bool IsFollowedByMe,
    bool IsFollowingMe
);

internal sealed class GetFollowStatsQueryHandler(
    IUserFollowRepository followRepository,
    IUserContext userContext
) : IRequestHandler<GetFollowStatsQuery, Result<FollowStatsDto>>
{
    public async Task<Result<FollowStatsDto>> Handle(GetFollowStatsQuery request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var followerCount = await followRepository.GetAll().CountAsync(
            f => f.FollowingId == request.UserId && f.IsActive, cancellationToken);

        var followingCount = await followRepository.GetAll().CountAsync(
            f => f.FollowerId == request.UserId && f.IsActive, cancellationToken);

        var isFollowedByMe = await followRepository.AnyAsync(
            f => f.FollowerId == callerId && f.FollowingId == request.UserId && f.IsActive, cancellationToken);

        var isFollowingMe = await followRepository.AnyAsync(
            f => f.FollowerId == request.UserId && f.FollowingId == callerId && f.IsActive, cancellationToken);

        return Result<FollowStatsDto>.Succeed(new FollowStatsDto(
            followerCount, followingCount, isFollowedByMe, isFollowingMe));
    }
}
